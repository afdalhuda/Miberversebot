import fs from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { downloadMedia, downloadQuotedMedia, reply } from '../../lib/utils.js';

const TEMP_ROOT = path.resolve('tmp');
const MAX_FILE_BYTES = 25 * 1024 * 1024;
const COMMAND_TIMEOUT_MS = 120_000;

function runCommand(binary, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(binary, args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '';
    let settled = false;

    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      finish(new Error('Proses terlalu lama dan dihentikan.'));
    }, COMMAND_TIMEOUT_MS);

    const finish = (error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (error) reject(error);
      else resolve();
    };

    child.stderr.on('data', (chunk) => {
      if (stderr.length < 6000) stderr += chunk.toString();
    });
    child.once('error', (error) => {
      if (error.code === 'ENOENT') {
        finish(new Error(`${binary} belum terpasang atau tidak ada di PATH.`));
      } else {
        finish(error);
      }
    });
    child.once('close', (code, signal) => {
      if (code === 0) return finish();
      const detail = stderr.trim().slice(-1500);
      finish(new Error(detail || `Proses gagal (kode ${code ?? signal ?? 'tidak diketahui'}).`));
    });
  });
}

async function cekJenisFile(filePath, jenis) {
  const handle = await fs.open(filePath, 'r');
  try {
    const header = Buffer.alloc(8);
    const { bytesRead } = await handle.read(header, 0, header.length, 0);
    const signature = header.subarray(0, bytesRead);
    const extension = path.extname(filePath).toLowerCase();

    if (jenis === 'pdf') {
      return extension === '.pdf' && signature.subarray(0, 5).toString() === '%PDF-';
    }

    const tandaDocx = signature.length >= 4 && signature[0] === 0x50 && signature[1] === 0x4b;
    const tandaDoc = Buffer.from('D0CF11E0A1B11AE1', 'hex');
    const tandaDocLama = signature.length === 8 && signature.equals(tandaDoc);

    return (extension === '.docx' && tandaDocx) || (extension === '.doc' && tandaDocLama);
  } finally {
    await handle.close();
  }
}

function formatUkuran(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

async function handle(sock, messageInfo) {
  const { m, remoteJid, message, command, content, isQuoted, type } = messageInfo;
  const mode = command === 'convert' ? 'convert' : 'compress';
  const target = mode === 'convert' ? content.trim().toLowerCase() : 'pdf';

  if (mode === 'convert' && !['pdf', 'word'].includes(target)) {
    return reply(
      m,
      'Format penggunaan:\n• Balas file Word dengan *.convert pdf*\n• Balas file PDF dengan *.convert word*',
    );
  }

  if (!isQuoted && type !== 'document') {
    const contoh = mode === 'convert' ? '*.convert pdf*' : '*.compresspdf*';
    return reply(m, `Kirim atau balas file yang sesuai dengan caption ${contoh}.`);
  }

  let downloadedPath = null;
  let workDir = null;

  try {
    const namaUnduhan = isQuoted
      ? await downloadQuotedMedia(message)
      : await downloadMedia(message);

    if (!namaUnduhan) {
      return await reply(m, 'File tidak berhasil diunduh. Coba kirim ulang atau balas file aslinya.');
    }

    downloadedPath = path.resolve(TEMP_ROOT, path.basename(namaUnduhan));
    const fileStat = await fs.stat(downloadedPath).catch(() => null);
    if (!fileStat?.isFile()) {
      return await reply(m, 'File hasil unduhan tidak ditemukan di folder sementara.');
    }
    if (fileStat.size > MAX_FILE_BYTES) {
      return await reply(m, 'Ukuran file maksimal untuk diproses adalah 25 MB.');
    }

    const jenisInput = mode === 'convert' && target === 'pdf' ? 'word' : 'pdf';
    if (!(await cekJenisFile(downloadedPath, jenisInput))) {
      return await reply(
        m,
        mode === 'convert' && target === 'pdf'
          ? 'Untuk *.convert pdf*, file masukan harus dokumen Word (.doc atau .docx).'
          : mode === 'convert'
            ? 'Untuk *.convert word*, file masukan harus PDF (.pdf).'
            : 'File harus berupa PDF asli (.pdf).',
      );
    }

    workDir = await fs.mkdtemp(path.join(TEMP_ROOT, 'filetool-'));
    const inputPath = path.join(workDir, path.basename(downloadedPath));
    await fs.rename(downloadedPath, inputPath);
    downloadedPath = null;

    const outputExtension = mode === 'convert' && target === 'word' ? '.docx' : '.pdf';
    const outputName = `${path.basename(inputPath, path.extname(inputPath))}${outputExtension}`;
    const outputPath = path.join(workDir, outputName);

    if (mode === 'convert') {
      const profilePath = pathToFileURL(path.join(workDir, 'lo-profile')).href;
      const args = [
        '--headless',
        '--nologo',
        '--nodefault',
        '--norestore',
        '--nofirststartwizard',
        `-env:UserInstallation=${profilePath}`,
        '--convert-to',
        target === 'word' ? 'docx:Office Open XML Text' : 'pdf',
        '--outdir',
        workDir,
      ];
      if (target === 'word') args.push('--infilter=writer_pdf_import');
      args.push(inputPath);
      await runCommand(process.env.LIBREOFFICE_BIN || 'soffice', args);
    } else {
      await runCommand(process.env.PDFCPU_BIN || 'pdfcpu', [
        'optimize',
        inputPath,
        outputPath,
      ]);
    }

    const outputStat = await fs.stat(outputPath).catch(() => null);
    if (!outputStat?.isFile() || outputStat.size === 0) {
      throw new Error('Program tidak menghasilkan file keluaran.');
    }

    const sizeAwal = fileStat.size;
    const keterangan =
      mode === 'compress' && outputStat.size >= sizeAwal
        ? `PDF sudah dioptimasi. Ukuran awal ${formatUkuran(sizeAwal)}, hasil ${formatUkuran(outputStat.size)} (tidak mengecil).`
        : mode === 'compress'
          ? `Ukuran PDF: ${formatUkuran(sizeAwal)} → ${formatUkuran(outputStat.size)}`
          : target === 'word'
            ? 'Konversi PDF ke Word selesai. Jika PDF berupa hasil scan, teks mungkin perlu OCR.'
            : 'Konversi Word ke PDF selesai.';

    await sock.sendMessage(
      remoteJid,
      {
        document: await fs.readFile(outputPath),
        mimetype:
          outputExtension === '.docx'
            ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
            : 'application/pdf',
        fileName: outputName,
        caption: keterangan,
      },
      { quoted: message },
    );
  } catch (error) {
    const reason = error?.message || String(error);
    const missingTool = reason.includes('belum terpasang atau tidak ada di PATH');
    const pesan = missingTool
      ? `Alat pemroses belum tersedia di server: ${reason}`
      : mode === 'convert' && target === 'word'
        ? 'Konversi PDF ke Word gagal. Pastikan LibreOffice tersedia di server dan file PDF tidak rusak.'
        : mode === 'convert'
          ? 'Konversi Word ke PDF gagal. Pastikan LibreOffice tersedia di server dan file Word tidak rusak.'
        : 'Optimasi PDF gagal. Pastikan pdfcpu tersedia di server dan file PDF tidak rusak.';
    await reply(m, pesan);
  } finally {
    if (downloadedPath) await fs.rm(downloadedPath, { force: true }).catch(() => {});
    if (workDir) await fs.rm(workDir, { recursive: true, force: true }).catch(() => {});
  }
}

export default {
  handle,
  Commands: ['convert', 'compresspdf'],
  MenuCommands: ['convert', 'compresspdf'],
  OnlyPremium: false,
  OnlyOwner: false,
};

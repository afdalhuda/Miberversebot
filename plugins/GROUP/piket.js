import config from '../../config.js';
import { getGroupMetadata } from '../../lib/cache.js';
import {
  formatTanggal,
  jidAnggotaByNomor,
  nomorInternasional,
  parseTanggal,
  petugasPiketPadaTanggal,
  tanggalJakarta,
} from '../../lib/piket.js';

const NAMA_HARI = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

async function handle(sock, messageInfo) {
  const { remoteJid, message, isGroup } = messageInfo;
  if (!isGroup) {
    return sock.sendMessage(
      remoteJid,
      { text: 'Perintah *.piket* hanya bisa dipakai di grup kelas.' },
      { quoted: message },
    );
  }

  const jadwal = config.jadwal_piket || {};
  const tanggalHariIni = tanggalJakarta();
  const hariIni = parseTanggal(tanggalHariIni)?.getUTCDay();

  if (hariIni === 0 || hariIni === 6) {
    return sock.sendMessage(
      remoteJid,
      { text: `📅 Hari ${NAMA_HARI[hariIni]} kan libur ya, jadi piket dilewati. Jadwal lanjut pada hari kuliah berikutnya.` },
      { quoted: message },
    );
  }

  const acuanValid = parseTanggal(jadwal.tanggalAcuan);
  const petugas = petugasPiketPadaTanggal(tanggalHariIni);
  if (!acuanValid) {
    return sock.sendMessage(
      remoteJid,
      { text: '⚠️ Tanggal acuan piket di `config.js` tidak valid. Gunakan format `YYYY-MM-DD`.' },
      { quoted: message },
    );
  }
  if (!petugas) {
    return sock.sendMessage(
      remoteJid,
      {
        text:
          '⚙️ Konfigurasi piket belum lengkap. Isi nama dan nomor WhatsApp semua anggota di bagian `JADWAL_PIKET` pada `config.js`.\n\n' +
          'Nomor boleh ditulis seperti `08xxxxxxxxxx` atau `628xxxxxxxxxx`. Pastikan nomor absen berurutan mulai dari 1.',
      },
      { quoted: message },
    );
  }

  const nomor = nomorInternasional(petugas.nomor);
  const metadata = await getGroupMetadata(sock, remoteJid);
  const jid = jidAnggotaByNomor(metadata, nomor);

  if (!jid) {
    return sock.sendMessage(
      remoteJid,
      { text: `⚠️ Nomor WhatsApp ${nomor} untuk ${petugas.nama} tidak ditemukan sebagai anggota grup ini. Periksa nomor di konfigurasi piket.` },
      { quoted: message },
    );
  }

  const text =
    `📋 *Petugas piket hari ini*\n` +
    `📅 ${formatTanggal(tanggalHariIni)}\n` +
    `🔢 Absen ke-${petugas.absen}: *${petugas.nama}* (@${nomor})`;

  return sock.sendMessage(
    remoteJid,
    { text, contextInfo: { mentionedJid: [jid] } },
    { quoted: message },
  );
}

export default {
  handle,
  Commands: ['piket'],
  OnlyPremium: false,
  OnlyOwner: false,
};

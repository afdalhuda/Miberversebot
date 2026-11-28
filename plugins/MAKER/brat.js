import { fileURLToPath } from 'url';
import config from '../../config.js';
import { sendImageAsSticker } from '../../lib/exif.js';
import { reply } from '../../lib/utils.js';

const UKURAN = 512;
const LEBAR_TEKS = 432;
const MAKS_KARAKTER = 220;
const FONTCONFIG_FILE = fileURLToPath(new URL('./brat-fontconfig.xml', import.meta.url));

function bungkusKata(ctx, text, maxWidth) {
  const lines = [];
  let line = '';

  for (const word of text.split(/\s+/)) {
    const candidate = line ? `${line} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      line = candidate;
      continue;
    }

    if (line) lines.push(line);

    // Pecah kata yang lebih lebar daripada area teks.
    let part = '';
    for (const char of word) {
      if (part && ctx.measureText(part + char).width > maxWidth) {
        lines.push(part);
        part = char;
      } else {
        part += char;
      }
    }
    line = part;
  }

  if (line) lines.push(line);
  return lines;
}

async function buatGambarBrat(text) {
  // Server ini punya berkas Fontconfig sistem yang rusak. Gunakan konfigurasi
  // lokal minimal agar Canvas tidak membaca conf.d yang menghasilkan spam log.
  if (!process.env.FONTCONFIG_FILE) process.env.FONTCONFIG_FILE = FONTCONFIG_FILE;
  const { createCanvas } = await import('canvas');

  const canvas = createCanvas(UKURAN, UKURAN);
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, UKURAN, UKURAN);
  ctx.fillStyle = '#111111';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  let lines = [];
  let fontSize = 88;
  for (; fontSize >= 24; fontSize -= 2) {
    ctx.font = `${fontSize}px Arial`;
    lines = bungkusKata(ctx, text.toLowerCase(), LEBAR_TEKS);
    if (lines.length <= 6 && lines.length * fontSize * 1.12 <= 420) break;
  }

  if (fontSize < 24 || lines.length > 6) {
    throw new Error('Teks terlalu panjang untuk dibuat stiker.');
  }

  const lineHeight = fontSize * 1.12;
  const startY = (UKURAN - lines.length * lineHeight) / 2 + lineHeight / 2;
  lines.forEach((line, index) => {
    ctx.fillText(line, UKURAN / 2, startY + index * lineHeight);
  });

  return canvas.toBuffer('image/png');
}

async function handle(sock, messageInfo) {
  const { m, remoteJid, message, content } = messageInfo;
  const text = String(content || '').trim();

  if (!text) {
    return reply(m, 'Contoh: *.brat kelas hari ini libur*');
  }
  if (text.length > MAKS_KARAKTER) {
    return reply(m, `Teks maksimal ${MAKS_KARAKTER} karakter.`);
  }

  try {
    const gambar = await buatGambarBrat(text);
    await sendImageAsSticker(
      sock,
      remoteJid,
      gambar,
      { packname: config.sticker_packname, author: config.sticker_author },
      message,
    );
  } catch (error) {
    console.error('[BRAT] Gagal membuat stiker:', error?.message || error);
    await reply(m, `Gagal membuat stiker: ${error?.message || 'kesalahan tidak diketahui'}`);
  }
}

export default {
  handle,
  Commands: ['brat'],
  OnlyPremium: false,
  OnlyOwner: false,
};

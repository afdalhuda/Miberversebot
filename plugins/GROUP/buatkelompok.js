import { randomInt } from 'crypto';
import { getGroupMetadata } from '../../lib/cache.js';
import { reply } from '../../lib/utils.js';
import {
  daftarAnggotaPiket,
  jidAnggotaByNomor,
  nomorInternasional,
} from '../../lib/piket.js';

function acak(daftar) {
  const hasil = [...daftar];
  for (let i = hasil.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [hasil[i], hasil[j]] = [hasil[j], hasil[i]];
  }
  return hasil;
}

function jumlahKelompok(content, command) {
  let teks = String(content || '').trim();
  if (command === 'buat') teks = teks.replace(/^kelompok\s+/i, '');
  return /^\d+$/.test(teks) ? Number(teks) : null;
}

async function handle(sock, messageInfo) {
  const { m, remoteJid, message, isGroup, content, command } = messageInfo;
  if (!isGroup) return reply(m, 'Perintah *.buatkelompok* hanya bisa dipakai di grup kelas.');

  const anggota = daftarAnggotaPiket();
  if (!anggota.length) {
    return reply(m, '⚙️ Isi dulu nama dan nomor anggota di bagian `JADWAL_PIKET` pada `config.js`.');
  }

  const banyak = jumlahKelompok(content, command);
  if (!banyak || banyak < 2 || banyak > anggota.length) {
    return reply(
      m,
      `Format: *.buatkelompok jumlah* atau *.buat kelompok jumlah*\n` +
        `Jumlah kelompok minimal 2 dan maksimal ${anggota.length} (jumlah anggota terdaftar).`,
    );
  }

  const sisa = anggota.length % banyak;
  const ukuranDasar = Math.floor(anggota.length / banyak);
  const indeksKelompokBesar = new Set(
    acak(Array.from({ length: banyak }, (_, index) => index)).slice(0, sisa),
  );
  const anggotaAcak = acak(anggota);
  const kelompok = [];
  let posisi = 0;

  for (let index = 0; index < banyak; index++) {
    const ukuran = ukuranDasar + (indeksKelompokBesar.has(index) ? 1 : 0);
    kelompok.push(anggotaAcak.slice(posisi, posisi + ukuran));
    posisi += ukuran;
  }

  const metadata = await getGroupMetadata(sock, remoteJid);
  const semuaMention = new Set();
  const bagian = kelompok.map((orang, index) => {
    const daftarNama = orang.map((anggotaGrup) => {
      const nomor = nomorInternasional(anggotaGrup.nomor);
      const jid = jidAnggotaByNomor(metadata, nomor);
      if (jid) semuaMention.add(jid);
      return `• ${anggotaGrup.nama} (@${nomor})`;
    });
    return `*Kelompok ${index + 1} (${orang.length} orang)*\n${daftarNama.join('\n')}`;
  });

  const text =
    `🎲 *Pembagian ${anggota.length} orang ke ${banyak} kelompok*\n` +
    `Selisih jumlah anggota tiap kelompok maksimal satu orang.\n\n` +
    bagian.join('\n\n');

  return sock.sendMessage(
    remoteJid,
    {
      text,
      ...(semuaMention.size ? { contextInfo: { mentionedJid: [...semuaMention] } } : {}),
    },
    { quoted: message },
  );
}

export default {
  handle,
  Commands: ['buatkelompok', 'buat'],
  MenuCommands: ['buatkelompok'],
  OnlyPremium: false,
  OnlyOwner: false,
};

import { randomInt } from 'crypto';
import { getGroupMetadata } from '../../lib/cache.js';
import { reply } from '../../lib/utils.js';
import { daftarAnggotaPiket, jidAnggotaByNomor, nomorInternasional } from '../../lib/piket.js';

async function handle(sock, messageInfo) {
  const { m, remoteJid, message, isGroup } = messageInfo;
  if (!isGroup) return reply(m, 'Perintah *.spinwheel* hanya bisa dipakai di grup kelas.');

  const anggota = daftarAnggotaPiket();
  if (!anggota.length) {
    return reply(m, '⚙️ Isi dulu nama dan nomor anggota di bagian `JADWAL_PIKET` pada `config.js`.');
  }

  const terpilih = anggota[randomInt(anggota.length)];
  const nomor = nomorInternasional(terpilih.nomor);
  const metadata = await getGroupMetadata(sock, remoteJid);
  const jid = jidAnggotaByNomor(metadata, nomor);
  const text =
    `🎡 *Hasil Spin Wheel*\n` +
    `Terpilih: *${terpilih.nama}* (@${nomor})`;

  return sock.sendMessage(
    remoteJid,
    { text, ...(jid ? { contextInfo: { mentionedJid: [jid] } } : {}) },
    { quoted: message },
  );
}

export default {
  handle,
  Commands: ['spinwheel'],
  OnlyPremium: false,
  OnlyOwner: false,
};

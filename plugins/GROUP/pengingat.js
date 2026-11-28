import { checkIfAdmin, reply } from '../../lib/utils.js';
import { isOwner } from '../../lib/users.js';
import { findGroup, updateGroup } from '../../lib/group.js';
import { updateSocket } from '../../lib/scheduled.js';

async function handle(sock, messageInfo) {
  const { m, remoteJid, sender, senderLid, content, isGroup } = messageInfo;
  if (!isGroup) return reply(m, 'Perintah *.pengingat* hanya bisa dipakai di grup kelas.');

  const owner = isOwner(senderLid) || isOwner(sender);
  const admin = await checkIfAdmin(sock, remoteJid, senderLid || sender);
  if (!owner && !admin) return reply(m, 'Perintah ini hanya bisa dipakai admin grup atau owner bot.');

  const pilihan = String(content || '').trim().toLowerCase();
  if (!['', 'on', 'off', 'status'].includes(pilihan)) {
    return reply(m, 'Format: *.pengingat on*, *.pengingat off*, atau *.pengingat status*.');
  }

  const data = await findGroup(remoteJid);
  const aktifSekarang = data?.fitur?.pengingatPiket === true;
  if (!pilihan || pilihan === 'status') {
    return reply(
      m,
      `⏰ Pengingat piket otomatis saat ini *${aktifSekarang ? 'aktif' : 'nonaktif'}*.\n` +
        `Jalankan *.pengingat on* untuk mengaktifkan atau *.pengingat off* untuk mematikan.`,
    );
  }

  const aktif = pilihan === 'on';
  if (aktif === aktifSekarang) {
    return reply(m, `⏰ Pengingat piket sudah *${aktif ? 'aktif' : 'nonaktif'}* di grup ini.`);
  }

  const berhasil = await updateGroup(remoteJid, { fitur: { pengingatPiket: aktif } });
  if (!berhasil) return reply(m, 'Gagal menyimpan pengaturan pengingat piket. Coba lagi.');

  await updateSocket(sock);
  return reply(
    m,
    aktif
      ? '✅ Pengingat piket aktif. Bot akan mengirim pengingat pukul 21.00 WIB untuk jadwal hari sekolah berikutnya.'
      : '✅ Pengingat piket otomatis sudah dimatikan di grup ini.',
  );
}

export default {
  handle,
  Commands: ['pengingat'],
  OnlyPremium: false,
  OnlyOwner: false,
};

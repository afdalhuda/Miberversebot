import { checkIfAdmin, reply } from '../../lib/utils.js';
import { isOwner } from '../../lib/users.js';
import { findGroup, updateGroup } from '../../lib/group.js';
import { isAccGroup } from '../../lib/accGroups.js';
import { updateSocket } from '../../lib/scheduled.js';

function parseJam(input) {
  const cocok = /^(\d{1,2}):(\d{2})$/.exec(input);
  if (!cocok) return null;
  const jam = Number(cocok[1]);
  const menit = Number(cocok[2]);
  if (jam > 23 || menit > 59) return null;
  return `${String(jam).padStart(2, '0')}:${String(menit).padStart(2, '0')}`;
}

function infoAkses(remoteJid) {
  return isAccGroup(remoteJid)
    ? ''
    : '\n⚠️ Bot belum diaktifkan untuk grup ini. Minta owner bot menjalankan *.acc* di grup agar pesan otomatis bisa dikirim.';
}

async function handle(sock, messageInfo) {
  const { m, remoteJid, sender, senderLid, content, isGroup } = messageInfo;
  if (!isGroup) return reply(m, 'Perintah *.pengingat* hanya bisa dipakai di grup kelas.');

  const owner = isOwner(senderLid) || isOwner(sender);
  const admin = await checkIfAdmin(sock, remoteJid, senderLid || sender);
  if (!owner && !admin) return reply(m, 'Perintah ini hanya bisa dipakai admin grup atau owner bot.');

  const pilihan = String(content || '').trim().toLowerCase();
  const data = await findGroup(remoteJid);
  const fitur = data?.fitur || {};
  const jamMalam = fitur.pengingatPiketJamMalam || '21:00';
  const jamPagi = fitur.pengingatPiketJamPagi || '07:30';
  const aktifSekarang = fitur.pengingatPiket === true;
  const akses = infoAkses(remoteJid);

  if (!pilihan || pilihan === 'status') {
    return reply(
      m,
      `⏰ Pengingat piket otomatis saat ini *${aktifSekarang ? 'aktif' : 'nonaktif'}*.\n` +
        `🌙 Pengingat hari berikutnya: *${jamMalam}* WIB\n` +
        `🌅 Pengingat hari ini: *${jamPagi}* WIB\n` +
        `Atur dengan *.pengingat 21:00 7:30*.\n` +
        `Gunakan *.pengingat on* untuk aktifkan atau *.pengingat off* untuk matikan.` + akses,
    );
  }

  if (pilihan === 'on' || pilihan === 'off') {
    const aktif = pilihan === 'on';
    if (aktif === aktifSekarang) {
      return reply(
        m,
        `⏰ Pengingat piket sudah *${aktif ? 'aktif' : 'nonaktif'}* di grup ini.\n` +
          `🌙 ${jamMalam} WIB untuk hari berikutnya · 🌅 ${jamPagi} WIB untuk hari ini.` +
          (aktif ? akses : ''),
      );
    }

    const berhasil = await updateGroup(remoteJid, { fitur: { pengingatPiket: aktif } });
    if (!berhasil) return reply(m, 'Gagal menyimpan pengaturan pengingat piket. Coba lagi.');

    await updateSocket(sock);
    return reply(
      m,
      aktif
        ? `✅ Pengingat piket aktif. Bot akan mengingatkan pukul *${jamMalam}* untuk piket hari berikutnya dan *${jamPagi}* untuk piket hari ini.${akses}`
        : '✅ Pengingat piket otomatis sudah dimatikan di grup ini.',
    );
  }

  const waktu = pilihan.split(/\s+/);
  if (waktu.length !== 2) {
    return reply(
      m,
      'Format: *.pengingat on*, *.pengingat off*, *.pengingat status*, atau *.pengingat HH:mm HH:mm*\n' +
        'Contoh: *.pengingat 21:00 7:30* (malam sebelumnya dan pagi hari piket).',
    );
  }
  const malam = parseJam(waktu[0]);
  const pagi = parseJam(waktu[1]);
  if (!malam || !pagi) {
    return reply(m, 'Format jam tidak valid. Gunakan format 24 jam seperti *.pengingat 21:00 7:30* (jam 00:00 sampai 23:59).');
  }
  if (malam === pagi) {
    return reply(m, 'Jam malam dan pagi harus berbeda agar pengingat tidak terkirim dua kali pada waktu yang sama.');
  }

  const berhasil = await updateGroup(remoteJid, {
    fitur: {
      pengingatPiket: true,
      pengingatPiketJamMalam: malam,
      pengingatPiketJamPagi: pagi,
    },
  });
  if (!berhasil) return reply(m, 'Gagal menyimpan jam pengingat piket. Coba lagi.');

  await updateSocket(sock);
  return reply(
    m,
    `✅ Pengingat piket aktif.\n🌙 *${malam}* WIB untuk piket hari berikutnya\n🌅 *${pagi}* WIB untuk piket hari ini` + akses,
  );
}

export default {
  handle,
  Commands: ['pengingat'],
  OnlyPremium: false,
  OnlyOwner: false,
};

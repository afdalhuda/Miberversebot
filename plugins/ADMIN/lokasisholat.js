import { checkIfAdmin, reply } from '../../lib/utils.js';
import { findGroup, updateGroup } from '../../lib/group.js';
import { updateSocket } from '../../lib/scheduled.js';

const ZONA_ALIAS = {
  wib: 'Asia/Jakarta',
  wita: 'Asia/Makassar',
  wit: 'Asia/Jayapura',
};

function zonaWaktuValid(zona) {
  try {
    new Intl.DateTimeFormat('id-ID', { timeZone: zona }).format();
    return true;
  } catch {
    return false;
  }
}

async function handle(sock, messageInfo) {
  const { m, remoteJid, sender, senderLid, content, isGroup } = messageInfo;
  if (!isGroup) return reply(m, 'Perintah *.lokasisholat* hanya bisa dipakai di grup.');

  const admin = await checkIfAdmin(sock, remoteJid, senderLid || sender);
  if (!admin) return reply(m, 'Perintah ini hanya bisa dipakai admin grup.');

  const data = await findGroup(remoteJid);
  const fitur = data?.fitur || {};
  const kotaSaatIni = fitur.waktusholatKota || 'jakarta';
  const zonaSaatIni = fitur.waktusholatZona || 'Asia/Jakarta';
  const input = String(content || '').trim();

  if (!input || input.toLowerCase() === 'status') {
    return reply(
      m,
      `🕌 Lokasi pengingat salat grup ini: *${kotaSaatIni}* (${zonaSaatIni}).\n` +
        `Atur dengan *.lokasisholat [kota] [WIB/WITA/WIT]*.\n` +
        `Contoh: *.lokasisholat Madiun WIB* atau *.lokasisholat Makassar WITA*.`,
    );
  }

  const bagian = input.split(/\s+/);
  const calonZona = bagian.at(-1);
  const kunciZona = calonZona.toLowerCase();
  const zonaDariAlias = ZONA_ALIAS[kunciZona];
  const zonaDariIana = zonaWaktuValid(calonZona) ? calonZona : null;
  const zonaBaru = zonaDariAlias || zonaDariIana || zonaSaatIni;
  const kota = zonaDariAlias || zonaDariIana ? bagian.slice(0, -1).join(' ') : input;

  if (!kota) {
    return reply(
      m,
      'Nama kota belum diisi. Contoh: *.lokasisholat Madiun WIB* atau *.lokasisholat Makassar WITA*.',
    );
  }

  const berhasil = await updateGroup(remoteJid, {
    fitur: { waktusholatKota: kota, waktusholatZona: zonaBaru },
  });
  if (!berhasil) return reply(m, 'Gagal menyimpan lokasi salat. Coba lagi.');

  await updateSocket(sock);
  return reply(
    m,
    `✅ Lokasi pengingat salat diatur ke *${kota}* (${zonaBaru}).\n` +
      `Jadwal otomatis grup ini akan memakai waktu lokal tersebut. Nama kota harus dikenali oleh *.jadwalsholat ${kota}*.`,
  );
}

export default {
  handle,
  Commands: ['lokasisholat'],
  OnlyPremium: false,
  OnlyOwner: false,
};

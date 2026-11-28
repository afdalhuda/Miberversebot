import config from '../config.js';

const TIME_ZONE = 'Asia/Jakarta';

function tanggalJakarta(date = new Date()) {
  const bagian = new Intl.DateTimeFormat('en-CA', {
    timeZone: TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const nilai = Object.fromEntries(bagian.map(({ type, value }) => [type, value]));
  return `${nilai.year}-${nilai.month}-${nilai.day}`;
}

function parseTanggal(iso) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(iso || ''))) return null;
  const [tahun, bulan, hari] = iso.split('-').map(Number);
  const date = new Date(Date.UTC(tahun, bulan - 1, hari));
  if (
    date.getUTCFullYear() !== tahun ||
    date.getUTCMonth() !== bulan - 1 ||
    date.getUTCDate() !== hari
  ) return null;
  return date;
}

function formatTanggal(iso) {
  const date = parseTanggal(iso);
  if (!date) return iso;
  return new Intl.DateTimeFormat('id-ID', {
    timeZone: TIME_ZONE,
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(date);
}

function nomorInternasional(input) {
  let nomor = String(input || '').replace(/\D/g, '');
  if (nomor.startsWith('0')) nomor = `62${nomor.slice(1)}`;
  else if (nomor.startsWith('8')) nomor = `62${nomor}`;
  return /^\d{8,15}$/.test(nomor) ? nomor : null;
}

function daftarAnggotaPiket() {
  const jadwal = config.jadwal_piket || {};
  const anggota = Array.isArray(jadwal.anggota)
    ? [...jadwal.anggota].sort((a, b) => Number(a.absen) - Number(b.absen))
    : [];

  const valid =
    Number.isInteger(Number(jadwal.absenAcuan)) &&
    anggota.length > 0 &&
    anggota.every((orang, index) =>
      Number(orang.absen) === index + 1 &&
      String(orang.nama || '').trim() &&
      nomorInternasional(orang.nomor),
    );

  return valid ? anggota : [];
}

function hitungSelisihHariSekolah(tanggalAcuan, tanggalTujuan) {
  const acuan = parseTanggal(tanggalAcuan);
  const tujuan = parseTanggal(tanggalTujuan);
  if (!acuan || !tujuan) return null;

  const langkah = tujuan >= acuan ? 1 : -1;
  let selisih = 0;
  const cursor = new Date(acuan);
  while (cursor.getTime() !== tujuan.getTime()) {
    cursor.setUTCDate(cursor.getUTCDate() + langkah);
    const hari = cursor.getUTCDay();
    if (hari !== 0 && hari !== 6) selisih += langkah;
  }
  return selisih;
}

function petugasPiketPadaTanggal(iso) {
  const jadwal = config.jadwal_piket || {};
  const anggota = daftarAnggotaPiket();
  const tanggalAcuan = parseTanggal(jadwal.tanggalAcuan);
  const nomorAcuan = Number(jadwal.absenAcuan);
  if (!anggota.length || !tanggalAcuan || !parseTanggal(iso)) return null;
  if (nomorAcuan < 1 || nomorAcuan > anggota.length) return null;

  const selisih = hitungSelisihHariSekolah(jadwal.tanggalAcuan, iso);
  if (selisih === null) return null;
  const indeks = ((nomorAcuan - 1 + selisih) % anggota.length + anggota.length) % anggota.length;
  return anggota[indeks];
}

function jidAnggotaByNomor(metadata, nomorInput) {
  const nomor = nomorInternasional(nomorInput);
  if (!nomor) return null;
  const peserta = metadata?.participants?.find((orang) =>
    [orang.phoneNumber, orang.id, orang.lid].some(
      (jid) =>
        typeof jid === 'string' &&
        jid.split('@')[0].split(':')[0].replace(/\D/g, '') === nomor,
    ),
  );
  return [peserta?.phoneNumber, peserta?.id, peserta?.lid].find(
    (nilai) => typeof nilai === 'string' && nilai.includes('@'),
  ) || null;
}

export {
  daftarAnggotaPiket,
  formatTanggal,
  jidAnggotaByNomor,
  nomorInternasional,
  parseTanggal,
  petugasPiketPadaTanggal,
  tanggalJakarta,
};

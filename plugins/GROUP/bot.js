import fs from 'node:fs/promises';
import path from 'node:path';
import config from '../../config.js';

/* ========================================================================== */
/*  Utilitas umum                                                             */
/* ========================================================================== */

function salamJakarta() {
  const jam = Number(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Jakarta',
      hour: 'numeric',
      hourCycle: 'h23',
    }).format(new Date()),
  );

  if (jam >= 4 && jam < 11) return 'pagi';
  if (jam >= 11 && jam < 15) return 'siang';
  if (jam >= 15 && jam < 18) return 'sore';
  return 'malam';
}

function imageMessageDariUpload(upload) {
  return {
    url: upload.url,
    directPath: upload.directPath,
    mediaKey: upload.mediaKey,
    fileSha256: upload.fileSha256,
    fileEncSha256: upload.fileEncSha256,
    fileLength: upload.fileLength,
    mediaKeyTimestamp: upload.mediaKeyTimestamp,
    mimetype: upload.mimetype || 'image/png',
  };
}

function potong(teks, batas) {
  const karakter = Array.from(String(teks || '').replace(/\s+/g, ' ').trim());
  return karakter.length > batas ? `${karakter.slice(0, batas - 1).join('')}…` : karakter.join('');
}

const kapital = (teks) => teks.charAt(0).toUpperCase() + teks.slice(1);
const hitungHuruf = (teks) => (teks.match(/[\p{L}\p{N}]/gu) || []).length;
const escapeRegex = (teks) => teks.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Buang duplikat (tanpa peduli huruf besar/kecil) dan item yang sudah tercakup item lain. */
function unik(daftar, batas = Infinity) {
  const peta = new Map();
  for (const item of daftar) {
    const kunci = String(item || '').toLowerCase();
    if (kunci && !peta.has(kunci)) peta.set(kunci, item);
  }
  const entri = [...peta];
  return entri
    .filter(([kunci]) => !entri.some(([lain]) => lain !== kunci && lain.includes(kunci)))
    .map(([, item]) => item)
    .slice(0, batas);
}

/* ========================================================================== */
/*  Pola pendeteksi (tanggal, jam, biaya, link)                               */
/* ========================================================================== */

const BULAN = String.raw`(?:jan(?:uari)?|feb(?:ruari)?|mar(?:et)?|apr(?:il)?|mei|jun(?:i)?|jul(?:i)?|agu(?:stus)?|agt|sep(?:t(?:ember)?)?|okt(?:ober)?|nov(?:ember)?|des(?:ember)?)`;
const HARI = String.raw`(?:senin|selasa|rabu|kamis|jum['’]?at|sabtu)`; // "minggu" sengaja dipisah: ambigu (hari / pekan)
const SAMPAI = String.raw`(?:-|–|s/d|sd|sampai|hingga)`;
const ZONA = String.raw`(?:wib|wita|wit)`;
const JAM_ANGKA = String.raw`\d{1,2}(?:[.:]\d{2})?`;

const POLA_TANGGAL = new RegExp(
  String.raw`\b(?:${[
    String.raw`${HARI}\s*${SAMPAI}\s*(?:${HARI}|minggu(?!\s+(?:depan|ini|lalu)))`,
    String.raw`(?:(?:hari\s+)?${HARI}|hari\s+minggu)\s*,?\s*(?:tanggal\s+|tgl\.?\s*)?\d{1,2}\s+${BULAN}(?:\s+\d{4})?`,
    String.raw`(?:tanggal|tgl\.?)\s*\d{1,2}(?:\s+${BULAN}(?:\s+\d{4})?)?`,
    String.raw`\d{1,2}\s+${BULAN}(?:\s+\d{4})?`,
    String.raw`${BULAN}\s+\d{1,2}(?:,?\s+\d{4})?`,
    String.raw`\d{4}-\d{1,2}-\d{1,2}`,
    String.raw`\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}`,
    String.raw`\d{1,2}/\d{1,2}`,
    String.raw`(?:hari\s+)?${HARI}(?:\s+(?:ini|depan))?`,
    String.raw`hari\s+minggu(?:\s+(?:ini|depan))?`,
    String.raw`hari\s+ini`,
    String.raw`besok(?:\s+(?:pagi|siang|sore|malam))?`,
    'lusa',
    String.raw`(?:minggu|pekan)\s+(?:ini|depan)`,
    String.raw`bulan\s+(?:ini|depan)`,
    String.raw`akhir\s+pekan(?:\s+ini)?`,
    String.raw`nanti\s+(?:pagi|siang|sore|malam)`,
    String.raw`(?:pagi|siang|sore|malam)\s+ini`,
  ].join('|')})(?!\w)`,
  'gi',
);

const POLA_JAM = new RegExp(
  String.raw`\b(?:${[
    String.raw`(?:jam|pukul|pkl\.?)\s*${JAM_ANGKA}(?:\s*${SAMPAI}\s*(?:selesai|${JAM_ANGKA}))?(?:\s*${ZONA})?(?:\s+(?:pagi|siang|sore|malam))?`,
    String.raw`\d{1,2}[.:]\d{2}\s*${SAMPAI}\s*\d{1,2}[.:]\d{2}(?:\s*${ZONA})?`,
    String.raw`\d{1,2}[.:]\d{2}\s*${ZONA}`,
    String.raw`\d{1,2}:\d{2}`,
  ].join('|')})(?!\d)`,
  'gi',
);

const POLA_BIAYA =
  /\bRp\.?\s?\d[\d.,]*(?:\s?(?:rb|ribu|jt|juta|k)\b)?|\b\d{1,3}(?:[.,]\d+)?\s?(?:rb|ribu|jt|juta|k)\b/gi;

const POLA_LINK =
  /(?:https?:\/\/|www\.|(?:bit\.ly|forms\.gle|docs\.google\.com|drive\.google\.com|meet\.google\.com|zoom\.us|s\.id|tinyurl\.com|wa\.me|chat\.whatsapp\.com|youtu\.be|linktr\.ee)\/)[^\s<>"']+/gi;

const KATA_TENGGAT =
  /\b(?:deadline|tenggat|batas(?:\s+(?:waktu|akhir|pengumpulan))?|paling\s+lambat|selambat-?lambatnya|sebelum|dikumpul(?:kan)?|pengumpulan|dikirim|submit|upload|diupload)\b/i;

function tanggalMasukAkal(nilai) {
  let m = nilai.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (m) return +m[2] >= 1 && +m[2] <= 12 && +m[3] >= 1 && +m[3] <= 31;
  m = nilai.match(/^(\d{1,2})[/.-](\d{1,2})(?:[/.-]\d{2,4})?$/);
  if (m) return +m[1] >= 1 && +m[1] <= 31 && +m[2] >= 1 && +m[2] <= 12;
  const hari = nilai.match(/\d{1,2}/);
  return !hari || (+hari[0] >= 1 && +hari[0] <= 31);
}

function temukanTanggal(teks) {
  const hasil = [];
  for (const cocok of String(teks || '').matchAll(POLA_TANGGAL)) {
    const nilai = cocok[0].replace(/\s+/g, ' ').replace(/\s+,/g, ',').trim();
    if (!tanggalMasukAkal(nilai)) continue; // buang "soal 1-5", "45/99", dst.
    hasil.push({ nilai: kapital(nilai), awal: cocok.index, akhir: cocok.index + cocok[0].length });
  }
  return hasil;
}

const cariTanggal = (teks) => temukanTanggal(teks).map((t) => t.nilai);

/** Pisahkan tanggal biasa dan tenggat (tanggal yang didahului kata seperti "paling lambat", "dikumpulkan"). */
function klasifikasiTanggal(kalimatList) {
  const tenggat = [];
  const tanggal = [];
  for (const kalimat of kalimatList) {
    for (const { nilai, awal, akhir } of temukanTanggal(kalimat)) {
      const sebelum = kalimat.slice(Math.max(0, awal - 45), awal).split(';').pop();
      const sesudah = kalimat.slice(akhir, akhir + 20);
      const adalahTenggat =
        KATA_TENGGAT.test(sebelum) || /^[\s:,(-]{0,3}(?:adalah\s+)?(?:deadline|tenggat|terakhir)\b/i.test(sesudah);
      (adalahTenggat ? tenggat : tanggal).push(nilai);
    }
  }
  return { tenggat, tanggal };
}

function cariJam(teks) {
  const hasil = [];
  for (const [jam] of String(teks || '').matchAll(POLA_JAM)) {
    const angka = [...jam.matchAll(/(\d{1,2})(?:[.:](\d{2}))?/g)];
    const wajar = angka.every(([, j, m]) => Number(j) <= 24 && (m === undefined || Number(m) <= 59));
    if (!wajar) continue;
    hasil.push(
      jam
        .replace(/\s+/g, ' ')
        .replace(/\b(?:wib|wita|wit)\b/gi, (zona) => zona.toUpperCase())
        .trim(),
    );
  }
  return hasil;
}

function cariBiaya(teks) {
  return Array.from(String(teks || '').matchAll(POLA_BIAYA), ([biaya]) =>
    biaya.replace(/[.,\s]+$/, '').replace(/\s+/g, ' ').trim(),
  );
}

function cariLink(teks) {
  return unik(
    Array.from(String(teks || '').matchAll(POLA_LINK), ([tautan]) => tautan.replace(/[.,;:!?)\]]+$/, '')),
    5,
  );
}

/* ----- Tempat ----- */

const TEMPAT_BEBAS = /^(?:aula|perpustakaan|kantin|mushola|musholla|masjid|auditorium|gor|lapangan)$/i;
const POLA_TEMPAT =
  /\b(ruang(?:an)?|lab(?:oratorium)?|aula|gedung|lapangan|perpustakaan|kantin|mushola|musholla|masjid|auditorium|gor|studio)\b([^\n,;!?()]*)/gi;
const KATA_STOP_TEMPAT =
  /^(?:jam|pukul|pada|untuk|ya+h?|yah|dan|atau|yang|dengan|jangan|harap|nanti|besok|hari|tanggal|tgl|mulai|sampai|pagi|siang|sore|malam|karena|supaya|agar|sebelum|setelah|lalu|bawa|ke|dari|oleh|saat|kalau|jika|itu|ini|nya|saja|aja|dulu|sih|kok|deh|lah|kan|tapi|lagi|sekarang|kita|kami|kalian|semua|ada|akan|sudah|belum|tidak|bukan|di|dalam|pas|waktu|kelas)$/i;
const POLA_ONLINE =
  /\b(zoom|google\s*meet|gmeet|g-meet|ms\s*teams|microsoft\s*teams|google\s*classroom|gclass|discord)\b/gi;

function cariTempat(teks) {
  const t = String(teks || '');
  const hasil = [];

  for (const cocok of t.matchAll(POLA_TEMPAT)) {
    const ikut = [];
    for (const kata of cocok[2].trim().split(/\s+/).filter(Boolean)) {
      const murni = kata.replace(/[.:]+$/, '');
      const diterima =
        /^\d/.test(murni) ||
        /^[A-Z]/.test(murni) ||
        (!ikut.length && /^[a-z]+$/.test(murni) && !KATA_STOP_TEMPAT.test(murni));
      if (!murni || !diterima || ikut.length >= 2) break;
      ikut.push(murni);
      if (/[.:]$/.test(kata)) break; // akhir kalimat
    }
    if (!ikut.length && !TEMPAT_BEBAS.test(cocok[1])) continue; // "ruang" saja tidak informatif
    hasil.push(kapital([cocok[1], ...ikut].join(' ')));
  }

  const platform = unik(
    Array.from(t.matchAll(POLA_ONLINE), ([nama]) => kapital(nama.toLowerCase().replace(/\s+/g, ' '))),
  );
  if (platform.length) hasil.push(`Online (${platform.join(', ')})`);
  else if (/\b(?:online|daring)\b/i.test(t)) hasil.push('Online');

  return hasil;
}

/* ----- Bawaan / yang perlu disiapkan ----- */

const POLA_BAWA =
  /\b(?:bawa|membawa|bawalah|siapkan|menyiapkan|persiapkan|mempersiapkan)\s+(?!ya\b)([^.;!?\n]+?)(?=\s*(?:[.;!?\n]|$)|\s+(?:ya+h?|yah|untuk|karena|supaya|agar|biar|pada|saat|ketika|nanti|besok|hari|jam|pukul|sebelum|sesuai|di|(?:dan\s+)?jangan\s+lupa|dan\s+(?:bawa|siapkan)|bawa|membawa|siapkan)\b)/gi;
const NEGASI = /\b(?:tidak|tak|gak|ga|nggak|enggak|tanpa|jangan(?!\s+lupa))(?:\s+(?:perlu|usah|boleh|harus|wajib))?\s*$/i;

function cariBawaan(teks) {
  const t = String(teks || '');
  const hasil = [];
  for (const cocok of t.matchAll(POLA_BAWA)) {
    // "tidak perlu bawa laptop" bukan perintah membawa laptop
    if (NEGASI.test(t.slice(Math.max(0, cocok.index - 30), cocok.index))) continue;
    const item = cocok[1]
      .replace(/[,\s]+$/, '')
      .replace(/\s+(?:dan|serta|atau|&)$/i, '')
      .trim();
    if (item.length >= 2) hasil.push(potong(item, 70));
  }
  return hasil;
}

/* ========================================================================== */
/*  Kategori pesan                                                            */
/* ========================================================================== */

const KATEGORI = [
  ['Ujian / Kuis', /\b(?:ujian|uts|uas|kuis|quiz|ulangan|try\s?out|remedial|ujikom)\b/gi, 1],
  ['Tugas', /\b(?:tugas|pr|laporan|makalah|proposal|esai|essay|paper|dikumpul(?:kan)?|pengumpulan|deadline|tenggat|submit|upload)\b/gi, 1],
  ['Presentasi', /\b(?:presentasi|persentasi|presentasikan|ppt|slide|sidang)\b/gi, 1],
  ['Piket', /\b(?:piket|kebersihan|bersih-bersih|menyapu|sapu)\b/gi, 1],
  ['Acara / Pertemuan', /\b(?:rapat|meeting|pertemuan|acara|kegiatan|gathering|kunjungan|study\s?tour|lomba|perayaan|buka\s+bersama|bukber|seminar|workshop|praktikum)\b/gi, 1],
  ['Iuran / Pembayaran', /\b(?:iuran|kas|bayar|pembayaran|patungan|transfer|rekening|sumbangan|dana)\b/gi, 1],
  ['Perubahan Jadwal', /\b(?:libur|diganti|digantikan|dipindah(?:kan)?|dimajukan|diundur|ditiadakan|dibatalkan|batal|reschedule|jam\s+kosong|kelas\s+kosong|tidak\s+ada\s+kelas)\b/gi, 1],
  ['Kelompok', /\b(?:kelompok|tim|anggota)\b/gi, 0.5],
];

function tentukanKategori(teks) {
  const skor = KATEGORI.map(([label, pola, bobot]) => ({
    label,
    nilai: (teks.match(pola) || []).length * bobot,
  }))
    .filter((k) => k.nilai > 0)
    .sort((a, b) => b.nilai - a.nilai);

  if (!skor.length) return ['Pengumuman'];
  const [utama, kedua] = skor;
  return kedua && kedua.nilai >= 2 && kedua.nilai >= utama.nilai * 0.6 ? [utama.label, kedua.label] : [utama.label];
}

/* ========================================================================== */
/*  Pembersihan & pemecahan teks                                              */
/* ========================================================================== */

const BATAS_TEKS = 5000;
const TITIK_SEMENTARA = '\uE000';
// Singkatan yang titiknya tidak boleh dianggap akhir kalimat ("Jl. Merdeka", "Lt. 3", "Dr. Budi")
const SINGKATAN = /\b(?:jl|jln|dr|drs|dra|ir|prof|hj|no|st|tgl|gdg|lt|rt|rw|mhs|sdr|sdri|pkl)\./gi;

function bersihkanTeks(mentah) {
  return mentah
    .replace(POLA_LINK, ' (link) ')
    .replace(/\r/g, '')
    .replace(/@\d{5,}/g, '@tag') // mention WhatsApp tampil sebagai nomor
    .replace(/^[ \t]*(?:\d{1,2}[ \t]*[.)]|[-•–—▪●◦➤➢▶►✅✔☑🔹🔸👉📌])\uFE0F?[ \t]+/gmu, '') // nomor/bullet di awal baris
    .replace(/`+/g, '')
    .replace(/(^|[\s(\[{>])[*_~]+(?=[^\s*_~])/gm, '$1') // *tebal* _miring_ ~coret~
    .replace(/(?<=[^\s*_~])[*_~]+(?=$|[\s)\]},.;:!?])/gm, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function pecahKalimat(teks) {
  return teks
    .replace(SINGKATAN, (singkatan) => singkatan.slice(0, -1) + TITIK_SEMENTARA)
    .split(/\n+|(?<=[.!?])\s+/)
    .map((kalimat) => kalimat.replaceAll(TITIK_SEMENTARA, '.').trim())
    .filter(Boolean);
}

/* ========================================================================== */
/*  Baris berlabel  ("Tempat: Lab 2", "Materi: Bab 3", dst.)                  */
/* ========================================================================== */

const BIDANG_LABEL = [
  [/^(?:deadline|tenggat|batas(?: waktu| akhir| pengumpulan)?|pengumpulan)$/, 'tenggat'],
  [/^(?:hari|tanggal|tgl|hari ?[,/] ?tanggal|hari dan tanggal)$/, 'tanggal'],
  [/^(?:waktu|jam|pukul)$/, 'jam'],
  [/^(?:tempat|lokasi|ruang|ruangan|venue|platform)$/, 'tempat'],
  [/^(?:acara|agenda|kegiatan|materi|topik|tema|perihal|judul|tugas)$/, 'acara'],
  [/^(?:mata kuliah|matkul|mapel|matpel|pelajaran)$/, 'mapel'],
  [/^(?:dosen|guru|pengajar|pemateri|narasumber|pj|penanggung jawab|cp|contact person|koordinator)$/, 'pj'],
  [/^(?:bawa|membawa|perlengkapan|peralatan|yang dibawa)$/, 'bawa'],
  [/^(?:biaya|iuran|harga|nominal|htm)$/, 'biaya'],
];

function bidangDariLabel(label) {
  const bersih = label.toLowerCase().replace(/\s+/g, ' ').trim();
  return BIDANG_LABEL.find(([pola]) => pola.test(bersih))?.[1] ?? null;
}

function bacaBarisBerlabel(teks) {
  const info = { acara: null, tenggat: [], tanggal: [], jam: [], tempat: [], mapel: [], pj: [], bawa: [], biaya: [] };
  const sisa = [];

  for (const baris of teks.split('\n').map((b) => b.trim()).filter(Boolean)) {
    const cocok = baris.match(/^([A-Za-z][A-Za-z ./,]{1,28}?)\s*[:：]\s*(\S.*)$/);
    const bidang = cocok && bidangDariLabel(cocok[1]);
    if (!bidang) {
      sisa.push(baris);
      continue;
    }

    const nilai = cocok[2].trim();
    switch (bidang) {
      // Kalau polanya tidak terbaca, tampilkan apa adanya daripada hilang
      case 'tenggat': if (!cariTanggal(nilai).length) info.tenggat.push(potong(nilai, 40)); break;
      case 'tanggal': if (!cariTanggal(nilai).length) info.tanggal.push(potong(nilai, 40)); break;
      case 'jam': if (!cariJam(nilai).length) info.jam.push(potong(nilai, 40)); break;
      case 'tempat': info.tempat.push(potong(nilai, 60)); break;
      case 'acara': info.acara ??= { label: kapital(cocok[1].trim().toLowerCase()), nilai: potong(nilai, 120) }; break;
      case 'mapel': info.mapel.push(potong(nilai, 60)); break;
      case 'pj': info.pj.push(potong(nilai, 60)); break;
      case 'bawa': info.bawa.push(potong(nilai, 70)); break;
      case 'biaya': info.biaya.push(potong(nilai, 40)); break;
      default: break;
    }
  }

  return { info, sisa };
}

/* ========================================================================== */
/*  Pemilihan kalimat inti                                                    */
/* ========================================================================== */

const SAPAAN_AWAL =
  /^(?:(?:assalamu'?alaikum(?:\s+wr\.?\s*wb\.?)?|halo|hai|hi|selamat\s+(?:pagi|siang|sore|malam)|permisi|mohon\s+izin|izin\s+(?:info|share|menginfokan|memberi\s+info)|info(?:rmasi)?|pengumuman|btw|oiya|oh\s+iya|gaes|guys|teman-?teman|temen-?temen|kawan-?kawan|rekan-?rekan|semuanya)\b[\s,.!:;-]*)+/i;
const SAPAAN_PENUTUP = /^(?:terima\s*kasih|makasih|trims|thanks?|sekian|demikian|wassalam|salam|mohon\s+maaf)\b/i;
const KATA_PENTING =
  /\b(?:harap|harus|wajib|jangan|tolong|mohon|dikumpul(?:kan)?|kumpul(?:kan)?|pengumpulan|tugas|ujian|uts|uas|kuis|quiz|presentasi|jadwal|deadline|tenggat|batas|terakhir|acara|pertemuan|rapat|kelas|bawa|siapkan|konfirmasi|daftar|absen|hadir|libur|diundur|dimajukan|dipindah(?:kan)?|ditiadakan|dibatalkan|batal|piket|iuran|bayar|kelompok|penting|segera)\b/gi;
const KATA_PENGISI =
  /\b(?:dan|serta|atau|ya+h?|yah|di|ke|pada|per|jangan\s+lupa|paling\s+lambat|sebelum|sampai|hingga|harap|mohon|tolong|semua|setiap|orang|nya)\b/gi;

/** Jumlah kata bermakna yang tersisa setelah info tanggal/jam/tempat/dll. dibuang (info itu sudah tampil di bidangnya). */
function kataIsiTersisa(kalimat) {
  let sisa = kalimat
    .replace(POLA_TANGGAL, ' ')
    .replace(POLA_JAM, ' ')
    .replace(POLA_BIAYA, ' ')
    .replace(POLA_BAWA, ' ')
    .replace(/\(link\)/gi, ' ');
  for (const tempat of cariTempat(kalimat)) sisa = sisa.replace(new RegExp(escapeRegex(tempat), 'i'), ' ');
  return (sisa.replace(KATA_PENGISI, ' ').match(/[\p{L}\p{N}]{3,}/gu) || []).length;
}

function kataKunci(kalimat) {
  return new Set(kalimat.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) || []);
}

function mirip(a, b) {
  const A = kataKunci(a);
  const B = kataKunci(b);
  if (!A.size || !B.size) return false;
  let sama = 0;
  for (const kata of A) if (B.has(kata)) sama += 1;
  return sama / Math.min(A.size, B.size) >= 0.8;
}

function ringkasInti(kalimatMentah, batas, adaDetail) {
  const isi = kalimatMentah
    .map((k) => (SAPAAN_PENUTUP.test(k) && hitungHuruf(k) < 60 ? '' : kapital(k.replace(SAPAAN_AWAL, '').trim())))
    .filter((k) => hitungHuruf(k) >= 6);

  // Kalimat yang isinya sudah tercakup bidang terstruktur (tanggal, jam, tempat, bawaan) tidak perlu diulang
  const pool = adaDetail ? isi.filter((k) => kataIsiTersisa(k) >= 2) : isi;
  if (!pool.length || batas < 1) return [];

  const bertanda = pool.map((kalimat) => {
    const urutan = isi.indexOf(kalimat);
    const huruf = hitungHuruf(kalimat);
    const kata = new Set((kalimat.match(KATA_PENTING) || []).map((k) => k.toLowerCase()));

    let skor = Math.min(kata.size, 3) * 2;
    if (urutan === 0) skor += 2;
    if (urutan === isi.length - 1 && isi.length > 1) skor += 1;
    if (cariTanggal(kalimat).length) skor += 2;
    if (cariJam(kalimat).length) skor += 1;
    if (cariTempat(kalimat).length) skor += 1;
    if (cariBiaya(kalimat).length) skor += 1;
    if (huruf >= 25 && huruf <= 240) skor += 1;
    if (huruf < 10) skor -= 2;
    if (/:$/.test(kalimat)) skor -= 5; // pengantar daftar ("berikut jadwalnya:"), bukan isi
    // Baris pertama tanpa tanda baca akhir, pendek, dan lebih dari satu kata = judul pengumuman
    if (urutan === 0 && !/[.!?:]$/.test(kalimat) && huruf <= 80 && kalimat.split(/\s+/).length >= 2) skor += 3;

    return { kalimat, urutan, skor };
  });

  const terpilih = [];
  const urut = [...bertanda].sort((a, b) => b.skor - a.skor || a.urutan - b.urutan);
  for (const kandidat of urut) {
    if (terpilih.length >= batas || kandidat.skor < 3) break;
    if (terpilih.some((t) => mirip(t.kalimat, kandidat.kalimat))) continue;
    terpilih.push(kandidat);
  }
  if (!terpilih.length && !adaDetail) terpilih.push(bertanda[0]);

  return terpilih.sort((a, b) => a.urutan - b.urutan).map(({ kalimat }) => potong(kalimat, 220));
}

/* ========================================================================== */
/*  Analisis lengkap + format balasan                                         */
/* ========================================================================== */

function analisisPesan(teksMentah) {
  const mentah = String(teksMentah || '').slice(0, BATAS_TEKS);
  const link = cariLink(mentah);
  const bersih = bersihkanTeks(mentah);
  const semuaKalimat = pecahKalimat(bersih);
  const { info, sisa } = bacaBarisBerlabel(bersih);
  const kalimatIsi = pecahKalimat(sisa.join('\n'));

  const { tenggat, tanggal } = klasifikasiTanggal(semuaKalimat);
  const tenggatAkhir = unik([...tenggat, ...info.tenggat], 3);
  const tanggalAkhir = unik([...tanggal, ...info.tanggal], 4).filter(
    (t) => !tenggatAkhir.some((x) => x.toLowerCase().includes(t.toLowerCase())),
  );

  const hasil = {
    kosong: hitungHuruf(bersih) < 3,
    kategori: tentukanKategori(bersih),
    acara: info.acara,
    mapel: unik(info.mapel, 2),
    pj: unik(info.pj, 2),
    tenggat: tenggatAkhir,
    tanggal: tanggalAkhir,
    jam: unik([...cariJam(bersih), ...info.jam], 3),
    tempat: unik([...info.tempat, ...cariTempat(bersih)], 3),
    bawa: unik([...info.bawa, ...cariBawaan(bersih)], 3),
    biaya: unik([...info.biaya, ...cariBiaya(bersih)], 3),
    link,
    jumlahKalimat: semuaKalimat.length,
    inti: [],
    singkat: false,
    adaDetail: false,
  };

  const jumlahDetail =
    [hasil.mapel, hasil.pj, hasil.tenggat, hasil.tanggal, hasil.jam, hasil.tempat, hasil.bawa, hasil.biaya, hasil.link]
      .filter((daftar) => daftar.length).length + (hasil.acara ? 1 : 0);

  hasil.adaDetail = jumlahDetail > 0;
  hasil.singkat = bersih.replace(/\s+/g, ' ').length <= 120 && kalimatIsi.length <= 2;

  if (!hasil.singkat) {
    const batas = jumlahDetail === 0 ? 3 : 2;
    hasil.inti = ringkasInti(kalimatIsi, batas, hasil.adaDetail);
  }
  return hasil;
}

function formatRingkasan(a) {
  if (a.kosong) return 'Pesan ini belum berisi teks yang bisa diringkas.';

  const gabung = (daftar) => daftar.join('; ');
  const detail = [];
  if (a.acara) detail.push(`🎯 *${a.acara.label}:* ${a.acara.nilai}`);
  if (a.mapel.length) detail.push(`📖 *Mapel:* ${gabung(a.mapel)}`);
  if (a.tenggat.length) detail.push(`⏰ *Tenggat:* ${gabung(a.tenggat)}`);
  if (a.tanggal.length) detail.push(`📅 *Tanggal:* ${gabung(a.tanggal)}`);
  if (a.jam.length) detail.push(`🕐 *Jam:* ${gabung(a.jam)}`);
  if (a.tempat.length) detail.push(`📍 *Tempat:* ${gabung(a.tempat)}`);
  if (a.bawa.length) detail.push(`🎒 *Bawa/siapkan:* ${gabung(a.bawa)}`);
  if (a.biaya.length) detail.push(`💰 *Biaya:* ${gabung(a.biaya)}`);
  if (a.pj.length) detail.push(`👤 *PJ/Pengajar:* ${gabung(a.pj)}`);
  if (a.link.length) {
    const lebih = a.link.length > 2 ? ` (+${a.link.length - 2} link lainnya)` : '';
    detail.push(`🔗 *Link:* ${a.link.slice(0, 2).join(' ')}${lebih}`);
  }

  if (a.singkat && !detail.length) {
    return '📝 *Ringkasan cepat*\nPesannya sudah cukup singkat, jadi tidak perlu diringkas lagi. 👍';
  }
  if (!a.inti.length && !detail.length) {
    return '📝 *Ringkasan cepat*\nIsi pesannya belum cukup jelas untuk diringkas.';
  }

  const baris = ['📝 *Ringkasan cepat*', `🏷️ *Jenis:* ${a.kategori.join(' • ')}`];
  if (a.singkat) baris.push('', '_Pesannya sudah singkat, ini detail pentingnya:_');
  if (a.inti.length) baris.push('', '*Intinya*', ...a.inti.map((kalimat) => `• ${kalimat}`));
  if (detail.length) baris.push('', ...detail);
  else baris.push('', 'ℹ️ Tidak ada tanggal, jam, atau tempat yang terbaca.');
  if (a.jumlahKalimat > 4 && a.inti.length) baris.push('', `_Dirangkum dari ${a.jumlahKalimat} kalimat._`);

  return baris.join('\n');
}

async function ringkasBalasan(sock, messageInfo, teks) {
  const { remoteJid, message } = messageInfo;
  let balasan;
  try {
    balasan = formatRingkasan(analisisPesan(teks));
  } catch (error) {
    console.error('[bot] gagal meringkas pesan:', error);
    balasan = 'Maaf, pesan ini belum bisa diringkas. Coba lagi dengan teks yang lebih rapi ya.';
  }
  return sock.sendMessage(remoteJid, { text: balasan }, { quoted: message });
}

/* ========================================================================== */
/*  Panduan bot                                                               */
/* ========================================================================== */

let logoBuffer;
async function ambilLogo() {
  logoBuffer ??= await fs.readFile(path.resolve('database/assets/logo_bot.png'));
  return logoBuffer;
}

async function kirimPanduan(sock, messageInfo) {
  const { remoteJid, message } = messageInfo;
  const teks =
    `Halo, selamat ${salamJakarta()}! 👋\n\n` +
    `Kenalin, aku *Mibersverse Bot*, asisten untuk grup kelas ini. Aku bisa bantu cek petugas piket, ` +
    `mengingatkan jadwal piket, mengacak nama, membagi kelompok, dan punya games seru. ` +
    `Aku juga bisa meringkas pengumuman: balas pesannya dengan *.bot*. ` +
    `Tekan tombol *Mibersverse* di bawah untuk melihat semua fitur.`;
  const petunjuk = `${teks}\n\nKetik *.allmenu* untuk melihat semua fitur.`;
  const kirimTeks = () => sock.sendMessage(remoteJid, { text: petunjuk }, { quoted: message });

  let imageBuffer;
  try {
    imageBuffer = await ambilLogo();
  } catch (error) {
    console.error('[bot] logo tidak bisa dibaca, kirim teks saja:', error?.message ?? error);
    return kirimTeks();
  }

  try {
    const upload = await sock.zapo.message.upload(imageBuffer, {
      type: 'image',
      mimetype: 'image/png',
    });

    await sock.sendMessage(
      remoteJid,
      {
        interactiveMessage: {
          header: {
            title: 'Mibersverse Bot',
            hasMediaAttachment: true,
            imageMessage: imageMessageDariUpload(upload),
          },
          body: { text: teks },
          footer: { text: config.footer ?? '' },
          nativeFlowMessage: {
            buttons: [
              {
                name: 'quick_reply',
                buttonParamsJson: JSON.stringify({
                  display_text: 'Mibersverse',
                  id: 'allmenu',
                }),
              },
            ],
          },
        },
      },
      { quoted: message },
    );
  } catch (error) {
    console.error('[bot] interactive message gagal, coba kirim gambar:', error?.message ?? error);
    try {
      await sock.sendMessage(remoteJid, { image: imageBuffer, caption: petunjuk }, { quoted: message });
    } catch (errorGambar) {
      console.error('[bot] kirim gambar gagal, kirim teks saja:', errorGambar?.message ?? errorGambar);
      await kirimTeks();
    }
  }
}

/* ========================================================================== */
/*  Handler utama                                                             */
/* ========================================================================== */

async function handle(sock, messageInfo) {
  const { content, remoteJid, message, isQuoted, quotedMessage } = messageInfo;
  const perintah = String(content || '').trim();
  const args = perintah.toLowerCase().split(/\s+/);
  if (args.includes('-h')) return kirimPanduan(sock, messageInfo);

  // Balas (reply) pesan lalu ketik .bot  →  ringkas pesan yang dibalas
  if (isQuoted) {
    const teksDibalas = quotedMessage?.text?.trim();
    if (!teksDibalas) {
      return sock.sendMessage(
        remoteJid,
        { text: 'Pesan yang dibalas belum berisi teks atau caption yang bisa diringkas.' },
        { quoted: message },
      );
    }
    return ringkasBalasan(sock, messageInfo, teksDibalas);
  }

  // .bot ringkas <teks>  →  ringkas teks yang diketik langsung
  if (args[0] === 'ringkas') {
    const teksLangsung = perintah.slice('ringkas'.length).trim();
    if (!teksLangsung) {
      return sock.sendMessage(
        remoteJid,
        { text: 'Cara pakai: balas pesan yang mau diringkas dengan *.bot*, atau ketik *.bot ringkas <teks pengumuman>*.' },
        { quoted: message },
      );
    }
    return ringkasBalasan(sock, messageInfo, teksLangsung);
  }

  return sock.sendMessage(
    remoteJid,
    { text: `Halo, selamat ${salamJakarta()}! 👋\nKetik *.bot -h* untuk melihat panduan Mibersverse Bot.` },
    { quoted: message ?? messageInfo.m },
  );
}

export default {
  handle,
  Commands: ['bot'],
  OnlyPremium: false,
  OnlyOwner: false,
};
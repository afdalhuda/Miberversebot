import config from '../config.js';

const CACHE_MS = 24 * 60 * 60 * 1000;
const cache = new Map();

function tanggalManualTambahan() {
  const dates = config.jadwal_piket?.tanggalLiburTambahan;
  return new Set(Array.isArray(dates) ? dates.filter((date) => /^\d{4}-\d{2}-\d{2}$/.test(date)) : []);
}

async function ambilLiburNasional(tahun) {
  const cached = cache.get(tahun);
  if (cached && cached.expiresAt > Date.now()) return cached.dates;

  const response = await fetch(`https://nagerholidays.com/api/v4/Holidays/ID/${tahun}`, {
    signal: AbortSignal.timeout(8000),
    headers: { accept: 'application/json' },
  });
  if (!response.ok) throw new Error(`Kalender libur membalas HTTP ${response.status}`);

  const data = await response.json();
  if (!Array.isArray(data)) throw new Error('Format kalender libur tidak dikenali');

  const dates = new Set(
    data.filter((holiday) => holiday.nationalHoliday === true).map((holiday) => holiday.date),
  );
  cache.set(tahun, { dates, expiresAt: Date.now() + CACHE_MS });
  return dates;
}

async function cekLiburNasional(isoDate) {
  if (tanggalManualTambahan().has(isoDate)) return { libur: true, terverifikasi: true, sumber: 'config' };

  const tahun = Number(String(isoDate).slice(0, 4));
  try {
    const dates = await ambilLiburNasional(tahun);
    return { libur: dates.has(isoDate), terverifikasi: true, sumber: 'kalender publik' };
  } catch (error) {
    console.warn(`[PIKET] Kalender libur nasional tidak tersedia untuk ${tahun}: ${error.message}`);
    return { libur: false, terverifikasi: false, sumber: 'fallback' };
  }
}

export { cekLiburNasional };

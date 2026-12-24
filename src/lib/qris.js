// QRIS statis toko (UD Bilal, Sembako — Labuhanbatu).
// Konversi ke nominal dinamis berjalan 100% lokal di browser tanpa server luar.
const STATIC_QRIS =
  '00020101021126570011ID.DANA.WWW011893600915303821071502090382107150303UMI51440014ID.CO.QRIS.WWW0215ID10266693790950303UMI5204549953033605802ID5917UD Bilal, Sembako6011Labuhanbatu6105214626304A55D';

export function crc16Ccitt(str) {
  let crc = 0xffff;
  for (let i = 0; i < str.length; i += 1) {
    crc ^= str.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j += 1) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

function parseTlv(raw) {
  const entries = [];
  let i = 0;
  while (i < raw.length) {
    if (i + 4 > raw.length) {
      throw new Error('Format QRIS statis tidak valid (struktur tag terpotong).');
    }
    const tag = raw.slice(i, i + 2);
    const lenStr = raw.slice(i + 2, i + 4);
    if (!/^\d{2}$/.test(lenStr)) {
      throw new Error('Format QRIS statis tidak valid (panjang tag bukan angka).');
    }
    const len = Number(lenStr);
    if (i + 4 + len > raw.length) {
      throw new Error('Format QRIS statis tidak valid (panjang isi tag melebihi data).');
    }
    entries.push({ tag, value: raw.slice(i + 4, i + 4 + len) });
    i += 4 + len;
  }
  return entries;
}

function serializeTlv(tag, value) {
  const v = String(value);
  if (v.length > 99) {
    throw new Error('Nilai tag QRIS ' + tag + ' melebihi batas 99 karakter.');
  }
  return tag + String(v.length).padStart(2, '0') + v;
}

export function hasStaticQris(overrideStatic) {
  const val = overrideStatic === undefined ? STATIC_QRIS : overrideStatic;
  return typeof val === 'string' && val.trim().length > 20;
}

export function buildDynamicQris(amount, overrideStatic) {
  const raw = String(overrideStatic || STATIC_QRIS || '').trim();
  if (!raw || raw.length < 20) {
    throw new Error('Data QRIS statis belum diisi di src/lib/qris.js.');
  }

  const num = Number(amount);
  if (!Number.isSafeInteger(num) || num < 1 || num > 1000000000) {
    throw new Error('Nominal QRIS harus bilangan bulat antara Rp1 hingga Rp1.000.000.000.');
  }

  const entries = parseTlv(raw);
  if (entries.length === 0) {
    throw new Error('Data QRIS statis kosong.');
  }

  const last = entries[entries.length - 1];
  if (last.tag !== '63' || last.value.length !== 4) {
    throw new Error('Format QRIS statis tidak valid (tag checksum 6304 tidak ditemukan di akhir).');
  }

  const bodyEntries = entries.slice(0, -1);
  if (bodyEntries.some((e) => e.tag === '63')) {
    throw new Error('Format QRIS statis tidak valid (tag 63 ganda).');
  }

  const countryEntry = bodyEntries.find((e) => e.tag === '58');
  if (!countryEntry || countryEntry.value !== 'ID') {
    throw new Error('Format QRIS statis tidak valid (tag 5802ID tidak ditemukan).');
  }

  const amtStr = String(num);
  const out = [];
  let hasTag01 = false;
  let insertedAmount = false;

  for (let i = 0; i < bodyEntries.length; i += 1) {
    const entry = bodyEntries[i];
    if (entry.tag === '54') continue;
    if (entry.tag === '01') {
      hasTag01 = true;
      out.push({ tag: '01', value: '12' });
      continue;
    }
    if (entry.tag === '58' && !insertedAmount) {
      out.push({ tag: '54', value: amtStr });
      insertedAmount = true;
    }
    out.push(entry);
  }

  if (!hasTag01) {
    const after00 = out.length > 0 && out[0].tag === '00' ? 1 : 0;
    out.splice(after00, 0, { tag: '01', value: '12' });
  }

  const payloadWithoutCrc = out.map((e) => serializeTlv(e.tag, e.value)).join('') + '6304';
  return payloadWithoutCrc + crc16Ccitt(payloadWithoutCrc);
}

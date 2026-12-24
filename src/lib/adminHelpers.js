import { formatRupiah } from './helpers';

const MONTHS_ID = [
  'Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun',
  'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des',
];

export function toWibDateStr(input) {
  const date = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(date.getTime())) return '';
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const y = parts.find((p) => p.type === 'year')?.value || '';
  const m = parts.find((p) => p.type === 'month')?.value || '';
  const d = parts.find((p) => p.type === 'day')?.value || '';
  return y && m && d ? `${y}-${m}-${d}` : '';
}

export function todayWib() {
  return toWibDateStr(new Date());
}

export function isValidDateStr(str) {
  if (typeof str !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(str)) return false;
  const [y, m, d] = str.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

export function addDaysWib(dateStr, delta) {
  if (!isValidDateStr(dateStr)) return todayWib();
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + Number(delta || 0)));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export function wibDayBounds(dateStr) {
  const d = isValidDateStr(dateStr) ? dateStr : todayWib();
  return {
    start: `${d}T00:00:00+07:00`,
    end: `${addDaysWib(d, 1)}T00:00:00+07:00`,
  };
}

export function formatDateLabelWib(dateOrIso) {
  const dStr = isValidDateStr(dateOrIso) ? dateOrIso : toWibDateStr(dateOrIso);
  if (!isValidDateStr(dStr)) return '-';
  const [y, m, d] = dStr.split('-').map(Number);
  return `${d} ${MONTHS_ID[m - 1]} ${y}`;
}

export function ageDaysWib(dateOrIso) {
  const dStr = isValidDateStr(dateOrIso) ? dateOrIso : toWibDateStr(dateOrIso);
  const nowStr = todayWib();
  if (!isValidDateStr(dStr) || !isValidDateStr(nowStr)) return 0;
  const [y1, m1, d1] = dStr.split('-').map(Number);
  const [y2, m2, d2] = nowStr.split('-').map(Number);
  const diffMs = Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1);
  return Math.max(0, Math.floor(diffMs / 86400000));
}

export function parseQtyInput(raw, minValue = 1, maxValue = 10000) {
  const cleaned = String(raw === null || raw === undefined ? '' : raw).trim();
  if (cleaned === '') return { valid: false, empty: true, value: null, error: 'Qty wajib diisi.' };
  if (!/^\d+$/.test(cleaned)) {
    return { valid: false, empty: false, value: null, error: 'Qty harus angka bulat positif.' };
  }
  const n = Number(cleaned);
  if (!Number.isSafeInteger(n) || n < minValue) {
    return { valid: false, empty: false, value: null, error: `Qty minimal ${minValue}.` };
  }
  if (n > maxValue) {
    return { valid: false, empty: false, value: null, error: `Qty maksimal ${maxValue}.` };
  }
  return { valid: true, empty: false, value: n, error: '' };
}

export function txStatusMeta(status) {
  switch (status) {
    case 'paid':
      return { label: 'Lunas', cls: 'status-paid' };
    case 'partial':
      return { label: 'Cicil', cls: 'status-partial' };
    case 'unpaid':
      return { label: 'Belum Lunas', cls: 'status-unpaid' };
    case 'cancelled':
      return { label: 'Dibatalkan', cls: 'status-cancelled' };
    default:
      return { label: String(status || '-'), cls: 'status-cancelled' };
  }
}

export function safeUuid() {
  if (globalThis.crypto && typeof globalThis.crypto.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(bytes);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function parseAdminError(err, fallback = 'Terjadi kesalahan. Coba lagi.') {
  const raw = String((err && (err.message || err.details || err.hint)) || '');
  const low = raw.toLowerCase();
  const status = err && (err.status || err.code);

  const isAuth =
    status === 401 ||
    status === 403 ||
    status === '42501' ||
    status === 'PGRST301' ||
    low.includes('jwt') ||
    low.includes('auth session missing') ||
    low.includes('not active') ||
    low.includes('akun tidak aktif') ||
    low.includes('unauthorized') ||
    low.includes('forbidden');

  const isConflict =
    low.includes('version') ||
    low.includes('conflict') ||
    low.includes('diubah') ||
    low.includes('stale') ||
    status === '40001';

  if (isAuth) {
    return { isAuth: true, isConflict: false, message: 'Sesi habis atau akses ditolak. Silakan masuk ulang.' };
  }
  if (low.includes('failed to fetch') || low.includes('network')) {
    return { isAuth: false, isConflict: false, message: 'Koneksi terputus. Periksa internet lalu coba lagi.' };
  }
  if (status === 429 || low.includes('rate limit')) {
    return { isAuth: false, isConflict: false, message: 'Terlalu banyak permintaan. Tunggu sebentar lalu coba lagi.' };
  }
  if (isConflict) {
    return {
      isAuth: false,
      isConflict: true,
      message: 'Data transaksi sudah berubah oleh pengguna lain. Muat ulang detail lalu periksa kembali.',
    };
  }
  return {
    isAuth: false,
    isConflict: false,
    message: raw && raw.length < 180 ? raw : fallback,
  };
}

export function safeFilenamePart(val) {
  return String(val || '').replace(/[^a-zA-Z0-9_-]/g, '');
}

export function buildWaReminderText(tx, items = [], storeName = 'Bilal Kopi') {
  const lines = [
    `*${storeName}*`,
    `No. Nota: ${tx.transaction_number || '-'}`,
    `Nama: ${tx.buyer_name || '-'}`,
    `Tanggal: ${formatDateLabelWib(tx.created_at)}`,
  ];
  if (Array.isArray(items) && items.length > 0) {
    lines.push('');
    lines.push('Rincian:');
    items.forEach((it) => {
      lines.push(`- ${it.product_name} (${it.quantity} x ${formatRupiah(it.unit_price)}) = ${formatRupiah(it.subtotal)}`);
    });
  }
  lines.push('');
  lines.push(`Total: ${formatRupiah(tx.total_amount || 0)}`);
  lines.push(`Sudah dibayar: ${formatRupiah(tx.paid_amount || 0)}`);
  lines.push(`Sisa tagihan: *${formatRupiah(tx.remaining_amount || 0)}*`);
  return lines.join('\n');
}

export function buildWaUrl(text) {
  return `https://wa.me/?text=${encodeURIComponent(String(text || ''))}`;
}

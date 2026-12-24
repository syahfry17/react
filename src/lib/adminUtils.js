import { todayWib, isValidDateStr, formatRupiah } from './helpers';

export const HIDE_KEY = 'bk_hide_amounts';
export const EXPORT_PREFIX = 'bilal-kopi';

// Palet warna persis sesuai validasi admin_update_profile di PostgreSQL
export const PALETTE = [
  { hex: '#4F46E5', label: 'Indigo' },
  { hex: '#0D9488', label: 'Teal' },
  { hex: '#D97706', label: 'Amber' },
  { hex: '#0284C7', label: 'Sky' },
  { hex: '#7C3AED', label: 'Violet' },
  { hex: '#059669', label: 'Emerald' },
];

export const DEFAULT_MENU_SUGGESTIONS = [
  'Kopi Gula Aren',
  'Kopi Sanger',
  'Kopi Hitam',
  'Kopi Susu',
  'Americano',
  'Es Teh',
];

export const AUDIT_FILTERS = [
  { id: 'all', label: 'Semua' },
  { id: 'deposit_request_submitted', label: 'Ajuan Setoran' },
  { id: 'deposit_request_approved', label: 'Setujui Setoran' },
  { id: 'deposit_request_rejected', label: 'Tolak Ajuan' },
  { id: 'deposit_request_cancelled', label: 'Batal Ajuan' },
  { id: 'settle_worker_drawer', label: 'Setor Manual' },
  { id: 'cash_deposit_recorded', label: 'Catat Setoran' },
  { id: 'correct_transaction', label: 'Koreksi' },
  { id: 'cancel_transaction', label: 'Batal' },
  { id: 'void_payment', label: 'Void Bayar' },
  { id: 'update_profile', label: 'Ubah Profil' },
  { id: 'activate_user', label: 'Aktifkan' },
  { id: 'deactivate_user', label: 'Nonaktifkan' },
  { id: 'mark_paid', label: 'Lunasi' },
  { id: 'record_installment', label: 'Cicilan' },
];

export const ACTION_LABELS = {
  correct_transaction: 'Koreksi Transaksi',
  cancel_transaction: 'Batal Transaksi',
  void_payment: 'Void Pembayaran',
  update_profile: 'Ubah Profil',
  activate_user: 'Aktifkan Akun',
  deactivate_user: 'Nonaktifkan Akun',
  create_transaction: 'Catat Transaksi',
  record_payment: 'Terima Pembayaran',
  mark_paid: 'Lunasi Transaksi',
  record_installment: 'Terima Cicilan',
  deposit_request_submitted: 'Ajuan Setoran Dikirim',
  deposit_request_cancelled: 'Ajuan Setoran Dibatalkan',
  deposit_request_rejected: 'Ajuan Setoran Ditolak',
  deposit_request_approved: 'Setoran Disetujui',
  settle_worker_drawer: 'Rekonsiliasi & Setoran Manual',
  cash_deposit_recorded: 'Setoran Tunai Dicatat',
};

export function startOfMonthWib(dateStr) {
  return String(dateStr || todayWib()).slice(0, 7) + '-01';
}

export function prevMonthRangeWib() {
  const today = todayWib();
  const [y, m] = today.split('-').map(Number);
  const startDt = new Date(Date.UTC(y, m - 2, 1));
  const endDt = new Date(Date.UTC(y, m - 1, 0));
  const fmt = (dt) =>
    dt.getUTCFullYear() +
    '-' +
    String(dt.getUTCMonth() + 1).padStart(2, '0') +
    '-' +
    String(dt.getUTCDate()).padStart(2, '0');
  return { start: fmt(startDt), end: fmt(endDt) };
}

export function shortDayLabel(dateStr) {
  if (!isValidDateStr(dateStr)) return dateStr || '-';
  const p = dateStr.split('-');
  return p[2] + '/' + p[1];
}

// Cegah formula injection saat CSV dibuka di Excel/Sheets (termasuk spasi di depan)
export function csvCell(val) {
  let s = val === null || val === undefined ? '' : String(val);
  if (/^[=+\-@\t\r]|^\s+[=+\-@]/.test(s)) {
    s = "'" + s;
  }
  return '"' + s.replace(/"/g, '""') + '"';
}

export function downloadFile(filename, content, mimeType) {
  const safeName = String(filename || 'export.txt').replace(/[^a-zA-Z0-9._-]/g, '-');
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = safeName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function formatAuditEntity(entity) {
  const map = {
    profile: 'Profil',
    transaction: 'Transaksi',
    transaction_payment: 'Pembayaran',
    deposit_request: 'Ajuan Setoran',
    cash_deposit: 'Setoran Tunai',
    worker: 'Pekerja',
  };
  return map[entity] || entity || '-';
}

export function formatAuditFieldLabel(key) {
  const map = {
    full_name: 'Nama',
    role: 'Peran',
    is_active: 'Status Aktif',
    badge_color: 'Warna Identitas',
    buyer_name: 'Pembeli',
    total_amount: 'Total Tagihan',
    paid_amount: 'Sudah Dibayar',
    remaining_amount: 'Sisa Tagihan',
    payment_status: 'Status Nota',
    payment_method: 'Metode Bayar',
    amount: 'Nominal',
    status: 'Status',
    note: 'Catatan',
    notes: 'Catatan',
    void_reason: 'Alasan Void',
    cancel_reason: 'Alasan Batal',
    version: 'Versi Nota',
    worker_name: 'Barista',
    expected_cash_amount: 'Saldo Saat Ajuan',
    requested_expense_total: 'Belanja Diajukan',
    expected_net_cash: 'Rencana Setor Bersih',
    cash_deposited: 'Uang Fisik Diterima',
    expenses_approved: 'Belanja Disetujui',
    total_settled: 'Total Rekonsiliasi',
    unremitted_before: 'Saldo Sebelum',
    unremitted_after: 'Saldo Sesudah',
    selisih_vs_expected: 'Selisih vs Ajuan',
    expense_count: 'Jumlah Item Belanja',
    worker_note: 'Catatan Barista',
    review_note: 'Catatan Verifikasi',
  };
  return map[key] || key;
}

const AUDIT_MONEY_KEYS = new Set([
  'total_amount',
  'paid_amount',
  'remaining_amount',
  'amount',
  'expected_cash_amount',
  'requested_expense_total',
  'expected_net_cash',
  'cash_deposited',
  'expenses_approved',
  'total_settled',
  'unremitted_before',
  'unremitted_after',
  'selisih_vs_expected',
]);

export function formatAuditVal(key, val) {
  if (val === null || val === undefined || val === '') return '-';
  if (typeof val === 'boolean') return val ? 'Ya' : 'Tidak';
  if (AUDIT_MONEY_KEYS.has(key)) {
    const num = Number(val);
    if (Number.isFinite(num)) return formatRupiah(num);
  }
  if (key === 'payment_method') {
    const m = { cash: 'Tunai', qris: 'QRIS', transfer: 'Transfer' };
    return m[val] || String(val);
  }
  if (key === 'payment_status' || key === 'status') {
    const s = {
      unpaid: 'Belum Lunas',
      partial: 'Cicilan',
      paid: 'Lunas',
      cancelled: 'Dibatalkan',
      pending: 'Menunggu CEO',
      approved: 'Disetujui',
      rejected: 'Ditolak',
    };
    return s[val] || String(val);
  }
  if (key === 'role') {
    if (val === 'super_admin') return 'Super Admin';
    if (val === 'worker') return 'Pekerja';
    return String(val);
  }
  if (typeof val === 'object') return JSON.stringify(val);
  return String(val);
}

function isPlainObject(v) {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

export function buildAuditDiffRows(oldData, newData) {
  if (!oldData && !newData) return [];
  const rawOld = isPlainObject(oldData) ? oldData : {};
  const rawNew = isPlainObject(newData) ? newData : {};
  const oldObj = isPlainObject(rawOld.transaction) ? rawOld.transaction : rawOld;
  const newObj = isPlainObject(rawNew.transaction) ? rawNew.transaction : rawNew;
  const hasBoth = Boolean(oldData && newData);

  const skip = new Set([
    'id',
    'created_at',
    'updated_at',
    'idempotency_key',
    'created_by',
    'paid_by',
    'paid_at',
    'cancelled_by',
    'cancelled_at',
    'version',
    'payment',
    'transaction',
  ]);

  const rows = [];
  const pay = isPlainObject(rawNew.payment) ? rawNew.payment : null;
  if (pay) {
    if (pay.payment_method) {
      rows.push({
        label: 'Metode Pembayaran',
        value: formatAuditVal('payment_method', pay.payment_method),
      });
    }
    if (pay.amount !== undefined && pay.amount !== null) {
      rows.push({
        label: 'Nominal Dibayar',
        value: formatAuditVal('amount', pay.amount),
      });
    }
    if (pay.note) {
      rows.push({ label: 'Catatan Bayar', value: String(pay.note) });
    }
  }

  const keys = Array.from(new Set([...Object.keys(oldObj), ...Object.keys(newObj)]));
  keys.forEach((k) => {
    if (skip.has(k)) return;
    const before = oldObj[k];
    const after = newObj[k];
    if (hasBoth && JSON.stringify(before) === JSON.stringify(after)) return;
    const textVal = hasBoth
      ? formatAuditVal(k, before) + ' → ' + formatAuditVal(k, after)
      : formatAuditVal(k, newData ? after : before);
    rows.push({ label: formatAuditFieldLabel(k), value: textVal });
  });

  return rows;
}

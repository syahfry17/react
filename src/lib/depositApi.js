import { mapRpcError } from './helpers';

const GENERIC_RPC_ERROR = 'Terjadi gangguan saat memproses permintaan. Silakan coba lagi.';

export function depositStatusMeta(status) {
  if (status === 'approved') return { label: 'Disetujui', cls: 'is-approved' };
  if (status === 'rejected') return { label: 'Ditolak', cls: 'is-rejected' };
  if (status === 'cancelled') return { label: 'Dibatalkan', cls: 'is-cancelled' };
  return { label: 'Menunggu CEO', cls: 'is-pending' };
}

// Tidak meneruskan pesan error mentah Postgres ke layar pengguna
export function parseDepositError(err, fallback) {
  const mapped = mapRpcError(err);
  if (mapped.isAuth) return mapped;
  if (mapped.message && mapped.message !== GENERIC_RPC_ERROR) {
    return mapped;
  }
  return {
    isAuth: false,
    message: fallback || GENERIC_RPC_ERROR,
  };
}

export async function fetchDepositSummary(client) {
  try {
    const { data, error } = await client.rpc('get_unremitted_cash_summary');
    if (error) {
      const mapped = parseDepositError(error, 'Gagal mengambil ringkasan kas belum disetor.');
      return {
        ok: false,
        isAuth: mapped.isAuth,
        message: mapped.message,
        total: 0,
        pendingCount: 0,
        list: [],
        byWorker: {},
      };
    }
    if (!Array.isArray(data)) {
      return {
        ok: false,
        isAuth: false,
        message: 'Format ringkasan setoran tidak valid.',
        total: 0,
        pendingCount: 0,
        list: [],
        byWorker: {},
      };
    }

    const byWorker = {};
    const list = [];
    let total = 0;
    let pendingCount = 0;

    data.forEach((row) => {
      const amt = Number(row.unremitted_amount || 0);
      const entry = {
        worker_id: row.worker_id,
        full_name: row.full_name || 'Pekerja',
        total_cash_received: Number(row.total_cash_received || 0),
        total_deposited: Number(row.total_deposited || 0),
        total_approved_expenses: Number(row.total_approved_expenses || 0),
        unremitted_amount: amt,
        pending_request_id: row.pending_request_id || null,
        pending_request_net:
          row.pending_request_net === null || row.pending_request_net === undefined
            ? null
            : Number(row.pending_request_net),
      };
      byWorker[row.worker_id] = entry;
      list.push(entry);
      total += amt;
      if (entry.pending_request_id) pendingCount += 1;
    });

    return { ok: true, isAuth: false, message: '', total, pendingCount, list, byWorker };
  } catch (_e) {
    return {
      ok: false,
      isAuth: false,
      message: 'Koneksi terputus saat memuat saldo belum disetor.',
      total: 0,
      pendingCount: 0,
      list: [],
      byWorker: {},
    };
  }
}

export async function fetchWorkerFreshBalance(client, workerId) {
  const res = await fetchDepositSummary(client);
  if (!res.ok) return { ok: false, isAuth: res.isAuth, message: res.message, info: null };
  return { ok: true, isAuth: false, message: '', info: res.byWorker[workerId] || null };
}

export async function fetchExpensesForRequests(client, reqIds) {
  if (!Array.isArray(reqIds) || reqIds.length === 0) return { ok: true, map: {} };
  const map = {};
  for (let i = 0; i < reqIds.length; i += 50) {
    const batch = reqIds.slice(i, i + 50);
    const { data, error } = await client
      .from('drawer_expense_requests')
      .select('id, deposit_request_id, amount, item_note, status, created_at')
      .in('deposit_request_id', batch)
      .order('created_at', { ascending: true });
    if (error) return { ok: false, error, map: {} };
    (Array.isArray(data) ? data : []).forEach((item) => {
      if (!item.deposit_request_id) return;
      if (!map[item.deposit_request_id]) map[item.deposit_request_id] = [];
      map[item.deposit_request_id].push(item);
    });
  }
  return { ok: true, map };
}

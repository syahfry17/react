import { useState, useEffect, useRef, useCallback } from 'react';
import Modal from '../Modal';
import { formatRupiah, formatDateTimeWib } from '../../lib/helpers';
import { parseDepositError, fetchExpensesForRequests } from '../../lib/depositApi';
import { ExpenseListMini } from './DepositHistoryModal';

export function DepositPendingListModal({
  client,
  getProfileName,
  formatMoney,
  onSwitchModal,
  onClose,
  onAuthError,
}) {
  const money = typeof formatMoney === 'function' ? formatMoney : formatRupiah;
  const [loading, setLoading] = useState(true);
  const [loadErr, setLoadErr] = useState('');
  const [rows, setRows] = useState([]);
  const [expMap, setExpMap] = useState({});
  const tokenRef = useRef(0);

  const loadList = useCallback(async () => {
    const token = ++tokenRef.current;
    setLoading(true);
    setLoadErr('');
    try {
      const { data, error } = await client
        .from('deposit_requests')
        .select(
          'id, worker_id, expected_cash_amount, requested_expense_total, expected_net_cash, worker_note, created_at'
        )
        .eq('status', 'pending')
        .order('created_at', { ascending: true });
      if (token !== tokenRef.current) return;
      if (error) {
        const mapped = parseDepositError(error, 'Gagal memuat daftar ajuan.');
        if (mapped.isAuth) {
          onAuthError?.();
          return;
        }
        setLoadErr(mapped.message);
        setLoading(false);
        return;
      }
      const list = Array.isArray(data) ? data : [];
      const expRes = await fetchExpensesForRequests(
        client,
        list.map((r) => r.id)
      );
      if (token !== tokenRef.current) return;
      setRows(list);
      setExpMap(expRes.ok ? expRes.map : {});
    } catch (_e) {
      if (token !== tokenRef.current) return;
      setLoadErr('Koneksi gagal saat memuat daftar ajuan.');
    } finally {
      if (token === tokenRef.current) setLoading(false);
    }
  }, [client, onAuthError]);

  useEffect(() => {
    loadList();
    return () => {
      tokenRef.current += 1;
    };
  }, [loadList]);

  return (
    <Modal title="Ajuan Setoran Menunggu Verifikasi" onClose={onClose}>
      <div className="dep-stack">
        {loading && <div className="dep-hint">Memuat daftar ajuan pending...</div>}
        {!loading && loadErr && (
          <div className="dep-stack">
            <div className="dep-err" role="alert">{loadErr}</div>
            <button type="button" className="dep-btn is-outline" onClick={loadList}>
              Coba lagi
            </button>
          </div>
        )}
        {!loading && !loadErr && rows.length === 0 && (
          <div className="dep-stack">
            <div className="dep-hint">Tidak ada ajuan setoran yang menunggu verifikasi.</div>
            <button type="button" className="dep-btn is-outline" onClick={onClose}>
              Tutup
            </button>
          </div>
        )}
        {!loading &&
          !loadErr &&
          rows.map((r) => {
            const wName =
              typeof getProfileName === 'function' ? getProfileName(r.worker_id) : 'Barista';
            return (
              <div key={r.id} className="dep-card">
                <div className="dep-card-head">
                  <strong className="dep-worker-name">{wName}</strong>
                  <span className="dep-badge is-pending">Menunggu</span>
                </div>
                <div className="dep-hint">{formatDateTimeWib(r.created_at)}</div>
                <div className="dep-kv">
                  <span className="dep-kv-label">Saldo ajuan</span>
                  <span className="dep-kv-val">{money(r.expected_cash_amount)}</span>
                </div>
                <div className="dep-kv">
                  <span className="dep-kv-label">Belanja laci</span>
                  <span className="dep-kv-val">{money(r.requested_expense_total)}</span>
                </div>
                <div className="dep-kv is-total">
                  <span className="dep-kv-label is-bold">Uang fisik diajukan</span>
                  <span className="dep-kv-val dep-text-green">
                    {money(r.expected_net_cash)}
                  </span>
                </div>
                <ExpenseListMini items={expMap[r.id]} formatMoney={money} />
                {r.worker_note && (
                  <div className="dep-hint">{'Catatan: ' + r.worker_note}</div>
                )}
                <button
                  type="button"
                  className="dep-btn is-primary"
                  onClick={() =>
                    onSwitchModal({
                      type: 'review',
                      requestId: r.id,
                      workerName: wName,
                    })
                  }
                >
                  Verifikasi Ajuan
                </button>
              </div>
            );
          })}
      </div>
    </Modal>
  );
}

export function DepositPickWorkerModal({
  summaryList,
  formatMoney,
  getProfileName,
  onSwitchModal,
  onClose,
}) {
  const money = typeof formatMoney === 'function' ? formatMoney : formatRupiah;
  const rows = Array.isArray(summaryList) ? summaryList : [];

  return (
    <Modal title="Pilih Barista · Setoran" onClose={onClose}>
      <div className="dep-stack">
        {rows.length === 0 && (
          <div className="dep-hint">Tidak ada data pekerja aktif.</div>
        )}
        {rows.map((w) => {
          const hasPending = Boolean(w.pending_request_id);
          const name =
            w.full_name ||
            (typeof getProfileName === 'function' ? getProfileName(w.worker_id) : 'Barista');
          return (
            <div key={w.worker_id} className="dep-card">
              <div className="dep-card-head">
                <strong className="dep-worker-name">{name}</strong>
                {hasPending && <span className="dep-badge is-pending">Ada Ajuan</span>}
              </div>
              <div className="dep-kv">
                <span className="dep-kv-label">Belum disetor</span>
                <span className="dep-kv-val">{money(w.unremitted_amount)}</span>
              </div>
              <button
                type="button"
                className={'dep-btn ' + (hasPending ? 'is-primary' : 'is-outline')}
                onClick={() => {
                  if (hasPending) {
                    onSwitchModal({
                      type: 'review',
                      requestId: w.pending_request_id,
                      workerName: name,
                    });
                  } else {
                    onSwitchModal({ type: 'manual', workerInfo: w });
                  }
                }}
              >
                {hasPending ? 'Verifikasi Ajuan' : 'Catat Setoran'}
              </button>
            </div>
          );
        })}
      </div>
    </Modal>
  );
}

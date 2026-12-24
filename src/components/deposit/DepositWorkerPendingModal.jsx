import { useState, useEffect, useRef, useCallback } from 'react';
import Modal from '../Modal';
import { formatRupiah, formatDateTimeWib } from '../../lib/helpers';
import {
  depositStatusMeta,
  parseDepositError,
  fetchExpensesForRequests,
} from '../../lib/depositApi';
import { ExpenseListMini } from './DepositHistoryModal';

export default function DepositWorkerPendingModal({
  client,
  requestId,
  formatMoney,
  onClose,
  onDone,
  onToast,
  onAuthError,
}) {
  const money = typeof formatMoney === 'function' ? formatMoney : formatRupiah;
  const [loading, setLoading] = useState(true);
  const [loadErr, setLoadErr] = useState('');
  const [req, setReq] = useState(null);
  const [items, setItems] = useState([]);
  const [reason, setReason] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [errMsg, setErrMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const tokenRef = useRef(0);

  const loadDetail = useCallback(async () => {
    const token = ++tokenRef.current;
    setLoading(true);
    setLoadErr('');
    try {
      const { data, error } = await client
        .from('deposit_requests')
        .select(
          'id, expected_cash_amount, requested_expense_total, expected_net_cash, worker_note, status, created_at'
        )
        .eq('id', requestId)
        .maybeSingle();
      if (token !== tokenRef.current) return;
      if (error || !data) {
        if (error) {
          const mapped = parseDepositError(error, 'Gagal memuat detail ajuan setoran.');
          if (mapped.isAuth) {
            onAuthError?.();
            return;
          }
          setLoadErr(mapped.message);
        } else {
          setLoadErr('Detail ajuan setoran tidak ditemukan.');
        }
        setLoading(false);
        return;
      }
      const expRes = await fetchExpensesForRequests(client, [data.id]);
      if (token !== tokenRef.current) return;
      setReq(data);
      setItems(expRes.ok ? expRes.map[data.id] || [] : []);
    } catch (_e) {
      if (token !== tokenRef.current) return;
      setLoadErr('Koneksi gagal saat memuat ajuan.');
    } finally {
      if (token === tokenRef.current) setLoading(false);
    }
  }, [client, requestId, onAuthError]);

  useEffect(() => {
    loadDetail();
    return () => {
      tokenRef.current += 1;
    };
  }, [loadDetail]);

  async function handleCancel() {
    if (busy || !req) return;
    setErrMsg('');
    setBusy(true);
    try {
      const { error } = await client.rpc('cancel_deposit_request', {
        p_request_id: req.id,
        p_reason: reason.trim() || null,
      });
      if (error) {
        const mapped = parseDepositError(error, 'Gagal membatalkan ajuan.');
        if (mapped.isAuth) {
          onAuthError?.();
          return;
        }
        setErrMsg(mapped.message);
        return;
      }
      onToast?.('Ajuan setoran dibatalkan.');
      onClose();
      onDone?.();
    } catch (_e) {
      setErrMsg('Koneksi terputus saat membatalkan ajuan.');
    } finally {
      setBusy(false);
      setConfirming(false);
    }
  }

  const st = req ? depositStatusMeta(req.status) : null;

  return (
    <Modal title="Ajuan Setoran Menunggu CEO" onClose={onClose} closeDisabled={busy}>
      <div className="dep-stack">
        {loading && <div className="dep-hint">Memuat detail ajuan...</div>}
        {!loading && loadErr && (
          <div className="dep-stack">
            <div className="dep-err" role="alert">{loadErr}</div>
            <button type="button" className="dep-btn is-outline" onClick={loadDetail}>
              Coba lagi
            </button>
          </div>
        )}
        {!loading && !loadErr && req && (
          <>
            <div className="dep-box is-warn">
              <div className="dep-card-head">
                <span className={'dep-badge ' + st.cls}>{st.label}</span>
                <span className="dep-hint">{formatDateTimeWib(req.created_at)}</span>
              </div>
              <div className="dep-note-text">
                Serahkan uang fisik ke CEO untuk diverifikasi. Saldo akan berkurang setelah disetujui.
              </div>
            </div>

            <div className="dep-box">
              <div className="dep-kv">
                <span className="dep-kv-label">Saldo saat ajuan</span>
                <span className="dep-kv-val">{money(req.expected_cash_amount)}</span>
              </div>
              <div className="dep-kv">
                <span className="dep-kv-label">Total belanja laci</span>
                <span className="dep-kv-val">{money(req.requested_expense_total)}</span>
              </div>
              <div className="dep-kv is-total">
                <span className="dep-kv-label is-bold">Uang fisik disetor</span>
                <span className="dep-kv-val dep-text-green">
                  {money(req.expected_net_cash)}
                </span>
              </div>
              <ExpenseListMini items={items} formatMoney={money} />
              {req.worker_note && (
                <div className="dep-hint">{'Catatan: ' + req.worker_note}</div>
              )}
            </div>

            {req.status === 'pending' ? (
              <>
                <div>
                  <label className="dep-label" htmlFor="depCancelReason">
                    Alasan batal (jika ingin ubah)
                  </label>
                  <input
                    id="depCancelReason"
                    type="text"
                    className="dep-input"
                    maxLength={300}
                    disabled={busy}
                    placeholder="Opsional, mis: Salah catat belanja"
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                  />
                </div>
                {errMsg && <div className="dep-err" role="alert">{errMsg}</div>}
                {!confirming ? (
                  <button
                    type="button"
                    className="dep-btn is-danger"
                    disabled={busy}
                    onClick={() => setConfirming(true)}
                  >
                    Batalkan Ajuan
                  </button>
                ) : (
                  <div className="dep-box is-danger">
                    <div className="dep-note-text">
                      Batalkan ajuan setoran ini agar bisa mengajukan ulang?
                    </div>
                    <div className="dep-inline-row">
                      <button
                        type="button"
                        className="dep-btn is-outline"
                        disabled={busy}
                        onClick={() => setConfirming(false)}
                      >
                        Kembali
                      </button>
                      <button
                        type="button"
                        className="dep-btn is-danger"
                        disabled={busy}
                        onClick={handleCancel}
                      >
                        {busy ? 'Membatalkan...' : 'Ya, Batalkan'}
                      </button>
                    </div>
                  </div>
                )}
              </>
            ) : (
              <button type="button" className="dep-btn is-outline" onClick={onClose}>
                Tutup
              </button>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}

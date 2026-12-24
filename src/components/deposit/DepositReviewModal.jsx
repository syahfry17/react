import { useState, useEffect, useRef, useCallback } from 'react';
import Modal from '../Modal';
import {
  formatRupiah,
  parseRupiahInput,
  formatDateTimeWib,
  generateUuid,
} from '../../lib/helpers';
import {
  depositStatusMeta,
  parseDepositError,
  fetchWorkerFreshBalance,
} from '../../lib/depositApi';

export default function DepositReviewModal({
  client,
  requestId,
  workerName,
  onClose,
  onDone,
  onToast,
  onAuthError,
}) {
  const [loading, setLoading] = useState(true);
  const [loadErr, setLoadErr] = useState('');
  const [req, setReq] = useState(null);
  const [expenses, setExpenses] = useState([]);
  const [currentBalance, setCurrentBalance] = useState(0);
  const [cashInput, setCashInput] = useState('0');
  const [note, setNote] = useState('');
  const [confirmReject, setConfirmReject] = useState(false);
  const [errMsg, setErrMsg] = useState('');
  const [busyAction, setBusyAction] = useState('');
  const tokenRef = useRef(0);
  const draftRef = useRef({ key: null, sig: null });

  const loadData = useCallback(async () => {
    const token = ++tokenRef.current;
    setLoading(true);
    setLoadErr('');
    try {
      const [reqRes, expRes] = await Promise.all([
        client
          .from('deposit_requests')
          .select(
            'id, worker_id, expected_cash_amount, requested_expense_total, expected_net_cash, worker_note, status, created_at'
          )
          .eq('id', requestId)
          .maybeSingle(),
        client
          .from('drawer_expense_requests')
          .select('id, amount, item_note, status, created_at')
          .eq('deposit_request_id', requestId)
          .order('created_at', { ascending: true }),
      ]);
      if (token !== tokenRef.current) return;

      if (reqRes.error || !reqRes.data || expRes.error) {
        const err = reqRes.error || expRes.error;
        if (err) {
          const mapped = parseDepositError(err, 'Gagal memuat rincian ajuan setoran.');
          if (mapped.isAuth) {
            onAuthError?.();
            return;
          }
          setLoadErr(mapped.message);
        } else {
          setLoadErr('Ajuan setoran tidak ditemukan.');
        }
        setLoading(false);
        return;
      }

      const rData = reqRes.data;
      if (rData.status !== 'pending') {
        setReq(rData);
        setLoading(false);
        return;
      }

      const fresh = await fetchWorkerFreshBalance(client, rData.worker_id);
      if (token !== tokenRef.current) return;
      if (!fresh.ok || !fresh.info) {
        if (fresh.isAuth) {
          onAuthError?.();
          return;
        }
        setLoadErr(fresh.message || 'Gagal memeriksa saldo terbaru pekerja.');
        setLoading(false);
        return;
      }

      const bal = Math.round(Number(fresh.info.unremitted_amount || 0));
      const pendingExp = (Array.isArray(expRes.data) ? expRes.data : []).filter(
        (e) => e.status === 'pending'
      );
      const expSum = pendingExp.reduce((acc, e) => {
        const amt = Number(e.amount);
        return acc + (Number.isFinite(amt) && amt > 0 ? Math.round(amt) : 0);
      }, 0);
      const recommended = Math.max(0, Math.min(bal, bal - expSum));

      setReq(rData);
      setExpenses(pendingExp);
      setCurrentBalance(bal);
      setCashInput(String(recommended));
    } catch (_e) {
      if (token !== tokenRef.current) return;
      setLoadErr('Koneksi gagal saat membuka verifikasi.');
    } finally {
      if (token === tokenRef.current) setLoading(false);
    }
  }, [client, requestId, onAuthError]);

  useEffect(() => {
    loadData();
    return () => {
      tokenRef.current += 1;
    };
  }, [loadData]);

  const busy = busyAction !== '';
  const approvedExpIds = expenses.map((e) => e.id).sort();
  const expTotal = expenses.reduce((acc, e) => {
    const amt = Number(e.amount);
    return acc + (Number.isFinite(amt) && amt > 0 ? Math.round(amt) : 0);
  }, 0);

  const recommended = Math.max(0, currentBalance - expTotal);
  const parsedCash = parseRupiahInput(cashInput, 0, 1000000000);
  const cashVal = parsedCash.valid ? parsedCash.value : 0;
  const sisa = currentBalance - (cashVal + expTotal);
  const selisihAjuan = req
    ? cashVal - Math.max(0, Number(req.expected_cash_amount || 0) - expTotal)
    : 0;
  const changedBalance = req
    ? currentBalance !== Number(req.expected_cash_amount || 0)
    : false;

  async function handleApprove() {
    if (busy || !req) return;
    setErrMsg('');
    setConfirmReject(false);

    const parsed = parseRupiahInput(cashInput, 0, 1000000000);
    if (!parsed.valid) {
      setErrMsg(
        'Uang fisik diterima: ' +
          (parsed.empty ? 'Wajib diisi (isi 0 jika seluruhnya belanja laci).' : parsed.error)
      );
      return;
    }
    const cashAmt = parsed.value;
    if (cashAmt === 0 && approvedExpIds.length === 0) {
      setErrMsg('Nominal uang fisik diterima harus lebih dari Rp0.');
      return;
    }
    if (cashAmt + expTotal > currentBalance) {
      setErrMsg(
        'Total uang fisik + belanja (' +
          formatRupiah(cashAmt + expTotal) +
          ') melebihi saldo sekarang (' +
          formatRupiah(currentBalance) +
          '). Tekan Tolak Ajuan jika saldo berubah.'
      );
      return;
    }

    const rNote = note.trim();
    const sig = JSON.stringify({ requestId, cashAmt, approvedIds: approvedExpIds, note: rNote });
    if (!draftRef.current.key || draftRef.current.sig !== sig) {
      draftRef.current = { key: generateUuid(), sig };
    }

    setBusyAction('approve');
    try {
      const { data, error } = await client.rpc('approve_deposit_request', {
        p_request_id: requestId,
        p_idempotency_key: draftRef.current.key,
        p_cash_amount: cashAmt,
        p_approved_expense_ids: approvedExpIds,
        p_note: rNote || null,
      });
      if (error) {
        const mapped = parseDepositError(error, 'Gagal menyetujui ajuan setoran.');
        if (mapped.isAuth) {
          onAuthError?.();
          return;
        }
        setErrMsg(mapped.message);
        return;
      }
      draftRef.current = { key: null, sig: null };
      onToast?.(
        data && data.duplicate
          ? 'Setoran sudah disahkan sebelumnya.'
          : 'Setoran disetujui & saldo diperbarui.'
      );
      onClose();
      onDone?.();
    } catch (_e) {
      setErrMsg('Koneksi terputus. Tekan Setujui lagi — tidak akan tercatat ganda.');
    } finally {
      setBusyAction('');
    }
  }

  async function handleRejectConfirmed() {
    if (busy || !req) return;
    const reason = note.trim();
    if (reason.length < 3) {
      setConfirmReject(false);
      setErrMsg('Isi alasan penolakan minimal 3 karakter di kolom Catatan Verifikasi.');
      return;
    }
    setErrMsg('');
    setBusyAction('reject');
    try {
      const { error } = await client.rpc('reject_deposit_request', {
        p_request_id: requestId,
        p_reason: reason,
      });
      if (error) {
        const mapped = parseDepositError(error, 'Gagal menolak ajuan.');
        if (mapped.isAuth) {
          onAuthError?.();
          return;
        }
        setErrMsg(mapped.message);
        return;
      }
      onToast?.('Ajuan setoran ditolak.');
      onClose();
      onDone?.();
    } catch (_e) {
      setErrMsg('Koneksi terputus saat menolak ajuan.');
    } finally {
      setBusyAction('');
      setConfirmReject(false);
    }
  }

  return (
    <Modal title={'Verifikasi Setoran · ' + workerName} onClose={onClose} closeDisabled={busy}>
      <div className="dep-stack">
        {loading && <div className="dep-hint">Memuat rincian ajuan dan saldo terbaru...</div>}
        {!loading && loadErr && (
          <div className="dep-stack">
            <div className="dep-err" role="alert">{loadErr}</div>
            <button type="button" className="dep-btn is-outline" onClick={loadData}>
              Coba lagi
            </button>
          </div>
        )}
        {!loading && !loadErr && req && req.status !== 'pending' && (
          <div className="dep-stack">
            <div className="dep-box is-warn">
              <strong>
                {'Ajuan ini sudah berstatus: ' + depositStatusMeta(req.status).label}
              </strong>
              <div className="dep-hint">Muat ulang halaman untuk melihat saldo terbaru.</div>
            </div>
            <button
              type="button"
              className="dep-btn is-outline"
              onClick={() => {
                onClose();
                onDone?.();
              }}
            >
              Tutup
            </button>
          </div>
        )}

        {!loading && !loadErr && req && req.status === 'pending' && (
          <>
            <div className={'dep-box ' + (changedBalance ? 'is-warn' : '')}>
              <div className="dep-card-head">
                <span className="dep-badge is-pending">Menunggu Verifikasi</span>
                <span className="dep-hint">{formatDateTimeWib(req.created_at)}</span>
              </div>
              <div className="dep-kv">
                <span className="dep-kv-label">Saldo saat diajukan</span>
                <span className="dep-kv-val">{formatRupiah(req.expected_cash_amount)}</span>
              </div>
              <div className="dep-kv">
                <span className="dep-kv-label">Saldo sistem sekarang</span>
                <span className="dep-kv-val">{formatRupiah(currentBalance)}</span>
              </div>
              {changedBalance && (
                <div className="dep-warn-text">
                  Saldo berubah sejak ajuan dikirim (mungkin ada transaksi tunai baru). Pastikan uang fisik sesuai perhitungan.
                </div>
              )}
              {req.worker_note && (
                <div className="dep-hint">{'Catatan barista: ' + req.worker_note}</div>
              )}
            </div>

            <div>
              <span className="dep-label">Rincian Belanja Laci (diisi barista)</span>
              <div className="dep-box dep-box-compact">
                {expenses.length === 0 ? (
                  <div className="dep-hint">
                    Tidak ada potongan belanja laci (setoran tunai penuh).
                  </div>
                ) : (
                  <>
                    {expenses.map((item) => (
                      <div key={item.id} className="dep-kv">
                        <span className="dep-kv-label dep-wrap">
                          {item.item_note || 'Belanja'}
                        </span>
                        <strong className="dep-nowrap">{formatRupiah(item.amount)}</strong>
                      </div>
                    ))}
                    <div className="dep-kv is-total">
                      <span className="dep-kv-label is-bold">Total belanja laci</span>
                      <span className="dep-kv-val">{formatRupiah(expTotal)}</span>
                    </div>
                    <div className="dep-hint">
                      Dikelola barista. Jika ada catatan belanja salah, tekan Tolak Ajuan agar barista perbaiki &amp; ajukan ulang.
                    </div>
                  </>
                )}
              </div>
            </div>

            <div>
              <label className="dep-label" htmlFor="depReviewCash">
                Uang Fisik Diterima (Rp)
              </label>
              <input
                id="depReviewCash"
                type="text"
                inputMode="numeric"
                className="dep-input"
                disabled={busy}
                value={cashInput}
                placeholder="0 jika seluruhnya belanja laci"
                onChange={(e) => {
                  setCashInput(e.target.value);
                  setErrMsg('');
                }}
              />
            </div>

            <div
              className={
                'dep-box ' +
                (!parsedCash.valid || sisa < 0
                  ? 'is-danger'
                  : selisihAjuan !== 0
                    ? 'is-warn'
                    : 'is-highlight')
              }
            >
              {expTotal > 0 && (
                <div className="dep-kv">
                  <span className="dep-kv-label">Potongan belanja barista</span>
                  <span className="dep-kv-val">{formatRupiah(expTotal)}</span>
                </div>
              )}
              <div className="dep-kv">
                <span className="dep-kv-label">Rekomendasi uang fisik</span>
                <span className="dep-kv-val">{formatRupiah(recommended)}</span>
              </div>
              <div className="dep-kv">
                <span className="dep-kv-label">Selisih dari ajuan barista</span>
                <span className="dep-kv-val">
                  {!parsedCash.valid
                    ? 'Periksa angka'
                    : selisihAjuan === 0
                      ? 'Pas (Rp0)'
                      : (selisihAjuan < 0 ? 'Kurang ' : 'Lebih ') +
                        formatRupiah(Math.abs(selisihAjuan))}
                </span>
              </div>
              <div className="dep-kv is-total">
                <span className="dep-kv-label is-bold">Sisa belum disetor nanti</span>
                <span
                  className={
                    'dep-kv-val ' +
                    (!parsedCash.valid || sisa < 0
                      ? 'dep-text-red'
                      : sisa > 0
                        ? 'dep-text-amber'
                        : 'dep-text-green')
                  }
                >
                  {!parsedCash.valid
                    ? 'Periksa angka'
                    : sisa < 0
                      ? 'Melebihi saldo!'
                      : formatRupiah(sisa)}
                </span>
              </div>
            </div>

            <div>
              <label className="dep-label" htmlFor="depReviewNote">
                Catatan Verifikasi / Alasan Tolak
              </label>
              <textarea
                id="depReviewNote"
                className="dep-textarea"
                maxLength={300}
                disabled={busy}
                placeholder="WAJIB diisi min. 3 huruf jika menolak ajuan"
                value={note}
                onChange={(e) => {
                  setNote(e.target.value);
                  setErrMsg('');
                }}
              />
            </div>

            {errMsg && <div className="dep-err" role="alert">{errMsg}</div>}

            <button
              type="button"
              className="dep-btn is-primary"
              disabled={busy}
              onClick={handleApprove}
            >
              {busyAction === 'approve' ? 'Menyimpan...' : 'Setujui & Simpan Setoran'}
            </button>

            {!confirmReject ? (
              <button
                type="button"
                className="dep-btn is-danger"
                disabled={busy}
                onClick={() => {
                  if (note.trim().length < 3) {
                    setErrMsg('Isi alasan penolakan minimal 3 karakter di kolom Catatan Verifikasi.');
                    return;
                  }
                  setErrMsg('');
                  setConfirmReject(true);
                }}
              >
                Tolak Ajuan
              </button>
            ) : (
              <div className="dep-box is-danger">
                <div className="dep-note-text">
                  {'Tolak ajuan setoran dari ' + workerName + '? Barista perlu mengajukan ulang.'}
                </div>
                <div className="dep-inline-row">
                  <button
                    type="button"
                    className="dep-btn is-outline"
                    disabled={busy}
                    onClick={() => setConfirmReject(false)}
                  >
                    Batal
                  </button>
                  <button
                    type="button"
                    className="dep-btn is-danger"
                    disabled={busy}
                    onClick={handleRejectConfirmed}
                  >
                    {busyAction === 'reject' ? 'Menolak...' : 'Ya, Tolak Ajuan'}
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}

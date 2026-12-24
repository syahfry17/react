import { useState, useEffect, useRef, useCallback } from 'react';
import Modal from '../Modal';
import { formatRupiah, parseRupiahInput, generateUuid } from '../../lib/helpers';
import { parseDepositError, fetchWorkerFreshBalance } from '../../lib/depositApi';

export default function DepositManualModal({
  client,
  workerInfo,
  onSwitchModal,
  onClose,
  onDone,
  onToast,
  onAuthError,
}) {
  const [loading, setLoading] = useState(true);
  const [loadErr, setLoadErr] = useState('');
  const [baseUnremitted, setBaseUnremitted] = useState(0);
  const [legacyExpenses, setLegacyExpenses] = useState([]);
  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const [amountInput, setAmountInput] = useState('0');
  const [note, setNote] = useState('');
  const [errMsg, setErrMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const tokenRef = useRef(0);
  const draftRef = useRef({ key: null, sig: null });

  const workerId = workerInfo && workerInfo.worker_id;
  const workerName = (workerInfo && workerInfo.full_name) || 'Barista';

  const loadData = useCallback(async () => {
    if (!workerId) return;
    const token = ++tokenRef.current;
    setLoading(true);
    setLoadErr('');
    try {
      const [fresh, legExpRes] = await Promise.all([
        fetchWorkerFreshBalance(client, workerId),
        client
          .from('drawer_expense_requests')
          .select('id, amount, item_note, created_at')
          .eq('worker_id', workerId)
          .eq('status', 'pending')
          .is('deposit_request_id', null)
          .order('created_at', { ascending: false }),
      ]);
      if (token !== tokenRef.current) return;

      if (!fresh.ok || !fresh.info) {
        if (fresh.isAuth) {
          onAuthError?.();
          return;
        }
        setLoadErr(fresh.message || 'Gagal memuat saldo terbaru.');
        setLoading(false);
        return;
      }

      if (fresh.info.pending_request_id) {
        onSwitchModal({
          type: 'review',
          requestId: fresh.info.pending_request_id,
          workerName,
        });
        return;
      }

      if (legExpRes.error) {
        const mapped = parseDepositError(
          legExpRes.error,
          'Gagal memuat daftar belanja laci lama.'
        );
        if (mapped.isAuth) {
          onAuthError?.();
          return;
        }
        setLoadErr(mapped.message);
        setLoading(false);
        return;
      }

      const bal = Math.max(0, Math.round(Number(fresh.info.unremitted_amount || 0)));
      setBaseUnremitted(bal);
      setAmountInput(String(bal));
      setLegacyExpenses(Array.isArray(legExpRes.data) ? legExpRes.data : []);
      setSelectedIds(new Set());
    } catch (_e) {
      if (token !== tokenRef.current) return;
      setLoadErr('Koneksi gagal saat memuat form setoran.');
    } finally {
      if (token === tokenRef.current) setLoading(false);
    }
  }, [client, workerId, workerName, onSwitchModal, onAuthError]);

  useEffect(() => {
    loadData();
    return () => {
      tokenRef.current += 1;
    };
  }, [loadData]);

  const expSum = legacyExpenses
    .filter((e) => selectedIds.has(e.id))
    .reduce((acc, e) => {
      const amt = Number(e.amount);
      return acc + (Number.isFinite(amt) && amt > 0 ? Math.round(amt) : 0);
    }, 0);
  const parsed = parseRupiahInput(amountInput, 0, 1000000000);
  const cashVal = parsed.valid ? parsed.value : 0;
  const sisa = baseUnremitted - (cashVal + expSum);

  function toggleExpense(id, checked) {
    if (busy) return;
    const next = new Set(selectedIds);
    if (checked) next.add(id);
    else next.delete(id);
    const nextExp = legacyExpenses
      .filter((e) => next.has(e.id))
      .reduce((acc, e) => {
        const amt = Number(e.amount);
        return acc + (Number.isFinite(amt) && amt > 0 ? Math.round(amt) : 0);
      }, 0);
    setSelectedIds(next);
    setAmountInput(String(Math.max(0, baseUnremitted - nextExp)));
    setErrMsg('');
  }

  async function handleSave() {
    if (busy || !workerId) return;
    setErrMsg('');
    const p = parseRupiahInput(amountInput, 0, 1000000000);
    if (!p.valid) {
      setErrMsg('Nominal setoran: ' + (p.empty ? 'Wajib diisi.' : p.error));
      return;
    }
    const cashAmt = p.value;
    const expIds = Array.from(selectedIds).sort();
    if (cashAmt === 0 && expIds.length === 0) {
      setErrMsg('Isi nominal setoran lebih dari Rp0 atau centang belanja lama.');
      return;
    }
    if (cashAmt + expSum > baseUnremitted) {
      setErrMsg('Melebihi saldo belum disetor (' + formatRupiah(baseUnremitted) + ').');
      return;
    }
    const noteVal = note.trim();
    const sig = JSON.stringify({ workerId, cashAmt, expIds, noteVal });
    if (!draftRef.current.key || draftRef.current.sig !== sig) {
      draftRef.current = { key: generateUuid(), sig };
    }

    setBusy(true);
    try {
      const { data, error } = await client.rpc('settle_worker_drawer', {
        p_worker_id: workerId,
        p_cash_amount: cashAmt,
        p_expense_ids: expIds,
        p_note: noteVal || null,
        p_idempotency_key: draftRef.current.key,
      });
      if (error) {
        const mapped = parseDepositError(error, 'Gagal menyimpan setoran.');
        if (mapped.isAuth) {
          onAuthError?.();
          return;
        }
        setErrMsg(mapped.message);
        return;
      }
      draftRef.current = { key: null, sig: null };
      onToast?.(data && data.duplicate ? 'Setoran sudah tercatat sebelumnya.' : 'Setoran tersimpan.');
      onClose();
      onDone?.();
    } catch (_e) {
      setErrMsg('Koneksi terputus. Tekan Simpan lagi — tidak akan tercatat ganda.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title={'Catat Setoran · ' + workerName} onClose={onClose} closeDisabled={busy}>
      <div className="dep-stack">
        {loading && <div className="dep-hint">Memuat saldo terbaru &amp; belanja laci lama...</div>}
        {!loading && loadErr && (
          <div className="dep-stack">
            <div className="dep-err" role="alert">{loadErr}</div>
            <button type="button" className="dep-btn is-outline" onClick={loadData}>
              Coba lagi
            </button>
          </div>
        )}
        {!loading && !loadErr && (
          <>
            <div className="dep-hint">
              Gunakan ini jika barista menyetor langsung tanpa lewat tombol Ajukan Setoran.
            </div>

            {legacyExpenses.length > 0 && (
              <div>
                <span className="dep-label">Belanja Laci Lama (pending tanpa ajuan)</span>
                <div className="dep-box dep-box-compact">
                  {legacyExpenses.map((item) => (
                    <label key={item.id} className="dep-check-row">
                      <span className="dep-check-left">
                        <input
                          type="checkbox"
                          disabled={busy}
                          checked={selectedIds.has(item.id)}
                          onChange={(e) => toggleExpense(item.id, e.target.checked)}
                        />
                        <span>{item.item_note || 'Belanja laci'}</span>
                      </span>
                      <strong className="dep-nowrap">{formatRupiah(item.amount)}</strong>
                    </label>
                  ))}
                </div>
              </div>
            )}

            <div>
              <label className="dep-label" htmlFor="depManualAmt">
                Nominal Setoran Fisik (Rp)
              </label>
              <input
                id="depManualAmt"
                type="text"
                inputMode="numeric"
                className="dep-input"
                disabled={busy}
                placeholder="Contoh: 50000"
                value={amountInput}
                onChange={(e) => {
                  setAmountInput(e.target.value);
                  setErrMsg('');
                }}
              />
            </div>

            <div className={'dep-box ' + (!parsed.valid || sisa < 0 ? 'is-danger' : 'is-highlight')}>
              <div className="dep-kv">
                <span className="dep-kv-label">Saldo belum disetor</span>
                <span className="dep-kv-val">{formatRupiah(baseUnremitted)}</span>
              </div>
              {expSum > 0 && (
                <div className="dep-kv">
                  <span className="dep-kv-label">Belanja lama dipilih</span>
                  <span className="dep-kv-val">{formatRupiah(expSum)}</span>
                </div>
              )}
              <div className="dep-kv is-total">
                <span className="dep-kv-label is-bold">Sisa belum disetor nanti</span>
                <span className={'dep-kv-val ' + (!parsed.valid || sisa < 0 ? 'dep-text-red' : 'dep-text-green')}>
                  {!parsed.valid
                    ? 'Periksa angka'
                    : sisa < 0
                      ? 'Melebihi saldo!'
                      : formatRupiah(sisa)}
                </span>
              </div>
            </div>

            <div>
              <label className="dep-label" htmlFor="depManualNote">
                Catatan (Opsional)
              </label>
              <input
                id="depManualNote"
                type="text"
                className="dep-input"
                maxLength={300}
                disabled={busy}
                placeholder="Catatan (opsional, mis: Setoran langsung)"
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
            </div>

            {errMsg && <div className="dep-err" role="alert">{errMsg}</div>}

            <button
              type="button"
              className="dep-btn is-primary"
              disabled={busy}
              onClick={handleSave}
            >
              {busy ? 'Menyimpan...' : 'Simpan Setoran'}
            </button>
          </>
        )}
      </div>
    </Modal>
  );
}

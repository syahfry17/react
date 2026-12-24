import { useState, useEffect, useRef, useCallback } from 'react';
import Modal from '../Modal';
import { formatRupiah, parseRupiahInput, generateUuid } from '../../lib/helpers';
import { parseDepositError, fetchWorkerFreshBalance } from '../../lib/depositApi';

export default function DepositSubmitModal({
  client,
  workerId,
  workerName,
  onSwitchModal,
  onClose,
  onDone,
  onToast,
  onAuthError,
}) {
  const [loading, setLoading] = useState(true);
  const [loadErr, setLoadErr] = useState('');
  const [accumAmt, setAccumAmt] = useState(0);
  const [rows, setRows] = useState([]);
  const [workerNote, setWorkerNote] = useState('');
  const [errMsg, setErrMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const nextRowIdRef = useRef(1);
  const tokenRef = useRef(0);
  const draftRef = useRef({ key: null, sig: null });

  const loadBalance = useCallback(async () => {
    const token = ++tokenRef.current;
    setLoading(true);
    setLoadErr('');
    const fresh = await fetchWorkerFreshBalance(client, workerId);
    if (token !== tokenRef.current) return;
    if (!fresh.ok) {
      if (fresh.isAuth) {
        onAuthError?.();
        return;
      }
      setLoadErr(fresh.message || 'Gagal mengambil saldo terbaru dari server.');
      setLoading(false);
      return;
    }
    if (!fresh.info) {
      setLoadErr('Data saldo pekerja tidak ditemukan.');
      setLoading(false);
      return;
    }
    if (fresh.info.pending_request_id) {
      onSwitchModal({
        type: 'workerPending',
        requestId: fresh.info.pending_request_id,
      });
      return;
    }
    setAccumAmt(Math.max(0, Math.round(Number(fresh.info.unremitted_amount || 0))));
    setLoading(false);
  }, [client, workerId, onSwitchModal, onAuthError]);

  useEffect(() => {
    loadBalance();
    return () => {
      tokenRef.current += 1;
    };
  }, [loadBalance]);

  const hasInvalidRow = rows.some((r) => {
    const raw = String(r.amount || '').trim();
    if (!raw) return false;
    return !parseRupiahInput(raw, 1, 100000000).valid;
  });

  const expTotal = rows.reduce((sum, r) => {
    const p = parseRupiahInput(r.amount, 1, 100000000);
    return sum + (p.valid ? p.value : 0);
  }, 0);
  const estNet = accumAmt - expTotal;

  async function handleSubmit() {
    if (busy) return;
    setErrMsg('');
    const payloadItems = [];
    let totalExp = 0;

    for (let i = 0; i < rows.length; i += 1) {
      const rNote = String(rows[i].note || '').trim();
      const rAmtRaw = String(rows[i].amount || '').trim();
      if (rNote === '' && rAmtRaw === '') continue;
      if (rNote.length < 2) {
        setErrMsg('Item belanja #' + (i + 1) + ': isi keterangan minimal 2 huruf.');
        return;
      }
      const parsed = parseRupiahInput(rAmtRaw, 1, 100000000);
      if (!parsed.valid) {
        setErrMsg('Item "' + rNote + '": ' + parsed.error);
        return;
      }
      payloadItems.push({ item_note: rNote, amount: parsed.value });
      totalExp += parsed.value;
    }

    if (totalExp > accumAmt) {
      setErrMsg(
        'Total belanja laci (' +
          formatRupiah(totalExp) +
          ') melebihi saldo belum disetor (' +
          formatRupiah(accumAmt) +
          ').'
      );
      return;
    }

    const wNote = workerNote.trim();
    const sig = JSON.stringify({ items: payloadItems, note: wNote });
    if (!draftRef.current.key || draftRef.current.sig !== sig) {
      draftRef.current = { key: generateUuid(), sig };
    }

    setBusy(true);
    try {
      const { data, error } = await client.rpc('submit_deposit_request', {
        p_idempotency_key: draftRef.current.key,
        p_items: payloadItems,
        p_worker_note: wNote || null,
      });
      if (error) {
        const mapped = parseDepositError(error, 'Gagal mengirim ajuan setoran.');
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
          ? 'Ajuan sebelumnya sudah tercatat.'
          : 'Ajuan setoran terkirim ke CEO.'
      );
      onClose();
      onDone?.();
    } catch (_e) {
      setErrMsg('Koneksi terputus. Tekan Kirim lagi — tidak akan tercatat ganda.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title={'Ajukan Setoran · ' + workerName} onClose={onClose} closeDisabled={busy}>
      <div className="dep-stack">
        {loading && <div className="dep-hint">Mengambil saldo terbaru dari server...</div>}

        {!loading && loadErr && (
          <div className="dep-stack">
            <div className="dep-err" role="alert">{loadErr}</div>
            <button type="button" className="dep-btn is-outline" onClick={loadBalance}>
              Coba lagi
            </button>
          </div>
        )}

        {!loading && !loadErr && accumAmt <= 0 && (
          <div className="dep-stack">
            <div className="dep-box">
              <strong>Saldo belum disetor saat ini Rp0.</strong>
              <div className="dep-hint">
                Belum ada uang tunai yang perlu diajukan ke CEO.
              </div>
            </div>
            <button type="button" className="dep-btn is-outline" onClick={onClose}>
              Tutup
            </button>
          </div>
        )}

        {!loading && !loadErr && accumAmt > 0 && (
          <>
            <div className="dep-hint">
              Nominal setoran terkunci sesuai saldo tunai saat ini. Tambahkan belanja laci jika ada yang dibayar pakai uang laci. Pengesahan akhir tetap di CEO.
            </div>

            <div>
              <label className="dep-label" htmlFor="depLockedAmt">
                Saldo Belum Disetor (Terkunci)
              </label>
              <input
                id="depLockedAmt"
                type="text"
                className="dep-input"
                readOnly
                value={formatRupiah(accumAmt)}
              />
            </div>

            <div className="dep-stack">
              <span className="dep-label">Potongan Belanja Laci (Opsional)</span>
              {rows.length === 0 && (
                <div className="dep-hint">
                  Tidak ada potongan belanja laci. Seluruh saldo akan disetor tunai.
                </div>
              )}
              {rows.map((row, idx) => (
                <div key={row.id} className="dep-item-row">
                  <input
                    type="text"
                    className="dep-input dep-item-note"
                    placeholder="Contoh: 1 kg gula / Es batu"
                    maxLength={300}
                    disabled={busy}
                    value={row.note}
                    aria-label={'Nama belanja ' + (idx + 1)}
                    onChange={(e) => {
                      const val = e.target.value;
                      setRows((prev) =>
                        prev.map((item) => (item.id === row.id ? { ...item, note: val } : item))
                      );
                    }}
                  />
                  <input
                    type="text"
                    inputMode="numeric"
                    className="dep-input dep-item-amt"
                    placeholder="Rp (mis 15000)"
                    disabled={busy}
                    value={row.amount}
                    aria-label={'Nominal belanja ' + (idx + 1)}
                    onChange={(e) => {
                      const val = e.target.value;
                      setRows((prev) =>
                        prev.map((item) => (item.id === row.id ? { ...item, amount: val } : item))
                      );
                    }}
                  />
                  <button
                    type="button"
                    className="dep-item-del"
                    disabled={busy}
                    aria-label={'Hapus item ' + (idx + 1)}
                    onClick={() => setRows((prev) => prev.filter((item) => item.id !== row.id))}
                  >
                    ×
                  </button>
                </div>
              ))}
              <button
                type="button"
                className="dep-btn is-dashed"
                disabled={busy}
                onClick={() => {
                  if (rows.length >= 30) {
                    setErrMsg('Maksimal 30 item belanja per ajuan.');
                    return;
                  }
                  setErrMsg('');
                  setRows((prev) => [
                    ...prev,
                    { id: nextRowIdRef.current++, note: '', amount: '' },
                  ]);
                }}
              >
                + Tambah Belanja Laci (Opsional)
              </button>
            </div>

            <div className={'dep-box ' + (estNet < 0 || hasInvalidRow ? 'is-danger' : 'is-highlight')}>
              <div className="dep-kv">
                <span className="dep-kv-label">Saldo belum disetor (terkunci)</span>
                <span className="dep-kv-val">{formatRupiah(accumAmt)}</span>
              </div>
              <div className="dep-kv">
                <span className="dep-kv-label">Total belanja laci</span>
                <span className="dep-kv-val">{hasInvalidRow ? 'Periksa angka' : formatRupiah(expTotal)}</span>
              </div>
              <div className="dep-kv is-total">
                <span className="dep-kv-label is-bold">Uang fisik yang disetor</span>
                <span className={'dep-kv-val ' + (estNet < 0 || hasInvalidRow ? 'dep-text-red' : 'dep-text-green')}>
                  {hasInvalidRow
                    ? 'Periksa angka'
                    : estNet < 0
                      ? 'Melebihi saldo!'
                      : formatRupiah(estNet)}
                </span>
              </div>
            </div>

            <div>
              <label className="dep-label" htmlFor="depWorkerNote">
                Catatan untuk CEO (Opsional)
              </label>
              <textarea
                id="depWorkerNote"
                className="dep-textarea"
                maxLength={300}
                disabled={busy}
                placeholder="Opsional, mis: Uang dititipkan di laci bawah"
                value={workerNote}
                onChange={(e) => setWorkerNote(e.target.value)}
              />
            </div>

            {errMsg && <div className="dep-err" role="alert">{errMsg}</div>}

            <button
              type="button"
              className="dep-btn is-teal"
              disabled={busy}
              onClick={handleSubmit}
            >
              {busy ? 'Mengirim...' : 'Kirim Ajuan Setoran'}
            </button>
          </>
        )}
      </div>
    </Modal>
  );
}

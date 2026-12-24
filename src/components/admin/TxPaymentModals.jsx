import { useState, useRef, useMemo } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import Modal from '../Modal';
import MethodSelector from '../MethodSelector';
import * as H from '../../lib/helpers';
import { hasStaticQris, buildDynamicQris } from '../../lib/qris';

export function FullPayModal({
  client,
  tx,
  onBack,
  onClose,
  onDone,
  onToast,
  onAuthError,
}) {
  const rem = Math.max(0, Math.round(Number(tx.remaining_amount || 0)));
  const [method, setMethod] = useState('cash');
  const [errMsg, setErrMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const draftRef = useRef({ key: null, sig: null });

  async function handleConfirm() {
    if (busy || rem <= 0) return;
    setErrMsg('');
    const sig = JSON.stringify({ txId: tx.id, amount: rem, method });
    if (!draftRef.current.key || draftRef.current.sig !== sig) {
      draftRef.current = { key: H.generateUuid(), sig };
    }
    setBusy(true);
    try {
      const { error } = await client.rpc('record_payment', {
        p_idempotency_key: draftRef.current.key,
        p_transaction_id: tx.id,
        p_amount: rem,
        p_note: null,
        p_payment_method: method,
      });
      if (error) {
        const mapped = H.mapRpcError(error);
        if (mapped.isAuth) {
          onAuthError?.();
          return;
        }
        setErrMsg(mapped.message);
        return;
      }
      draftRef.current = { key: null, sig: null };
      onToast?.('Pembayaran lunas berhasil dicatat.');
      onDone?.();
    } catch (_e) {
      setErrMsg('Koneksi terputus. Tekan Konfirmasi lagi — tidak akan tercatat ganda.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title="Tandai Lunas" onClose={onClose} closeDisabled={busy}>
      <div className="adm-form-stack">
        <div className="dep-box is-highlight">
          <div className="dep-kv">
            <span className="dep-kv-label">No. Nota</span>
            <span className="dep-kv-val">{tx.transaction_number || '-'}</span>
          </div>
          <div className="dep-kv">
            <span className="dep-kv-label">Pembeli</span>
            <span className="dep-kv-val">{tx.buyer_name || '-'}</span>
          </div>
          <div className="dep-kv is-total">
            <span className="dep-kv-label is-bold">Jumlah Pelunasan</span>
            <span className="dep-kv-val dep-text-green">{H.formatRupiah(rem)}</span>
          </div>
        </div>

        <div>
          <span className="dep-label">Metode Pembayaran</span>
          <MethodSelector value={method} onChange={setMethod} disabled={busy} />
        </div>

        {method === 'qris' && (
          <div className="dep-hint">
            Pastikan dana QRIS sudah masuk ke rekening/e-wallet toko sebelum mengonfirmasi lunas.
          </div>
        )}

        {errMsg && <div className="dep-err" role="alert">{errMsg}</div>}

        <div className="dep-inline-row">
          <button type="button" className="dep-btn is-outline" disabled={busy} onClick={onBack}>
            Kembali
          </button>
          <button type="button" className="dep-btn is-primary" disabled={busy} onClick={handleConfirm}>
            {busy ? 'Menyimpan...' : 'Konfirmasi Lunas'}
          </button>
        </div>
      </div>
    </Modal>
  );
}

export function InstallmentModal({
  client,
  tx,
  onBack,
  onClose,
  onDone,
  onToast,
  onAuthError,
}) {
  const rem = Math.max(0, Math.round(Number(tx.remaining_amount || 0)));
  const [amountInput, setAmountInput] = useState('');
  const [method, setMethod] = useState('cash');
  const [note, setNote] = useState('');
  const [errMsg, setErrMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const draftRef = useRef({ key: null, sig: null });

  const parsed = H.parseRupiahInput(amountInput, 1, rem);
  const qrStaticOk = hasStaticQris();
  const qrPreview = useMemo(() => {
    if (method !== 'qris' || !qrStaticOk || !parsed.valid) return null;
    try {
      return { ok: true, payload: buildDynamicQris(parsed.value) };
    } catch (e) {
      return { ok: false, error: e.message || 'Gagal membuat QRIS.' };
    }
  }, [method, qrStaticOk, parsed.valid, parsed.value]);

  async function handleSave() {
    if (busy) return;
    setErrMsg('');
    if (!parsed.valid) {
      setErrMsg(parsed.error);
      return;
    }
    const noteVal = note.trim() || null;
    if (noteVal && noteVal.length > 300) {
      setErrMsg('Catatan maksimal 300 karakter.');
      return;
    }

    const sig = JSON.stringify({ txId: tx.id, amount: parsed.value, method, note: noteVal });
    if (!draftRef.current.key || draftRef.current.sig !== sig) {
      draftRef.current = { key: H.generateUuid(), sig };
    }

    setBusy(true);
    try {
      const { error } = await client.rpc('record_payment', {
        p_idempotency_key: draftRef.current.key,
        p_transaction_id: tx.id,
        p_amount: parsed.value,
        p_note: noteVal,
        p_payment_method: method,
      });
      if (error) {
        const mapped = H.mapRpcError(error);
        if (mapped.isAuth) {
          onAuthError?.();
          return;
        }
        setErrMsg(mapped.message);
        return;
      }
      draftRef.current = { key: null, sig: null };
      onToast?.('Pembayaran cicilan berhasil dicatat.');
      onDone?.();
    } catch (_e) {
      setErrMsg('Koneksi terputus. Tekan Simpan lagi — tidak akan tercatat ganda.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title="Bayar Sebagian / Cicil" onClose={onClose} closeDisabled={busy}>
      <div className="adm-form-stack">
        <div className="dep-box">
          <div className="dep-kv">
            <span className="dep-kv-label">Sisa Tagihan Saat Ini</span>
            <span className="dep-kv-val dep-text-red">{H.formatRupiah(rem)}</span>
          </div>
        </div>

        <div className="field">
          <label className="dep-label" htmlFor="admInstAmt">Nominal Dibayar (Rp)</label>
          <input
            id="admInstAmt"
            type="text"
            inputMode="numeric"
            className="dep-input"
            disabled={busy}
            placeholder={`Maksimal ${H.formatRupiah(rem)}`}
            value={amountInput}
            onChange={(e) => {
              setAmountInput(e.target.value);
              setErrMsg('');
            }}
          />
        </div>

        <div>
          <span className="dep-label">Metode Pembayaran</span>
          <MethodSelector value={method} onChange={setMethod} disabled={busy} />
        </div>

        {method === 'qris' && qrPreview && qrPreview.ok && (
          <div className="adm-qris-box">
            <QRCodeSVG value={qrPreview.payload} size={190} level="M" includeMargin />
            <div className="dep-hint">{`QRIS dinamis: ${H.formatRupiah(parsed.value)}`}</div>
          </div>
        )}
        {method === 'qris' && qrPreview && !qrPreview.ok && (
          <div className="dep-err" role="alert">{qrPreview.error}</div>
        )}

        <div className="field">
          <label className="dep-label" htmlFor="admInstNote">Catatan (Opsional)</label>
          <input
            id="admInstNote"
            type="text"
            className="dep-input"
            maxLength={300}
            disabled={busy}
            placeholder="Mis: Titip via transfer"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </div>

        {errMsg && <div className="dep-err" role="alert">{errMsg}</div>}

        <div className="dep-inline-row">
          <button type="button" className="dep-btn is-outline" disabled={busy} onClick={onBack}>
            Kembali
          </button>
          <button type="button" className="dep-btn is-primary" disabled={busy} onClick={handleSave}>
            {busy ? 'Menyimpan...' : 'Simpan Bayar'}
          </button>
        </div>
      </div>
    </Modal>
  );
}

export function QrisPayModal({
  client,
  tx,
  onBack,
  onClose,
  onDone,
  onToast,
  onAuthError,
}) {
  const rem = Math.max(0, Math.round(Number(tx.remaining_amount || 0)));
  const [amountInput, setAmountInput] = useState(String(rem));
  const [errMsg, setErrMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const draftRef = useRef({ key: null, sig: null });

  const qrStaticOk = hasStaticQris();
  const parsed = H.parseRupiahInput(amountInput, 1, rem);

  const qrResult = useMemo(() => {
    if (!qrStaticOk) return { ok: false, error: 'Data QRIS statis belum dikonfigurasi di src/lib/qris.js.' };
    if (!parsed.valid) return { ok: false, error: parsed.error };
    try {
      return { ok: true, payload: buildDynamicQris(parsed.value) };
    } catch (e) {
      return { ok: false, error: e.message || 'Gagal membentuk kode QRIS.' };
    }
  }, [qrStaticOk, parsed.valid, parsed.value]);

  async function handleConfirmQris() {
    if (busy || !parsed.valid || !qrResult.ok) return;
    setErrMsg('');
    const amt = parsed.value;
    const sig = JSON.stringify({ txId: tx.id, amount: amt, method: 'qris' });
    if (!draftRef.current.key || draftRef.current.sig !== sig) {
      draftRef.current = { key: H.generateUuid(), sig };
    }

    setBusy(true);
    try {
      const { error } = await client.rpc('record_payment', {
        p_idempotency_key: draftRef.current.key,
        p_transaction_id: tx.id,
        p_amount: amt,
        p_note: null,
        p_payment_method: 'qris',
      });
      if (error) {
        const mapped = H.mapRpcError(error);
        if (mapped.isAuth) {
          onAuthError?.();
          return;
        }
        setErrMsg(mapped.message);
        return;
      }
      draftRef.current = { key: null, sig: null };
      onToast?.('Pembayaran QRIS berhasil dicatat.');
      onDone?.();
    } catch (_e) {
      setErrMsg('Koneksi terputus. Tekan Konfirmasi lagi — tidak akan tercatat ganda.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title="QRIS Dinamis" onClose={onClose} closeDisabled={busy}>
      <div className="adm-form-stack">
        <div className="field">
          <label className="dep-label" htmlFor="admQrisAmt">Nominal Tagihan QRIS (Rp)</label>
          <input
            id="admQrisAmt"
            type="text"
            inputMode="numeric"
            className="dep-input"
            disabled={busy}
            value={amountInput}
            onChange={(e) => {
              setAmountInput(e.target.value);
              setErrMsg('');
            }}
          />
          <div className="dep-hint">{`Sisa tagihan nota: ${H.formatRupiah(rem)}`}</div>
        </div>

        {qrResult.ok ? (
          <div className="adm-qris-box">
            <QRCodeSVG value={qrResult.payload} size={220} level="M" includeMargin />
            <div className="dep-amount-green">{H.formatRupiah(parsed.value)}</div>
            <div className="dep-hint" style={{ textAlign: 'center' }}>
              Minta pelanggan scan QR di atas. Pastikan notifikasi uang masuk sudah diterima sebelum menekan tombol konfirmasi.
            </div>
          </div>
        ) : (
          <div className="dep-err" role="alert">{qrResult.error}</div>
        )}

        {errMsg && <div className="dep-err" role="alert">{errMsg}</div>}

        <div className="dep-inline-row">
          <button type="button" className="dep-btn is-outline" disabled={busy} onClick={onBack}>
            Kembali
          </button>
          <button
            type="button"
            className="dep-btn is-teal"
            disabled={busy || !qrResult.ok}
            onClick={handleConfirmQris}
          >
            {busy ? 'Menyimpan...' : 'Uang QRIS Masuk'}
          </button>
        </div>
      </div>
    </Modal>
  );
}

export function VoidPaymentModal({
  client,
  tx,
  payment,
  onBack,
  onClose,
  onDone,
  onToast,
  onAuthError,
}) {
  const [reason, setReason] = useState('');
  const [errMsg, setErrMsg] = useState('');
  const [busy, setBusy] = useState(false);

  async function handleVoid() {
    if (busy) return;
    setErrMsg('');
    const r = reason.trim();
    if (r.length < 3 || r.length > 300) {
      setErrMsg('Alasan pembatalan pembayaran wajib diisi (3–300 karakter).');
      return;
    }
    setBusy(true);
    try {
      const { error } = await client.rpc('void_payment', {
        p_payment_id: payment.id,
        p_expected_tx_version: tx.version,
        p_reason: r,
      });
      if (error) {
        const mapped = H.mapRpcError(error);
        if (mapped.isAuth) {
          onAuthError?.();
          return;
        }
        setErrMsg(mapped.message);
        return;
      }
      onToast?.('Pembayaran berhasil dibatalkan (void).');
      onDone?.();
    } catch (_e) {
      setErrMsg('Koneksi terputus saat membatalkan pembayaran.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title="Void Pembayaran" onClose={onClose} closeDisabled={busy}>
      <div className="adm-form-stack">
        <div className="dep-box is-danger">
          <div className="dep-kv">
            <span className="dep-kv-label">Nominal</span>
            <span className="dep-kv-val dep-text-red">{H.formatRupiah(payment.amount)}</span>
          </div>
          <div className="dep-kv">
            <span className="dep-kv-label">Metode</span>
            <span className="dep-kv-val">{H.paymentMethodLabel(payment.payment_method)}</span>
          </div>
          <div className="dep-kv">
            <span className="dep-kv-label">Waktu Terima</span>
            <span className="dep-kv-val">{H.formatDateTimeWib(payment.received_at)}</span>
          </div>
        </div>

        <div className="field">
          <label className="dep-label" htmlFor="admVoidReason">Alasan Void (Wajib)</label>
          <textarea
            id="admVoidReason"
            className="adm-textarea"
            maxLength={300}
            disabled={busy}
            placeholder="Contoh: Salah tekan nominal / transfer batal"
            value={reason}
            onChange={(e) => {
              setReason(e.target.value);
              setErrMsg('');
            }}
          />
        </div>

        {errMsg && <div className="dep-err" role="alert">{errMsg}</div>}

        <div className="dep-inline-row">
          <button type="button" className="dep-btn is-outline" disabled={busy} onClick={onBack}>
            Kembali
          </button>
          <button type="button" className="dep-btn is-danger" disabled={busy} onClick={handleVoid}>
            {busy ? 'Memproses...' : 'Ya, Void Bayar'}
          </button>
        </div>
      </div>
    </Modal>
  );
}

export function CancelTxModal({
  client,
  tx,
  validPayCount,
  onBack,
  onClose,
  onDone,
  onToast,
  onAuthError,
}) {
  const [reason, setReason] = useState('');
  const [errMsg, setErrMsg] = useState('');
  const [busy, setBusy] = useState(false);

  async function handleCancel() {
    if (busy) return;
    setErrMsg('');
    const r = reason.trim();
    if (r.length < 3 || r.length > 300) {
      setErrMsg('Alasan pembatalan nota wajib diisi (3–300 karakter).');
      return;
    }
    setBusy(true);
    try {
      const { error } = await client.rpc('cancel_transaction', {
        p_transaction_id: tx.id,
        p_expected_version: tx.version,
        p_reason: r,
      });
      if (error) {
        const mapped = H.mapRpcError(error);
        if (mapped.isAuth) {
          onAuthError?.();
          return;
        }
        setErrMsg(mapped.message);
        return;
      }
      onToast?.('Nota berhasil dibatalkan.');
      onDone?.();
    } catch (_e) {
      setErrMsg('Koneksi terputus saat membatalkan nota.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title={`Batalkan · ${tx.transaction_number || 'Nota'}`} onClose={onClose} closeDisabled={busy}>
      <div className="adm-form-stack">
        <div className="dep-box is-danger">
          <div className="dep-note-text">
            {`Nota atas nama "${tx.buyer_name || '-'}" senilai ${H.formatRupiah(tx.total_amount)} akan ditandai Dibatalkan dan tidak dihitung dalam penjualan.`}
          </div>
          {validPayCount > 0 && (
            <div className="dep-warn-text">
              {`Ada ${validPayCount} pembayaran valid tercatat pada nota ini. Jika server menolak, void pembayaran tersebut terlebih dahulu.`}
            </div>
          )}
        </div>

        <div className="field">
          <label className="dep-label" htmlFor="admCancelTxReason">Alasan Pembatalan (Wajib)</label>
          <textarea
            id="admCancelTxReason"
            className="adm-textarea"
            maxLength={300}
            disabled={busy}
            placeholder="Contoh: Pembeli membatalkan pesanan"
            value={reason}
            onChange={(e) => {
              setReason(e.target.value);
              setErrMsg('');
            }}
          />
        </div>

        {errMsg && <div className="dep-err" role="alert">{errMsg}</div>}

        <div className="dep-inline-row">
          <button type="button" className="dep-btn is-outline" disabled={busy} onClick={onBack}>
            Kembali
          </button>
          <button type="button" className="dep-btn is-danger" disabled={busy} onClick={handleCancel}>
            {busy ? 'Membatalkan...' : 'Ya, Batalkan Nota'}
          </button>
        </div>
      </div>
    </Modal>
  );
}

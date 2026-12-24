import { useState, useRef, useMemo } from 'react';
import Modal from '../Modal';
import * as H from '../../lib/helpers';
import { DEFAULT_MENU_SUGGESTIONS } from '../../lib/adminUtils';

function buildMenuList(menuSuggestions) {
  const set = new Set(Array.isArray(DEFAULT_MENU_SUGGESTIONS) ? DEFAULT_MENU_SUGGESTIONS : []);
  if (menuSuggestions) {
    for (const item of menuSuggestions) {
      if (item && String(item).trim()) set.add(String(item).trim());
    }
  }
  return Array.from(set).sort((a, b) => a.localeCompare(b, 'id'));
}

function calcRowsTotal(rows) {
  let total = 0;
  let hasInvalid = false;
  rows.forEach((r) => {
    const qRaw = String(r.qty || '').trim();
    const pRaw = String(r.price || '').trim();
    if (!qRaw && !pRaw && !String(r.name || '').trim()) return;
    const q = H.parseQtyInput(qRaw);
    const p = H.parseRupiahInput(pRaw, 0, 100000000);
    if ((qRaw && !q.valid) || (pRaw && !p.valid)) {
      hasInvalid = true;
      return;
    }
    if (q.valid && p.valid) total += q.value * p.value;
  });
  return { total, hasInvalid };
}

export function NewTransactionModal({
  client,
  menuSuggestions,
  onClose,
  onDone,
  onToast,
  onAuthError,
}) {
  const [buyer, setBuyer] = useState('');
  const [notes, setNotes] = useState('');
  const [rows, setRows] = useState([{ id: 1, name: '', qty: '1', price: '' }]);
  const [errMsg, setErrMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const nextIdRef = useRef(2);
  const draftRef = useRef({ key: null, sig: null });

  const menuList = useMemo(() => buildMenuList(menuSuggestions), [menuSuggestions]);
  const summary = useMemo(() => calcRowsTotal(rows), [rows]);

  function updateRow(id, field, value) {
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, [field]: value } : r)));
    setErrMsg('');
  }

  async function handleSave() {
    if (busy) return;
    setErrMsg('');

    const buyerTrim = buyer.trim();
    if (!buyerTrim || buyerTrim.length > 100) {
      setErrMsg('Nama pembeli wajib diisi (1–100 karakter).');
      return;
    }
    if (rows.length === 0) {
      setErrMsg('Tambahkan minimal 1 item transaksi.');
      return;
    }

    const payload = [];
    for (let i = 0; i < rows.length; i += 1) {
      const r = rows[i];
      const prod = String(r.name || '').trim();
      if (!prod || prod.length > 100) {
        setErrMsg(`Item #${i + 1}: nama produk wajib diisi (1–100 karakter).`);
        return;
      }
      const q = H.parseQtyInput(r.qty);
      if (!q.valid) {
        setErrMsg(`Item "${prod}": ${q.error}`);
        return;
      }
      const p = H.parseRupiahInput(r.price, 0, 100000000);
      if (!p.valid) {
        setErrMsg(`Item "${prod}": ${p.error}`);
        return;
      }
      payload.push({ product_name: prod, quantity: q.value, unit_price: p.value });
    }

    const notesVal = notes.trim() || null;
    if (notesVal && notesVal.length > 300) {
      setErrMsg('Catatan maksimal 300 karakter.');
      return;
    }

    const sig = JSON.stringify({ buyer: buyerTrim, notes: notesVal, items: payload });
    if (!draftRef.current.key || draftRef.current.sig !== sig) {
      draftRef.current = { key: H.generateUuid(), sig };
    }

    setBusy(true);
    try {
      const { data, error } = await client.rpc('create_transaction', {
        p_idempotency_key: draftRef.current.key,
        p_buyer_name: buyerTrim,
        p_items: payload,
        p_notes: notesVal,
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
      onToast?.('Transaksi baru berhasil disimpan.');
      onClose();
      onDone?.(data);
    } catch (_e) {
      setErrMsg('Koneksi terputus. Tekan Simpan lagi — tidak akan tercatat ganda.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title="Transaksi Baru" onClose={onClose} closeDisabled={busy}>
      <div className="adm-form-stack">
        <datalist id="admMenuListNew">
          {menuList.map((name) => (
            <option key={name} value={name} />
          ))}
        </datalist>

        <div className="field">
          <label className="dep-label" htmlFor="admNewBuyer">Nama Pembeli</label>
          <input
            id="admNewBuyer"
            type="text"
            className="dep-input"
            maxLength={100}
            disabled={busy}
            placeholder="Contoh: Budi / Meja 3"
            value={buyer}
            onChange={(e) => {
              setBuyer(e.target.value);
              setErrMsg('');
            }}
          />
        </div>

        <div className="dep-stack">
          <span className="dep-label">Daftar Item</span>
          {rows.map((r, idx) => (
            <div key={r.id} className="dep-card">
              <div className="dep-card-head">
                <strong className="dep-kv-label is-bold">Item #{idx + 1}</strong>
                {rows.length > 1 && (
                  <button
                    type="button"
                    className="dep-item-del"
                    disabled={busy}
                    aria-label={`Hapus item ${idx + 1}`}
                    onClick={() => setRows((prev) => prev.filter((item) => item.id !== r.id))}
                  >
                    ×
                  </button>
                )}
              </div>
              <input
                type="text"
                list="admMenuListNew"
                className="dep-input"
                maxLength={100}
                disabled={busy}
                placeholder="Nama produk / menu"
                aria-label={`Nama produk item ${idx + 1}`}
                value={r.name}
                onChange={(e) => updateRow(r.id, 'name', e.target.value)}
              />
              <div className="adm-form-row">
                <input
                  type="text"
                  inputMode="numeric"
                  className="dep-input"
                  disabled={busy}
                  placeholder="Qty"
                  aria-label={`Qty item ${idx + 1}`}
                  value={r.qty}
                  onChange={(e) => updateRow(r.id, 'qty', e.target.value)}
                />
                <input
                  type="text"
                  inputMode="numeric"
                  className="dep-input"
                  disabled={busy}
                  placeholder="Harga satuan (Rp)"
                  aria-label={`Harga item ${idx + 1}`}
                  value={r.price}
                  onChange={(e) => updateRow(r.id, 'price', e.target.value)}
                />
              </div>
            </div>
          ))}
          <button
            type="button"
            className="dep-btn is-dashed"
            disabled={busy || rows.length >= 50}
            onClick={() =>
              setRows((prev) => [
                ...prev,
                { id: nextIdRef.current++, name: '', qty: '1', price: '' },
              ])
            }
          >
            + Tambah Item
          </button>
        </div>

        <div className={'dep-box ' + (summary.hasInvalid ? 'is-danger' : 'is-highlight')}>
          <div className="dep-kv is-total">
            <span className="dep-kv-label is-bold">Total Nota</span>
            <span className={'dep-kv-val ' + (summary.hasInvalid ? 'dep-text-red' : 'dep-text-green')}>
              {summary.hasInvalid ? 'Periksa angka' : H.formatRupiah(summary.total)}
            </span>
          </div>
        </div>

        <div className="field">
          <label className="dep-label" htmlFor="admNewNotes">Catatan (Opsional)</label>
          <textarea
            id="admNewNotes"
            className="adm-textarea"
            maxLength={300}
            disabled={busy}
            placeholder="Catatan pesanan (opsional)"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </div>

        {errMsg && <div className="dep-err" role="alert">{errMsg}</div>}

        <button
          type="button"
          className="dep-btn is-primary"
          disabled={busy}
          onClick={handleSave}
        >
          {busy ? 'Menyimpan...' : 'Simpan Transaksi'}
        </button>
      </div>
    </Modal>
  );
}

export function CorrectTransactionModal({
  client,
  tx,
  items,
  menuSuggestions,
  onBack,
  onClose,
  onDone,
  onToast,
  onAuthError,
}) {
  const initialRows = useMemo(() => {
    if (Array.isArray(items) && items.length > 0) {
      return items.map((it, idx) => ({
        id: idx + 1,
        name: String(it.product_name || ''),
        qty: String(it.quantity ?? 1),
        price: String(it.unit_price ?? 0),
      }));
    }
    return [{ id: 1, name: '', qty: '1', price: '' }];
  }, [items]);

  const [buyer, setBuyer] = useState(String(tx.buyer_name || ''));
  const [notes, setNotes] = useState(String(tx.notes || ''));
  const [reason, setReason] = useState('');
  const [rows, setRows] = useState(initialRows);
  const [errMsg, setErrMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const nextIdRef = useRef(initialRows.length + 1);

  const menuList = useMemo(() => buildMenuList(menuSuggestions), [menuSuggestions]);
  const summary = useMemo(() => calcRowsTotal(rows), [rows]);
  const paidAmt = Math.round(Number(tx.paid_amount || 0));

  function updateRow(id, field, value) {
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, [field]: value } : r)));
    setErrMsg('');
  }

  async function handleSave() {
    if (busy) return;
    setErrMsg('');

    const buyerTrim = buyer.trim();
    if (!buyerTrim || buyerTrim.length > 100) {
      setErrMsg('Nama pembeli wajib diisi (1–100 karakter).');
      return;
    }
    const reasonTrim = reason.trim();
    if (reasonTrim.length < 3 || reasonTrim.length > 300) {
      setErrMsg('Alasan koreksi wajib diisi (3–300 karakter).');
      return;
    }
    if (rows.length === 0) {
      setErrMsg('Minimal harus ada 1 item transaksi.');
      return;
    }

    const payload = [];
    for (let i = 0; i < rows.length; i += 1) {
      const r = rows[i];
      const prod = String(r.name || '').trim();
      if (!prod || prod.length > 100) {
        setErrMsg(`Item #${i + 1}: nama produk wajib diisi (1–100 karakter).`);
        return;
      }
      const q = H.parseQtyInput(r.qty);
      if (!q.valid) {
        setErrMsg(`Item "${prod}": ${q.error}`);
        return;
      }
      const p = H.parseRupiahInput(r.price, 0, 100000000);
      if (!p.valid) {
        setErrMsg(`Item "${prod}": ${p.error}`);
        return;
      }
      payload.push({ product_name: prod, quantity: q.value, unit_price: p.value });
    }

    setBusy(true);
    try {
      const { error } = await client.rpc('correct_transaction', {
        p_transaction_id: tx.id,
        p_expected_version: tx.version,
        p_buyer_name: buyerTrim,
        p_items: payload,
        p_notes: notes.trim() || null,
        p_reason: reasonTrim,
      });
      if (error) {
        const raw = String(error.message || '').toLowerCase();
        const mapped = H.mapRpcError(error);
        if (mapped.isAuth) {
          onAuthError?.();
          return;
        }
        if (raw.includes('version') || raw.includes('conflict') || raw.includes('diubah')) {
          const latestRes = await client
            .from('transactions')
            .select('version, buyer_name, total_amount, paid_amount, payment_status')
            .eq('id', tx.id)
            .maybeSingle();
          const latest = latestRes.data;
          setErrMsg(
            latest
              ? `Nota sudah berubah (versi terbaru ${latest.version}, total ${H.formatRupiah(latest.total_amount)}). Tekan Kembali lalu buka ulang untuk memeriksa.`
              : 'Nota sudah berubah oleh pengguna lain. Tekan Kembali untuk memuat ulang.'
          );
          return;
        }
        setErrMsg(mapped.message);
        return;
      }
      onToast?.('Koreksi nota berhasil disimpan.');
      onDone?.();
    } catch (_e) {
      setErrMsg('Koneksi terputus saat menyimpan koreksi.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title={`Koreksi · ${tx.transaction_number || 'Nota'}`} onClose={onClose} closeDisabled={busy}>
      <div className="adm-form-stack">
        <datalist id="admMenuListCorrect">
          {menuList.map((name) => (
            <option key={name} value={name} />
          ))}
        </datalist>

        {paidAmt > 0 && (
          <div className="dep-box is-warn">
            <div className="dep-note-text">
              {'Sudah dibayar sebelumnya: '}
              <strong>{H.formatRupiah(paidAmt)}</strong>
              {'. Pastikan total baru tidak lebih kecil dari jumlah yang sudah dibayar.'}
            </div>
          </div>
        )}

        <div className="field">
          <label className="dep-label" htmlFor="admCorrBuyer">Nama Pembeli</label>
          <input
            id="admCorrBuyer"
            type="text"
            className="dep-input"
            maxLength={100}
            disabled={busy}
            value={buyer}
            onChange={(e) => {
              setBuyer(e.target.value);
              setErrMsg('');
            }}
          />
        </div>

        <div className="dep-stack">
          <span className="dep-label">Item Transaksi</span>
          {rows.map((r, idx) => (
            <div key={r.id} className="dep-card">
              <div className="dep-card-head">
                <strong className="dep-kv-label is-bold">Item #{idx + 1}</strong>
                {rows.length > 1 && (
                  <button
                    type="button"
                    className="dep-item-del"
                    disabled={busy}
                    aria-label={`Hapus item ${idx + 1}`}
                    onClick={() => setRows((prev) => prev.filter((item) => item.id !== r.id))}
                  >
                    ×
                  </button>
                )}
              </div>
              <input
                type="text"
                list="admMenuListCorrect"
                className="dep-input"
                maxLength={100}
                disabled={busy}
                value={r.name}
                aria-label={`Nama produk item ${idx + 1}`}
                onChange={(e) => updateRow(r.id, 'name', e.target.value)}
              />
              <div className="adm-form-row">
                <input
                  type="text"
                  inputMode="numeric"
                  className="dep-input"
                  disabled={busy}
                  value={r.qty}
                  aria-label={`Qty item ${idx + 1}`}
                  onChange={(e) => updateRow(r.id, 'qty', e.target.value)}
                />
                <input
                  type="text"
                  inputMode="numeric"
                  className="dep-input"
                  disabled={busy}
                  value={r.price}
                  aria-label={`Harga item ${idx + 1}`}
                  onChange={(e) => updateRow(r.id, 'price', e.target.value)}
                />
              </div>
            </div>
          ))}
          <button
            type="button"
            className="dep-btn is-dashed"
            disabled={busy || rows.length >= 50}
            onClick={() =>
              setRows((prev) => [
                ...prev,
                { id: nextIdRef.current++, name: '', qty: '1', price: '' },
              ])
            }
          >
            + Tambah Item
          </button>
        </div>

        <div className={'dep-box ' + (summary.hasInvalid ? 'is-danger' : 'is-highlight')}>
          <div className="dep-kv is-total">
            <span className="dep-kv-label is-bold">Total Setelah Koreksi</span>
            <span className={'dep-kv-val ' + (summary.hasInvalid ? 'dep-text-red' : 'dep-text-green')}>
              {summary.hasInvalid ? 'Periksa angka' : H.formatRupiah(summary.total)}
            </span>
          </div>
        </div>

        <div className="field">
          <label className="dep-label" htmlFor="admCorrNotes">Catatan Nota (Opsional)</label>
          <textarea
            id="admCorrNotes"
            className="adm-textarea"
            maxLength={300}
            disabled={busy}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </div>

        <div className="field">
          <label className="dep-label" htmlFor="admCorrReason">Alasan Koreksi (Wajib)</label>
          <textarea
            id="admCorrReason"
            className="adm-textarea"
            maxLength={300}
            disabled={busy}
            placeholder="Contoh: Salah input jumlah gelas"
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
          <button type="button" className="dep-btn is-primary" disabled={busy} onClick={handleSave}>
            {busy ? 'Menyimpan...' : 'Simpan Koreksi'}
          </button>
        </div>
      </div>
    </Modal>
  );
}

export function AddItemModal({
  client,
  tx,
  menuSuggestions,
  onBack,
  onClose,
  onDone,
  onToast,
  onAuthError,
}) {
  const [name, setName] = useState('');
  const [qty, setQty] = useState('1');
  const [price, setPrice] = useState('');
  const [errMsg, setErrMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const menuList = useMemo(() => buildMenuList(menuSuggestions), [menuSuggestions]);
  const qParsed = H.parseQtyInput(qty);
  const pParsed = H.parseRupiahInput(price, 0, 100000000);
  const sub = qParsed.valid && pParsed.valid ? qParsed.value * pParsed.value : null;

  async function handleSave() {
    if (busy) return;
    setErrMsg('');
    const prod = name.trim();
    if (!prod || prod.length > 100) {
      setErrMsg('Nama produk wajib diisi (1–100 karakter).');
      return;
    }
    if (!qParsed.valid) {
      setErrMsg(qParsed.error);
      return;
    }
    if (!pParsed.valid) {
      setErrMsg(pParsed.error);
      return;
    }
    setBusy(true);
    try {
      const { error } = await client.rpc('add_transaction_item', {
        p_transaction_id: tx.id,
        p_product_name: prod,
        p_quantity: qParsed.value,
        p_unit_price: pParsed.value,
        p_expected_version: tx.version,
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
      onToast?.('Item berhasil ditambahkan ke nota.');
      onDone?.();
    } catch (_e) {
      setErrMsg('Koneksi terputus saat menambahkan item.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title={`Tambah Item · ${tx.transaction_number || 'Nota'}`} onClose={onClose} closeDisabled={busy}>
      <div className="adm-form-stack">
        <datalist id="admMenuListAdd">
          {menuList.map((item) => (
            <option key={item} value={item} />
          ))}
        </datalist>

        <div className="field">
          <label className="dep-label" htmlFor="admAddProd">Nama Produk</label>
          <input
            id="admAddProd"
            type="text"
            list="admMenuListAdd"
            className="dep-input"
            maxLength={100}
            disabled={busy}
            placeholder="Contoh: Kopi Susu"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setErrMsg('');
            }}
          />
        </div>

        <div className="adm-form-row">
          <div className="field">
            <label className="dep-label" htmlFor="admAddQty">Qty</label>
            <input
              id="admAddQty"
              type="text"
              inputMode="numeric"
              className="dep-input"
              disabled={busy}
              value={qty}
              onChange={(e) => {
                setQty(e.target.value);
                setErrMsg('');
              }}
            />
          </div>
          <div className="field">
            <label className="dep-label" htmlFor="admAddPrice">Harga Satuan (Rp)</label>
            <input
              id="admAddPrice"
              type="text"
              inputMode="numeric"
              className="dep-input"
              disabled={busy}
              placeholder="Contoh: 15000"
              value={price}
              onChange={(e) => {
                setPrice(e.target.value);
                setErrMsg('');
              }}
            />
          </div>
        </div>

        <div className="dep-box is-highlight">
          <div className="dep-kv is-total">
            <span className="dep-kv-label is-bold">Subtotal Tambahan</span>
            <span className="dep-kv-val dep-text-green">
              {sub === null ? 'Isi angka valid' : H.formatRupiah(sub)}
            </span>
          </div>
        </div>

        {errMsg && <div className="dep-err" role="alert">{errMsg}</div>}

        <div className="dep-inline-row">
          <button type="button" className="dep-btn is-outline" disabled={busy} onClick={onBack}>
            Kembali
          </button>
          <button type="button" className="dep-btn is-primary" disabled={busy} onClick={handleSave}>
            {busy ? 'Menyimpan...' : 'Simpan Item'}
          </button>
        </div>
      </div>
    </Modal>
  );
}

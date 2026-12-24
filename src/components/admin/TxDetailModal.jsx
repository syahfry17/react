import { useState, useEffect, useRef, useCallback } from 'react';
import Modal from '../Modal';
import * as H from '../../lib/helpers';
import { buildWaReminderText, buildWaUrl } from '../../lib/adminHelpers';
import { CorrectTransactionModal, AddItemModal } from './TxFormModals';
import {
  FullPayModal,
  InstallmentModal,
  QrisPayModal,
  VoidPaymentModal,
  CancelTxModal,
} from './TxPaymentModals';

export default function TxDetailModal({
  client,
  txId,
  menuSuggestions,
  getProfileName,
  onClose,
  onMutated,
  onToast,
  onAuthError,
}) {
  const [loading, setLoading] = useState(true);
  const [errMsg, setErrMsg] = useState('');
  const [tx, setTx] = useState(null);
  const [items, setItems] = useState([]);
  const [payments, setPayments] = useState([]);
  const [subView, setSubView] = useState({ mode: 'detail', payment: null });
  const tokenRef = useRef(0);

  const loadDetail = useCallback(async () => {
    const token = ++tokenRef.current;
    setLoading(true);
    setErrMsg('');
    try {
      const [txRes, itemsRes, payRes] = await Promise.all([
        client
          .from('transactions')
          .select(
            'id, transaction_number, buyer_name, notes, total_amount, paid_amount, remaining_amount, payment_status, version, created_by, created_at, paid_at, paid_by, cancelled_at, cancelled_by, cancellation_reason'
          )
          .eq('id', txId)
          .maybeSingle(),
        client
          .from('transaction_items')
          .select('id, product_name, quantity, unit_price, subtotal')
          .eq('transaction_id', txId)
          .order('created_at', { ascending: true }),
        client
          .from('transaction_payments')
          .select(
            'id, amount, status, payment_method, received_by, received_at, note, void_reason, voided_by, voided_at'
          )
          .eq('transaction_id', txId)
          .order('received_at', { ascending: true }),
      ]);
      if (token !== tokenRef.current) return;
      const err = txRes.error || itemsRes.error || payRes.error;
      if (err) {
        const mapped = H.mapRpcError(err);
        if (mapped.isAuth) {
          onAuthError?.();
          return;
        }
        setErrMsg(mapped.message);
        return;
      }
      if (!txRes.data) {
        setErrMsg('Nota tidak ditemukan atau sudah dihapus.');
        return;
      }
      setTx(txRes.data);
      setItems(Array.isArray(itemsRes.data) ? itemsRes.data : []);
      setPayments(Array.isArray(payRes.data) ? payRes.data : []);
    } catch (_e) {
      if (token !== tokenRef.current) return;
      setErrMsg('Koneksi terputus saat memuat detail nota.');
    } finally {
      if (token === tokenRef.current) setLoading(false);
    }
  }, [client, txId, onAuthError]);

  useEffect(() => {
    loadDetail();
    return () => {
      tokenRef.current += 1;
    };
  }, [loadDetail]);

  const handleBack = useCallback(() => {
    setSubView({ mode: 'detail', payment: null });
    loadDetail();
  }, [loadDetail]);

  const handleActionDone = useCallback(() => {
    setSubView({ mode: 'detail', payment: null });
    loadDetail();
    onMutated?.();
  }, [loadDetail, onMutated]);

  if (tx && subView.mode === 'fullPay') {
    return (
      <FullPayModal
        client={client}
        tx={tx}
        onBack={handleBack}
        onClose={onClose}
        onDone={handleActionDone}
        onToast={onToast}
        onAuthError={onAuthError}
      />
    );
  }
  if (tx && subView.mode === 'installment') {
    return (
      <InstallmentModal
        client={client}
        tx={tx}
        onBack={handleBack}
        onClose={onClose}
        onDone={handleActionDone}
        onToast={onToast}
        onAuthError={onAuthError}
      />
    );
  }
  if (tx && subView.mode === 'qris') {
    return (
      <QrisPayModal
        client={client}
        tx={tx}
        onBack={handleBack}
        onClose={onClose}
        onDone={handleActionDone}
        onToast={onToast}
        onAuthError={onAuthError}
      />
    );
  }
  if (tx && subView.mode === 'addItem') {
    return (
      <AddItemModal
        client={client}
        tx={tx}
        menuSuggestions={menuSuggestions}
        onBack={handleBack}
        onClose={onClose}
        onDone={handleActionDone}
        onToast={onToast}
        onAuthError={onAuthError}
      />
    );
  }
  if (tx && subView.mode === 'correct') {
    return (
      <CorrectTransactionModal
        client={client}
        tx={tx}
        items={items}
        menuSuggestions={menuSuggestions}
        onBack={handleBack}
        onClose={onClose}
        onDone={handleActionDone}
        onToast={onToast}
        onAuthError={onAuthError}
      />
    );
  }
  if (tx && subView.mode === 'voidPayment' && subView.payment) {
    return (
      <VoidPaymentModal
        client={client}
        tx={tx}
        payment={subView.payment}
        onBack={handleBack}
        onClose={onClose}
        onDone={handleActionDone}
        onToast={onToast}
        onAuthError={onAuthError}
      />
    );
  }
  if (tx && subView.mode === 'cancel') {
    const validPayCount = payments.filter((p) => p.status === 'valid').length;
    return (
      <CancelTxModal
        client={client}
        tx={tx}
        validPayCount={validPayCount}
        onBack={handleBack}
        onClose={onClose}
        onDone={handleActionDone}
        onToast={onToast}
        onAuthError={onAuthError}
      />
    );
  }

  const st = tx ? H.statusInfo(tx.payment_status) : null;
  const rem = tx ? Math.max(0, Math.round(Number(tx.remaining_amount || 0))) : 0;
  const isCancelled = tx && tx.payment_status === 'cancelled';

  async function handleCopyReceipt() {
    if (!tx) return;
    const creator = typeof getProfileName === 'function' ? getProfileName(tx.created_by) : '-';
    const text = H.buildReceiptText(tx, items, creator);
    const ok = await H.copyText(text);
    onToast?.(ok ? 'Struk berhasil disalin.' : 'Gagal menyalin struk.');
  }

  return (
    <Modal title={tx ? tx.transaction_number || 'Detail Nota' : 'Detail Nota'} onClose={onClose}>
      <div className="dep-stack">
        {loading && <div className="dep-hint">Memuat rincian nota...</div>}

        {!loading && errMsg && (
          <div className="dep-stack">
            <div className="dep-err" role="alert">{errMsg}</div>
            <button type="button" className="dep-btn is-outline" onClick={loadDetail}>
              Coba lagi
            </button>
          </div>
        )}

        {!loading && !errMsg && tx && (
          <>
            <div className="adm-kv">
              <div className="adm-kv-row">
                <span className="adm-kv-key">Status</span>
                <span className={`status-badge ${st.className || ''}`}>{st.label}</span>
              </div>
              <div className="adm-kv-row">
                <span className="adm-kv-key">Pembeli</span>
                <span className="adm-kv-val">{tx.buyer_name || '-'}</span>
              </div>
              <div className="adm-kv-row">
                <span className="adm-kv-key">Dicatat</span>
                <span className="adm-kv-val">{H.formatDateTimeWib(tx.created_at)}</span>
              </div>
              <div className="adm-kv-row">
                <span className="adm-kv-key">Kasir</span>
                <span className="adm-kv-val">
                  {typeof getProfileName === 'function' ? getProfileName(tx.created_by) : '-'}
                </span>
              </div>
              {tx.notes && (
                <div className="adm-kv-row">
                  <span className="adm-kv-key">Catatan</span>
                  <span className="adm-kv-val">{tx.notes}</span>
                </div>
              )}
              {isCancelled && tx.cancellation_reason && (
                <div className="adm-kv-row">
                  <span className="adm-kv-key">Alasan Batal</span>
                  <span className="adm-kv-val dep-text-red">{tx.cancellation_reason}</span>
                </div>
              )}
            </div>

            <div className="dep-card">
              <strong className="dep-worker-name">Rincian Item</strong>
              {items.length === 0 ? (
                <div className="dep-hint">Tidak ada item.</div>
              ) : (
                items.map((it) => (
                  <div key={it.id} className="dep-kv">
                    <span className="dep-kv-label dep-wrap">
                      {`${it.product_name} (${it.quantity} × ${H.formatRupiah(it.unit_price)})`}
                    </span>
                    <span className="dep-kv-val dep-nowrap">{H.formatRupiah(it.subtotal)}</span>
                  </div>
                ))
              )}
              <div className="dep-kv is-total">
                <span className="dep-kv-label is-bold">Total</span>
                <span className="dep-kv-val">{H.formatRupiah(tx.total_amount)}</span>
              </div>
              <div className="dep-kv">
                <span className="dep-kv-label">Sudah Dibayar</span>
                <span className="dep-kv-val dep-text-green">{H.formatRupiah(tx.paid_amount)}</span>
              </div>
              <div className="dep-kv">
                <span className="dep-kv-label is-bold">Sisa Tagihan</span>
                <span className={'dep-kv-val ' + (rem > 0 && !isCancelled ? 'dep-text-red' : '')}>
                  {H.formatRupiah(rem)}
                </span>
              </div>
            </div>

            <div className="dep-card">
              <strong className="dep-worker-name">Riwayat Pembayaran</strong>
              {payments.length === 0 ? (
                <div className="dep-hint">Belum ada pembayaran tercatat.</div>
              ) : (
                payments.map((p) => {
                  const isVoid = p.status !== 'valid';
                  return (
                    <div key={p.id} className={`pay-history-item${isVoid ? ' pay-voided' : ''}`}>
                      <div className="dep-card-head">
                        <strong className={isVoid ? '' : 'dep-text-green'}>
                          {H.formatRupiah(p.amount)}
                        </strong>
                        <span className={`dep-badge ${isVoid ? 'is-rejected' : 'is-approved'}`}>
                          {isVoid ? 'Void' : H.paymentMethodLabel(p.payment_method)}
                        </span>
                      </div>
                      <div className="dep-hint">
                        {`${H.formatDateTimeWib(p.received_at)} · ${
                          typeof getProfileName === 'function' ? getProfileName(p.received_by) : '-'
                        }`}
                      </div>
                      {p.note && <div className="dep-note-text">{p.note}</div>}
                      {isVoid && p.void_reason && (
                        <div className="dep-hint dep-text-red">{`Alasan void: ${p.void_reason}`}</div>
                      )}
                      {!isVoid && !isCancelled && (
                        <button
                          type="button"
                          className="dep-btn is-danger"
                          style={{ marginTop: 6 }}
                          onClick={() => setSubView({ mode: 'voidPayment', payment: p })}
                        >
                          Void Pembayaran Ini
                        </button>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            {!isCancelled && rem > 0 && (
              <div className="dep-stack">
                <div className="dep-inline-row">
                  <button
                    type="button"
                    className="btn-success"
                    onClick={() => setSubView({ mode: 'fullPay', payment: null })}
                  >
                    Tandai Lunas
                  </button>
                  <button
                    type="button"
                    className="btn-primary"
                    onClick={() => setSubView({ mode: 'installment', payment: null })}
                  >
                    Bayar / Cicil
                  </button>
                </div>
                <div className="dep-inline-row">
                  <button
                    type="button"
                    className="btn-qris"
                    onClick={() => setSubView({ mode: 'qris', payment: null })}
                  >
                    QRIS Dinamis
                  </button>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => setSubView({ mode: 'addItem', payment: null })}
                  >
                    + Tambah Item
                  </button>
                </div>
              </div>
            )}

            <div className="dep-inline-row">
              <button type="button" className="btn-secondary" onClick={handleCopyReceipt}>
                Salin Struk
              </button>
              {!isCancelled && rem > 0 && (
                <a
                  className="btn-wa"
                  style={{ textAlign: 'center', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}
                  href={buildWaUrl(buildWaReminderText(tx, items, 'Bilal Kopi'))}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Ingatkan WA
                </a>
              )}
            </div>

            {!isCancelled && (
              <div className="dep-inline-row">
                <button
                  type="button"
                  className="dep-btn is-outline"
                  onClick={() => setSubView({ mode: 'correct', payment: null })}
                >
                  Koreksi Nota
                </button>
                <button
                  type="button"
                  className="dep-btn is-danger"
                  onClick={() => setSubView({ mode: 'cancel', payment: null })}
                >
                  Batalkan Nota
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}

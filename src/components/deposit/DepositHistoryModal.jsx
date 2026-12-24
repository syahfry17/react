import { useState, useEffect, useRef, useCallback } from 'react';
import Modal from '../Modal';
import { formatRupiah, formatDateTimeWib } from '../../lib/helpers';
import {
  depositStatusMeta,
  parseDepositError,
  fetchExpensesForRequests,
} from '../../lib/depositApi';

export function ExpenseListMini({ items, formatMoney }) {
  if (!Array.isArray(items) || items.length === 0) return null;
  const money = typeof formatMoney === 'function' ? formatMoney : formatRupiah;
  return (
    <ul className="dep-list-mini">
      {items.map((it) => {
        const st =
          it.status === 'approved'
            ? ' (Disetujui)'
            : it.status === 'rejected'
              ? ' (Ditolak)'
              : '';
        return (
          <li key={it.id}>
            {(it.item_note || 'Belanja') + ' — ' + money(it.amount) + st}
          </li>
        );
      })}
    </ul>
  );
}

export default function DepositHistoryModal({
  client,
  workerId,
  titleLabel,
  initialTab,
  isAdmin,
  formatMoney,
  getProfileName,
  onSwitchModal,
  onClose,
  onAuthError,
}) {
  const money = typeof formatMoney === 'function' ? formatMoney : formatRupiah;
  const [tab, setTab] = useState(initialTab === 'requests' ? 'requests' : 'deposits');
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [rows, setRows] = useState([]);
  const [expByReq, setExpByReq] = useState({});
  const tokenRef = useRef(0);

  const loadData = useCallback(
    async (activeTab) => {
      const token = ++tokenRef.current;
      setLoading(true);
      setErrorMsg('');
      try {
        if (activeTab === 'deposits') {
          let q = client
            .from('cash_deposits')
            .select('id, worker_id, amount, note, deposited_at, deposit_request_id')
            .order('deposited_at', { ascending: false })
            .limit(20);
          if (workerId && workerId !== 'all') q = q.eq('worker_id', workerId);
          const { data, error } = await q;
          if (token !== tokenRef.current) return;
          if (error) {
            const mapped = parseDepositError(error, 'Gagal memuat riwayat setoran.');
            if (mapped.isAuth) {
              onAuthError?.();
              return;
            }
            setErrorMsg(mapped.message);
            setRows([]);
            return;
          }
          setRows(Array.isArray(data) ? data : []);
          setExpByReq({});
        } else {
          let q = client
            .from('deposit_requests')
            .select(
              'id, worker_id, expected_cash_amount, requested_expense_total, expected_net_cash, approved_cash_amount, approved_expense_total, worker_note, review_note, status, created_at, reviewed_at, cancelled_at'
            )
            .order('created_at', { ascending: false })
            .limit(20);
          if (workerId && workerId !== 'all') q = q.eq('worker_id', workerId);
          const { data, error } = await q;
          if (token !== tokenRef.current) return;
          if (error) {
            const mapped = parseDepositError(error, 'Gagal memuat riwayat ajuan setoran.');
            if (mapped.isAuth) {
              onAuthError?.();
              return;
            }
            setErrorMsg(mapped.message);
            setRows([]);
            return;
          }
          const list = Array.isArray(data) ? data : [];
          const expRes = await fetchExpensesForRequests(
            client,
            list.map((r) => r.id)
          );
          if (token !== tokenRef.current) return;
          setRows(list);
          setExpByReq(expRes.ok ? expRes.map : {});
        }
      } catch (_e) {
        if (token !== tokenRef.current) return;
        setErrorMsg('Koneksi terputus saat memuat riwayat.');
        setRows([]);
      } finally {
        if (token === tokenRef.current) setLoading(false);
      }
    },
    [client, workerId, onAuthError]
  );

  useEffect(() => {
    loadData(tab);
    return () => {
      tokenRef.current += 1;
    };
  }, [tab, loadData]);

  return (
    <Modal title={'Riwayat Setoran · ' + titleLabel} onClose={onClose}>
      <div className="dep-stack">
        <div className="dep-tabs" role="tablist">
          <button
            type="button"
            className={'dep-tab' + (tab === 'deposits' ? ' is-active' : '')}
            aria-pressed={tab === 'deposits'}
            onClick={() => setTab('deposits')}
          >
            Setoran Sah
          </button>
          <button
            type="button"
            className={'dep-tab' + (tab === 'requests' ? ' is-active' : '')}
            aria-pressed={tab === 'requests'}
            onClick={() => setTab('requests')}
          >
            Ajuan Setoran
          </button>
        </div>

        {loading && (
          <div className="dep-hint">
            {tab === 'deposits'
              ? 'Memuat riwayat setoran sah...'
              : 'Memuat riwayat ajuan setoran...'}
          </div>
        )}

        {!loading && errorMsg && (
          <div className="dep-stack">
            <div className="dep-err" role="alert">{errorMsg}</div>
            <button
              type="button"
              className="dep-btn is-outline"
              onClick={() => loadData(tab)}
            >
              Coba lagi
            </button>
          </div>
        )}

        {!loading && !errorMsg && rows.length === 0 && (
          <div className="dep-hint">
            {tab === 'deposits'
              ? 'Belum ada setoran fisik yang dicatat.'
              : 'Belum ada riwayat ajuan setoran.'}
          </div>
        )}

        {!loading &&
          !errorMsg &&
          tab === 'deposits' &&
          rows.map((d) => {
            const wName =
              workerId === 'all' && typeof getProfileName === 'function'
                ? getProfileName(d.worker_id)
                : '';
            return (
              <div key={d.id} className="dep-card">
                <div className="dep-card-head">
                  <span className="dep-amount-green">{money(d.amount)}</span>
                  <span
                    className={
                      'dep-badge ' + (d.deposit_request_id ? 'is-approved' : 'is-info')
                    }
                  >
                    {d.deposit_request_id ? 'Via Ajuan' : 'Catat Manual'}
                  </span>
                </div>
                <div className="dep-hint">
                  {(wName ? wName + ' · ' : '') + formatDateTimeWib(d.deposited_at)}
                </div>
                {d.note && <div className="dep-note-text">{d.note}</div>}
              </div>
            );
          })}

        {!loading &&
          !errorMsg &&
          tab === 'requests' &&
          rows.map((r) => {
            const st = depositStatusMeta(r.status);
            const wName =
              workerId === 'all' && typeof getProfileName === 'function'
                ? getProfileName(r.worker_id)
                : '';
            return (
              <div key={r.id} className="dep-card">
                <div className="dep-card-head">
                  <span className={'dep-badge ' + st.cls}>{st.label}</span>
                  <span className="dep-hint">{formatDateTimeWib(r.created_at)}</span>
                </div>
                {wName && <div className="dep-worker-name">{wName}</div>}
                <div className="dep-kv">
                  <span className="dep-kv-label">Saldo saat ajuan</span>
                  <span className="dep-kv-val">{money(r.expected_cash_amount)}</span>
                </div>
                {Number(r.requested_expense_total || 0) > 0 && (
                  <div className="dep-kv">
                    <span className="dep-kv-label">Belanja laci diajukan</span>
                    <span className="dep-kv-val">{money(r.requested_expense_total)}</span>
                  </div>
                )}
                {r.status === 'approved' ? (
                  <div className="dep-kv is-total">
                    <span className="dep-kv-label">Uang fisik diterima CEO</span>
                    <span className="dep-kv-val dep-text-green">
                      {money(r.approved_cash_amount || 0)}
                    </span>
                  </div>
                ) : (
                  <div className="dep-kv is-total">
                    <span className="dep-kv-label">Rencana setor bersih</span>
                    <span className="dep-kv-val">{money(r.expected_net_cash)}</span>
                  </div>
                )}
                <ExpenseListMini items={expByReq[r.id]} formatMoney={money} />
                {r.worker_note && (
                  <div className="dep-hint">{'Catatan barista: ' + r.worker_note}</div>
                )}
                {r.review_note && (
                  <div
                    className={
                      'dep-hint dep-review-note' +
                      (r.status === 'rejected' ? ' is-rejected' : '')
                    }
                  >
                    {(r.status === 'rejected'
                      ? 'Alasan tolak: '
                      : r.status === 'cancelled'
                        ? 'Alasan batal: '
                        : 'Catatan CEO: ') + r.review_note}
                  </div>
                )}
                {isAdmin && r.status === 'pending' && (
                  <button
                    type="button"
                    className="dep-btn is-primary"
                    onClick={() =>
                      onSwitchModal({
                        type: 'review',
                        requestId: r.id,
                        workerName: wName || titleLabel,
                      })
                    }
                  >
                    Verifikasi Ajuan Ini
                  </button>
                )}
              </div>
            );
          })}
      </div>
    </Modal>
  );
}

import * as H from '../../lib/helpers';
import { safeBadgeColor, getInitials, roleLabel } from '../../lib/auth';
import {
  shortDayLabel,
  startOfMonthWib,
  prevMonthRangeWib,
  AUDIT_FILTERS,
  ACTION_LABELS,
  formatAuditEntity,
} from '../../lib/adminUtils';
import DepositSummaryBar from '../deposit/DepositSummaryBar';
import AdminPurgeCard from './AdminPurgeCard';

function TxRowCard({ tx, showDate, payMeta, getProfileName, onOpenTx }) {
  const st = H.statusInfo(tx.payment_status);
  const rem = Math.max(0, Number(tx.remaining_amount || 0));
  const isUnpaidOrPartial = tx.payment_status === 'unpaid' || tx.payment_status === 'partial';
  const ageDays = isUnpaidOrPartial ? H.debtAgeDaysWib(tx.created_at) : 0;
  const isOverdue = ageDays >= 3;
  const creator = typeof getProfileName === 'function' ? getProfileName(tx.created_by) : '-';
  const methods = payMeta && payMeta.methods ? Array.from(payMeta.methods) : [];

  return (
    <button
      type="button"
      className={`tx-card${isOverdue ? ' tx-card--overdue' : ''}`}
      onClick={() => onOpenTx(tx.id)}
    >
      <div className="tx-card-top">
        <div className="tx-buyer">{tx.buyer_name || 'Tanpa nama'}</div>
        <span className={`status-badge ${st.className || ''}`}>{st.label}</span>
      </div>
      <div className="tx-meta-row">
        <span className="tx-meta">
          {`${tx.transaction_number || '-'} · ${showDate ? H.formatDateLabelWib(tx.created_at) : H.formatTimeWib(tx.created_at)}`}
        </span>
        <span className="tx-amount">{H.formatRupiah(tx.total_amount)}</span>
      </div>
      <div className="tx-meta-row">
        <span className="tx-meta">{`Kasir: ${creator}`}</span>
        {rem > 0 && tx.payment_status !== 'cancelled' && (
          <span className="tx-remaining">{`Sisa ${H.formatRupiah(rem)}`}</span>
        )}
      </div>
      {(methods.length > 0 || isOverdue) && (
        <div className="tx-pills-row">
          {methods.map((m) => (
            <span key={m} className="meta-pill meta-pill--method">
              {H.paymentMethodLabel(m)}
            </span>
          ))}
          {isOverdue && (
            <span className="meta-pill meta-pill--overdue">{`Piutang ${ageDays} hari`}</span>
          )}
        </div>
      )}
    </button>
  );
}

function MethodBreakdownPills({ mb, fmt }) {
  if (!mb) return null;
  const entries = [
    { key: 'cash', label: 'Tunai', val: Number(mb.cash || 0) },
    { key: 'qris', label: 'QRIS', val: Number(mb.qris || 0) },
    { key: 'transfer', label: 'Transfer', val: Number(mb.transfer || 0) },
  ].filter((e) => e.val > 0);
  if (entries.length === 0) return null;
  return (
    <div className="adm-mb-row">
      {entries.map((e) => (
        <span key={e.key} className="adm-mb-pill">
          {`${e.label}: ${fmt(e.val)}`}
        </span>
      ))}
    </div>
  );
}

export function DashSection({
  workers,
  dashWorkerTab,
  onChangeWorkerTab,
  selectedDate,
  onChangeDate,
  dashSummary,
  methodBreakdown,
  unremitted,
  hideAmounts,
  onToggleHide,
  dashStatus,
  onChangeStatus,
  dashMode,
  onChangeMode,
  dashSearch,
  onChangeSearch,
  dashList,
  dashItemsSummary,
  dashLoading,
  dashErr,
  dashPage,
  dashHasMore,
  onChangePage,
  onRetrySummary,
  onRetryList,
  onOpenNewTx,
  onOpenTx,
  onOpenDepositModal,
  getProfileName,
  payMetaMap,
}) {
  const fmt = (val) => (hideAmounts ? '••••••' : H.formatRupiah(val));
  const isAll = dashWorkerTab === 'all';
  const activeWorker = !isAll ? workers.find((w) => w.id === dashWorkerTab) : null;
  const workerDepositInfo =
    !isAll && unremitted && unremitted.ok ? unremitted.byWorker[dashWorkerTab] || null : null;

  const sData = dashSummary && dashSummary.status === 'ok' ? dashSummary.data : null;
  const cardBg =
    !isAll && sData ? safeBadgeColor(sData.badge_color) : null;
  const last7 = isAll && sData && Array.isArray(sData.last_7_days) ? sData.last_7_days : [];
  const max7 = last7.reduce(
    (acc, d) => Math.max(acc, Number(d.sales_total || 0), Number(d.cash_received || 0)),
    0
  );

  return (
    <div className="dep-stack">
      <div className="adm-worker-tabs" role="tablist" aria-label="Filter pekerja">
        <button
          type="button"
          className={`adm-worker-tab${isAll ? ' is-active' : ''}`}
          onClick={() => onChangeWorkerTab('all')}
        >
          Semua Toko
        </button>
        {workers.map((w) => (
          <button
            key={w.id}
            type="button"
            className={`adm-worker-tab${dashWorkerTab === w.id ? ' is-active' : ''}`}
            onClick={() => onChangeWorkerTab(w.id)}
          >
            {w.full_name}
          </button>
        ))}
      </div>

      <div className="adm-date-row">
        <button
          type="button"
          className="adm-icon-btn"
          aria-label="Hari sebelumnya"
          onClick={() => onChangeDate(H.shiftDateStr(selectedDate, -1))}
        >
          ‹
        </button>
        <input
          type="date"
          className="adm-date-input"
          aria-label="Pilih tanggal laporan"
          value={selectedDate}
          onChange={(e) => {
            if (H.isValidDateStr(e.target.value)) onChangeDate(e.target.value);
          }}
        />
        <button
          type="button"
          className="adm-icon-btn"
          aria-label="Hari berikutnya"
          onClick={() => onChangeDate(H.shiftDateStr(selectedDate, 1))}
        >
          ›
        </button>
        <button
          type="button"
          className="adm-icon-btn"
          onClick={() => onChangeDate(H.todayWib())}
        >
          Ini
        </button>
      </div>

      <div
        className={`adm-sum-card${!isAll ? ' theme-worker' : ''}`}
        style={cardBg ? { background: `linear-gradient(135deg, ${cardBg} 0%, #0F172A 130%)` } : undefined}
      >
        <div className="adm-sum-top">
          <div>
            <div className="adm-sum-label">
              {isAll
                ? `TOTAL TOKO · ${H.formatDateLabelWib(selectedDate)}`
                : `${String(activeWorker ? activeWorker.full_name : 'PEKERJA').toUpperCase()} · ${H.formatDateLabelWib(selectedDate)}`}
            </div>
            <div className="adm-sum-value">
              {dashSummary.status === 'loading'
                ? 'Memuat...'
                : dashSummary.status === 'error'
                  ? '—'
                  : fmt(isAll ? sData.sales_today : sData.sales_total)}
            </div>
          </div>
          <button type="button" className="adm-eye-btn" onClick={onToggleHide}>
            {hideAmounts ? 'Tampil' : 'Sembunyi'}
          </button>
        </div>

        {dashSummary.status === 'error' && (
          <div className="dep-stack">
            <div style={{ fontSize: 12.5 }}>{dashSummary.message}</div>
            <button type="button" className="adm-eye-btn" onClick={onRetrySummary}>
              Coba Lagi
            </button>
          </div>
        )}

        {sData && (
          <>
            <div style={{ fontSize: 12, opacity: 0.9 }}>
              {isAll
                ? `${Number(sData.tx_count_today || 0)} transaksi aktif${
                    Number(sData.cancelled_count_today || 0) > 0
                      ? ` · ${sData.cancelled_count_today} dibatalkan`
                      : ''
                  } (WIB)`
                : `${Number(sData.tx_count || 0)} transaksi aktif dicatat`}
            </div>

            <div className="adm-sum-grid">
              <div className="adm-sum-mini">
                <div className="adm-sum-mini-label">
                  {isAll ? 'Uang Diterima Hari Ini' : 'Total Uang Masuk'}
                </div>
                <div className="adm-sum-mini-val">
                  {fmt(isAll ? sData.cash_received_today : sData.cash_received_total)}
                </div>
              </div>
              <div className="adm-sum-mini">
                <div className="adm-sum-mini-label">Piutang Nota Hari Ini</div>
                <div className="adm-sum-mini-val">
                  {fmt(isAll ? sData.receivable_today : sData.receivable_day)}
                </div>
              </div>
            </div>

            <MethodBreakdownPills mb={methodBreakdown} fmt={fmt} />

            {!isAll &&
              Number(sData.cash_from_other_notes || 0) > 0 &&
              Array.isArray(sData.cross_worker_breakdown) && (
                <div style={{ fontSize: 12, opacity: 0.92 }}>
                  {`Termasuk terima bayar catatan rekan (${sData.cross_worker_breakdown
                    .map((b) => `${b.creator_name}: ${fmt(b.amount)}`)
                    .join(', ')}).`}
                </div>
              )}

            {unremitted && unremitted.ok && (isAll || workerDepositInfo) && (
              <DepositSummaryBar
                isAdmin
                isMe={false}
                isAll={isAll}
                summary={unremitted}
                workerInfo={workerDepositInfo}
                workerId={isAll ? 'all' : dashWorkerTab}
                labelName={
                  isAll
                    ? 'Semua Toko'
                    : (workerDepositInfo && workerDepositInfo.full_name) || 'Barista'
                }
                formatMoney={fmt}
                onOpenModal={onOpenDepositModal}
              />
            )}
          </>
        )}
      </div>

      {isAll && last7.length > 0 && (
        <div className="adm-panel">
          <div>
            <div className="adm-panel-title">Tren 7 Hari Terakhir</div>
            <div className="adm-subtext">
              {`${shortDayLabel(last7[0].date)} – ${shortDayLabel(last7[last7.length - 1].date)} · Ungu: Penjualan, Hijau: Diterima`}
            </div>
          </div>
          <div className="adm-chart-bars">
            {last7.map((d) => {
              const sVal = Number(d.sales_total || 0);
              const cVal = Number(d.cash_received || 0);
              const sPct = max7 > 0 ? Math.max(sVal > 0 ? 4 : 0, Math.round((sVal / max7) * 100)) : 0;
              const cPct = max7 > 0 ? Math.max(cVal > 0 ? 4 : 0, Math.round((cVal / max7) * 100)) : 0;
              return (
                <div key={d.date} className="adm-bar-col">
                  <div className="adm-bar-val">{hideAmounts ? '•' : sVal > 0 ? `${Math.round(sVal / 1000)}k` : '0'}</div>
                  <div className="adm-bar-track" style={{ gap: 2, padding: '0 2px', boxSizing: 'border-box' }}>
                    <div className="adm-bar-fill" style={{ height: `${sPct}%` }} title={`Penjualan: ${H.formatRupiah(sVal)}`} />
                    <div className="adm-bar-fill is-active" style={{ height: `${cPct}%` }} title={`Diterima: ${H.formatRupiah(cVal)}`} />
                  </div>
                  <div className="adm-bar-lbl">{shortDayLabel(d.date).split(' ')[0]}</div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div className="adm-fab-row">
        <button type="button" className="btn-primary" onClick={onOpenNewTx}>
          + Transaksi Baru
        </button>
        <button type="button" className="btn-secondary" onClick={onRetryList}>
          Muat Ulang
        </button>
      </div>

      <div className="adm-panel">
        {!isAll && (
          <div className="dep-tabs" role="tablist">
            <button
              type="button"
              className={`dep-tab${dashMode === 'tx' ? ' is-active' : ''}`}
              onClick={() => onChangeMode('tx')}
            >
              Daftar Nota
            </button>
            <button
              type="button"
              className={`dep-tab${dashMode === 'items' ? ' is-active' : ''}`}
              onClick={() => onChangeMode('items')}
            >
              Rekap Item
            </button>
          </div>
        )}

        {(isAll || dashMode === 'tx') && (
          <>
            <div className="search-wrap">
              <input
                type="text"
                className="search-input"
                placeholder="Cari pembeli atau nomor nota..."
                value={dashSearch}
                onChange={(e) => onChangeSearch(e.target.value)}
              />
              {dashSearch && (
                <button
                  type="button"
                  className="search-clear"
                  aria-label="Hapus pencarian"
                  onClick={() => onChangeSearch('')}
                >
                  ×
                </button>
              )}
            </div>

            <div className="filter-chips" role="group" aria-label="Filter status">
              {[
                { id: 'all', label: 'Semua' },
                { id: 'paid', label: 'Lunas' },
                { id: 'partial', label: 'Cicil' },
                { id: 'unpaid', label: 'Belum Lunas' },
                { id: 'cancelled', label: 'Batal' },
              ].map((f) => (
                <button
                  key={f.id}
                  type="button"
                  className={`chip${dashStatus === f.id ? ' is-active' : ''}`}
                  onClick={() => onChangeStatus(f.id)}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </>
        )}

        {dashLoading && <div className="purge-empty">Memuat data...</div>}
        {!dashLoading && dashErr && (
          <div className="dep-stack">
            <div className="dep-err" role="alert">{dashErr}</div>
            <button type="button" className="btn-secondary" onClick={onRetryList}>
              Coba Lagi
            </button>
          </div>
        )}

        {!dashLoading && !dashErr && !isAll && dashMode === 'items' && (
          <div className="adm-list">
            {dashItemsSummary.length === 0 ? (
              <div className="purge-empty">Belum ada item terjual pada tanggal ini.</div>
            ) : (
              <>
                <div className="dep-box is-highlight">
                  <div className="dep-kv is-total">
                    <span className="dep-kv-label is-bold">Total item terjual</span>
                    <span className="dep-kv-val">
                      {`${dashItemsSummary.reduce((a, b) => a + Number(b.total_qty || 0), 0)} pcs · ${H.formatRupiah(
                        dashItemsSummary.reduce((a, b) => a + Number(b.total_subtotal || 0), 0)
                      )}`}
                    </span>
                  </div>
                </div>
                {dashItemsSummary.map((it, idx) => (
                  <div key={`${it.product_name}-${idx}`} className="dep-card">
                    <div className="dep-card-head">
                      <strong className="dep-worker-name">{it.product_name}</strong>
                      <span className="dep-kv-val">{H.formatRupiah(it.total_subtotal)}</span>
                    </div>
                    <div className="adm-subtext">{`${it.total_qty} terjual`}</div>
                  </div>
                ))}
              </>
            )}
          </div>
        )}

        {!dashLoading && !dashErr && (isAll || dashMode === 'tx') && (
          <>
            {dashList.length === 0 ? (
              <div className="purge-empty">Belum ada transaksi pada filter ini.</div>
            ) : (
              <div className="adm-list">
                {dashList.map((tx) => (
                  <TxRowCard
                    key={tx.id}
                    tx={tx}
                    showDate={false}
                    payMeta={payMetaMap.get(tx.id)}
                    getProfileName={getProfileName}
                    onOpenTx={onOpenTx}
                  />
                ))}
              </div>
            )}

            <div className="adm-pager">
              <button
                type="button"
                className="btn-secondary btn-compact"
                disabled={dashPage === 0}
                onClick={() => onChangePage(Math.max(0, dashPage - 1))}
              >
                Sebelumnya
              </button>
              <span className="adm-subtext">{`Hal ${dashPage + 1}`}</span>
              <button
                type="button"
                className="btn-secondary btn-compact"
                disabled={!dashHasMore}
                onClick={() => onChangePage(dashPage + 1)}
              >
                Berikutnya
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export function DebtSection({
  debtSummary,
  debtFilter,
  onChangeFilter,
  debtSearch,
  onChangeSearch,
  debtRows,
  debtLoading,
  debtErr,
  debtPage,
  debtHasMore,
  onChangePage,
  onRetry,
  onOpenTx,
  getProfileName,
  payMetaMap,
  hideAmounts,
  onToggleHide,
}) {
  const fmt = (val) => (hideAmounts ? '••••••' : H.formatRupiah(val));
  const totalDebtAmt = debtRows.reduce((sum, r) => sum + Number(r.remaining_amount || 0), 0);

  return (
    <div className="dep-stack">
      <div className="adm-sum-card theme-debt">
        <div className="adm-sum-top">
          <div>
            <div className="adm-sum-label">SEMUA TAGIHAN BELUM LUNAS</div>
            <div className="adm-sum-value">
              {debtSummary.loading
                ? 'Memuat...'
                : `${Number(debtSummary.count || 0)} Nota`}
            </div>
          </div>
          <button type="button" className="adm-eye-btn" onClick={onToggleHide}>
            {hideAmounts ? 'Tampil' : 'Sembunyi'}
          </button>
        </div>
        <div style={{ fontSize: 12.5, opacity: 0.92 }}>
          {`Sisa halaman ini: ${fmt(totalDebtAmt)}`}
        </div>
      </div>

      <div className="adm-panel">
        <div className="search-wrap">
          <input
            type="text"
            className="search-input"
            placeholder="Cari nama penghutang / no nota..."
            value={debtSearch}
            onChange={(e) => onChangeSearch(e.target.value)}
          />
          {debtSearch && (
            <button
              type="button"
              className="search-clear"
              aria-label="Hapus pencarian"
              onClick={() => onChangeSearch('')}
            >
              ×
            </button>
          )}
        </div>

        <div className="filter-chips" role="group" aria-label="Filter piutang">
          {[
            { id: 'all', label: 'Semua Piutang' },
            { id: 'unpaid', label: 'Belum Lunas' },
            { id: 'partial', label: 'Cicil' },
          ].map((f) => (
            <button
              key={f.id}
              type="button"
              className={`chip${debtFilter === f.id ? ' is-active' : ''}`}
              onClick={() => onChangeFilter(f.id)}
            >
              {f.label}
            </button>
          ))}
        </div>

        {debtLoading && <div className="purge-empty">Memuat daftar piutang...</div>}
        {!debtLoading && debtErr && (
          <div className="dep-stack">
            <div className="dep-err" role="alert">{debtErr}</div>
            <button type="button" className="btn-secondary" onClick={onRetry}>
              Coba Lagi
            </button>
          </div>
        )}
        {!debtLoading && !debtErr && debtRows.length === 0 && (
          <div className="purge-empty">Tidak ada piutang terbuka pada filter ini.</div>
        )}
        {!debtLoading && !debtErr && debtRows.length > 0 && (
          <div className="adm-list">
            {debtRows.map((tx) => (
              <TxRowCard
                key={tx.id}
                tx={tx}
                showDate
                payMeta={payMetaMap.get(tx.id)}
                getProfileName={getProfileName}
                onOpenTx={onOpenTx}
              />
            ))}
          </div>
        )}

        <div className="adm-pager">
          <button
            type="button"
            className="btn-secondary btn-compact"
            disabled={debtPage === 0}
            onClick={() => onChangePage(Math.max(0, debtPage - 1))}
          >
            Sebelumnya
          </button>
          <span className="adm-subtext">{`Hal ${debtPage + 1}`}</span>
          <button
            type="button"
            className="btn-secondary btn-compact"
            disabled={!debtHasMore}
            onClick={() => onChangePage(debtPage + 1)}
          >
            Berikutnya
          </button>
        </div>
      </div>
    </div>
  );
}

export function ReportSection({
  client,
  repStart,
  repEnd,
  onChangeStart,
  onChangeEnd,
  onApplyRange,
  repData,
  repLoading,
  repErr,
  onRetry,
  hideAmounts,
  onToggleHide,
  exportStatus,
  exportBusy,
  onExportCsv,
  onExportJson,
  onToast,
  onAuthError,
  onPurged,
}) {
  const fmt = (val) => (hideAmounts ? '••••••' : H.formatRupiah(val));
  const daily = repData && Array.isArray(repData.daily) ? repData.daily : [];
  const activeDays = daily.filter(
    (d) => Number(d.tx_count || 0) > 0 || Number(d.cash_received || 0) > 0
  );
  const shownDays = activeDays.length > 0 ? activeDays : daily.slice(0, 14);

  return (
    <div className="dep-stack">
      <div className="adm-panel">
        <div className="adm-panel-title">Pilih Periode Laporan</div>
        <div className="filter-chips">
          <button
            type="button"
            className="chip"
            onClick={() => {
              const t = H.todayWib();
              onApplyRange(startOfMonthWib(t), t);
            }}
          >
            Bulan Ini
          </button>
          <button
            type="button"
            className="chip"
            onClick={() => {
              const r = prevMonthRangeWib();
              onApplyRange(r.start, r.end);
            }}
          >
            Bulan Lalu
          </button>
          <button
            type="button"
            className="chip"
            onClick={() => {
              const t = H.todayWib();
              onApplyRange(H.shiftDateStr(t, -6), t);
            }}
          >
            7 Hari Terakhir
          </button>
        </div>

        <div className="adm-form-row">
          <div>
            <label className="dep-label" htmlFor="repStart">Dari</label>
            <input
              id="repStart"
              type="date"
              className="adm-date-input"
              style={{ width: '100%', boxSizing: 'border-box' }}
              value={repStart}
              onChange={(e) => onChangeStart(e.target.value)}
            />
          </div>
          <div>
            <label className="dep-label" htmlFor="repEnd">Sampai</label>
            <input
              id="repEnd"
              type="date"
              className="adm-date-input"
              style={{ width: '100%', boxSizing: 'border-box' }}
              value={repEnd}
              onChange={(e) => onChangeEnd(e.target.value)}
            />
          </div>
        </div>

        <button type="button" className="btn-primary" disabled={repLoading} onClick={onRetry}>
          {repLoading ? 'Memuat...' : 'Tampilkan Laporan'}
        </button>
      </div>

      <div className="adm-sum-card">
        <div className="adm-sum-top">
          <div>
            <div className="adm-sum-label">
              {repData
                ? `${shortDayLabel(repData.start_date)} – ${shortDayLabel(repData.end_date)} (${String(repData.end_date || '').slice(0, 4)})`
                : 'LAPORAN PERIODE'}
            </div>
            <div className="adm-sum-value">
              {repLoading ? 'Memuat...' : repErr ? '—' : fmt(repData ? repData.sales_total || 0 : 0)}
            </div>
          </div>
          <button type="button" className="adm-eye-btn" onClick={onToggleHide}>
            {hideAmounts ? 'Tampil' : 'Sembunyi'}
          </button>
        </div>

        {repErr && <div style={{ fontSize: 12.5 }}>{repErr}</div>}

        {repData && !repErr && (
          <>
            <div style={{ fontSize: 12, opacity: 0.9 }}>
              {`${Number(repData.tx_count || 0)} transaksi aktif${
                Number(repData.cancelled_count || 0) > 0
                  ? ` · ${repData.cancelled_count} dibatalkan`
                  : ''
              }`}
            </div>
            <div className="adm-sum-grid">
              <div className="adm-sum-mini">
                <div className="adm-sum-mini-label">Total Uang Diterima</div>
                <div className="adm-sum-mini-val">{fmt(repData.cash_received || 0)}</div>
              </div>
              <div className="adm-sum-mini">
                <div className="adm-sum-mini-label">Catatan</div>
                <div className="adm-sum-mini-val" style={{ fontSize: 12 }}>
                  Bukan laba bersih
                </div>
              </div>
            </div>
          </>
        )}
      </div>

      <div className="adm-panel">
        <div className="adm-panel-title">Rincian Harian</div>
        {shownDays.length === 0 ? (
          <div className="purge-empty">Tidak ada data harian pada periode ini.</div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
              <thead>
                <tr style={{ borderBottom: '1px solid var(--border, #EDEFF5)', textAlign: 'left' }}>
                  <th style={{ padding: '6px 4px' }}>Tgl</th>
                  <th style={{ padding: '6px 4px', textAlign: 'right' }}>Tx</th>
                  <th style={{ padding: '6px 4px', textAlign: 'right' }}>Penjualan</th>
                  <th style={{ padding: '6px 4px', textAlign: 'right' }}>Diterima</th>
                </tr>
              </thead>
              <tbody>
                {shownDays.map((d) => (
                  <tr key={d.date} style={{ borderBottom: '1px solid var(--border, #EDEFF5)' }}>
                    <td style={{ padding: '7px 4px', whiteSpace: 'nowrap' }}>{shortDayLabel(d.date)}</td>
                    <td style={{ padding: '7px 4px', textAlign: 'right' }}>{Number(d.tx_count || 0)}</td>
                    <td style={{ padding: '7px 4px', textAlign: 'right', whiteSpace: 'nowrap' }}>
                      {fmt(d.sales_total || 0)}
                    </td>
                    <td style={{ padding: '7px 4px', textAlign: 'right', whiteSpace: 'nowrap' }}>
                      {fmt(d.cash_received || 0)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="adm-panel">
        <div className="adm-panel-title">Ekspor &amp; Cadangan Data</div>
        <div className="adm-subtext">
          Mengunduh semua nota pada rentang tanggal yang dipilih di atas (WIB).
        </div>
        <div className="dep-inline-row">
          <button type="button" className="btn-secondary" disabled={exportBusy} onClick={onExportCsv}>
            {exportBusy ? 'Memproses...' : 'Export CSV'}
          </button>
          <button type="button" className="btn-primary" disabled={exportBusy} onClick={onExportJson}>
            {exportBusy ? 'Memproses...' : 'Backup JSON'}
          </button>
        </div>
        {exportStatus && <div className="adm-subtext">{exportStatus}</div>}
      </div>

      <AdminPurgeCard
        client={client}
        backupBusy={exportBusy}
        onTriggerBackup={onExportJson}
        onToast={onToast}
        onAuthError={onAuthError}
        onPurged={onPurged}
      />
    </div>
  );
}

export function WorkersSection({ profiles, loading, errMsg, onRetry, onManageProfile }) {
  return (
    <div className="dep-stack">
      <div className="adm-panel">
        <div className="adm-panel-title">Tim &amp; Akses Akun</div>
        <div className="adm-subtext">
          Ubah nama, warna lencana, dan status aktif langsung dari sini. Pembuatan akun baru atau reset kata sandi dilakukan dari Dashboard Authentication Supabase.
        </div>

        {loading && <div className="purge-empty">Memuat daftar tim...</div>}
        {!loading && errMsg && (
          <div className="dep-stack">
            <div className="dep-err" role="alert">{errMsg}</div>
            <button type="button" className="btn-secondary" onClick={onRetry}>
              Coba Lagi
            </button>
          </div>
        )}

        {!loading && !errMsg && profiles.length === 0 && (
          <div className="purge-empty">Belum ada profil terdaftar.</div>
        )}

        {!loading && !errMsg && (
          <div className="adm-list">
            {profiles.map((p) => {
              const color = safeBadgeColor(p.badge_color);
              return (
                <div key={p.id} className="adm-worker-card">
                  <div className="adm-worker-head">
                    <div className="adm-avatar" style={{ background: color }}>
                      {getInitials(p.full_name)}
                    </div>
                    <div className="adm-brand-text" style={{ flex: 1 }}>
                      <div className="adm-brand-name">{p.full_name}</div>
                      <div className="adm-brand-role">
                        {`${roleLabel(p.role)} · ${p.is_active ? 'Aktif' : 'Nonaktif'}`}
                      </div>
                    </div>
                    <span className={`dep-badge ${p.is_active ? 'is-approved' : 'is-rejected'}`}>
                      {p.is_active ? 'Aktif' : 'Nonaktif'}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="btn-secondary btn-compact"
                    onClick={() => onManageProfile(p)}
                  >
                    Kelola Profil
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

export function AuditSection({
  auditFilter,
  onChangeFilter,
  auditRows,
  auditLoading,
  auditErr,
  auditPage,
  auditHasMore,
  onChangePage,
  onRetry,
  getProfileName,
  onOpenAuditDetail,
}) {
  const filters = (Array.isArray(AUDIT_FILTERS) ? AUDIT_FILTERS : []).map((f) =>
    typeof f === 'string'
      ? { id: f, label: f }
      : {
          id: f.id ?? f.value ?? f.action ?? f.key ?? 'all',
          label: f.label ?? f.text ?? f.name ?? 'Semua',
        }
  );

  return (
    <div className="dep-stack">
      <div className="adm-panel">
        <div className="adm-panel-head">
          <div className="adm-panel-title">Log Aktivitas &amp; Audit</div>
          <button type="button" className="btn-secondary btn-compact" onClick={onRetry}>
            Muat Ulang
          </button>
        </div>

        {filters.length > 0 && (
          <div className="filter-chips" role="group" aria-label="Filter log audit">
            {filters.map((f) => (
              <button
                key={String(f.id)}
                type="button"
                className={`chip${auditFilter === f.id ? ' is-active' : ''}`}
                onClick={() => onChangeFilter(f.id)}
              >
                {f.label}
              </button>
            ))}
          </div>
        )}

        {auditLoading && <div className="purge-empty">Memuat log audit...</div>}
        {!auditLoading && auditErr && (
          <div className="dep-stack">
            <div className="dep-err" role="alert">{auditErr}</div>
            <button type="button" className="btn-secondary" onClick={onRetry}>
              Coba Lagi
            </button>
          </div>
        )}
        {!auditLoading && !auditErr && auditRows.length === 0 && (
          <div className="purge-empty">Belum ada catatan aktivitas pada filter ini.</div>
        )}

        {!auditLoading && !auditErr && auditRows.length > 0 && (
          <div className="adm-list">
            {auditRows.map((log) => {
              const label = (ACTION_LABELS && ACTION_LABELS[log.action]) || log.action || '-';
              const actor = typeof getProfileName === 'function' ? getProfileName(log.actor_id) : '-';
              return (
                <button
                  key={log.id}
                  type="button"
                  className="tx-card"
                  onClick={() => onOpenAuditDetail(log)}
                >
                  <div className="tx-card-top">
                    <strong className="tx-buyer">{label}</strong>
                    <span className="meta-pill">{formatAuditEntity(log.entity_type)}</span>
                  </div>
                  <div className="tx-meta-row">
                    <span className="tx-meta">{actor}</span>
                    <span className="tx-meta">{H.formatDateTimeWib(log.created_at)}</span>
                  </div>
                  {log.reason && <div className="adm-subtext">{`Alasan: ${log.reason}`}</div>}
                </button>
              );
            })}
          </div>
        )}

        <div className="adm-pager">
          <button
            type="button"
            className="btn-secondary btn-compact"
            disabled={auditPage === 0}
            onClick={() => onChangePage(Math.max(0, auditPage - 1))}
          >
            Sebelumnya
          </button>
          <span className="adm-subtext">{`Hal ${auditPage + 1}`}</span>
          <button
            type="button"
            className="btn-secondary btn-compact"
            disabled={!auditHasMore}
            onClick={() => onChangePage(auditPage + 1)}
          >
            Berikutnya
          </button>
        </div>
      </div>
    </div>
  );
}

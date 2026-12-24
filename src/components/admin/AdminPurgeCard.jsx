import { useState, useEffect, useRef, useCallback } from 'react';
import Modal from '../Modal';
import * as H from '../../lib/helpers';

const PAGE_SIZE = 20;
const MAX_BATCH = 50;
const STATUS_FILTERS = [
  { id: 'all', label: 'Semua' },
  { id: 'paid', label: 'Lunas' },
  { id: 'cancelled', label: 'Dibatalkan' },
  { id: 'unpaid', label: 'Belum Lunas' },
  { id: 'partial', label: 'Cicil' },
];

function refDateLabel(row) {
  if (row.payment_status === 'cancelled' && row.cancelled_at) {
    return `Batal: ${H.formatDateLabelWib(row.cancelled_at)}`;
  }
  if (row.payment_status === 'paid' && row.paid_at) {
    return `Lunas: ${H.formatDateLabelWib(row.paid_at)}`;
  }
  if (row.last_payment_at) {
    return `Bayar akhir: ${H.formatDateLabelWib(row.last_payment_at)}`;
  }
  return `Dibuat: ${H.formatDateLabelWib(row.ref_at || row.created_at)}`;
}

export default function AdminPurgeCard({
  client,
  backupBusy,
  onTriggerBackup,
  onToast,
  onAuthError,
  onPurged,
}) {
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState('all');
  const [searchInput, setSearchInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(false);
  const [errMsg, setErrMsg] = useState('');
  const [cutoffDateWib, setCutoffDateWib] = useState('');
  const [eligibleCount, setEligibleCount] = useState(0);
  const [eligibleSales, setEligibleSales] = useState(0);
  const [eligibleRem, setEligibleRem] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [rows, setRows] = useState([]);
  const [selectedMap, setSelectedMap] = useState(() => new Map());
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [confirmText, setConfirmText] = useState('');
  const [confirmErr, setConfirmErr] = useState('');
  const [purgeBusy, setPurgeBusy] = useState(false);
  const tokenRef = useRef(0);

  useEffect(() => {
    const timer = setTimeout(() => {
      setSearchQuery(searchInput.trim());
      setPage(0);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const loadCandidates = useCallback(async () => {
    const token = ++tokenRef.current;
    setLoading(true);
    setErrMsg('');
    try {
      const cleanSearch = H.sanitizeSearchTerm(searchQuery);
      const { data, error } = await client.rpc('get_purge_candidates', {
        p_status: status,
        p_search: cleanSearch || null,
        p_limit: PAGE_SIZE,
        p_offset: page * PAGE_SIZE,
      });
      if (token !== tokenRef.current) return;
      if (error) {
        const mapped = H.mapRpcError(error);
        if (mapped.isAuth) {
          onAuthError?.();
          return;
        }
        setErrMsg(mapped.message);
        setRows([]);
        setHasMore(false);
        return;
      }
      const payload = data || {};
      setCutoffDateWib(payload.cutoff_date_wib || '');
      setEligibleCount(Number(payload.eligible_count) || 0);
      setEligibleSales(Number(payload.eligible_active_sales_amount) || 0);
      setEligibleRem(Number(payload.eligible_remaining_amount) || 0);
      setHasMore(Boolean(payload.has_more));
      setRows(Array.isArray(payload.items) ? payload.items : []);
    } catch (_e) {
      if (token !== tokenRef.current) return;
      setErrMsg('Koneksi terputus saat memuat daftar nota lama.');
      setRows([]);
      setHasMore(false);
    } finally {
      if (token === tokenRef.current) setLoading(false);
    }
  }, [client, status, searchQuery, page, onAuthError]);

  useEffect(() => {
    if (!open) return undefined;
    loadCandidates();
    return () => {
      tokenRef.current += 1;
    };
  }, [open, loadCandidates]);

  function toggleOne(row, checked) {
    setSelectedMap((prev) => {
      const next = new Map(prev);
      if (checked) {
        if (!next.has(row.id) && next.size >= MAX_BATCH) {
          onToast?.(`Maksimal ${MAX_BATCH} nota per sekali hapus.`);
          return prev;
        }
        next.set(row.id, row);
      } else {
        next.delete(row.id);
      }
      return next;
    });
  }

  function selectPage() {
    setSelectedMap((prev) => {
      const next = new Map(prev);
      let skipped = 0;
      rows.forEach((row) => {
        if (next.has(row.id)) return;
        if (next.size >= MAX_BATCH) {
          skipped += 1;
          return;
        }
        next.set(row.id, row);
      });
      if (skipped > 0) {
        onToast?.(`Maksimal ${MAX_BATCH} nota tercapai (${skipped} dilewati).`);
      }
      return next;
    });
  }

  let selSales = 0;
  let selRem = 0;
  selectedMap.forEach((row) => {
    if (row.payment_status !== 'cancelled') selSales += Number(row.total_amount || 0);
    selRem += Number(row.remaining_amount || 0);
  });

  async function handleExecutePurge() {
    if (purgeBusy) return;
    setConfirmErr('');
    const cleanReason = reason.trim();
    const cleanConfirm = confirmText.trim();

    if (cleanReason.length < 3 || cleanReason.length > 300) {
      setConfirmErr('Alasan penghapusan wajib diisi (3–300 karakter).');
      return;
    }
    if (cleanConfirm !== 'HAPUS') {
      setConfirmErr('Ketik kata HAPUS dengan huruf besar untuk konfirmasi.');
      return;
    }

    const ids = Array.from(selectedMap.keys());
    if (ids.length < 1 || ids.length > MAX_BATCH) {
      setConfirmErr(`Jumlah nota dipilih tidak valid (1–${MAX_BATCH}).`);
      return;
    }

    setPurgeBusy(true);
    try {
      const { error } = await client.rpc('purge_old_transactions', {
        p_transaction_ids: ids,
        p_reason: cleanReason,
        p_confirm_text: cleanConfirm,
      });
      if (error) {
        const mapped = H.mapRpcError(error);
        if (mapped.isAuth) {
          setConfirmOpen(false);
          onAuthError?.();
          return;
        }
        setConfirmErr(mapped.message);
        return;
      }
      setConfirmOpen(false);
      setReason('');
      setConfirmText('');
      setSelectedMap(new Map());
      onToast?.(`${ids.length} nota lama berhasil dihapus permanen.`);
      loadCandidates();
      onPurged?.();
    } catch (_e) {
      setConfirmErr('Koneksi terputus saat menghapus data.');
    } finally {
      setPurgeBusy(false);
    }
  }

  return (
    <div className="purge-card">
      <div className="purge-head">
        <div>
          <div className="adm-panel-title">Bersihkan Nota Lama (&gt; 90 Hari)</div>
          <div className="adm-subtext">
            Hapus permanen nota berusia lebih dari 90 hari secara manual. Sebaiknya buat Backup JSON dulu sebelum menghapus.
          </div>
        </div>
        <span className="purge-badge">Manual</span>
      </div>

      <div className="purge-toggle-row">
        <button
          type="button"
          className="btn-secondary"
          onClick={() => setOpen((v) => !v)}
        >
          {open ? 'Sembunyikan Daftar Nota' : 'Tampilkan Daftar Nota (> 90 Hari)'}
        </button>
        <button
          type="button"
          className="btn-primary"
          disabled={backupBusy}
          onClick={() => onTriggerBackup?.()}
        >
          {backupBusy ? 'Menyiapkan...' : 'Backup JSON Dulu'}
        </button>
      </div>

      {open && (
        <div className="purge-panel">
          {cutoffDateWib && (
            <div className="purge-cutoff-box">
              {`Batas aman 90 hari WIB: hanya nota sebelum ${H.formatDateLabelWib(cutoffDateWib)} 00:00 WIB (tanpa cicilan 90 hari terakhir) yang bisa dicentang.`}
            </div>
          )}

          <div className="filter-chips" role="group" aria-label="Filter status nota lama">
            {STATUS_FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                className={`chip${status === f.id ? ' is-active' : ''}`}
                onClick={() => {
                  setStatus(f.id);
                  setPage(0);
                }}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div className="purge-search-row">
            <input
              type="text"
              className="purge-search-input"
              placeholder="Cari nama pembeli / no nota..."
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
            />
            <button
              type="button"
              className="btn-secondary btn-compact"
              disabled={loading}
              onClick={loadCandidates}
            >
              Muat Ulang
            </button>
          </div>

          <div className="purge-bulk-row">
            <button
              type="button"
              className="btn-secondary btn-compact"
              disabled={rows.length === 0 || loading}
              onClick={selectPage}
            >
              Pilih Halaman Ini
            </button>
            <button
              type="button"
              className="btn-secondary btn-compact"
              disabled={selectedMap.size === 0}
              onClick={() => setSelectedMap(new Map())}
            >
              Kosongkan Pilihan
            </button>
          </div>

          <div className="purge-meta-bar">
            {`Memenuhi syarat: ${eligibleCount} nota · Nilai aktif: ${H.formatRupiah(eligibleSales)} · Sisa piutang: ${H.formatRupiah(eligibleRem)}`}
          </div>

          {selectedMap.size > 0 && (
            <div className="purge-sel-bar">
              <div>
                <div className="purge-sel-count">{`${selectedMap.size} nota dipilih (maks ${MAX_BATCH})`}</div>
                <div className="purge-sel-sub">
                  {`Aktif ${H.formatRupiah(selSales)} · Sisa piutang ${H.formatRupiah(selRem)}`}
                </div>
              </div>
              <button
                type="button"
                className="dep-btn is-danger"
                style={{ width: 'auto' }}
                onClick={() => {
                  setConfirmErr('');
                  setConfirmOpen(true);
                }}
              >
                Hapus Terpilih
              </button>
            </div>
          )}

          {loading && <div className="purge-empty">Memuat daftar nota &gt; 90 hari...</div>}
          {!loading && errMsg && <div className="dep-err" role="alert">{errMsg}</div>}
          {!loading && !errMsg && rows.length === 0 && (
            <div className="purge-empty">Tidak ada nota berusia lebih dari 90 hari pada filter ini.</div>
          )}

          {!loading && !errMsg && rows.length > 0 && (
            <div className="purge-list" aria-live="polite">
              {rows.map((row) => {
                const isChecked = selectedMap.has(row.id);
                const chkId = `purge-chk-${row.id}`;
                const st = H.statusInfo(row.payment_status);
                return (
                  <div key={row.id} className={`purge-item${isChecked ? ' is-selected' : ''}`}>
                    <label className="purge-check-wrap" htmlFor={chkId}>
                      <input
                        id={chkId}
                        type="checkbox"
                        className="purge-checkbox"
                        checked={isChecked}
                        onChange={(e) => toggleOne(row, e.target.checked)}
                      />
                    </label>
                    <label className="purge-item-body" htmlFor={chkId}>
                      <div className="purge-item-top">
                        <span className="purge-item-no">{row.transaction_number || '-'}</span>
                        <span className={`status-badge ${st.className || ''}`}>{st.label}</span>
                      </div>
                      <div className="purge-item-buyer">{row.buyer_name || 'Tanpa nama'}</div>
                      <div className="purge-item-money">
                        <span>{H.formatRupiah(row.total_amount)}</span>
                        {Number(row.remaining_amount || 0) > 0 && (
                          <span className="purge-item-debt">
                            {`Sisa: ${H.formatRupiah(row.remaining_amount)}`}
                          </span>
                        )}
                      </div>
                      <div className="adm-subtext">
                        {`${refDateLabel(row)} · ${row.creator_name || '-'}`}
                      </div>
                    </label>
                  </div>
                );
              })}
            </div>
          )}

          <div className="adm-pager">
            <button
              type="button"
              className="btn-secondary btn-compact"
              disabled={page === 0 || loading}
              onClick={() => setPage((p) => Math.max(0, p - 1))}
            >
              Sebelumnya
            </button>
            <span className="adm-subtext">{`Hal ${page + 1}`}</span>
            <button
              type="button"
              className="btn-secondary btn-compact"
              disabled={!hasMore || loading}
              onClick={() => setPage((p) => p + 1)}
            >
              Berikutnya
            </button>
          </div>
        </div>
      )}

      {confirmOpen && (
        <Modal
          title="Konfirmasi Hapus Permanen"
          onClose={() => setConfirmOpen(false)}
          closeDisabled={purgeBusy}
        >
          <div className="adm-form-stack">
            <div className="purge-warn-note">
              {`Anda akan menghapus permanen ${selectedMap.size} nota lama beserta rincian item dan riwayat bayarnya. Tindakan ini tidak bisa dibatalkan.`}
            </div>
            <div className="dep-box">
              <div className="dep-kv">
                <span className="dep-kv-label">Nilai penjualan aktif</span>
                <span className="dep-kv-val">{H.formatRupiah(selSales)}</span>
              </div>
              <div className="dep-kv">
                <span className="dep-kv-label">Sisa piutang ikut terhapus</span>
                <span className="dep-kv-val dep-text-red">{H.formatRupiah(selRem)}</span>
              </div>
            </div>
            <div className="field">
              <label className="dep-label" htmlFor="purgeReason">Alasan Penghapusan (Wajib)</label>
              <textarea
                id="purgeReason"
                className="adm-textarea"
                maxLength={300}
                disabled={purgeBusy}
                placeholder="Contoh: Bersih-bersih data > 3 bulan setelah backup JSON"
                value={reason}
                onChange={(e) => {
                  setReason(e.target.value);
                  setConfirmErr('');
                }}
              />
            </div>
            <div className="field">
              <label className="dep-label" htmlFor="purgeConfirmWord">
                Ketik HAPUS (huruf besar) untuk konfirmasi
              </label>
              <input
                id="purgeConfirmWord"
                type="text"
                className="dep-input"
                autoComplete="off"
                disabled={purgeBusy}
                placeholder="HAPUS"
                value={confirmText}
                onChange={(e) => {
                  setConfirmText(e.target.value);
                  setConfirmErr('');
                }}
              />
            </div>

            {confirmErr && <div className="dep-err" role="alert">{confirmErr}</div>}

            <div className="dep-inline-row">
              <button
                type="button"
                className="dep-btn is-outline"
                disabled={purgeBusy}
                onClick={() => setConfirmOpen(false)}
              >
                Batal
              </button>
              <button
                type="button"
                className="dep-btn is-danger"
                disabled={purgeBusy}
                onClick={handleExecutePurge}
              >
                {purgeBusy ? 'Menghapus...' : 'Hapus Permanen'}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

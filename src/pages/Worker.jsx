import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import ProtectedRoute from '../components/ProtectedRoute';
import Modal from '../components/Modal';
import MethodSelector from '../components/MethodSelector';
import { supabase } from '../lib/supabaseClient';
import { signOutLocal, getInitials, roleLabel, safeBadgeColor } from '../lib/auth';
import * as H from '../lib/helpers';

const HIDE_KEY = 'bk_hide_amounts';
const DEFAULT_MENU_SUGGESTIONS = ['Kopi Gula Aren', 'Kopi Sanger', 'Kopi Hitam', 'Kopi Susu', 'Americano', 'Es Teh'];

function getWorkerName(profilesById, id) {
  const p = profilesById.get(id);
  return p ? p.full_name : 'Pengguna';
}
function getWorkerColor(profilesById, id) {
  const p = profilesById.get(id);
  return safeBadgeColor(p ? p.badge_color : '#4F46E5');
}

// ===================== Halaman utama =====================
function WorkerContent({ profile }) {
  const navigate = useNavigate();
  const me = profile;

  const [profilesById, setProfilesById] = useState(new Map());
  const [activeWorkers, setActiveWorkers] = useState([]);
  const [menuSuggestions, setMenuSuggestions] = useState(new Set(DEFAULT_MENU_SUGGESTIONS));

  const [selectedTab, setSelectedTab] = useState('me'); // 'me' | 'debt' | id pekerja lain
  const [selectedDate, setSelectedDate] = useState(H.todayWib());
  const [subTab, setSubTab] = useState('transactions'); // 'transactions' | 'items'
  const [statusFilter, setStatusFilter] = useState('all');
  const [debtFilter, setDebtFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);
  const [hasNext, setHasNext] = useState(false);
  const [hideAmounts, setHideAmounts] = useState(H.safeStorageGet(HIDE_KEY) === '1');
  const [openDebtCount, setOpenDebtCount] = useState(null);

  const [summary, setSummary] = useState({ status: 'loading', mode: null, data: null, label: '', theme: '' });
  const [methodBreakdown, setMethodBreakdown] = useState(null);
  const [list, setList] = useState({ status: 'loading', rows: [], payMeta: new Map(), items: [] });
  const [toast, setToast] = useState('');
  const [modal, setModal] = useState(null); // { type, ... }

  const summaryTokenRef = useRef(0);
  const listTokenRef = useRef(0);
  const toastTimerRef = useRef(null);

  function showToast(msg) {
    setToast(msg);
    clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(''), 2600);
  }

  function displayMoney(val) {
    return hideAmounts ? 'Rp ••••••' : H.formatRupiah(val);
  }

  function getActiveTabProfile() {
    if (selectedTab === 'me') return me;
    if (selectedTab === 'debt') return null;
    return profilesById.get(selectedTab) || me;
  }

  // ---------- Muat daftar profil ----------
  const loadProfiles = useCallback(async () => {
    const { data, error } = await supabase
      .from('profiles')
      .select('id, full_name, role, badge_color, is_active')
      .order('role', { ascending: false })
      .order('full_name', { ascending: true });
    if (error) return;

    const map = new Map();
    const workers = [];
    (data || []).forEach((p) => {
      map.set(p.id, p);
      if (p.is_active === true && p.id !== me.id && p.role === 'worker') workers.push(p);
    });
    if (!map.has(me.id)) map.set(me.id, me);
    setProfilesById(map);
    setActiveWorkers(workers);
  }, [me]);

  const loadOpenDebtBadge = useCallback(async () => {
    const { count, error } = await supabase
      .from('transactions')
      .select('id', { count: 'exact', head: true })
      .in('payment_status', ['unpaid', 'partial']);
    if (!error) setOpenDebtCount(typeof count === 'number' ? count : 0);
  }, []);

  useEffect(() => {
    loadProfiles();
    loadOpenDebtBadge();
  }, [loadProfiles, loadOpenDebtBadge]);

  // ---------- Ringkasan ----------
  const fetchPaymentMethodBreakdown = useCallback(async (dateStr, workerId) => {
    try {
      const bounds = H.wibDayBounds(dateStr);
      let q = supabase
        .from('transaction_payments')
        .select('amount, payment_method')
        .eq('status', 'valid')
        .gte('received_at', bounds.start)
        .lt('received_at', bounds.end);
      if (workerId && workerId !== 'all') q = q.eq('received_by', workerId);
      const { data, error } = await q;
      if (error || !Array.isArray(data)) return { cash: 0, qris: 0, transfer: 0, ok: false };
      const res = { cash: 0, qris: 0, transfer: 0, ok: true };
      data.forEach((p) => {
        const amt = Number(p.amount || 0);
        const m = String(p.payment_method || 'cash').toLowerCase();
        if (m === 'qris') res.qris += amt;
        else if (m === 'transfer') res.transfer += amt;
        else res.cash += amt;
      });
      return res;
    } catch {
      return { cash: 0, qris: 0, transfer: 0, ok: false };
    }
  }, []);

  const loadSummarySection = useCallback(async () => {
    const token = ++summaryTokenRef.current;

    if (selectedTab === 'debt') {
      setSummary({ status: 'loading', mode: 'debt', data: null, label: 'SEMUA TAGIHAN BELUM LUNAS', theme: 'theme-debt' });
      try {
        const { count, error } = await supabase
          .from('transactions')
          .select('id', { count: 'exact', head: true })
          .in('payment_status', ['unpaid', 'partial']);
        if (token !== summaryTokenRef.current) return;
        if (error) {
          setSummary({ status: 'error', mode: 'debt', message: 'Gagal memuat jumlah piutang aktif.', label: 'SEMUA TAGIHAN BELUM LUNAS', theme: 'theme-debt' });
          return;
        }
        setOpenDebtCount(typeof count === 'number' ? count : 0);
        setSummary({ status: 'ready', mode: 'debt', data: { count }, label: 'SEMUA TAGIHAN BELUM LUNAS', theme: 'theme-debt' });
      } catch {
        if (token !== summaryTokenRef.current) return;
        setSummary({ status: 'error', mode: 'debt', message: 'Koneksi terputus saat memuat piutang.', label: 'SEMUA TAGIHAN BELUM LUNAS', theme: 'theme-debt' });
      }
      return;
    }

    const target = getActiveTabProfile();
    if (!target) return;
    const theme = H.cardThemeClass(safeBadgeColor(target.badge_color));
    const label = target.id === me.id ? 'PENJUALAN SAYA' : 'PENJUALAN ' + target.full_name.toUpperCase();
    setSummary({ status: 'loading', mode: 'worker', data: null, label, theme });

    try {
      const { data, error } = await supabase.rpc('get_worker_day_summary', {
        p_date: selectedDate,
        p_worker_id: target.id,
      });
      if (token !== summaryTokenRef.current) return;
      if (error) {
        const mapped = H.mapRpcError(error);
        if (mapped.isAuth) {
          await signOutLocal(supabase);
          navigate('/login?reason=inactive', { replace: true });
          return;
        }
        setSummary({ status: 'error', mode: 'worker', message: mapped.message, label, theme });
        return;
      }
      const mb = await fetchPaymentMethodBreakdown(selectedDate, target.id);
      if (token !== summaryTokenRef.current) return;
      setMethodBreakdown(mb);
      setSummary({ status: 'ready', mode: 'worker', data, label, theme });
    } catch {
      if (token !== summaryTokenRef.current) return;
      setSummary({ status: 'error', mode: 'worker', message: 'Gagal terhubung ke server. Periksa koneksi lalu coba lagi.', label, theme });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedTab, selectedDate, profilesById, me, fetchPaymentMethodBreakdown, navigate]);

  // ---------- Daftar transaksi / rekap item ----------
  const fetchPayMetaByTx = useCallback(async (rows) => {
    const metaMap = new Map();
    const ids = [];
    const creatorByTx = new Map();
    rows.forEach((tx) => { ids.push(tx.id); creatorByTx.set(tx.id, tx.created_by); });
    if (ids.length === 0) return metaMap;
    try {
      const { data, error } = await supabase
        .from('transaction_payments')
        .select('transaction_id, received_by, payment_method')
        .in('transaction_id', ids)
        .eq('status', 'valid');
      if (error || !Array.isArray(data)) return metaMap;
      data.forEach((p) => {
        let entry = metaMap.get(p.transaction_id);
        if (!entry) { entry = { methods: new Set(), crossShift: false }; metaMap.set(p.transaction_id, entry); }
        entry.methods.add(p.payment_method || 'cash');
        const creator = creatorByTx.get(p.transaction_id);
        if (p.received_by && creator && p.received_by !== creator) entry.crossShift = true;
      });
    } catch { /* badge tambahan, boleh gagal diam-diam */ }
    return metaMap;
  }, []);

  const loadTransactionsList = useCallback(async (token) => {
    setList((s) => ({ ...s, status: 'loading' }));

    const from = page * H.PAGE_SIZE;
    const to = from + H.PAGE_SIZE;
    let query = supabase
      .from('transactions')
      .select('id, transaction_number, buyer_name, total_amount, paid_amount, remaining_amount, payment_status, version, created_by, paid_by, created_at')
      .order('created_at', { ascending: false })
      .order('id', { ascending: false });

    if (selectedTab === 'debt') {
      if (debtFilter === 'unpaid') query = query.eq('payment_status', 'unpaid');
      else if (debtFilter === 'partial') query = query.eq('payment_status', 'partial');
      else {
        query = query.in('payment_status', ['unpaid', 'partial']);
        if (debtFilter === 'mine') query = query.eq('created_by', me.id);
      }
    } else {
      const target = getActiveTabProfile();
      if (!target) return;
      const bounds = H.wibDayBounds(selectedDate);
      query = query.eq('created_by', target.id).gte('created_at', bounds.start).lt('created_at', bounds.end);
      if (statusFilter !== 'all') query = query.eq('payment_status', statusFilter);
    }

    const term = H.sanitizeSearchTerm(search);
    if (term) {
      query = query.or('buyer_name.ilike."%' + term + '%",transaction_number.ilike."%' + term + '%"');
    }

    try {
      const { data, error } = await query.range(from, to);
      if (token !== listTokenRef.current) return;
      if (error) {
        const mapped = H.mapRpcError(error);
        if (mapped.isAuth) { await signOutLocal(supabase); navigate('/login?reason=inactive', { replace: true }); return; }
        setList({ status: 'error', message: mapped.message, rows: [], payMeta: new Map(), items: [] });
        return;
      }
      const rows = Array.isArray(data) ? data : [];
      const next = rows.length > H.PAGE_SIZE;
      const visible = next ? rows.slice(0, H.PAGE_SIZE) : rows;
      setHasNext(next);

      if (visible.length === 0) {
        setList({ status: 'empty', rows: [], payMeta: new Map(), items: [] });
        return;
      }
      const payMeta = await fetchPayMetaByTx(visible);
      if (token !== listTokenRef.current) return;
      setList({ status: 'ready', rows: visible, payMeta, items: [] });
    } catch {
      if (token !== listTokenRef.current) return;
      setList({ status: 'error', message: 'Koneksi terputus. Periksa internet lalu coba lagi.', rows: [], payMeta: new Map(), items: [] });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, selectedTab, selectedDate, statusFilter, debtFilter, search, profilesById, me, fetchPayMetaByTx, navigate]);

  const loadItemsSummaryList = useCallback(async (token) => {
    setList((s) => ({ ...s, status: 'loading' }));
    const target = getActiveTabProfile();
    if (!target) return;
    try {
      const { data, error } = await supabase.rpc('get_worker_items_summary', {
        p_date: selectedDate,
        p_worker_id: target.id,
      });
      if (token !== listTokenRef.current) return;
      if (error) {
        const mapped = H.mapRpcError(error);
        if (mapped.isAuth) { await signOutLocal(supabase); navigate('/login?reason=inactive', { replace: true }); return; }
        setList({ status: 'error', message: mapped.message, rows: [], payMeta: new Map(), items: [] });
        return;
      }
      const rows = Array.isArray(data) ? data : [];
      if (rows.length === 0) {
        setList({ status: 'empty-items', rows: [], payMeta: new Map(), items: [] });
        return;
      }
      setMenuSuggestions((prev) => {
        const next = new Set(prev);
        rows.forEach((it) => { if (it.product_name) next.add(it.product_name); });
        return next;
      });
      setList({ status: 'ready-items', rows: [], payMeta: new Map(), items: rows });
    } catch {
      if (token !== listTokenRef.current) return;
      setList({ status: 'error', message: 'Koneksi terputus. Periksa internet lalu coba lagi.', rows: [], payMeta: new Map(), items: [] });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedDate, profilesById, navigate]);

  const loadListSection = useCallback(() => {
    const token = ++listTokenRef.current;
    if (selectedTab !== 'debt' && subTab === 'items') loadItemsSummaryList(token);
    else loadTransactionsList(token);
  }, [selectedTab, subTab, loadItemsSummaryList, loadTransactionsList]);

  const loadActiveView = useCallback(() => {
    loadSummarySection();
    loadListSection();
  }, [loadSummarySection, loadListSection]);

  useEffect(() => {
    if (profilesById.size === 0) return;
    loadActiveView();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedTab, selectedDate, subTab, statusFilter, debtFilter, page, profilesById]);

  // Debounce pencarian (300ms), reset halaman
  useEffect(() => {
    const t = setTimeout(() => {
      setPage(0);
      loadListSection();
    }, 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  async function handleLogout() {
    await signOutLocal(supabase);
    navigate('/login?reason=signed_out', { replace: true });
  }

  function switchTab(tabId) {
    if (selectedTab === tabId) return;
    setSelectedTab(tabId);
    setPage(0);
    if (tabId === 'debt') setSubTab('transactions');
  }

  function switchSubTab(st) {
    if (selectedTab === 'debt') setSelectedTab('me');
    setSubTab(st);
    setPage(0);
  }

  function toggleHideAmounts() {
    setHideAmounts((v) => {
      H.safeStorageSet(HIDE_KEY, !v ? '1' : '0');
      return !v;
    });
  }

  const isDebtTab = selectedTab === 'debt';
  const otherProfile = !isDebtTab && selectedTab !== 'me' ? getActiveTabProfile() : null;

  return (
    <div className="worker-body">
      <main className="worker-page">
        <div className="worker-shell">
          {/* Header */}
          <header className="worker-topbar">
            <div className="user-chip">
              <div className="avatar" aria-hidden="true">{getInitials(me.full_name)}</div>
              <div>
                <div className="user-name">{me.full_name}</div>
                <div className="user-sub">{roleLabel(me.role)} · Shift Harian</div>
              </div>
            </div>
            <div className="topbar-actions">
              <button className="icon-btn" type="button" aria-label="Segarkan data" onClick={loadActiveView}>⟳</button>
              <button className="icon-btn" type="button" aria-label="Keluar" onClick={handleLogout}>⎋</button>
            </div>
          </header>

          {/* Tab pekerja */}
          <nav className="worker-tabs" aria-label="Pilih tampilan catatan">
            <button type="button" className={'worker-tab' + (selectedTab === 'me' ? ' is-active' : '')} onClick={() => switchTab('me')}>
              <span className="tab-dot" style={{ backgroundColor: safeBadgeColor(me.badge_color) }} />
              Saya ({me.full_name})
            </button>
            {activeWorkers.map((p) => (
              <button key={p.id} type="button" className={'worker-tab' + (selectedTab === p.id ? ' is-active' : '')} onClick={() => switchTab(p.id)}>
                <span className="tab-dot" style={{ backgroundColor: safeBadgeColor(p.badge_color) }} />
                {p.full_name}
              </button>
            ))}
            <button type="button" className={'worker-tab is-danger-tab' + (isDebtTab ? ' is-active' : '')} onClick={() => switchTab('debt')}>
              Belum Lunas
              {typeof openDebtCount === 'number' && openDebtCount > 0 && <span className="tab-count">{openDebtCount}</span>}
            </button>
          </nav>

          {/* Date bar */}
          {!isDebtTab && (
            <div className="date-bar">
              <button className="date-nav-btn" type="button" aria-label="Hari sebelumnya" onClick={() => setSelectedDate((d) => H.shiftDateStr(d, -1))}>‹</button>
              <div className="date-input-wrap">
                <input className="date-input" type="date" value={selectedDate} max={H.todayWib()} onChange={(e) => setSelectedDate(e.target.value)} />
              </div>
              <button className="date-nav-btn" type="button" aria-label="Hari berikutnya" disabled={selectedDate >= H.todayWib()} onClick={() => setSelectedDate((d) => H.shiftDateStr(d, 1))}>›</button>
              <button className="date-today-btn" type="button" onClick={() => setSelectedDate(H.todayWib())}>Hari ini</button>
            </div>
          )}

          {otherProfile && otherProfile.id !== me.id && (
            <div className="view-banner" role="note">
              <span className="view-banner-dot" style={{ backgroundColor: safeBadgeColor(otherProfile.badge_color) }} />
              Menampilkan catatan {otherProfile.full_name} — Bukan catatan saya.
            </div>
          )}

          {/* Kartu ringkasan */}
          <SummaryCard summary={summary} me={me} displayMoney={displayMoney} hideAmounts={hideAmounts} toggleHideAmounts={toggleHideAmounts} methodBreakdown={methodBreakdown} retry={loadSummarySection} />

          {/* Aksi cepat */}
          <div className="quick-grid">
            <button className="quick-btn" type="button" onClick={() => setModal({ type: 'add' })}>
              <span className="quick-ico indigo">＋</span>
              <span className="quick-text">Catat</span>
            </button>
            <button className="quick-btn" type="button" onClick={() => switchTab('debt')}>
              <span className="quick-ico rose">📋</span>
              <span className="quick-text">Piutang</span>
            </button>
            <button className="quick-btn" type="button" onClick={() => switchSubTab('items')}>
              <span className="quick-ico emerald">≣</span>
              <span className="quick-text">Rekap Item</span>
            </button>
          </div>

          {/* Sub-tab */}
          {!isDebtTab && (
            <div className="subtabs" role="tablist">
              <button className={'subtab' + (subTab === 'transactions' ? ' is-active' : '')} type="button" onClick={() => switchSubTab('transactions')}>Transaksi</button>
              <button className={'subtab' + (subTab === 'items' ? ' is-active' : '')} type="button" onClick={() => switchSubTab('items')}>Rekap Terjual</button>
            </div>
          )}

          {/* Toolbar pencarian & filter */}
          {(isDebtTab || subTab === 'transactions') && (
            <div className="toolbar">
              <div className="search-wrap">
                <input
                  className="search-input"
                  type="search"
                  placeholder="Cari nama pembeli atau nomor nota..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
                {search && <button className="search-clear" type="button" onClick={() => setSearch('')}>×</button>}
              </div>
              <FilterChips
                isDebt={isDebtTab}
                current={isDebtTab ? debtFilter : statusFilter}
                onChange={(id) => {
                  setPage(0);
                  if (isDebtTab) setDebtFilter(id); else setStatusFilter(id);
                }}
              />
            </div>
          )}

          {/* Daftar */}
          <ListSection
            list={list}
            isDebtTab={isDebtTab}
            selectedTab={selectedTab}
            selectedDate={selectedDate}
            search={search}
            profilesById={profilesById}
            me={me}
            onOpenDetail={(txId) => setModal({ type: 'detail', txId })}
            retry={loadListSection}
          />

          {/* Pager */}
          {(page > 0 || hasNext) && list.status !== 'ready-items' && (
            <nav className="pager" aria-label="Navigasi halaman">
              <button className="btn-secondary btn-compact" type="button" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>Sebelumnya</button>
              <span className="pager-info">Halaman {page + 1}</span>
              <button className="btn-secondary btn-compact" type="button" disabled={!hasNext} onClick={() => setPage((p) => p + 1)}>Berikutnya</button>
            </nav>
          )}

          {/* Bottom nav */}
          <nav className="bottom-nav" aria-label="Navigasi bawah">
            <button className={'nav-btn' + (selectedTab === 'me' && subTab === 'transactions' ? ' is-active' : '')} type="button" onClick={() => { switchTab('me'); switchSubTab('transactions'); }}>
              <span className="nav-label">Saya</span>
            </button>
            <button className={'nav-btn' + (isDebtTab ? ' is-active' : '')} type="button" onClick={() => switchTab('debt')}>
              {typeof openDebtCount === 'number' && openDebtCount > 0 && <span className="nav-dot" />}
              <span className="nav-label">Piutang</span>
            </button>
            <button className="fab-btn" type="button" aria-label="Tambah transaksi baru" onClick={() => setModal({ type: 'add' })}>＋</button>
            <button className={'nav-btn' + (!isDebtTab && subTab === 'items' ? ' is-active' : '')} type="button" onClick={() => switchSubTab('items')}>
              <span className="nav-label">Rekap</span>
            </button>
            <button className="nav-btn" type="button" disabled>
              <span className="nav-label">Akun</span>
            </button>
          </nav>
        </div>
      </main>

      {modal?.type === 'add' && (
        <AddTransactionModal
          menuSuggestions={menuSuggestions}
          onClose={() => setModal(null)}
          onSaved={(result) => {
            setModal(null);
            setMenuSuggestions((prev) => {
              const next = new Set(prev);
              result.items.forEach((it) => next.add(it.product_name));
              return next;
            });
            showToast(result.replayed ? 'Transaksi sudah tersimpan sebelumnya (tidak ganda).' : 'Transaksi tersimpan.');
            setSelectedTab('me');
            setSelectedDate(H.todayWib());
            setSubTab('transactions');
            setPage(0);
            loadActiveView();
            loadOpenDebtBadge();
          }}
        />
      )}

      {modal?.type === 'detail' && (
        <DetailModal
          txId={modal.txId}
          me={me}
          profilesById={profilesById}
          onClose={() => setModal(null)}
          onOpenFullPay={(tx) => setModal({ type: 'fullpay', tx })}
          onOpenInstallment={(tx) => setModal({ type: 'installment', tx })}
          onOpenAddItem={(tx) => setModal({ type: 'additem', tx })}
          onToast={showToast}
        />
      )}

      {modal?.type === 'fullpay' && (
        <ConfirmFullPayModal
          tx={modal.tx}
          onBack={() => setModal({ type: 'detail', txId: modal.tx.id })}
          onDone={() => { setModal({ type: 'detail', txId: modal.tx.id }); loadActiveView(); loadOpenDebtBadge(); showToast('Transaksi ditandai Lunas.'); }}
        />
      )}

      {modal?.type === 'installment' && (
        <InstallmentModal
          tx={modal.tx}
          onBack={() => setModal({ type: 'detail', txId: modal.tx.id })}
          onDone={() => { setModal({ type: 'detail', txId: modal.tx.id }); loadActiveView(); loadOpenDebtBadge(); showToast('Pembayaran cicilan tersimpan.'); }}
        />
      )}

      {modal?.type === 'additem' && (
        <AddItemModal
          tx={modal.tx}
          onBack={() => setModal({ type: 'detail', txId: modal.tx.id })}
          onDone={() => { setModal({ type: 'detail', txId: modal.tx.id }); loadActiveView(); showToast('Item ditambahkan ke nota.'); }}
        />
      )}

      {toast && <div className="toast" role="status">{toast}</div>}
    </div>
  );
}

// ===================== Sub-komponen =====================

function FilterChips({ isDebt, current, onChange }) {
  const options = isDebt
    ? [{ id: 'all', label: 'Semua' }, { id: 'unpaid', label: 'Belum Lunas' }, { id: 'partial', label: 'Cicilan' }, { id: 'mine', label: 'Catatan Saya' }]
    : [{ id: 'all', label: 'Semua' }, { id: 'unpaid', label: 'Belum Lunas' }, { id: 'partial', label: 'Cicilan' }, { id: 'paid', label: 'Lunas' }, { id: 'cancelled', label: 'Batal' }];
  return (
    <div className="filter-chips" role="group" aria-label="Filter status transaksi">
      {options.map((opt) => (
        <button key={opt.id} type="button" className={'chip' + (current === opt.id ? ' is-active' : '')} onClick={() => onChange(opt.id)}>
          {opt.label}
        </button>
      ))}
    </div>
  );
}

function SummaryCard({ summary, me, displayMoney, hideAmounts, toggleHideAmounts, methodBreakdown, retry }) {
  const themeClass = 'summary-card' + (summary.theme ? ' ' + summary.theme : '');

  if (summary.status === 'loading') {
    return (
      <section className={themeClass}>
        <div className="sc-top"><span className="sc-label">{summary.label}</span></div>
        <div className="sc-amount">Memuat...</div>
        <div className="sc-sub">Mengambil angka dari database</div>
      </section>
    );
  }
  if (summary.status === 'error') {
    return (
      <section className={themeClass}>
        <div className="sc-top"><span className="sc-label">{summary.label}</span></div>
        <div className="sc-error-row">
          <div className="sc-sub" style={{ marginBottom: 0 }}>{summary.message}</div>
          <button className="sc-retry-btn" type="button" onClick={retry}>Coba lagi</button>
        </div>
      </section>
    );
  }
  if (summary.mode === 'debt') {
    const count = summary.data?.count;
    return (
      <section className={themeClass}>
        <div className="sc-top"><span className="sc-label">{summary.label}</span></div>
        <div className="sc-amount">{count === null || count === undefined ? '—' : count + ' nota aktif'}</div>
        <div className="sc-sub" style={{ marginBottom: 0 }}>Mencakup seluruh tanggal &amp; semua pekerja agar pelunasan lintas shift mudah dicari.</div>
      </section>
    );
  }

  const data = summary.data;
  if (!data) return null;
  const isMe = data.worker_id === me.id;

  return (
    <section className={themeClass}>
      <div className="sc-top">
        <span className="sc-label">
          {(isMe ? 'PENJUALAN SAYA · ' : 'PENJUALAN ' + String(data.worker_name).toUpperCase() + ' · ') + H.formatDateLabelWib(data.date)}
        </span>
        <button type="button" className="sc-eye-btn" style={{ fontSize: '11.5px', fontWeight: 700, width: 'auto', padding: '0 10px' }} onClick={toggleHideAmounts}>
          {hideAmounts ? 'Lihat' : 'Tutup'}
        </button>
      </div>
      <div className="sc-amount">{displayMoney(data.sales_total)}</div>
      <div className="sc-sub">{Number(data.tx_count || 0)} transaksi aktif dicatat (tidak termasuk batal)</div>
      <div className="sc-stats">
        <div className="sc-stat">
          <span className="sc-stat-label">Total Uang Masuk</span>
          <span className="sc-stat-val">{displayMoney(data.cash_received_total)}</span>
        </div>
        <div className="sc-stat-sep" aria-hidden="true" />
        <div className="sc-stat">
          <span className="sc-stat-label">Piutang Hari Ini</span>
          <span className="sc-stat-val">{displayMoney(data.receivable_day)}</span>
        </div>
      </div>
      {methodBreakdown?.ok && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 6, marginTop: 8, padding: '8px 10px', borderRadius: 12, background: 'rgba(255,255,255,0.10)', border: '1px solid rgba(255,255,255,0.14)' }}>
          {[['Uang Laci', methodBreakdown.cash], ['QRIS', methodBreakdown.qris], ['Transfer', methodBreakdown.transfer]].map(([label, val], idx) => (
            <div key={label} style={{ minWidth: 0, paddingLeft: idx > 0 ? 8 : 0, borderLeft: idx > 0 ? '1px solid rgba(255,255,255,0.18)' : 'none' }}>
              <div style={{ fontSize: 11, opacity: 0.8, marginBottom: 2 }}>{label}</div>
              <div style={{ fontSize: 13, fontWeight: 700, whiteSpace: 'nowrap' }}>{displayMoney(val)}</div>
            </div>
          ))}
        </div>
      )}
      {Number(data.cash_from_other_notes || 0) > 0 && Array.isArray(data.cross_worker_breakdown) && (
        <div className="sc-cross-note">
          Termasuk terima bayar catatan rekan ({data.cross_worker_breakdown.map((b) => b.creator_name + ': ' + displayMoney(b.amount)).join(', ')}).
        </div>
      )}
    </section>
  );
}

function ListSection({ list, isDebtTab, selectedTab, selectedDate, search, profilesById, me, onOpenDetail, retry }) {
  if (list.status === 'loading') {
    return <section className="card state-card"><div className="card-title">Memuat...</div></section>;
  }
  if (list.status === 'error') {
    return (
      <section className="card state-card">
        <div className="card-title">Gagal memuat</div>
        <p className="card-desc">{list.message}</p>
        <button className="btn-secondary btn-compact" type="button" onClick={retry}>Coba lagi</button>
      </section>
    );
  }
  if (list.status === 'empty') {
    const term = H.sanitizeSearchTerm(search);
    const msg = term
      ? `Tidak ada transaksi yang cocok dengan pencarian "${term}".`
      : isDebtTab
        ? 'Tidak ada tagihan belum lunas saat ini.'
        : `Belum ada transaksi pada tanggal ${H.formatDateLabelWib(selectedDate)}.`;
    return <section className="card state-card"><div className="card-title">Belum ada transaksi</div><p className="card-desc">{msg}</p></section>;
  }
  if (list.status === 'empty-items') {
    return <section className="card state-card"><div className="card-title">Belum ada item terjual</div></section>;
  }

  if (list.status === 'ready-items') {
    let totalQty = 0;
    let totalVal = 0;
    list.items.forEach((it) => { totalQty += Number(it.total_qty || 0); totalVal += Number(it.total_subtotal || 0); });
    return (
      <section>
        <div className="card" style={{ marginTop: 12, padding: '14px 16px' }}>
          <div className="detail-row">
            <span className="info-label">Total item terjual (aktif)</span>
            <span className="detail-row-val">{totalQty} pcs · {H.formatRupiah(totalVal)}</span>
          </div>
        </div>
        <div className="item-summary-list">
          {list.items.map((it) => (
            <div className="item-summary-row" key={it.product_name}>
              <div>
                <div className="item-summary-name">{it.product_name}</div>
                <div className="item-summary-qty">{it.total_qty} terjual</div>
              </div>
              <div className="item-summary-sub">{H.formatRupiah(it.total_subtotal)}</div>
            </div>
          ))}
        </div>
      </section>
    );
  }

  // ready (transactions)
  return (
    <section>
      <div className="list-wrap">
        {list.rows.map((tx) => {
          const color = getWorkerColor(profilesById, tx.created_by);
          const creator = getWorkerName(profilesById, tx.created_by);
          const isMine = tx.created_by === me.id;
          const st = H.statusInfo(tx.payment_status);
          const isDebt = tx.payment_status === 'unpaid' || tx.payment_status === 'partial';
          const ageDays = isDebt ? H.debtAgeDaysWib(tx.created_at) : 0;
          const isOverdue = isDebt && ageDays >= 30;
          const meta = list.payMeta.get(tx.id);
          const isCrossShift = Boolean((tx.paid_by && tx.paid_by !== tx.created_by) || meta?.crossShift);

          return (
            <button
              key={tx.id}
              type="button"
              className={'tx-card' + (isOverdue ? ' tx-card--overdue' : '')}
              style={{ borderLeftColor: color }}
              onClick={() => onOpenDetail(tx.id)}
            >
              <div className="tx-card-top">
                <div className="tx-buyer">{tx.buyer_name}</div>
                <div className={'tx-amount' + (tx.payment_status === 'cancelled' ? ' is-cancelled' : '')}>{H.formatRupiah(tx.total_amount)}</div>
              </div>
              <div className="tx-meta-row">
                <span className="tx-meta">
                  <span className="worker-tag"><span className="worker-tag-dot" style={{ backgroundColor: color }} />{creator}</span>
                  {isMine && <span className="me-tag">Saya</span>}
                  {' · '}{isDebtTab ? H.formatDateTimeWib(tx.created_at) : H.formatTimeWib(tx.created_at)}
                </span>
                <span className={'status-badge ' + st.cls}>{st.label}</span>
              </div>
              <div className="tx-meta-row">
                <span className="tx-meta">{tx.transaction_number}</span>
                {(tx.payment_status === 'partial' || tx.payment_status === 'unpaid') && (
                  <span className="tx-remaining">Sisa {H.formatRupiah(tx.remaining_amount)}</span>
                )}
              </div>
              {(isCrossShift || (meta && meta.methods.size > 0) || isOverdue) && (
                <div className="tx-pills-row">
                  {isCrossShift && <span className="meta-pill meta-pill--cross">Lintas shift</span>}
                  {meta && Array.from(meta.methods).map((m) => <span className="meta-pill meta-pill--method" key={m}>{H.paymentMethodLabel(m)}</span>)}
                  {isOverdue && <span className="meta-pill meta-pill--overdue">Piutang {ageDays} hari</span>}
                </div>
              )}
            </button>
          );
        })}
      </div>
    </section>
  );
}

// ---------- Modal: Tambah Transaksi ----------
function AddTransactionModal({ menuSuggestions, onClose, onSaved }) {
  const [buyer, setBuyer] = useState('');
  const [notes, setNotes] = useState('');
  const [rows, setRows] = useState([{ id: 1, name: '', qty: '1', price: '', errors: {} }]);
  const [alert, setAlert] = useState('');
  const [busy, setBusy] = useState(false);
  const nextRowId = useRef(2);
  const draftKeyRef = useRef(null);
  const draftSigRef = useRef(null);

  function updateRow(id, patch) {
    setRows((rs) => rs.map((r) => (r.id === id ? { ...r, ...patch, errors: {} } : r)));
  }
  function addRow() {
    setRows((rs) => [...rs, { id: nextRowId.current++, name: '', qty: '1', price: '', errors: {} }]);
  }
  function removeRow(id) {
    setRows((rs) => (rs.length > 1 ? rs.filter((r) => r.id !== id) : rs));
  }

  async function handleSave() {
    if (busy) return;
    setAlert('');
    const buyerName = buyer.trim() || 'Pelanggan';
    const itemsPayload = [];
    let hasError = false;
    const newRows = rows.map((r) => {
      const errors = {};
      const rawProd = r.name.trim();
      const prod = rawProd ? rawProd.charAt(0).toUpperCase() + rawProd.slice(1) : '';
      if (!prod) { errors.name = 'Nama produk wajib diisi.'; hasError = true; }
      else if (prod.length > 100) { errors.name = 'Maksimal 100 karakter.'; hasError = true; }

      const q = H.parseQtyInput(r.qty);
      if (!q.valid) { errors.qty = q.error; hasError = true; }

      const p = H.parseRupiahInput(r.price, 0, 100000000);
      if (!p.valid) { errors.price = p.error; hasError = true; }

      if (prod && q.valid && p.valid) {
        itemsPayload.push({ product_name: prod, quantity: q.value, unit_price: p.value });
      }
      return { ...r, errors };
    });
    setRows(newRows);
    if (hasError) return;

    const sig = JSON.stringify({ buyer: buyerName, notes: notes.trim() || null, items: itemsPayload });
    if (draftSigRef.current !== sig || !draftKeyRef.current) {
      draftSigRef.current = sig;
      draftKeyRef.current = H.generateUuid();
    }

    setBusy(true);
    try {
      const { data, error } = await supabase.rpc('create_transaction', {
        p_idempotency_key: draftKeyRef.current,
        p_buyer_name: buyerName,
        p_items: itemsPayload,
        p_notes: notes.trim() || null,
      });
      if (error) {
        const mapped = H.mapRpcError(error);
        setAlert(mapped.message);
        setBusy(false);
        return;
      }
      draftKeyRef.current = null;
      draftSigRef.current = null;
      onSaved({ tx: data, items: itemsPayload, replayed: data?.replayed });
    } catch {
      setAlert('Koneksi terputus. Tekan "Simpan" lagi — tidak akan tercatat ganda.');
      setBusy(false);
    }
  }

  return (
    <Modal title="Catat Transaksi Baru" onClose={onClose} closeDisabled={busy} footer={
      <button className="btn-primary" type="button" style={{ width: '100%' }} disabled={busy} onClick={handleSave}>
        {busy ? 'Menyimpan...' : 'Simpan Transaksi'}
      </button>
    }>
      {alert && <div className="alert is-error" role="alert">{alert}</div>}
      <div className="field">
        <label htmlFor="newTxBuyer">Nama Pembeli</label>
        <input id="newTxBuyer" className="input" type="text" maxLength={100} placeholder="Pelanggan" value={buyer} onChange={(e) => setBuyer(e.target.value)} />
      </div>

      <datalist id="menuSuggestions">
        {Array.from(menuSuggestions).sort((a, b) => a.localeCompare(b, 'id')).map((name) => <option key={name} value={name} />)}
      </datalist>

      <div className="detail-section-title">Item</div>
      {rows.map((r, idx) => (
        <div className="card" style={{ padding: 10, marginBottom: 8 }} key={r.id}>
          <div className="field">
            <label>Nama produk</label>
            <input className="input" list="menuSuggestions" value={r.name} onChange={(e) => updateRow(r.id, { name: e.target.value })} placeholder="Kopi Susu" />
            {r.errors.name && <p className="field-error">{r.errors.name}</p>}
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <div className="field" style={{ flex: 1 }}>
              <label>Jumlah</label>
              <input className="input" inputMode="numeric" value={r.qty} onChange={(e) => updateRow(r.id, { qty: e.target.value })} />
              {r.errors.qty && <p className="field-error">{r.errors.qty}</p>}
            </div>
            <div className="field" style={{ flex: 2 }}>
              <label>Harga satuan</label>
              <input className="input" inputMode="numeric" placeholder="20000" value={r.price} onChange={(e) => updateRow(r.id, { price: e.target.value })} />
              {r.errors.price && <p className="field-error">{r.errors.price}</p>}
            </div>
          </div>
          {rows.length > 1 && (
            <button type="button" className="btn-secondary btn-compact" onClick={() => removeRow(r.id)}>Hapus item {idx + 1}</button>
          )}
        </div>
      ))}
      <button type="button" className="btn-secondary" style={{ width: '100%', marginBottom: 12 }} onClick={addRow}>+ Tambah Item Lain</button>

      <div className="field">
        <label htmlFor="newTxNotes">Catatan (opsional)</label>
        <textarea id="newTxNotes" className="input" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
      </div>
    </Modal>
  );
}

// ---------- Modal: Detail Transaksi ----------
function DetailModal({ txId, me, profilesById, onClose, onOpenFullPay, onOpenInstallment, onOpenAddItem, onToast }) {
  const [state, setState] = useState({ status: 'loading' });

  const load = useCallback(async () => {
    setState({ status: 'loading' });
    try {
      const [txRes, itemsRes, payRes] = await Promise.all([
        supabase.from('transactions').select('id, transaction_number, buyer_name, notes, total_amount, paid_amount, remaining_amount, payment_status, version, created_by, created_at, paid_at, paid_by, cancelled_at, cancelled_by, cancellation_reason').eq('id', txId).maybeSingle(),
        supabase.from('transaction_items').select('id, product_name, quantity, unit_price, subtotal').eq('transaction_id', txId).order('created_at', { ascending: true }),
        supabase.from('transaction_payments').select('id, amount, status, payment_method, received_by, received_at, note, void_reason, voided_at').eq('transaction_id', txId).order('received_at', { ascending: true }),
      ]);
      const err = txRes.error || itemsRes.error || payRes.error;
      if (err) {
        setState({ status: 'error', message: H.mapRpcError(err).message });
        return;
      }
      if (!txRes.data) { setState({ status: 'error', message: 'Transaksi tidak ditemukan.' }); return; }
      setState({ status: 'ready', tx: txRes.data, items: itemsRes.data || [], payments: payRes.data || [] });
    } catch {
      setState({ status: 'error', message: 'Koneksi terputus saat memuat detail.' });
    }
  }, [txId]);

  useEffect(() => { load(); }, [load]);

  if (state.status === 'loading') {
    return <Modal title="Detail Transaksi" onClose={onClose}><p className="card-desc">Mengambil rincian item &amp; riwayat pembayaran...</p></Modal>;
  }
  if (state.status === 'error') {
    return (
      <Modal title="Detail Transaksi" onClose={onClose}>
        <div className="alert is-error">{state.message}</div>
        <button className="btn-secondary" style={{ width: '100%' }} type="button" onClick={load}>Coba lagi</button>
      </Modal>
    );
  }

  const { tx, items, payments } = state;
  const st = H.statusInfo(tx.payment_status);
  const creatorName = getWorkerName(profilesById, tx.created_by);
  const creatorColor = getWorkerColor(profilesById, tx.created_by);
  const receipt = H.buildReceiptText(tx, items, creatorName);
  const canPay = tx.payment_status === 'unpaid' || tx.payment_status === 'partial';
  const canAddItem = tx.payment_status !== 'cancelled' && tx.payment_status !== 'paid';

  return (
    <Modal
      title={'Detail ' + tx.transaction_number}
      onClose={onClose}
      footer={canPay && (
        <div className="btn-row" style={{ marginTop: 0 }}>
          <button className="btn-secondary" type="button" onClick={() => onOpenInstallment(tx)}>Bayar Cicil</button>
          <button className="btn-success" type="button" onClick={() => onOpenFullPay(tx)}>Tandai Lunas</button>
        </div>
      )}
    >
      <div className="detail-box">
        <div className="detail-row"><span className="info-label">No. Nota</span><span className="detail-row-val">{tx.transaction_number}</span></div>
        <div className="detail-row"><span className="info-label">Pembeli</span><span className="detail-row-val">{tx.buyer_name}</span></div>
        <div className="detail-row">
          <span className="info-label">Dicatat oleh</span>
          <span className="detail-row-val"><span className="worker-tag"><span className="worker-tag-dot" style={{ backgroundColor: creatorColor }} />{creatorName}{tx.created_by === me.id ? ' (Saya)' : ''}</span></span>
        </div>
        <div className="detail-row"><span className="info-label">Waktu catat</span><span className="detail-row-val">{H.formatDateTimeWib(tx.created_at)}</span></div>
        <div className="detail-row"><span className="info-label">Status</span><span className={'status-badge ' + st.cls}>{st.label}</span></div>
        {tx.notes && <div className="detail-row"><span className="info-label">Catatan</span><span className="detail-row-val">{tx.notes}</span></div>}
      </div>

      <div className="detail-section-title" style={{ display: 'flex', justifyContent: 'space-between' }}>
        <span>Rincian Produk</span>
        {canAddItem && <button type="button" style={{ border: '1px solid #059669', background: '#ecfdf5', color: '#047857', fontSize: 11, fontWeight: 700, padding: '4px 10px', borderRadius: 999 }} onClick={() => onOpenAddItem(tx)}>+ Tambah Item</button>}
      </div>
      <div className="detail-box">
        {items.length > 0 ? items.map((it) => (
          <div className="detail-row" key={it.id}>
            <div><div style={{ fontWeight: 700 }}>{it.product_name}</div><div className="hint-text">{it.quantity} × {H.formatRupiah(it.unit_price)}</div></div>
            <span className="detail-row-val">{H.formatRupiah(it.subtotal)}</span>
          </div>
        )) : <p className="hint-text">Tidak ada item.</p>}
      </div>

      <div className="detail-box" style={{ marginTop: 10 }}>
        <div className="detail-row"><span className="info-label">Total Tagihan</span><span className="detail-row-val">{H.formatRupiah(tx.total_amount)}</span></div>
        <div className="detail-row"><span className="info-label">Sudah Dibayar</span><span className="detail-row-val" style={{ color: '#047857' }}>{H.formatRupiah(tx.paid_amount)}</span></div>
        <div className="detail-row">
          <span className="info-label" style={{ fontWeight: 700 }}>Sisa Tagihan</span>
          <span className="detail-row-val" style={{ color: Number(tx.remaining_amount) > 0 && tx.payment_status !== 'cancelled' ? '#BE123C' : '#0F172A' }}>
            {tx.payment_status === 'cancelled' ? 'Rp0' : H.formatRupiah(tx.remaining_amount)}
          </span>
        </div>
      </div>

      <div className="detail-section-title">Riwayat Pembayaran</div>
      <div className="detail-box">
        {payments.length > 0 ? payments.map((p) => {
          const isVoid = p.status === 'voided';
          return (
            <div className="pay-history-item" key={p.id}>
              <div className="detail-row" style={{ padding: 0 }}>
                <div>
                  <div className={isVoid ? 'pay-voided' : ''} style={{ fontWeight: 700 }}>{H.formatRupiah(p.amount)}{isVoid ? ' (Di-void)' : ''}</div>
                  <div className="hint-text">Diterima {getWorkerName(profilesById, p.received_by)} · {H.paymentMethodLabel(p.payment_method)} · {H.formatDateTimeWib(p.received_at)}</div>
                  {!isVoid && p.received_by && p.received_by !== tx.created_by && <span className="meta-pill meta-pill--cross">Lintas shift</span>}
                  {p.note && <div className="hint-text">Catatan: {p.note}</div>}
                </div>
                <span className={'status-badge ' + (isVoid ? 'status-cancelled' : 'status-paid')}>{isVoid ? 'Batal' : 'Sah'}</span>
              </div>
            </div>
          );
        }) : <p className="hint-text">Belum ada pembayaran masuk.</p>}
      </div>

      <div className="btn-row">
        <button className="btn-secondary" type="button" onClick={async () => { const ok = await H.copyText(receipt); onToast(ok ? 'Ringkasan struk disalin.' : 'Gagal menyalin teks.'); }}>Salin Struk</button>
        <a className="btn-wa" href={'https://wa.me/?text=' + encodeURIComponent(receipt)} target="_blank" rel="noopener noreferrer">Kirim WA</a>
      </div>
    </Modal>
  );
}

// ---------- Modal: Tandai Lunas ----------
function ConfirmFullPayModal({ tx, onBack, onDone }) {
  const [method, setMethod] = useState('cash');
  const [alert, setAlert] = useState('');
  const [busy, setBusy] = useState(false);
  const rem = Number(tx.remaining_amount);

  async function confirm() {
    if (busy) return;
    setAlert('');
    setBusy(true);
    try {
      const { error } = await supabase.rpc('record_payment', {
        p_idempotency_key: H.generateUuid(),
        p_transaction_id: tx.id,
        p_amount: rem,
        p_note: null,
        p_payment_method: method,
      });
      if (error) { setAlert(H.mapRpcError(error).message); setBusy(false); return; }
      onDone();
    } catch {
      setAlert('Koneksi terputus. Tekan "Ya, Lunas" lagi — pembayaran tidak akan tercatat ganda.');
      setBusy(false);
    }
  }

  return (
    <Modal title="Konfirmasi Lunas" onClose={onBack} closeDisabled={busy} footer={
      <div className="btn-row" style={{ marginTop: 0 }}>
        <button className="btn-secondary" type="button" disabled={busy} onClick={onBack}>Batal</button>
        <button className="btn-success" type="button" disabled={busy} onClick={confirm}>{busy ? 'Memproses...' : 'Ya, Lunas'}</button>
      </div>
    }>
      {alert && <div className="alert is-error">{alert}</div>}
      <p>Tandai nota <strong>{tx.transaction_number}</strong> lunas sebesar <strong>{H.formatRupiah(rem)}</strong>?</p>
      <div className="field">
        <label>Metode pembayaran</label>
        <MethodSelector value={method} onChange={setMethod} disabled={busy} />
      </div>
    </Modal>
  );
}

// ---------- Modal: Bayar Cicil ----------
function InstallmentModal({ tx, onBack, onDone }) {
  const rem = Number(tx.remaining_amount);
  const [method, setMethod] = useState('cash');
  const [amount, setAmount] = useState(String(rem));
  const [amtError, setAmtError] = useState('');
  const [alert, setAlert] = useState('');
  const [busy, setBusy] = useState(false);

  async function confirm() {
    if (busy) return;
    setAlert('');
    const parsed = H.parseRupiahInput(amount, 1, rem);
    if (!parsed.valid) { setAmtError(parsed.error); return; }
    setAmtError('');
    setBusy(true);
    try {
      const { error } = await supabase.rpc('record_payment', {
        p_idempotency_key: H.generateUuid(),
        p_transaction_id: tx.id,
        p_amount: parsed.value,
        p_note: null,
        p_payment_method: method,
      });
      if (error) { setAlert(H.mapRpcError(error).message); setBusy(false); return; }
      onDone();
    } catch {
      setAlert('Koneksi terputus. Coba lagi — tidak akan tercatat ganda.');
      setBusy(false);
    }
  }

  return (
    <Modal title="Bayar Cicil" onClose={onBack} closeDisabled={busy} footer={
      <div className="btn-row" style={{ marginTop: 0 }}>
        <button className="btn-secondary" type="button" disabled={busy} onClick={onBack}>Batal</button>
        <button className="btn-primary" type="button" disabled={busy} onClick={confirm}>{busy ? 'Menyimpan...' : 'Simpan Pembayaran'}</button>
      </div>
    }>
      {alert && <div className="alert is-error">{alert}</div>}
      <p>Sisa tagihan <strong>{tx.transaction_number}</strong>: {H.formatRupiah(rem)}</p>
      <div className="field">
        <label>Nominal dibayar</label>
        <input className="input" inputMode="numeric" value={amount} onChange={(e) => { setAmount(e.target.value); setAmtError(''); }} />
        {amtError && <p className="field-error">{amtError}</p>}
        <button type="button" className="btn-secondary btn-compact" style={{ marginTop: 6 }} onClick={() => setAmount(String(rem))}>Isi Sisa ({H.formatRupiah(rem)})</button>
      </div>
      <div className="field">
        <label>Metode pembayaran</label>
        <MethodSelector value={method} onChange={setMethod} disabled={busy} />
      </div>
    </Modal>
  );
}

// ---------- Modal: Tambah Item ke Nota ----------
function AddItemModal({ tx, onBack, onDone }) {
  const [name, setName] = useState('');
  const [qty, setQty] = useState('1');
  const [price, setPrice] = useState('');
  const [errors, setErrors] = useState({});
  const [alert, setAlert] = useState('');
  const [busy, setBusy] = useState(false);

  async function confirm() {
    if (busy) return;
    setAlert('');
    const errs = {};
    const prod = name.trim();
    if (!prod) errs.name = 'Nama produk wajib diisi.';
    const q = H.parseQtyInput(qty);
    if (!q.valid) errs.qty = q.error;
    const p = H.parseRupiahInput(price, 0, 100000000);
    if (!p.valid) errs.price = p.error;
    setErrors(errs);
    if (Object.keys(errs).length > 0) return;

    setBusy(true);
    try {
      const { error } = await supabase.rpc('add_transaction_item', {
        p_transaction_id: tx.id,
        p_product_name: prod,
        p_quantity: q.value,
        p_unit_price: p.value,
        p_expected_version: tx.version,
      });
      if (error) { setAlert(error.message || 'Gagal menambah item.'); setBusy(false); return; }
      onDone();
    } catch {
      setAlert('Koneksi terputus saat menambah item.');
      setBusy(false);
    }
  }

  return (
    <Modal title="Tambah Item ke Nota" onClose={onBack} closeDisabled={busy} footer={
      <div className="btn-row" style={{ marginTop: 0 }}>
        <button className="btn-secondary" type="button" disabled={busy} onClick={onBack}>Batal</button>
        <button className="btn-primary" type="button" disabled={busy} onClick={confirm}>{busy ? 'Menyimpan...' : 'Tambahkan ke Nota'}</button>
      </div>
    }>
      {alert && <div className="alert is-error">{alert}</div>}
      <div className="field">
        <label>Nama produk</label>
        <input className="input" value={name} onChange={(e) => setName(e.target.value)} />
        {errors.name && <p className="field-error">{errors.name}</p>}
      </div>
      <div style={{ display: 'flex', gap: 8 }}>
        <div className="field" style={{ flex: 1 }}>
          <label>Jumlah</label>
          <input className="input" inputMode="numeric" value={qty} onChange={(e) => setQty(e.target.value)} />
          {errors.qty && <p className="field-error">{errors.qty}</p>}
        </div>
        <div className="field" style={{ flex: 2 }}>
          <label>Harga satuan</label>
          <input className="input" inputMode="numeric" value={price} onChange={(e) => setPrice(e.target.value)} />
          {errors.price && <p className="field-error">{errors.price}</p>}
        </div>
      </div>
    </Modal>
  );
}

export default function Worker() {
  return (
    <ProtectedRoute requiredRole="worker">
      {(profile) => <WorkerContent profile={profile} />}
    </ProtectedRoute>
  );
}

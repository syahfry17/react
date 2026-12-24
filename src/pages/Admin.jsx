import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import ProtectedRoute from '../components/ProtectedRoute';
import { supabase } from '../lib/supabaseClient';
import { signOutLocal, getInitials, safeBadgeColor, roleLabel } from '../lib/auth';
import * as H from '../lib/helpers';
import {
  HIDE_KEY,
  EXPORT_PREFIX,
  startOfMonthWib,
  csvCell,
  downloadFile,
} from '../lib/adminUtils';
import { safeFilenamePart } from '../lib/adminHelpers';
import { fetchDepositSummary } from '../lib/depositApi';
import DepositModalHost from '../components/deposit/DepositModals';
import TxDetailModal from '../components/admin/TxDetailModal';
import { NewTransactionModal } from '../components/admin/TxFormModals';
import {
  AccountModal,
  ManageProfileModal,
  AuditDetailModal,
} from '../components/admin/AdminAccountModals';
import {
  DashSection,
  DebtSection,
  ReportSection,
  WorkersSection,
  AuditSection,
} from '../components/admin/AdminSections';

const EXPORT_BATCH = 100;
const EXPORT_PAGE = 1000;
const EXPORT_MAX_PAGES = 50;

function AdminContent({ profile }) {
  const navigate = useNavigate();

  const [section, setSection] = useState('dash');
  const [hideAmounts, setHideAmounts] = useState(() => H.safeStorageGet(HIDE_KEY) === '1');
  const [toast, setToast] = useState('');
  const toastTimerRef = useRef(null);

  const [profiles, setProfiles] = useState([]);
  const [profilesLoading, setProfilesLoading] = useState(true);
  const [profilesErr, setProfilesErr] = useState('');
  const [openDebtCount, setOpenDebtCount] = useState(0);
  const [menuSuggestions, setMenuSuggestions] = useState(() => new Set());

  const [dashWorkerTab, setDashWorkerTab] = useState('all');
  const [selectedDate, setSelectedDate] = useState(() => H.todayWib());
  const [dashSummary, setDashSummary] = useState({ status: 'loading', data: null, message: '' });
  const [methodBreakdown, setMethodBreakdown] = useState(null);
  const [unremitted, setUnremitted] = useState(null);
  const [dashStatus, setDashStatus] = useState('all');
  const [dashMode, setDashMode] = useState('tx');
  const [dashSearch, setDashSearch] = useState('');
  const [dashQuery, setDashQuery] = useState('');
  const [dashList, setDashList] = useState([]);
  const [dashItemsSummary, setDashItemsSummary] = useState([]);
  const [dashLoading, setDashLoading] = useState(true);
  const [dashErr, setDashErr] = useState('');
  const [dashPage, setDashPage] = useState(0);
  const [dashHasMore, setDashHasMore] = useState(false);
  const [dashPayMeta, setDashPayMeta] = useState(() => new Map());

  const [debtSummary, setDebtSummary] = useState({ loading: true, count: 0 });
  const [debtFilter, setDebtFilter] = useState('all');
  const [debtSearch, setDebtSearch] = useState('');
  const [debtQuery, setDebtQuery] = useState('');
  const [debtRows, setDebtRows] = useState([]);
  const [debtLoading, setDebtLoading] = useState(false);
  const [debtErr, setDebtErr] = useState('');
  const [debtPage, setDebtPage] = useState(0);
  const [debtHasMore, setDebtHasMore] = useState(false);
  const [debtPayMeta, setDebtPayMeta] = useState(() => new Map());

  const [repStart, setRepStart] = useState(() => startOfMonthWib(H.todayWib()));
  const [repEnd, setRepEnd] = useState(() => H.todayWib());
  const [repData, setRepData] = useState(null);
  const [repLoading, setRepLoading] = useState(false);
  const [repErr, setRepErr] = useState('');
  const [exportStatus, setExportStatus] = useState('');
  const [exportBusy, setExportBusy] = useState(false);

  const [auditFilter, setAuditFilter] = useState('all');
  const [auditRows, setAuditRows] = useState([]);
  const [auditLoading, setAuditLoading] = useState(false);
  const [auditErr, setAuditErr] = useState('');
  const [auditPage, setAuditPage] = useState(0);
  const [auditHasMore, setAuditHasMore] = useState(false);

  const [depositModal, setDepositModal] = useState(null);
  const [detailTxId, setDetailTxId] = useState(null);
  const [showNewTx, setShowNewTx] = useState(false);
  const [showAccount, setShowAccount] = useState(false);
  const [manageProfile, setManageProfile] = useState(null);
  const [auditDetail, setAuditDetail] = useState(null);

  const sumTokenRef = useRef(0);
  const listTokenRef = useRef(0);
  const debtTokenRef = useRef(0);
  const repTokenRef = useRef(0);
  const auditTokenRef = useRef(0);

  const showToast = useCallback((msg) => {
    setToast(String(msg || ''));
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(''), 2800);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  const handleAuthError = useCallback(async () => {
    await signOutLocal(supabase);
    navigate('/login?reason=inactive', { replace: true });
  }, [navigate]);

  const handleLogout = useCallback(async () => {
    await signOutLocal(supabase);
    navigate('/login?reason=signed_out', { replace: true });
  }, [navigate]);

  const toggleHide = useCallback(() => {
    setHideAmounts((prev) => {
      const next = !prev;
      H.safeStorageSet(HIDE_KEY, next ? '1' : '0');
      return next;
    });
  }, []);

  const profileMap = useMemo(() => {
    const map = new Map();
    profiles.forEach((p) => map.set(p.id, p));
    return map;
  }, [profiles]);

  const getProfileName = useCallback(
    (id) => {
      if (!id) return '-';
      const p = profileMap.get(id);
      return p ? p.full_name : 'Pengguna';
    },
    [profileMap]
  );

  const activeWorkers = useMemo(
    () => profiles.filter((p) => p.role === 'worker'),
    [profiles]
  );

  const loadProfiles = useCallback(async () => {
    setProfilesLoading(true);
    setProfilesErr('');
    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('id, full_name, role, badge_color, is_active, created_at, updated_at')
        .order('role', { ascending: false })
        .order('full_name', { ascending: true });
      if (error) {
        const mapped = H.mapRpcError(error);
        if (mapped.isAuth) {
          handleAuthError();
          return;
        }
        setProfilesErr(mapped.message);
        return;
      }
      setProfiles(Array.isArray(data) ? data : []);
    } catch (_e) {
      setProfilesErr('Koneksi gagal saat memuat profil tim.');
    } finally {
      setProfilesLoading(false);
    }
  }, [handleAuthError]);

  const loadOpenDebtBadge = useCallback(async () => {
    try {
      const { count, error } = await supabase
        .from('transactions')
        .select('id', { count: 'exact', head: true })
        .in('payment_status', ['unpaid', 'partial']);
      if (!error) setOpenDebtCount(typeof count === 'number' ? count : 0);
    } catch (_e) {
      // Badge bersifat pendukung
    }
  }, []);

  const fetchPayMetaByTx = useCallback(async (rows) => {
    const map = new Map();
    const ids = rows.map((r) => r.id).filter(Boolean);
    if (ids.length === 0) return map;
    try {
      const { data, error } = await supabase
        .from('transaction_payments')
        .select('transaction_id, received_by, payment_method')
        .in('transaction_id', ids)
        .eq('status', 'valid');
      if (error || !Array.isArray(data)) return map;
      data.forEach((p) => {
        let entry = map.get(p.transaction_id);
        if (!entry) {
          entry = { receivers: new Set(), methods: new Set() };
          map.set(p.transaction_id, entry);
        }
        if (p.received_by) entry.receivers.add(p.received_by);
        if (p.payment_method) entry.methods.add(p.payment_method);
      });
    } catch (_e) {
      // Opsional
    }
    return map;
  }, []);

  const loadDashSummary = useCallback(async () => {
    const token = ++sumTokenRef.current;
    setDashSummary({ status: 'loading', data: null, message: '' });
    try {
      const bounds = H.wibDayBounds(selectedDate);
      let payQ = supabase
        .from('transaction_payments')
        .select('amount, payment_method')
        .eq('status', 'valid')
        .gte('received_at', bounds.start)
        .lt('received_at', bounds.end);
      if (dashWorkerTab !== 'all') payQ = payQ.eq('received_by', dashWorkerTab);

      const rpcPromise =
        dashWorkerTab === 'all'
          ? supabase.rpc('get_admin_dashboard_summary', { p_date: selectedDate })
          : supabase.rpc('get_worker_day_summary', {
              p_date: selectedDate,
              p_worker_id: dashWorkerTab,
            });

      const [sumRes, payRes, depRes] = await Promise.all([
        rpcPromise,
        payQ,
        fetchDepositSummary(supabase),
      ]);
      if (token !== sumTokenRef.current) return;

      if (sumRes.error) {
        const mapped = H.mapRpcError(sumRes.error);
        if (mapped.isAuth) {
          handleAuthError();
          return;
        }
        setDashSummary({ status: 'error', data: null, message: mapped.message });
        return;
      }

      const mb = { cash: 0, qris: 0, transfer: 0 };
      if (!payRes.error && Array.isArray(payRes.data)) {
        payRes.data.forEach((p) => {
          const amt = Number(p.amount || 0);
          if (p.payment_method === 'cash') mb.cash += amt;
          else if (p.payment_method === 'qris') mb.qris += amt;
          else if (p.payment_method === 'transfer') mb.transfer += amt;
        });
      }
      setMethodBreakdown(mb);
      setUnremitted(depRes);
      if (dashWorkerTab === 'all' && sumRes.data && typeof sumRes.data.unpaid_count_all_time === 'number') {
        setOpenDebtCount(Number(sumRes.data.unpaid_count_all_time || 0));
      }
      setDashSummary({ status: 'ok', data: sumRes.data || {}, message: '' });
    } catch (_e) {
      if (token !== sumTokenRef.current) return;
      setDashSummary({ status: 'error', data: null, message: 'Koneksi terputus saat memuat ringkasan.' });
    }
  }, [selectedDate, dashWorkerTab, handleAuthError]);

  const loadDashList = useCallback(async () => {
    const token = ++listTokenRef.current;
    setDashLoading(true);
    setDashErr('');
    try {
      if (dashWorkerTab !== 'all' && dashMode === 'items') {
        const { data, error } = await supabase.rpc('get_worker_items_summary', {
          p_date: selectedDate,
          p_worker_id: dashWorkerTab,
        });
        if (token !== listTokenRef.current) return;
        if (error) {
          const mapped = H.mapRpcError(error);
          if (mapped.isAuth) {
            handleAuthError();
            return;
          }
          setDashErr(mapped.message);
          return;
        }
        const rows = Array.isArray(data) ? data : [];
        setDashItemsSummary(rows);
        if (rows.length > 0) {
          setMenuSuggestions((prev) => {
            const next = new Set(prev);
            rows.forEach((it) => {
              if (it.product_name) next.add(it.product_name);
            });
            return next;
          });
        }
        setDashList([]);
        setDashHasMore(false);
        return;
      }

      const bounds = H.wibDayBounds(selectedDate);
      const from = dashPage * H.PAGE_SIZE;
      const to = from + H.PAGE_SIZE;
      let query = supabase
        .from('transactions')
        .select(
          'id, transaction_number, buyer_name, total_amount, paid_amount, remaining_amount, payment_status, version, created_by, paid_by, created_at'
        )
        .gte('created_at', bounds.start)
        .lt('created_at', bounds.end)
        .order('created_at', { ascending: false })
        .order('id', { ascending: false });

      if (dashWorkerTab !== 'all') query = query.eq('created_by', dashWorkerTab);
      if (dashStatus !== 'all') query = query.eq('payment_status', dashStatus);
      const clean = H.sanitizeSearchTerm(dashQuery);
      if (clean) {
        query = query.or(`buyer_name.ilike.%${clean}%,transaction_number.ilike.%${clean}%`);
      }

      const { data, error } = await query.range(from, to);
      if (token !== listTokenRef.current) return;
      if (error) {
        const mapped = H.mapRpcError(error);
        if (mapped.isAuth) {
          handleAuthError();
          return;
        }
        setDashErr(mapped.message);
        return;
      }
      const raw = Array.isArray(data) ? data : [];
      const more = raw.length > H.PAGE_SIZE;
      const rows = more ? raw.slice(0, H.PAGE_SIZE) : raw;
      const meta = await fetchPayMetaByTx(rows);
      if (token !== listTokenRef.current) return;
      setDashList(rows);
      setDashPayMeta(meta);
      setDashHasMore(more);
    } catch (_e) {
      if (token !== listTokenRef.current) return;
      setDashErr('Koneksi terputus saat memuat daftar transaksi.');
    } finally {
      if (token === listTokenRef.current) setDashLoading(false);
    }
  }, [selectedDate, dashWorkerTab, dashMode, dashStatus, dashQuery, dashPage, fetchPayMetaByTx, handleAuthError]);

  const loadDebtSection = useCallback(async () => {
    const token = ++debtTokenRef.current;
    setDebtLoading(true);
    setDebtErr('');
    setDebtSummary((s) => ({ ...s, loading: true }));
    try {
      const from = debtPage * H.PAGE_SIZE;
      const to = from + H.PAGE_SIZE;
      let query = supabase
        .from('transactions')
        .select(
          'id, transaction_number, buyer_name, total_amount, paid_amount, remaining_amount, payment_status, version, created_by, paid_by, created_at'
        )
        .order('created_at', { ascending: false })
        .order('id', { ascending: false });

      if (debtFilter === 'unpaid') query = query.eq('payment_status', 'unpaid');
      else if (debtFilter === 'partial') query = query.eq('payment_status', 'partial');
      else query = query.in('payment_status', ['unpaid', 'partial']);

      const clean = H.sanitizeSearchTerm(debtQuery);
      if (clean) {
        query = query.or(`buyer_name.ilike.%${clean}%,transaction_number.ilike.%${clean}%`);
      }

      const [sumRes, listRes] = await Promise.all([
        supabase.rpc('get_admin_dashboard_summary', { p_date: H.todayWib() }),
        query.range(from, to),
      ]);
      if (token !== debtTokenRef.current) return;

      if (!sumRes.error && sumRes.data) {
        const cnt = Number(sumRes.data.unpaid_count_all_time || 0);
        setOpenDebtCount(cnt);
        setDebtSummary({ loading: false, count: cnt });
      } else {
        setDebtSummary({ loading: false, count: openDebtCount });
      }

      if (listRes.error) {
        const mapped = H.mapRpcError(listRes.error);
        if (mapped.isAuth) {
          handleAuthError();
          return;
        }
        setDebtErr(mapped.message);
        return;
      }
      const raw = Array.isArray(listRes.data) ? listRes.data : [];
      const more = raw.length > H.PAGE_SIZE;
      const rows = more ? raw.slice(0, H.PAGE_SIZE) : raw;
      const meta = await fetchPayMetaByTx(rows);
      if (token !== debtTokenRef.current) return;
      setDebtRows(rows);
      setDebtPayMeta(meta);
      setDebtHasMore(more);
    } catch (_e) {
      if (token !== debtTokenRef.current) return;
      setDebtErr('Koneksi terputus saat memuat piutang.');
    } finally {
      if (token === debtTokenRef.current) setDebtLoading(false);
    }
  }, [debtFilter, debtQuery, debtPage, fetchPayMetaByTx, handleAuthError, openDebtCount]);

  const loadPeriodReport = useCallback(async () => {
    if (!H.isValidDateStr(repStart) || !H.isValidDateStr(repEnd) || repStart > repEnd) {
      setRepErr('Rentang tanggal tidak valid (tanggal awal harus <= tanggal akhir).');
      return;
    }
    const token = ++repTokenRef.current;
    setRepLoading(true);
    setRepErr('');
    try {
      const { data, error } = await supabase.rpc('get_admin_period_report', {
        p_start_date: repStart,
        p_end_date: repEnd,
      });
      if (token !== repTokenRef.current) return;
      if (error) {
        const mapped = H.mapRpcError(error);
        if (mapped.isAuth) {
          handleAuthError();
          return;
        }
        setRepErr(mapped.message);
        return;
      }
      setRepData(data || null);
    } catch (_e) {
      if (token !== repTokenRef.current) return;
      setRepErr('Koneksi terputus saat memuat laporan periode.');
    } finally {
      if (token === repTokenRef.current) setRepLoading(false);
    }
  }, [repStart, repEnd, handleAuthError]);

  const loadAuditSection = useCallback(async () => {
    const token = ++auditTokenRef.current;
    setAuditLoading(true);
    setAuditErr('');
    try {
      const from = auditPage * H.PAGE_SIZE;
      const to = from + H.PAGE_SIZE;
      let q = supabase
        .from('activity_logs')
        .select('id, actor_id, action, entity_type, entity_id, old_data, new_data, reason, created_at')
        .order('created_at', { ascending: false })
        .order('id', { ascending: false });
      if (auditFilter && auditFilter !== 'all') {
        q = q.eq('action', auditFilter);
      }
      const { data, error } = await q.range(from, to);
      if (token !== auditTokenRef.current) return;
      if (error) {
        const mapped = H.mapRpcError(error);
        if (mapped.isAuth) {
          handleAuthError();
          return;
        }
        setAuditErr(mapped.message);
        return;
      }
      const raw = Array.isArray(data) ? data : [];
      const more = raw.length > H.PAGE_SIZE;
      setAuditRows(more ? raw.slice(0, H.PAGE_SIZE) : raw);
      setAuditHasMore(more);
    } catch (_e) {
      if (token !== auditTokenRef.current) return;
      setAuditErr('Koneksi terputus saat memuat log audit.');
    } finally {
      if (token === auditTokenRef.current) setAuditLoading(false);
    }
  }, [auditFilter, auditPage, handleAuthError]);

  const fetchTransactionsForExport = useCallback(async (start, end) => {
    const startIso = H.wibDayBounds(start).start;
    const endIso = H.wibDayBounds(end).end;
    const allTx = [];
    for (let page = 0; page < EXPORT_MAX_PAGES; page += 1) {
      const from = page * EXPORT_PAGE;
      const to = from + EXPORT_PAGE - 1;
      const { data, error } = await supabase
        .from('transactions')
        .select(
          'id, transaction_number, buyer_name, notes, total_amount, paid_amount, remaining_amount, payment_status, version, created_by, created_at, updated_at, paid_at, paid_by, cancelled_at, cancelled_by, cancellation_reason'
        )
        .gte('created_at', startIso)
        .lt('created_at', endIso)
        .order('created_at', { ascending: true })
        .order('id', { ascending: true })
        .range(from, to);
      if (error) throw error;
      const chunk = Array.isArray(data) ? data : [];
      allTx.push(...chunk);
      if (chunk.length < EXPORT_PAGE) break;
    }

    const allItems = [];
    const allPayments = [];
    const ids = allTx.map((t) => t.id);
    for (let i = 0; i < ids.length; i += EXPORT_BATCH) {
      const batch = ids.slice(i, i + EXPORT_BATCH);
      const [iRes, pRes] = await Promise.all([
        supabase
          .from('transaction_items')
          .select('id, transaction_id, product_name, quantity, unit_price, subtotal, created_at')
          .in('transaction_id', batch),
        supabase
          .from('transaction_payments')
          .select(
            'id, transaction_id, amount, status, payment_method, received_by, received_at, note, void_reason, voided_by, voided_at'
          )
          .in('transaction_id', batch),
      ]);
      if (iRes.error) throw iRes.error;
      if (pRes.error) throw pRes.error;
      if (Array.isArray(iRes.data)) allItems.push(...iRes.data);
      if (Array.isArray(pRes.data)) allPayments.push(...pRes.data);
    }
    return { transactions: allTx, items: allItems, payments: allPayments };
  }, []);

  const handleExportCsv = useCallback(async () => {
    if (exportBusy) return;
    if (!H.isValidDateStr(repStart) || !H.isValidDateStr(repEnd) || repStart > repEnd) {
      setExportStatus('Rentang tanggal tidak valid.');
      return;
    }
    setExportBusy(true);
    setExportStatus('Menyiapkan file CSV...');
    try {
      const { transactions, items, payments } = await fetchTransactionsForExport(repStart, repEnd);
      const itemsByTx = new Map();
      items.forEach((it) => {
        if (!itemsByTx.has(it.transaction_id)) itemsByTx.set(it.transaction_id, []);
        itemsByTx.get(it.transaction_id).push(`${it.product_name} (${it.quantity}x${it.unit_price})`);
      });
      const methodsByTx = new Map();
      payments.forEach((p) => {
        if (p.status !== 'valid') return;
        if (!methodsByTx.has(p.transaction_id)) methodsByTx.set(p.transaction_id, new Set());
        methodsByTx.get(p.transaction_id).add(H.paymentMethodLabel(p.payment_method));
      });

      const header = [
        'No Nota',
        'Tanggal WIB',
        'Pembeli',
        'Status',
        'Total',
        'Dibayar',
        'Sisa',
        'Metode Bayar',
        'Item',
        'Catatan',
        'Dicatat Oleh',
        'Alasan Batal',
      ];
      const lines = [header.map(csvCell).join(',')];
      transactions.forEach((tx) => {
        const row = [
          tx.transaction_number || '',
          H.formatDateTimeWib(tx.created_at),
          tx.buyer_name || '',
          H.statusInfo(tx.payment_status).label,
          Number(tx.total_amount || 0),
          Number(tx.paid_amount || 0),
          Number(tx.remaining_amount || 0),
          Array.from(methodsByTx.get(tx.id) || []).join(' / '),
          (itemsByTx.get(tx.id) || []).join('; '),
          tx.notes || '',
          getProfileName(tx.created_by),
          tx.cancellation_reason || '',
        ];
        lines.push(row.map(csvCell).join(','));
      });

      const filename = `${EXPORT_PREFIX}-transaksi-${safeFilenamePart(repStart)}-sd-${safeFilenamePart(repEnd)}.csv`;
      downloadFile(filename, `\uFEFF${lines.join('\r\n')}`, 'text/csv;charset=utf-8;');
      setExportStatus(`CSV berhasil diunduh (${transactions.length} nota).`);
      showToast('Export CSV selesai.');
    } catch (e) {
      const mapped = H.mapRpcError(e);
      if (mapped.isAuth) {
        handleAuthError();
        return;
      }
      setExportStatus('Gagal membuat export CSV. Coba lagi.');
    } finally {
      setExportBusy(false);
    }
  }, [exportBusy, repStart, repEnd, fetchTransactionsForExport, getProfileName, showToast, handleAuthError]);

  const handleExportJson = useCallback(async () => {
    if (exportBusy) return;
    if (!H.isValidDateStr(repStart) || !H.isValidDateStr(repEnd) || repStart > repEnd) {
      setExportStatus('Rentang tanggal tidak valid.');
      return;
    }
    setExportBusy(true);
    setExportStatus('Menyiapkan backup JSON...');
    try {
      const { transactions, items, payments } = await fetchTransactionsForExport(repStart, repEnd);
      const bundle = {
        exported_at: new Date().toISOString(),
        range: { start: repStart, end: repEnd },
        transactions,
        items,
        payments,
        profiles: profiles.map((p) => ({
          id: p.id,
          full_name: p.full_name,
          role: p.role,
          is_active: p.is_active,
        })),
      };
      const filename = `${EXPORT_PREFIX}-backup-${safeFilenamePart(repStart)}-sd-${safeFilenamePart(repEnd)}.json`;
      downloadFile(filename, JSON.stringify(bundle, null, 2), 'application/json;charset=utf-8;');
      setExportStatus(`Backup JSON berhasil diunduh (${transactions.length} nota).`);
      showToast('Backup JSON selesai.');
    } catch (e) {
      const mapped = H.mapRpcError(e);
      if (mapped.isAuth) {
        handleAuthError();
        return;
      }
      setExportStatus('Gagal membuat backup JSON. Coba lagi.');
    } finally {
      setExportBusy(false);
    }
  }, [exportBusy, repStart, repEnd, fetchTransactionsForExport, profiles, showToast, handleAuthError]);

  useEffect(() => {
    const t = setTimeout(() => {
      setDashQuery(dashSearch.trim());
      setDashPage(0);
    }, 280);
    return () => clearTimeout(t);
  }, [dashSearch]);

  useEffect(() => {
    const t = setTimeout(() => {
      setDebtQuery(debtSearch.trim());
      setDebtPage(0);
    }, 280);
    return () => clearTimeout(t);
  }, [debtSearch]);

  useEffect(() => {
    loadProfiles();
    loadOpenDebtBadge();
  }, [loadProfiles, loadOpenDebtBadge]);

  useEffect(() => {
    if (section === 'dash') {
      loadDashSummary();
      loadDashList();
    } else if (section === 'debt') {
      loadDebtSection();
    } else if (section === 'report') {
      loadPeriodReport();
    } else if (section === 'workers') {
      loadProfiles();
    } else if (section === 'audit') {
      loadAuditSection();
    }
  }, [section, loadDashSummary, loadDashList, loadDebtSection, loadPeriodReport, loadProfiles, loadAuditSection]);

  const refreshActive = useCallback(() => {
    loadOpenDebtBadge();
    if (section === 'dash') {
      loadDashSummary();
      loadDashList();
    } else if (section === 'debt') {
      loadDebtSection();
    } else if (section === 'report') {
      loadPeriodReport();
    } else if (section === 'workers') {
      loadProfiles();
    } else if (section === 'audit') {
      loadAuditSection();
    }
  }, [section, loadOpenDebtBadge, loadDashSummary, loadDashList, loadDebtSection, loadPeriodReport, loadProfiles, loadAuditSection]);

  const myColor = safeBadgeColor(profile.badge_color);

  return (
    <div className="adm-shell">
      <header className="adm-topbar">
        <div className="adm-brand">
          <div className="adm-avatar" style={{ background: myColor }}>
            {getInitials(profile.full_name)}
          </div>
          <div className="adm-brand-text">
            <div className="adm-brand-name">{profile.full_name}</div>
            <div className="adm-brand-role">{roleLabel(profile.role)}</div>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          <button type="button" className="adm-icon-btn" onClick={() => setShowAccount(true)}>
            Akun
          </button>
        </div>
      </header>

      <main className="adm-main">
        {section === 'dash' && (
          <DashSection
            workers={activeWorkers}
            dashWorkerTab={dashWorkerTab}
            onChangeWorkerTab={(val) => {
              setDashWorkerTab(val);
              setDashMode('tx');
              setDashPage(0);
            }}
            selectedDate={selectedDate}
            onChangeDate={(d) => {
              setSelectedDate(d);
              setDashPage(0);
            }}
            dashSummary={dashSummary}
            methodBreakdown={methodBreakdown}
            unremitted={unremitted}
            hideAmounts={hideAmounts}
            onToggleHide={toggleHide}
            dashStatus={dashStatus}
            onChangeStatus={(s) => {
              setDashStatus(s);
              setDashPage(0);
            }}
            dashMode={dashMode}
            onChangeMode={setDashMode}
            dashSearch={dashSearch}
            onChangeSearch={setDashSearch}
            dashList={dashList}
            dashItemsSummary={dashItemsSummary}
            dashLoading={dashLoading}
            dashErr={dashErr}
            dashPage={dashPage}
            dashHasMore={dashHasMore}
            onChangePage={setDashPage}
            onRetrySummary={loadDashSummary}
            onRetryList={loadDashList}
            onOpenNewTx={() => setShowNewTx(true)}
            onOpenTx={(id) => setDetailTxId(id)}
            onOpenDepositModal={(nextModal) => setDepositModal(nextModal)}
            getProfileName={getProfileName}
            payMetaMap={dashPayMeta}
          />
        )}

        {section === 'debt' && (
          <DebtSection
            debtSummary={debtSummary}
            debtFilter={debtFilter}
            onChangeFilter={(f) => {
              setDebtFilter(f);
              setDebtPage(0);
            }}
            debtSearch={debtSearch}
            onChangeSearch={setDebtSearch}
            debtRows={debtRows}
            debtLoading={debtLoading}
            debtErr={debtErr}
            debtPage={debtPage}
            debtHasMore={debtHasMore}
            onChangePage={setDebtPage}
            onRetry={loadDebtSection}
            onOpenTx={(id) => setDetailTxId(id)}
            getProfileName={getProfileName}
            payMetaMap={debtPayMeta}
            hideAmounts={hideAmounts}
            onToggleHide={toggleHide}
          />
        )}

        {section === 'report' && (
          <ReportSection
            client={supabase}
            repStart={repStart}
            repEnd={repEnd}
            onChangeStart={setRepStart}
            onChangeEnd={setRepEnd}
            onApplyRange={(s, e) => {
              setRepStart(s);
              setRepEnd(e);
            }}
            repData={repData}
            repLoading={repLoading}
            repErr={repErr}
            onRetry={loadPeriodReport}
            hideAmounts={hideAmounts}
            onToggleHide={toggleHide}
            exportStatus={exportStatus}
            exportBusy={exportBusy}
            onExportCsv={handleExportCsv}
            onExportJson={handleExportJson}
            onToast={showToast}
            onAuthError={handleAuthError}
            onPurged={refreshActive}
          />
        )}

        {section === 'workers' && (
          <WorkersSection
            profiles={profiles}
            loading={profilesLoading}
            errMsg={profilesErr}
            onRetry={loadProfiles}
            onManageProfile={(p) => setManageProfile(p)}
          />
        )}

        {section === 'audit' && (
          <AuditSection
            auditFilter={auditFilter}
            onChangeFilter={(f) => {
              setAuditFilter(f);
              setAuditPage(0);
            }}
            auditRows={auditRows}
            auditLoading={auditLoading}
            auditErr={auditErr}
            auditPage={auditPage}
            auditHasMore={auditHasMore}
            onChangePage={setAuditPage}
            onRetry={loadAuditSection}
            getProfileName={getProfileName}
            onOpenAuditDetail={(log) => setAuditDetail(log)}
          />
        )}
      </main>

      <nav className="adm-bottom-nav" aria-label="Navigasi Admin">
        {[
          { id: 'dash', label: 'Beranda' },
          { id: 'debt', label: 'Piutang', dot: openDebtCount > 0 },
          { id: 'report', label: 'Laporan' },
          { id: 'workers', label: 'Tim' },
          { id: 'audit', label: 'Audit' },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            className={`nav-btn${section === item.id ? ' is-active' : ''}`}
            onClick={() => setSection(item.id)}
          >
            {item.dot && <span className="nav-dot" aria-hidden="true" />}
            <span className="nav-label">{item.label}</span>
          </button>
        ))}
      </nav>

      <DepositModalHost
        client={supabase}
        modal={depositModal}
        onSwitchModal={setDepositModal}
        onClose={() => setDepositModal(null)}
        onDone={refreshActive}
        onToast={showToast}
        onAuthError={handleAuthError}
        formatMoney={(v) => (hideAmounts ? '••••••' : H.formatRupiah(v))}
        getProfileName={getProfileName}
        isAdmin
        summaryList={unremitted && Array.isArray(unremitted.list) ? unremitted.list : []}
      />

      {detailTxId && (
        <TxDetailModal
          client={supabase}
          txId={detailTxId}
          menuSuggestions={menuSuggestions}
          getProfileName={getProfileName}
          onClose={() => setDetailTxId(null)}
          onMutated={refreshActive}
          onToast={showToast}
          onAuthError={handleAuthError}
        />
      )}

      {showNewTx && (
        <NewTransactionModal
          client={supabase}
          menuSuggestions={menuSuggestions}
          onClose={() => setShowNewTx(false)}
          onDone={refreshActive}
          onToast={showToast}
          onAuthError={handleAuthError}
        />
      )}

      {showAccount && (
        <AccountModal
          profile={profile}
          onLogout={handleLogout}
          onClose={() => setShowAccount(false)}
        />
      )}

      {manageProfile && (
        <ManageProfileModal
          client={supabase}
          profile={manageProfile}
          currentAdminId={profile.id}
          onClose={() => setManageProfile(null)}
          onDone={loadProfiles}
          onToast={showToast}
          onAuthError={handleAuthError}
        />
      )}

      {auditDetail && (
        <AuditDetailModal
          log={auditDetail}
          actorName={getProfileName(auditDetail.actor_id)}
          onClose={() => setAuditDetail(null)}
        />
      )}

      {toast && (
        <div className="toast" role="status" aria-live="polite">
          {toast}
        </div>
      )}
    </div>
  );
}

export default function Admin() {
  return (
    <ProtectedRoute requiredRole="super_admin">
      {(profile) => <AdminContent profile={profile} />}
    </ProtectedRoute>
  );
}

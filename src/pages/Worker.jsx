import { useNavigate } from 'react-router-dom';
import ProtectedRoute from '../components/ProtectedRoute';
import { supabase } from '../lib/supabaseClient';
import { signOutLocal, getInitials, roleLabel } from '../lib/auth';

function WorkerContent({ profile }) {
  const navigate = useNavigate();

  async function handleLogout() {
    await signOutLocal(supabase);
    navigate('/login?reason=signed_out', { replace: true });
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="avatar">{getInitials(profile.full_name)}</div>
        <div>
          <div className="user-name">{profile.full_name}</div>
          <div className="user-role">{roleLabel(profile.role)}</div>
        </div>
        <button onClick={handleLogout}>Keluar</button>
      </header>

      <main className="todo-panel">
        <h2>Halaman Pekerja — Tahap 2 (belum di-port)</h2>
        <p>
          Sesi login &amp; proteksi role sudah jalan. Fitur transaksi di bawah ini
          masih dalam proses port dari <code>worker.js</code> (akan menyusul):
        </p>
        <ul>
          <li>Ringkasan harian (tunai, non-tunai, setoran belum disetor)</li>
          <li>Daftar transaksi &amp; filter per tanggal/metode</li>
          <li>Tambah transaksi baru (tunai / cicilan / QRIS)</li>
          <li>Detail transaksi + pelunasan / cicilan</li>
          <li>Badge piutang terbuka</li>
          <li>Tab per pekerja (untuk Super Admin yang login sebagai worker)</li>
        </ul>
      </main>
    </div>
  );
}

export default function Worker() {
  return (
    <ProtectedRoute requiredRole="worker">
      {(profile) => <WorkerContent profile={profile} />}
    </ProtectedRoute>
  );
}

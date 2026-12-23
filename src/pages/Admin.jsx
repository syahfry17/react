import { useNavigate } from 'react-router-dom';
import ProtectedRoute from '../components/ProtectedRoute';
import { supabase } from '../lib/supabaseClient';
import { signOutLocal, getInitials, roleLabel } from '../lib/auth';

function AdminContent({ profile }) {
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
        <h2>Halaman Super Admin — Tahap 3 (belum di-port)</h2>
        <p>
          Sesi login &amp; proteksi role sudah jalan. Fitur di bawah ini masih
          dalam proses port dari <code>admin.js</code> + <code>deposit-flow.js</code>:
        </p>
        <ul>
          <li>Dashboard ringkasan &amp; grafik 7 hari</li>
          <li>Daftar transaksi semua pekerja + export CSV</li>
          <li>Manajemen piutang (daftar utang terbuka)</li>
          <li>Laporan periode (bulan berjalan / bulan lalu)</li>
          <li>Alur setoran: ajukan, tinjau, setor manual, riwayat</li>
          <li>Manajemen akun pekerja (lewat Google Apps Script)</li>
        </ul>
      </main>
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

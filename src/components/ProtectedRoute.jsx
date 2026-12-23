import { useEffect, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { supabase, supabaseConfigError } from '../lib/supabaseClient';
import { fetchProfile, homeRouteForRole, isMissingSessionError, signOutLocal } from '../lib/auth';

// Port dari initProtectedPage (auth.js lama).
// requiredRole: 'worker' atau 'super_admin'
export default function ProtectedRoute({ requiredRole, children }) {
  const [state, setState] = useState({ status: 'loading' }); 
  // status: loading | ready | error | redirect
  const [redirectTo, setRedirectTo] = useState(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [profile, setProfile] = useState(null);

  async function verifyAndStart() {
    setState({ status: 'loading' });

    if (supabaseConfigError || !supabase) {
      setErrorMsg(supabaseConfigError || 'Konfigurasi Supabase belum siap.');
      setState({ status: 'error' });
      return;
    }

    try {
      const { data, error } = await supabase.auth.getUser();
      if (error) {
        if (isMissingSessionError(error)) {
          setRedirectTo('/login');
          setState({ status: 'redirect' });
          return;
        }
        setErrorMsg('Gagal memverifikasi sesi. Periksa koneksi internet lalu coba lagi.');
        setState({ status: 'error' });
        return;
      }

      if (!data || !data.user) {
        setRedirectTo('/login');
        setState({ status: 'redirect' });
        return;
      }

      const { profile: prof, error: profErr } = await fetchProfile(supabase, data.user.id);
      if (profErr) {
        setErrorMsg('Gagal memuat profil akun. Periksa koneksi internet lalu coba lagi.');
        setState({ status: 'error' });
        return;
      }

      // RLS mengembalikan 0 baris untuk akun nonaktif (is_active = false)
      if (!prof || prof.is_active !== true) {
        await signOutLocal(supabase);
        setRedirectTo('/login?reason=inactive');
        setState({ status: 'redirect' });
        return;
      }

      if (prof.role !== requiredRole) {
        const correctRoute = homeRouteForRole(prof.role);
        if (correctRoute) {
          setRedirectTo(correctRoute);
        } else {
          await signOutLocal(supabase);
          setRedirectTo('/login?reason=role');
        }
        setState({ status: 'redirect' });
        return;
      }

      setProfile(prof);
      setState({ status: 'ready' });
    } catch (_err) {
      setErrorMsg('Tidak dapat terhubung ke server. Periksa koneksi internet lalu coba lagi.');
      setState({ status: 'error' });
    }
  }

  useEffect(() => {
    verifyAndStart();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requiredRole]);

  if (state.status === 'loading') {
    return (
      <div className="loading-state" role="status">
        Memuat...
      </div>
    );
  }

  if (state.status === 'redirect') {
    return <Navigate to={redirectTo} replace />;
  }

  if (state.status === 'error') {
    return (
      <div className="error-state" role="alert">
        <p>{errorMsg}</p>
        <button onClick={verifyAndStart}>Coba lagi</button>
      </div>
    );
  }

  // status === 'ready' — teruskan profile ke children lewat cloneElement/prop
  return typeof children === 'function' ? children(profile) : children;
}

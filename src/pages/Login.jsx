import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { supabase, supabaseConfigError } from '../lib/supabaseClient';
import {
  EMAIL_PATTERN,
  REASON_MESSAGES,
  fetchProfile,
  homeRouteForRole,
  mapAuthError,
  signOutLocal,
} from '../lib/auth';

export default function Login() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [emailError, setEmailError] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [status, setStatus] = useState(null); // { type, text }
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [buttonReady, setButtonReady] = useState(true);

  const emailInputRef = useRef(null);
  const passwordInputRef = useRef(null);

  // Tampilkan pesan dari ?reason=... (persis logic lama), lalu bersihkan query string
  useEffect(() => {
    const reasonKey = searchParams.get('reason');
    const hasValidReason = Boolean(reasonKey && REASON_MESSAGES[reasonKey]);

    if (hasValidReason) {
      setStatus(REASON_MESSAGES[reasonKey]);
    }

    if (searchParams.toString()) {
      setSearchParams({}, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Jika sesi masih aktif, langsung arahkan sesuai role (persis logic lama)
  useEffect(() => {
    if (!supabase) return;

    (async () => {
      try {
        const { data, error } = await supabase.auth.getUser();
        if (error || !data || !data.user) return;

        const { profile, error: profErr } = await fetchProfile(supabase, data.user.id);
        if (profErr) return;

        if (!profile || profile.is_active !== true) {
          await signOutLocal(supabase);
          setStatus(REASON_MESSAGES.inactive);
          return;
        }

        const target = homeRouteForRole(profile.role);
        if (!target) {
          await signOutLocal(supabase);
          setStatus(REASON_MESSAGES.role);
          return;
        }

        setStatus({ type: 'info', text: 'Sesi aktif ditemukan. Mengalihkan...' });
        navigate(target, { replace: true });
      } catch (_err) {
        // Biarkan form login tetap siap dipakai
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleSubmit(e) {
    e.preventDefault();
    if (isSubmitting) return;

    setStatus(null);
    const trimmedEmail = email.trim();
    let firstInvalid = null;

    if (!trimmedEmail) {
      setEmailError('Email wajib diisi.');
      firstInvalid = emailInputRef;
    } else if (!EMAIL_PATTERN.test(trimmedEmail)) {
      setEmailError('Format email belum benar.');
      firstInvalid = emailInputRef;
    } else {
      setEmailError('');
    }

    if (!password) {
      setPasswordError('Kata sandi wajib diisi.');
      if (!firstInvalid) firstInvalid = passwordInputRef;
    } else {
      setPasswordError('');
    }

    if (firstInvalid) {
      firstInvalid.current?.focus();
      return;
    }

    if (supabaseConfigError || !supabase) {
      setStatus({ type: 'error', text: supabaseConfigError || 'Konfigurasi Supabase belum siap.' });
      return;
    }

    setIsSubmitting(true);
    setButtonReady(false);

    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: trimmedEmail,
        password,
      });

      if (error || !data || !data.user) {
        setStatus({ type: 'error', text: mapAuthError(error) });
        return;
      }

      const { profile, error: profErr } = await fetchProfile(supabase, data.user.id);
      if (profErr) {
        setStatus({
          type: 'error',
          text: 'Berhasil masuk, tetapi profil akun gagal dimuat. Periksa koneksi lalu coba lagi.',
        });
        return;
      }

      if (!profile || profile.is_active !== true) {
        await signOutLocal(supabase);
        setStatus(REASON_MESSAGES.inactive);
        return;
      }

      const target = homeRouteForRole(profile.role);
      if (!target) {
        await signOutLocal(supabase);
        setStatus(REASON_MESSAGES.role);
        return;
      }

      setStatus({ type: 'success', text: 'Berhasil masuk. Membuka halaman...' });
      navigate(target, { replace: true });
    } catch (_err) {
      setStatus({
        type: 'error',
        text: 'Tidak dapat terhubung ke server. Periksa koneksi internet lalu coba lagi.',
      });
    } finally {
      setIsSubmitting(false);
      setButtonReady(true);
    }
  }

  return (
    <main className="page-center">
      <div className="shell">
        <section className="hero-card" aria-label="Pembukuan GANTI NAMA JADI NAMA WARKOP">
          <div className="brand-row">
            <div className="brand-mark" aria-hidden="true">BK</div>
            <div>
              <div className="brand-name">Pembukuan GANTI NAMA JADI NAMA WARKOP</div>
              <div className="brand-sub">Catatan penjualan &amp; piutang harian</div>
            </div>
          </div>

          <h1 className="hero-title">Masuk ke Aplikasi</h1>
          <p className="hero-desc">
            Gunakan akun pekerja atau Super Admin yang diberikan pengelola.
          </p>

          <div className="hero-features">
            <div className="feat">
              <div className="feat-ico cash" aria-hidden="true">💰</div>
              <div>
                <div className="feat-label">Pencatatan</div>
                <div className="feat-val">Tunai &amp; Cicilan</div>
              </div>
            </div>
            <div className="feat-sep" aria-hidden="true"></div>
            <div className="feat">
              <div className="feat-ico shield" aria-hidden="true">🛡️</div>
              <div>
                <div className="feat-label">Keamanan</div>
                <div className="feat-val">Per Peran</div>
              </div>
            </div>
          </div>
        </section>

        <section className="card" aria-label="Formulir masuk">
          {status && (
            <div className={`alert is-${status.type}`} role="status" aria-live="polite">
              {status.text}
            </div>
          )}

          <form id="loginForm" onSubmit={handleSubmit} noValidate>
            <div className="field">
              <label htmlFor="email">Email</label>
              <input
                id="email"
                ref={emailInputRef}
                className="input"
                type="email"
                inputMode="email"
                autoComplete="email"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck="false"
                placeholder="nama@contoh.com"
                aria-describedby="emailError"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  setEmailError('');
                  setStatus(null);
                }}
                required
              />
              {emailError && (
                <p id="emailError" className="field-error" role="alert">{emailError}</p>
              )}
            </div>

            <div className="field">
              <label htmlFor="password">Kata sandi</label>
              <div className="pw-wrap">
                <input
                  id="password"
                  ref={passwordInputRef}
                  className="input"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  placeholder="Masukkan kata sandi"
                  aria-describedby="passwordError"
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    setPasswordError('');
                    setStatus(null);
                  }}
                  required
                />
                <button
                  type="button"
                  className="pw-toggle"
                  aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
                  aria-pressed={showPassword}
                  onClick={() => setShowPassword((s) => !s)}
                >
                  {showPassword ? '🙈' : '👁️'}
                </button>
              </div>
              {passwordError && (
                <p id="passwordError" className="field-error" role="alert">{passwordError}</p>
              )}
            </div>

            <button id="submitBtn" className="btn-primary" type="submit" disabled={!buttonReady}>
              {isSubmitting ? 'Memproses...' : 'Masuk'}
            </button>
          </form>

          <p className="help-note">
            Belum punya akun atau lupa kata sandi? Hubungi Super Admin GANTI NAMA JADI NAMA WARKOP.
          </p>
        </section>

        <footer className="footer">
          Pembukuan GANTI NAMA JADI NAMA WARKOP · v1.1 (React)
        </footer>
      </div>
    </main>
  );
}

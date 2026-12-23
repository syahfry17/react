// Port 1:1 dari logic assets/js/auth.js (versi lama), disesuaikan jadi
// modul JS biasa yang dipakai oleh komponen React (Login.jsx, ProtectedRoute.jsx).

export const ALLOWED_BADGE_COLORS = [
  '#4F46E5',
  '#0D9488',
  '#D97706',
  '#0284C7',
  '#7C3AED',
  '#059669',
];

export const REASON_MESSAGES = {
  inactive: {
    type: 'error',
    text: 'Akun Anda belum aktif atau sedang dinonaktifkan oleh Super Admin.',
  },
  role: {
    type: 'error',
    text: 'Peran akun tidak valid. Hubungi Super Admin.',
  },
  signed_out: {
    type: 'success',
    text: 'Anda sudah keluar dari aplikasi.',
  },
};

export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function safeBadgeColor(color) {
  return ALLOWED_BADGE_COLORS.includes(color) ? color : '#4F46E5';
}

export function getInitials(name) {
  const clean = String(name || '')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .trim();
  if (!clean) return 'BK';
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return (Array.from(parts[0])[0] + Array.from(parts[1])[0]).toUpperCase();
  }
  return Array.from(parts[0]).slice(0, 2).join('').toUpperCase();
}

export function roleLabel(role) {
  if (role === 'super_admin') return 'Super Admin';
  if (role === 'worker') return 'Pekerja';
  return 'Tidak diketahui';
}

export function mapAuthError(err) {
  const msg = String((err && err.message) || '').toLowerCase();
  const status = err && err.status;

  if (status === 429 || msg.includes('rate limit') || msg.includes('too many')) {
    return 'Terlalu banyak percobaan login. Tunggu sebentar lalu coba lagi.';
  }
  if (msg.includes('invalid login credentials')) {
    return 'Email atau kata sandi salah.';
  }
  if (msg.includes('email not confirmed')) {
    return 'Email akun belum dikonfirmasi di Supabase.';
  }
  if (msg.includes('user is banned') || msg.includes('banned')) {
    return 'Akun ini sedang diblokir oleh pengelola.';
  }
  if (msg.includes('failed to fetch') || msg.includes('network')) {
    return 'Tidak dapat terhubung ke server. Periksa koneksi internet lalu coba lagi.';
  }
  return 'Gagal masuk. Periksa email, kata sandi, dan koneksi Anda.';
}

export function isMissingSessionError(err) {
  if (!err) return false;
  const name = String(err.name || '');
  const msg = String(err.message || '').toLowerCase();
  return (
    name === 'AuthSessionMissingError' ||
    msg.includes('auth session missing') ||
    msg.includes('session not found') ||
    err.status === 401 ||
    err.status === 403
  );
}

export async function signOutLocal(client) {
  try {
    await client.auth.signOut({ scope: 'local' });
  } catch (_err) {
    // Tetap lanjutkan pengalihan ke halaman login meski server sulit dijangkau
  }
}

export async function fetchProfile(client, userId) {
  const { data, error } = await client
    .from('profiles')
    .select('id, full_name, role, badge_color, is_active')
    .eq('id', userId)
    .maybeSingle();

  return { profile: data || null, error: error || null };
}

// Di versi lama ini mengembalikan URL halaman (./worker/index.html dsb).
// Di versi React, kita kembalikan nama route React Router sebagai gantinya.
export function homeRouteForRole(role) {
  if (role === 'super_admin') return '/admin';
  if (role === 'worker') return '/worker';
  return null;
}

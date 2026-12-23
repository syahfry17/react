import { createClient } from '@supabase/supabase-js';

// Catatan untuk kamu, bro:
// Di versi lama, URL & key Supabase ditulis langsung di config.js (hardcode).
// Di versi React ini, sebaiknya dipindah ke file .env (lihat .env.example)
// supaya tidak ikut ter-commit permanen di riwayat git kalau suatu saat
// key perlu diganti. Publishable key memang aman ditaruh di frontend
// (bukan secret key), tapi tetap lebih rapi lewat .env.
const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_PUBLISHABLE_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

let client = null;
let configError = null;

if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY) {
  configError = 'Konfigurasi Supabase belum diisi. Cek file .env (lihat .env.example).';
} else if (SUPABASE_PUBLISHABLE_KEY.startsWith('sb_secret_')) {
  configError = 'PERINGATAN KEAMANAN: Jangan gunakan sb_secret_ di browser. Ganti dengan sb_publishable_.';
} else {
  client = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);
}

export const supabase = client;
export const supabaseConfigError = configError;

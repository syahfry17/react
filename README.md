# Pembukuan (versi React + Supabase + GitHub Pages)

Status: **Tahap 1 selesai** (Login + routing + proteksi role + deploy otomatis).
Halaman Worker & Admin masih placeholder — logic bisnisnya menyusul di Tahap 2 & 3.

## Yang sudah jalan di Tahap 1
- Login dengan Supabase Auth (persis logic `auth.js` lama: validasi email, cek `profiles.is_active`, arahkan sesuai `role`)
- Proteksi halaman per role (`/worker` hanya untuk role `worker`, `/admin` hanya untuk `super_admin`)
- Logout
- Deploy otomatis ke GitHub Pages lewat GitHub Actions setiap push ke `main`

## Cara jalanin di komputer sendiri
```bash
npm install
cp .env.example .env
# edit .env, isi VITE_SUPABASE_URL dan VITE_SUPABASE_PUBLISHABLE_KEY
# (ambil dari Supabase project kamu yang sama seperti sebelumnya)
npm run dev
```

## Cara push ke GitHub & aktifkan deploy otomatis
1. Buat repo baru di GitHub (public atau private, bebas).
2. Push folder ini:
   ```bash
   git init
   git add .
   git commit -m "Tahap 1: scaffold React + login + deploy"
   git branch -M main
   git remote add origin https://github.com/USERNAME/NAMA-REPO.git
   git push -u origin main
   ```
3. Di repo GitHub → **Settings → Pages** → bagian "Build and deployment" → Source pilih **GitHub Actions**.
4. Di repo GitHub → **Settings → Secrets and variables → Actions** → tambah 2 secret:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_PUBLISHABLE_KEY`
   
   (isinya sama persis dengan yang ada di `assets/js/config.js` versi lama kamu)
5. Push lagi (atau jalankan workflow manual lewat tab Actions) → situs otomatis ter-build & tayang di
   `https://USERNAME.github.io/NAMA-REPO/`

## Catatan penting
- Key Supabase **tidak lagi ditulis langsung di kode** (beda dari versi lama yang hardcode di `config.js`), tapi diisi lewat GitHub Secrets saat build. Ini lebih aman kalau repo-nya nanti dibuat public.
- Routing pakai `HashRouter` (URL-nya jadi `.../#/worker`, `.../#/admin`) supaya GitHub Pages tidak perlu konfigurasi server tambahan.
- Belum sempat di-build/test di sandbox ini (tidak ada akses internet buat `npm install`). Pastikan jalankan `npm install && npm run build` dulu sebelum push, biar ketahuan kalau ada typo/error.

## Rencana lanjutan
- **Tahap 2**: port penuh halaman Worker (transaksi, cicilan, QRIS, ringkasan harian) dari `worker.js`
- **Tahap 3**: port penuh halaman Admin (dashboard, laporan, export CSV, alur setoran) dari `admin.js` + `deposit-flow.js`

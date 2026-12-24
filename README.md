# Pembukuan (versi React + Supabase + GitHub Pages)

Status: **Tahap 1 & 2 selesai** (Login, routing, proteksi role, deploy otomatis, dan halaman Worker penuh).
Halaman Admin masih placeholder — menyusul di Tahap 3.

## Yang sudah jalan di Tahap 1
- Login dengan Supabase Auth (persis logic `auth.js` lama: validasi email, cek `profiles.is_active`, arahkan sesuai `role`)
- Proteksi halaman per role (`/worker` hanya untuk role `worker`, `/admin` hanya untuk `super_admin`)
- Logout
- Deploy otomatis ke GitHub Pages lewat GitHub Actions setiap push ke `main`

## Yang sudah jalan di Tahap 2 (halaman Worker)
- Tab Saya / rekan pekerja aktif / Belum Lunas + pemilih tanggal (WIB)
- Kartu ringkasan harian (total penjualan, uang masuk, piutang hari ini, breakdown tunai/QRIS/transfer) via RPC `get_worker_day_summary`
- Sembunyikan/tampilkan nominal (tersimpan di localStorage, sama seperti versi lama)
- Daftar transaksi: pencarian, filter status, paginasi — plus rekap item terjual via RPC `get_worker_items_summary`
- **Catat transaksi baru** (multi-item) via RPC `create_transaction`
- **Detail transaksi**: rincian item, riwayat pembayaran, salin struk, kirim WA
- **Tandai Lunas** / **Bayar Cicil** via RPC `record_payment` (metode: tunai/QRIS/transfer — dicatat sebagai label, bukan verifikasi otomatis)
- **Tambah item ke nota yang sudah ada** via RPC `add_transaction_item`
- Badge jumlah piutang terbuka di tab & bottom nav

### Belum di-port (menyusul Tahap 2b / bareng Tahap 3)
- Tampilan **barcode QRIS dinamis** untuk discan pembeli (perlu modul `qris.js` + canvas) — saat ini pembayaran QRIS tetap bisa dicatat manual lewat metode di atas, hanya belum ada tampilan barcode-nya
- Alur **setoran/setor tunai ke pengelola** (deposit-flow: ajukan, tinjau, setor manual, riwayat) — ini modul besar (~1.500 baris) yang juga dipakai di halaman Admin, jadi digabung ke Tahap 3
- Pembatalan transaksi/void pembayaran

## Catatan pengecekan
Sandbox tempat kode ini ditulis tidak ada akses internet, jadi `npm install` belum bisa dijalankan di sana. Sebagai gantinya, **seluruh file `.jsx`/`.js` sudah dicek sintaksnya dengan `esbuild`** (termasuk bundling penuh rantai import `App → Login/Worker/Admin → komponen → lib`) dan semuanya lolos tanpa error. Tapi ini baru cek sintaks & import, bukan cek logic saat benar-benar jalan — tetap jalankan `npm install && npm run dev` lalu coba alur Catat Transaksi → Bayar Cicil/Tandai Lunas sebelum push ke produksi.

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
- **Tahap 3**: port penuh halaman Admin (dashboard, laporan, export CSV) dari `admin.js`, plus alur setoran (`deposit-flow.js`) & barcode QRIS (`qris.js`) yang dipakai bersama Worker & Admin

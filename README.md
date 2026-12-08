# Cinevra

Cinevra adalah aplikasi web untuk menjelajahi film dan serial TV dengan tampilan modern, gelap, dan sensasi sinematik. Proyek ini dibangun menggunakan HTML, CSS, dan JavaScript murni tanpa bundler, dengan data dari TMDB API.

![Tampilan utama Cinevra](./assets/images/image.png)

## Tentang proyek

Cinevra dirancang untuk membantu kamu:

- Menemukan film dan serial TV yang sedang tren, populer, atau tersembunyi
- Melihat detail sinopsis, trailer, cast, kru, koleksi/franchise, ketersediaan streaming per negara, dan judul serupa
- Menyimpan judul favorit ke Watchlist serta membuat custom lists dengan urutan ranking
- Mencatat aktivitas personal seperti rating 1-10, catatan, tanggal menonton, dan progress episode serial TV
- Berbagi review singkat dan daftar kurasi publik di halaman Community

## Fitur utama

- **Katalog Film & TV**: halaman Home, Movies, TV Shows, Search, Person, dan Detail lengkap (poster, overview, trailer, cast, koleksi/franchise, streaming provider per region, dan rekomendasi)
- **Filter Multi-Kriteria**: genre, tahun, negara, bahasa, serta platform streaming
- **Watchlist & Custom Lists**: penyimpanan lokal untuk tamu dan sinkronisasi cloud Supabase untuk pengguna yang login, lengkap dengan dukungan urutan ranking, berbagi link daftar, dan ekspor gambar kartu
- **Watching Diary**: mencatat rating, tanggal menonton, dan catatan pribadi per judul, dikelompokkan per bulan dengan pencarian/filter serta impor CSV (misalnya dari Letterboxd atau IMDb)
- **My Space**:
  - backup & restore data library ke file JSON
  - statistik pribadi dan Cinevra Wrapped (bisa diekspor sebagai gambar)
  - rekomendasi "For You" berdasarkan selera tontonan
- **Compare & Surprise Me**: bandingkan beberapa film/serial berdampingan di halaman Compare atau pilih tontonan acak langsung lewat tombol Surprise Me
- **Community**: review singkat, daftar kurasi publik, reaksi like, laporan konten, profil publik penulis (`community.html?author=...`), serta pencarian dan pengurutan feed (`Newest first` / `Most liked`). Publikasi bersifat pilihan dan tidak membuka Diary pribadi
- **PWA & Dukungan Offline**: bisa diinstal sebagai aplikasi dan tetap bisa dipakai untuk membuka Watchlist, Diary, serta My Space saat offline

## Teknologi yang dipakai

- HTML5 & CSS3 (Flexbox, Grid, custom properties)
- JavaScript ES6+ murni (tanpa framework/bundler)
- TMDB API (langsung saat lokal atau lewat Vercel Serverless Function `api/tmdb.js`)
- `localStorage` untuk koleksi tamu dan preferensi lokal
- Supabase Auth & PostgreSQL untuk akun, sinkronisasi library cloud, dan Community
- Service Worker & Web App Manifest untuk dukungan PWA/offline

## Persiapan cepat

Ikuti langkah berikut untuk menjalankan proyek di lingkungan lokal.

1. Buat API key dari [The Movie Database](https://www.themoviedb.org/)
2. Salin file contoh berikut:

```bash
cp js/config.example.js js/config.js
```

3. Buka `js/config.js` lalu isi nilai `TMDB_API_KEY` dengan API key yang kamu miliki
4. Jalankan server lokal

```bash
python -m http.server 5500
```

5. Buka browser ke alamat berikut:

```text
http://localhost:5500
```

## Akun, sinkronisasi, dan migrasi Supabase

Cinevra menyediakan login email/password dan Google melalui Supabase, penyimpanan library per akun, impor koleksi tamu, serta fitur Community. Tanpa konfigurasi Supabase, seluruh fitur tamu tetap bisa digunakan secara lokal.

Set `SUPABASE_URL` dan `SUPABASE_PUBLISHABLE_KEY` di environment hosting (atau `js/config.js` saat lokal). Jangan pernah menggunakan secret key atau service role key di frontend. Panduan lengkap tersedia di `SUPABASE_SETUP.md` dan `COMMUNITY.md`.

Untuk proyek Supabase baru, jalankan migrasi berikut **satu kali secara berurutan**:

1. `supabase/migrations/202610190001_library.sql` — tabel library personal, watchlist, diary, dan custom lists
2. `supabase/migrations/202610200001_community.sql` — skema Community (post review/list publik, like, dan laporan)
3. `supabase/migrations/202612060001_community_profiles.sql` — profil publik penulis (`author_key`) dan daftar post per author
4. `supabase/migrations/202612070001_list_ranking_order.sql` — dukungan urutan ranking pada custom lists

Jangan menjalankan ulang migrasi awal library pada database yang sudah berisi data.

## Deployment

Untuk deploy ke Vercel, Netlify, atau hosting lain, set environment variable berikut:

```bash
TMDB_API_KEY=your_tmdb_api_key_here
```

Saat proses build berjalan (`npm run build`), script `scripts/generate-config.js` akan otomatis menulis `js/config.js`:

- **Proxy TMDB (otomatis di Vercel / `TMDB_USE_PROXY=1`)**: `js/config.js` hanya menulis `TMDB_PROXY_URL: '/api/tmdb'` dan mengosongkan `TMDB_API_KEY`, sehingga API key tidak pernah terekspos ke browser. Request diteruskan lewat Vercel Serverless Function `api/tmdb.js` (mendukung `TMDB_API_KEY` atau `TMDB_READ_TOKEN`).
- **Pengembangan lokal**: tanpa `VERCEL` atau `TMDB_USE_PROXY=1`, client langsung menghubungi TMDB memakai `TMDB_API_KEY` di `js/config.js`.

Gunakan `npm run build` sebagai build command di pengaturan hosting.

## Keamanan, SEO, dan Preview Open Graph

Konfigurasi hosting di `vercel.json` dan aset publik menyiapkan beberapa lapisan tambahan:

- **Header keamanan**: `Content-Security-Policy` (CSP), `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, dan `Permissions-Policy`
- **Caching aset**: aset `/css/*` dan `/js/*` dengan query `?v=` di-cache `immutable` 1 tahun, `/assets/*` memakai `stale-while-revalidate`, sementara `sw.js` dan `manifest.webmanifest` memakai `no-cache`
- **SEO**: `robots.txt`, `sitemap.xml`, halaman `404.html`, serta metadata Open Graph di halaman utama
- **Preview OG dinamis**: `api/share.js` menghasilkan kartu preview Open Graph untuk link berbagi (`/share/movie/:id`, `/share/tv/:id`, `/share/list`) serta rewrite otomatis untuk bot sosial media (WhatsApp, Discord, Telegram, Twitter/X, dll.) yang mengakses `/detail.html`

## PWA & Dukungan Offline

Cinevra mendukung instalasi sebagai Progressive Web App (`manifest.webmanifest`, `sw.js`, `js/pwa.js`, dan `offline.html`):

- Aset shell inti (termasuk halaman, CSS, dan JS untuk `watchlist.html`, `diary.html`, `my-space.html`, dan `compare.html`), gambar TMDB (dibatasi ~80 entri), dan respon GET TMDB di-cache oleh Service Worker; request `*.supabase.co` dan non-GET tidak pernah di-cache.
- Saat offline, pengguna tamu tetap bisa membuka Watchlist, Diary, dan My Space secara lokal sejak instalasi pertama. Pengguna yang sudah login akan masuk ke mode offline read-only menggunakan snapshot sinkronisasi terakhir jika tersedia.

## Struktur proyek

```text
cinevra/
├── .github/
│   └── workflows/
│       └── ci.yml
├── api/
│   ├── tmdb.js               # Proxy serverless TMDB
│   └── share.js              # Preview Open Graph dinamis untuk link berbagi
├── assets/
│   └── images/
├── css/
│   ├── style.css
│   ├── home.css, movies.css, search.css, detail.css, person.css
│   ├── watchlist.css, diary.css, my-space.css, compare.css
│   └── community.css, shared.css, account.css, privacy.css
├── js/
│   ├── config.example.js     # Template konfigurasi lokal (config.js di-gitignore)
│   ├── api.js, main.js, dialog.js, storage.js, surprise.js, pwa.js
│   ├── cloud-store.js, personal.js, library.js, community-store.js
│   ├── home.js, movies.js, tv-shows.js, search.js, detail.js, person.js
│   ├── watchlist.js, diary.js, my-space.js, compare.js, community.js
│   ├── shared.js, account.js, auth-callback.js
│   ├── csv-import.js, image-export.js, wrapped.js
│   └── vendor/
├── scripts/
│   ├── generate-config.js    # Generate js/config.js saat build
│   ├── version-assets.js     # Tambah cache-busting ?v= hash aset
│   └── test-*.js / *.cjs     # Suite pengujian Node, SQL, dan browser
├── supabase/
│   └── migrations/
│       ├── 202610190001_library.sql
│       ├── 202610200001_community.sql
│       ├── 202612060001_community_profiles.sql
│       └── 202612070001_list_ranking_order.sql
├── index.html, movies.html, tv-shows.html, search.html, detail.html, person.html
├── watchlist.html, diary.html, my-space.html, compare.html
├── community.html, shared.html, account.html, auth-callback.html
├── offline.html, privacy.html, terms.html, 404.html
├── sw.js, manifest.webmanifest, robots.txt, sitemap.xml, vercel.json
├── package.json
└── README.md
```

## Testing & CI

Repository ini dilengkapi workflow GitHub Actions di `.github/workflows/ci.yml` yang otomatis berjalan di setiap push/PR ke branch `main` (Node 22):

- Mengecek sintaks seluruh file JavaScript (`node --check`) termasuk `sw.js`, `api/*.js`, `js/*.js`, dan `scripts/*`
- Memvalidasi format JSON pada `package.json`, `vercel.json`, dan `manifest.webmanifest`
- Menjalankan seluruh suite pengujian Node (`scripts/test-*.js` dan `scripts/test-*.cjs`, kecuali test browser `*-browser.js` dan test SQL `*-sql.cjs`)

Contoh perintah pengujian lokal:

```bash
# Cek sintaks
node --check sw.js
node --check js/community.js

# Unit & integrasi (Node)
node scripts/test-community.js
node scripts/test-diary.js
node scripts/test-diary-ui.js
node scripts/test-personal.js
node scripts/test-personal-ui.js
node scripts/test-library.js
node scripts/test-streaming.js
node scripts/test-streaming-ui.js
node scripts/test-compare.js
node scripts/test-csv-import.js
node scripts/test-wrapped.js
node scripts/test-image-export.js
node scripts/test-tmdb-proxy.cjs
node scripts/test-share-og.cjs

# Pengecekan browser tertentu
node scripts/test-library-browser.js
node scripts/test-share-browser.js
```

## Catatan penting

- File `js/config.js` tidak disimpan di GitHub karena berisi API key pribadi; gunakan `js/config.example.js` sebagai template saat setup awal
- Di Vercel (atau saat `TMDB_USE_PROXY=1`), API key TMDB hanya dipakai di server melalui `api/tmdb.js`
- Data film dan serial TV berasal dari TMDB; proyek ini dibuat untuk kebutuhan belajar dan eksplorasi frontend, serta tidak berafiliasi secara resmi dengan TMDB

## Pembuat

Dibuat oleh Rafif Shula Syandana untuk proyek pembelajaran web dan eksplorasi pengalaman menonton secara personal.

## Lisensi

Proyek ini dibuat untuk kebutuhan belajar dan penggunaan pribadi. Silakan sesuaikan dan modifikasi sesuai kebutuhanmu.

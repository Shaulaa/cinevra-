# Cinevra

Cinevra adalah aplikasi web untuk menjelajahi film dan serial TV dengan tampilan modern, gelap, dan sensasi sinematik. Proyek ini dibangun menggunakan HTML, CSS, dan JavaScript murni, dengan data dari TMDB API.

![Tampilan utama Cinevra](./assets/images/image.png)

## Tentang proyek

Cinevra dirancang untuk membantu kamu:

- Menemukan film dan series yang sedang populer
- Melihat detail sinopsis, trailer, cast, genre, dan judul serupa
- Menyimpan judul favorit ke watchlist
- Membandingkan dan memfilter katalog berdasarkan genre, tahun, negara, serta platform streaming
- Menyimpan aktivitas personal seperti rating, catatan, riwayat menonton, dan progress episode

## Fitur utama

- Katalog film dan TV populer
- Halaman detail lengkap dengan poster, overview, trailer, cast, dan rekomendasi
- Watchlist lokal untuk tamu dan penyimpanan Supabase untuk pengguna yang login
- Filter multi-kriteria: genre, tahun, negara, dan platform streaming
- My Space untuk:
  - backup & restore data library
  - statistik pribadi
  - rekomendasi "For You"
- Dukungan tampilan desktop dan mobile
- Watching Diary untuk melihat rating, tanggal menonton, dan catatan dalam satu halaman

## Teknologi yang dipakai

- HTML5
- CSS3 (Flexbox, Grid, custom properties)
- JavaScript ES6+
- TMDB API
- localStorage untuk koleksi tamu dan preferensi lokal
- Supabase Auth dan PostgreSQL untuk akun dan koleksi cloud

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

## Akun dan sinkronisasi

Cinevra menyediakan login email/password dan Google melalui Supabase, penyimpanan library per akun, serta impor koleksi tamu.
Tanpa konfigurasi Supabase, semua fitur tamu tetap bisa digunakan. Set `SUPABASE_URL` dan `SUPABASE_PUBLISHABLE_KEY` di environment hosting. Jangan gunakan secret key atau service role key di frontend. Migrasi database tersedia di `supabase/migrations/202610190001_library.sql` untuk proyek baru dan dijalankan satu kali.

## Deployment

Untuk deploy ke Vercel, Netlify, atau hosting lain, set environment variable berikut:

```bash
TMDB_API_KEY=your_tmdb_api_key_here
```

Saat proses build berjalan (`npm run build`), script `scripts/generate-config.js` akan otomatis menulis `js/config.js`:

- **Proxy TMDB (otomatis di Vercel / `TMDB_USE_PROXY=1`)**: `js/config.js` hanya menulis `TMDB_PROXY_URL: '/api/tmdb'` dan mengosongkan `TMDB_API_KEY`, sehingga API key tidak pernah terekspos ke browser. Request diteruskan lewat Vercel Serverless Function `api/tmdb.js` (mendukung `TMDB_API_KEY` atau `TMDB_READ_TOKEN`).
- **Pengembangan lokal**: tanpa `VERCEL` atau `TMDB_USE_PROXY=1`, client langsung menghubungi TMDB memakai `TMDB_API_KEY` di `js/config.js`.

Gunakan `npm run build` sebagai build command di pengaturan hosting.

## PWA & Dukungan Offline

Cinevra mendukung instalasi sebagai Progressive Web App (`manifest.webmanifest`, `sw.js`, `js/pwa.js`, dan `offline.html`):

- Aset shell inti, gambar TMDB (dibatasi ~80 entri), dan respon GET TMDB di-cache oleh Service Worker; request `*.supabase.co` dan non-GET tidak pernah di-cache.
- Saat offline, pengguna tamu tetap bisa membuka Watchlist, Diary, dan My Space secara lokal. Pengguna yang sudah login akan masuk ke mode offline read-only menggunakan snapshot sinkronisasi terakhir jika tersedia.

## Struktur proyek

```text
cinevra/
├── assets/
│   └── images/
├── css/
│   ├── style.css
│   ├── home.css
│   ├── movies.css
│   ├── search.css
│   ├── detail.css
│   └── watchlist.css
├── js/
│   ├── config.example.js
│   ├── config.js
│   ├── main.js
│   ├── home.js
│   ├── movies.js
│   ├── tv-shows.js
│   ├── search.js
│   ├── detail.js
│   ├── watchlist.js
│   ├── library.js
│   ├── my-space.js
│   └── personal.js
├── scripts/
│   ├── generate-config.js
│   ├── test-personal.js
│   ├── test-personal-ui.js
│   ├── test-streaming.js
│   ├── test-streaming-ui.js
│   ├── test-library.js
│   └── test-library-browser.js
├── index.html
├── movies.html
├── tv-shows.html
├── search.html
├── detail.html
├── watchlist.html
├── my-space.html
├── person.html
├── package.json
├── README.md
├── .gitignore
└── ...
```

## Catatan penting

- File `js/config.js` tidak disimpan di GitHub karena berisi API key pribadi
- Gunakan `js/config.example.js` sebagai template saat setup awal
- Di Vercel (atau saat `TMDB_USE_PROXY=1`), API key TMDB hanya dipakai di server melalui `api/tmdb.js`. Untuk pengembangan lokal tanpa proxy, jangan gunakan secret server-side di aplikasi client-side.
- Data film dan serial TV berasal dari TMDB
- Proyek ini dibuat untuk kebutuhan belajar dan eksplorasi frontend, serta tidak berafiliasi secara resmi dengan TMDB

## Fitur personal library

Cinevra juga memiliki fitur personal yang cukup lengkap di halaman My Space:

- Backup & Restore data library ke file JSON
- Rating pribadi dari 1 sampai 10
- Catatan dan tanggal menonton
- Progress episode untuk serial TV
- Statistik film dan acara yang sudah ditonton
- Rekomendasi yang disesuaikan dengan preferensi pengguna

## Testing

Watching Diary tersedia dari tab di My Space atau tombol View diary di halaman detail.
Simpan rating, tanggal, atau catatan melalui Save review untuk menambahkan judul ke diary.
Entri dikelompokkan per bulan, bisa dicari dari judul atau catatan, serta difilter berdasarkan jenis dan tahun menonton.
Catatan tanpa tanggal tetap muncul di bagian No watch date. Versi ini memakai satu review per judul, belum mencatat beberapa kali nonton ulang.
Judul dan poster ikut disimpan saat menyimpan review baru. Entri lama dapat memakai metadata koleksi lokal atau TMDB.
Jika TMDB gagal, rating dan catatan tetap terlihat dengan tombol Retry. Diary tidak mengubah data saat dibaca.

Pengujian diary dan kompatibilitas penyimpanan personal bisa dijalankan dengan perintah berikut.

```bash
node scripts/test-diary.js
node scripts/test-diary-ui.js
node scripts/test-personal.js
node scripts/test-personal-ui.js
```

Beberapa script pengujian yang tersedia:

```bash
node scripts/test-personal.js
node scripts/test-personal-ui.js
node scripts/test-streaming.js
node scripts/test-streaming-ui.js
node scripts/test-library.js
```

Untuk pengecekan browser tertentu, tersedia juga:

```bash
node scripts/test-library-browser.js
```

## Pembuat

Dibuat oleh Rafif Shula Syandana untuk proyek pembelajaran web dan eksplorasi pengalaman menonton secara personal.

## Lisensi

Proyek ini dibuat untuk kebutuhan belajar dan penggunaan pribadi. Silakan sesuaikan dan modifikasi sesuai kebutuhanmu.


## Community

Review singkat, reaksi, dan daftar publik tersedia melalui menu Community. Publikasi bersifat pilihan dan tidak membuka Diary pribadi. Aktifkan dengan menjalankan `supabase/migrations/202610200001_community.sql` satu kali setelah migrasi library. Jangan menjalankan ulang migrasi library pada database yang sudah berisi data.

/* =========================================================
  CINEVRA - js/api.js
   Semua fungsi yang berhubungan dengan TMDB API ada di file ini.
   Halaman lain (home.js, movies.js, dst) tinggal memanggil
   fungsi-fungsi di bawah, tidak perlu tahu detail fetch-nya.

   Cara pakai API_KEY: lihat instruksi di akhir jawaban / README.
   ========================================================= */

// -------- Konfigurasi dasar --------
// TMDB_API_KEY dibaca dari window.CINEVRA_CONFIG, yang diisi lewat
// js/config.js (development lokal: copy dari js/config.example.js,
// production: dibuat otomatis oleh scripts/generate-config.js).
// api.js sendiri TIDAK pernah menyimpan key secara langsung.
const TMDB_API_KEY = (window.CINEVRA_CONFIG && window.CINEVRA_CONFIG.TMDB_API_KEY) || '';
const TMDB_PROXY_URL = (window.CINEVRA_CONFIG && window.CINEVRA_CONFIG.TMDB_PROXY_URL) || '';

if (!TMDB_PROXY_URL && (!TMDB_API_KEY || TMDB_API_KEY === "MASUKKAN_TMDB_API_KEY_DI_SINI")) {
  console.warn(
    "TMDB_API_KEY belum di-set. Copy js/config.example.js jadi js/config.js lalu isi API key kamu (lihat README.md).",
  );
}

const TMDB_BASE_URL = 'https://api.themoviedb.org/3';
const TMDB_IMAGE_BASE = 'https://image.tmdb.org/t/p';

// Ukuran gambar yang disediakan TMDB, dipakai lewat helper getImageUrl()
const IMAGE_SIZES = {
  poster: 'w500',
  posterSmall: 'w342',
  posterTiny: 'w185',
  backdrop: 'w1280',
  backdropSmall: 'w780',
  backdropThumb: 'w300',
  profile: 'w185',
  profileCard: 'w342',
  providerLogo: 'w92',
};

/**
 * Helper utama untuk memanggil TMDB API.
 * Hasilnya di-cache ke sessionStorage berdasarkan endpoint+parameter,
 * jadi kalau user pindah halaman lalu balik lagi (misal Detail -> Back
 * -> Movies) dalam tab yang sama, data yang sama gak perlu di-fetch
 * ulang dari TMDB, cukup dibaca dari cache dan langsung tampil.
 * Cache otomatis hilang begitu tab/browser ditutup (sifat sessionStorage).
 * @param {string} endpoint - contoh: '/movie/popular'
 * @param {Object} params - query string tambahan, contoh: { page: 2 }
 * @param {AbortSignal} [signal] - opsional, buat cancel request yang keburu usang
 *   (dipakai di search autocomplete supaya request lama gak numpuk/balapan
 *   sama request baru pas user masih ngetik)
 * @returns {Promise<Object>} data JSON dari TMDB
 */
async function tmdbFetch(endpoint, params = {}, signal) {
  // susun query non-auth dulu supaya key cache tetap konsisten baik lewat proxy
  // maupun langsung ke TMDB, tanpa pernah nyimpen api_key di sessionStorage
  const activeLang = params.language || (typeof getPreferredLanguage === 'function' ? getPreferredLanguage() : 'en-US');
  const queryUrl = new URL('http://localhost');
  queryUrl.searchParams.set('language', activeLang);

  // tambahkan semua parameter tambahan ke query string
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') {
      queryUrl.searchParams.set(key, value);
    }
  });

  const cacheKey = `cinevra_cache:${endpoint}?${queryUrl.searchParams.toString()}`;

  const cached = readCache(cacheKey);
  if (cached) return cached;

  // kalau TMDB_PROXY_URL diset (misal '/api/tmdb' di Vercel), tembak proxy
  // tanpa api_key; kalau kosong, fallback langsung ke TMDB buat dev lokal
  let requestUrl;
  if (TMDB_PROXY_URL) {
    const proxyUrl = new URL(TMDB_PROXY_URL, 'http://localhost');
    proxyUrl.searchParams.set('path', endpoint);
    queryUrl.searchParams.forEach((value, key) => {
      proxyUrl.searchParams.set(key, value);
    });
    requestUrl = /^https?:\/\//i.test(TMDB_PROXY_URL)
      ? proxyUrl.toString()
      : `${proxyUrl.pathname}${proxyUrl.search}`;
  } else {
    const url = new URL(`${TMDB_BASE_URL}${endpoint}`);
    url.searchParams.set('api_key', TMDB_API_KEY);
    queryUrl.searchParams.forEach((value, key) => {
      url.searchParams.set(key, value);
    });
    requestUrl = url.toString();
  }

  // request yang bisa di-cancel gak ikut dibagi, biar abort satu pemanggil
  // gak ikut ngebatalin pemanggil lain
  if (signal) return requestTmdb(requestUrl, cacheKey, signal);

  // endpoint yang sama dipanggil barengan (misal hero dan row trending di home)
  // cukup nembak sekali, pemanggil kedua nunggu promise yang lagi jalan
  if (!tmdbInflight.has(cacheKey)) {
    const request = requestTmdb(requestUrl, cacheKey).finally(() => tmdbInflight.delete(cacheKey));
    tmdbInflight.set(cacheKey, request);
  }
  return tmdbInflight.get(cacheKey);
}

const tmdbInflight = new Map();

async function requestTmdb(url, cacheKey, signal) {
  const response = await fetch(String(url), { signal });

  if (!response.ok) {
    // dilempar sebagai error supaya bisa ditangkap dengan try/catch di pemanggil
    throw new Error(`TMDB request gagal (status ${response.status})`);
  }

  const data = await response.json();
  writeCache(cacheKey, data);
  return data;
}

/**
 * Baca cache dari sessionStorage. Return null kalau gak ada atau
 * sessionStorage gak bisa diakses (mode private/incognito ketat, dsb),
 * supaya tetap fallback ke fetch normal tanpa error.
 */
function readCache(key) {
  try {
    const raw = sessionStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch (error) {
    return null;
  }
}

/**
 * Simpan hasil fetch ke sessionStorage. Dibungkus try/catch karena
 * sessionStorage punya kuota terbatas (biasanya ~5MB) dan bisa penuh
 * kalau user buka banyak banget halaman dalam satu sesi, kalau itu
 * terjadi caching-nya di-skip aja, gak sampai bikin app error.
 */
function writeCache(key, data) {
  try {
    sessionStorage.setItem(key, JSON.stringify(data));
  } catch (error) {
    // storage penuh atau gak tersedia, gak masalah, lanjut tanpa cache
  }
}

/**
 * Membentuk URL gambar lengkap dari path yang dikembalikan TMDB.
 * TMDB hanya mengirim path seperti "/abcd.jpg", bukan URL lengkap.
 * @param {string} path
 * @param {'poster'|'posterSmall'|'backdrop'|'backdropSmall'|'profile'} sizeKey
 * @returns {string|null} URL gambar, atau null jika path kosong
 */
function getImageUrl(path, sizeKey = 'poster') {
  if (!path) return null;
  // backdrop 1280px kegedean buat layar HP, yang 780px udah cukup tajam
  // di balik gradasi gelap dan ukurannya kira-kira setengahnya
  if (sizeKey === 'backdrop' && typeof matchMedia === 'function' && matchMedia('(max-width: 640px)').matches) {
    sizeKey = 'backdropSmall';
  }
  const size = IMAGE_SIZES[sizeKey] || IMAGE_SIZES.poster;
  return `${TMDB_IMAGE_BASE}/${size}${path}`;
}

// ---------------------------------------------------------
// MOVIES
// ---------------------------------------------------------

function fetchTrendingMovies(timeWindow = 'week', page = 1) {
  return tmdbFetch(`/trending/movie/${timeWindow}`, { page });
}

function fetchPopularMovies(page = 1) {
  return tmdbFetch('/movie/popular', { page });
}

function fetchTopRatedMovies(page = 1) {
  return tmdbFetch('/movie/top_rated', { page });
}

function fetchNowPlayingMovies(page = 1) {
  return tmdbFetch('/movie/now_playing', { page });
}

function fetchUpcomingMovies(page = 1) {
  return tmdbFetch('/movie/upcoming', { page });
}

/**
 * Mengambil daftar film dengan filter genre, tahun & urutan (dipakai di movies.html).
 * @param {Object} options - { page, genreId, year, sortBy }
 */
/**
 * Format tanggal hari ini ke 'YYYY-MM-DD', format yang dipakai TMDB
 * buat parameter filter tanggal (primary_release_date.lte, dst).
 */
function getTodayDateString() {
  return new Date().toISOString().slice(0, 10);
}

/**
 * Minimum jumlah vote biar sort "Rating" gak kejebak film/TV obscure
 * yang cuma punya 1-2 vote tapi kebetulan nilainya sempurna (10/10),
 * padahal itu jauh dari representatif.
 */
const MIN_VOTE_COUNT_FOR_RATING_SORT = 100;

function fetchMoviesByFilter({ page = 1, genreId = '', year = '', sortBy = 'popularity.desc', providerId = '', watchRegion = '', signal } = {}) {
  const params = {
    page,
    with_genres: genreId,
    primary_release_year: year,
    sort_by: sortBy,
    ...streamingFilterParams(providerId, watchRegion),
  };

  if (sortBy.startsWith('vote_average')) {
    params['vote_count.gte'] = MIN_VOTE_COUNT_FOR_RATING_SORT;
  }

  // TMDB /discover gak mikirin status rilis by default, jadi sort "Newest"
  // (primary_release_date.desc) bisa nampilin film yang tanggal rilisnya
  // masih di masa depan. Dibatasi maksimal hari ini biar cuma yang udah rilis.
  if (sortBy.startsWith('primary_release_date')) {
    params['primary_release_date.lte'] = getTodayDateString();
  }

  return tmdbFetch('/discover/movie', params, signal);
}

/**
 * Ambil detail movie/TV sesuai bahasa pilihan user. Kalau bahasa bukan en-US
 * dan sinopsis (overview) dari TMDB kosong, fallback ambil versi en-US buat
 * ngisi overview dan tagline yang kosong supaya halaman detail tetap informatif.
 */
async function fetchDetailsWithEnglishFallback(endpoint) {
  const activeLang = typeof getPreferredLanguage === 'function' ? getPreferredLanguage() : 'en-US';
  const details = await tmdbFetch(endpoint);

  const missingOverview = !details || typeof details.overview !== 'string' || !details.overview.trim();
  if (activeLang !== 'en-US' && details && missingOverview) {
    try {
      const fallback = await tmdbFetch(endpoint, { language: 'en-US' });
      if (fallback) {
        const merged = { ...details };
        if (typeof fallback.overview === 'string' && fallback.overview.trim()) {
          merged.overview = fallback.overview;
        }
        if (
          (!merged.tagline || !String(merged.tagline).trim()) &&
          typeof fallback.tagline === 'string' &&
          fallback.tagline.trim()
        ) {
          merged.tagline = fallback.tagline;
        }
        return merged;
      }
    } catch (error) {
      // fallback bahasa Inggris gagal, diam-diam tetap pakai data awal biar gak bikin halaman error
    }
  }

  return details;
}

function fetchMovieDetails(id) {
  return fetchDetailsWithEnglishFallback(`/movie/${id}`);
}

/**
 * Mengambil detail franchise / koleksi film (daftar semua judul dalam satu seri).
 */
function fetchCollectionDetails(id) {
  return tmdbFetch(`/collection/${id}`);
}

function fetchMovieCredits(id) {
  return tmdbFetch(`/movie/${id}/credits`);
}

/**
 * Ambil daftar video/trailer sesuai bahasa user; kalau bahasa non-Inggris
 * tidak punya video YouTube di TMDB, fallback ke en-US supaya tombol
 * Watch Trailer tetap muncul di halaman detail & Quick Preview.
 */
async function fetchVideosWithEnglishFallback(endpoint) {
  const activeLang = typeof getPreferredLanguage === 'function' ? getPreferredLanguage() : 'en-US';
  const videos = await tmdbFetch(endpoint);
  const hasYoutube = Boolean(
    videos &&
    Array.isArray(videos.results) &&
    videos.results.some((v) => v && v.site === 'YouTube' && v.key)
  );
  if (activeLang !== 'en-US' && !hasYoutube) {
    try {
      const fallback = await tmdbFetch(endpoint, { language: 'en-US' });
      if (fallback && Array.isArray(fallback.results) && fallback.results.length > 0) {
        return fallback;
      }
    } catch (error) {
      // biarkan fallback diam-diam ke data awal
    }
  }
  return videos;
}

function fetchMovieVideos(id) {
  return fetchVideosWithEnglishFallback(`/movie/${id}/videos`);
}

/**
 * Endpoint khusus gambar TMDB, isinya jauh lebih banyak dibanding
 * cuma backdrop_path/poster_path utama (bisa puluhan backdrop & poster).
 * Dipakai buat memperbanyak isi Gallery di halaman detail.
 * include_image_language dikasih 'en,null' biar hasilnya gak cuma
 * kebatasi ke gambar berbahasa Inggris doang, backdrop tanpa teks
 * (null) ikut masuk jadi variasinya lebih banyak.
 */
function fetchMovieImages(id) {
  return tmdbFetch(`/movie/${id}/images`, { include_image_language: 'en,null' });
}

function fetchSimilarMovies(id) {
  return tmdbFetch(`/movie/${id}/similar`);
}

/**
 * Endpoint recommendations TMDB beda dari similar. Similar cocok berdasarkan
 * genre/keyword, sedangkan recommendations berdasarkan pola tontonan user lain
 * ("orang yang suka ini biasanya juga suka itu").
 */
function fetchRecommendedMovies(id, page = 1) {
  return tmdbFetch(`/movie/${id}/recommendations`, { page });
}

/**
 * Daftar platform streaming/rental/beli per negara buat satu judul,
 * lengkap dengan logo resmi. Data disediakan TMDB lewat JustWatch.
 */
function fetchMovieWatchProviders(id) {
  return tmdbFetch(`/movie/${id}/watch/providers`);
}

function fetchMovieReviews(id, page = 1) {
  return tmdbFetch(`/movie/${id}/reviews`, { page });
}

function fetchMovieGenres() {
  return tmdbFetch('/genre/movie/list');
}

function searchMovies(query, page = 1) {
  return tmdbFetch('/search/movie', { query, page });
}

// ---------------------------------------------------------
// TV SHOWS
// ---------------------------------------------------------

function fetchPopularTV(page = 1) {
  return tmdbFetch('/tv/popular', { page });
}

function fetchTrendingTV(timeWindow = 'week', page = 1) {
  return tmdbFetch(`/trending/tv/${timeWindow}`, { page });
}

function fetchTVByFilter({ page = 1, genreId = '', year = '', sortBy = 'popularity.desc', providerId = '', watchRegion = '', signal } = {}) {
  const params = {
    page,
    with_genres: genreId,
    first_air_date_year: year,
    sort_by: sortBy,
    ...streamingFilterParams(providerId, watchRegion),
  };

  if (sortBy.startsWith('vote_average')) {
    params['vote_count.gte'] = MIN_VOTE_COUNT_FOR_RATING_SORT;
  }

  // sama kayak fetchMoviesByFilter: sort "Newest" dibatasi maksimal hari ini
  // biar gak nampilin serial yang belum tayang episode pertamanya
  if (sortBy.startsWith('first_air_date')) {
    params['first_air_date.lte'] = getTodayDateString();
  }

  return tmdbFetch('/discover/tv', params, signal);
}

function streamingFilterParams(providerId, watchRegion) {
  return watchRegion ? {
    watch_region: watchRegion,
    with_watch_providers: providerId,
    with_watch_monetization_types: 'flatrate|free|ads',
  } : {};
}

function fetchStreamingRegions() {
  return tmdbFetch('/watch/providers/regions');
}

function fetchStreamingProviders(type, region) {
  return tmdbFetch(`/watch/providers/${type}`, { watch_region: region });
}

function fetchTVDetails(id) {
  return fetchDetailsWithEnglishFallback(`/tv/${id}`);
}

function fetchTVSeason(id, season) {
  return tmdbFetch(`/tv/${id}/season/${season}`);
}

function fetchTVCredits(id) {
  return tmdbFetch(`/tv/${id}/credits`);
}

function fetchTVVideos(id) {
  return fetchVideosWithEnglishFallback(`/tv/${id}/videos`);
}

function fetchTVImages(id) {
  return tmdbFetch(`/tv/${id}/images`, { include_image_language: 'en,null' });
}

function fetchSimilarTV(id) {
  return tmdbFetch(`/tv/${id}/similar`);
}

function fetchRecommendedTV(id, page = 1) {
  return tmdbFetch(`/tv/${id}/recommendations`, { page });
}

function fetchTVWatchProviders(id) {
  return tmdbFetch(`/tv/${id}/watch/providers`);
}

function fetchTVReviews(id, page = 1) {
  return tmdbFetch(`/tv/${id}/reviews`, { page });
}

function fetchTVGenres() {
  return tmdbFetch('/genre/tv/list');
}

function searchTV(query, page = 1) {
  return tmdbFetch('/search/tv', { query, page });
}

// ---------------------------------------------------------
// SEARCH GABUNGAN (dipakai kotak search di navbar)
// ---------------------------------------------------------

function searchMulti(query, page = 1, signal) {
  return tmdbFetch('/search/multi', { query, page }, signal);
}

/**
 * Pencarian khusus orang (aktor/kru), dipakai tab "Orang" di search.html.
 */
function searchPeople(query, page = 1) {
  return tmdbFetch('/search/person', { query, page });
}

// ---------------------------------------------------------
// PERSON (Cast/Crew detail)
// ---------------------------------------------------------

function fetchPersonDetails(id) {
  return tmdbFetch(`/person/${id}`);
}

/**
 * Gabungan semua film & TV show yang pernah dibintangi/dikerjakan
 * seseorang (dipakai buat halaman filmography di person.html).
 */
function fetchPersonCombinedCredits(id) {
  return tmdbFetch(`/person/${id}/combined_credits`);
}

// ---------------------------------------------------------
// SURPRISE ME (discover sesuai selera)
// ---------------------------------------------------------

/**
 * Discover film atau TV dengan filter yang dipilih di dialog Surprise Me.
 * @param {'movie'|'tv'} type
 * @param {Object} options - { page, genreIds (array), keywordIds (array), maxRuntime, minRating }
 *   genreIds dan keywordIds digabung dengan "|" artinya cukup cocok salah satu.
 */
function fetchDiscoverForSurprise(
  type,
  { page = 1, genreIds = [], keywordIds = [], maxRuntime = '', minRating = '' } = {}
) {
  const params = {
    page,
    sort_by: 'popularity.desc',
    with_genres: genreIds.join('|'),
    with_keywords: keywordIds.join('|'),
    'with_runtime.lte': maxRuntime,
    // durasi 0 artinya belum diisi di TMDB, jangan ikut kepilih
    'with_runtime.gte': maxRuntime ? 1 : '',
    'vote_average.gte': minRating,
    // batas vote biar hasilnya bukan judul obscure yang kebetulan nilainya tinggi
    'vote_count.gte': 200,
  };

  // sama kayak sort "Newest", jangan sampai kepilih yang belum rilis
  if (type === 'movie') {
    params['primary_release_date.lte'] = getTodayDateString();
  } else {
    params['first_air_date.lte'] = getTodayDateString();
  }

  return tmdbFetch(`/discover/${type}`, params);
}

/**
 * Data tambahan buat kartu hasil Surprise Me dalam satu request:
 * video (trailer), provider streaming, dan keyword judulnya.
 */
function fetchSurpriseExtras(type, id) {
  return tmdbFetch(`/${type}/${id}`, { append_to_response: 'videos,watch/providers,keywords' });
}

/* =========================================================
  CINEVRA - js/main.js
   Kode yang dipakai bersama di SEMUA halaman:
   - navbar (menu mobile + link aktif)
   - watchlist (simpan/hapus/cek via localStorage)
   - toast notifikasi kecil
   - fungsi format (tahun, runtime, rating)
   - navbar search -> redirect ke search.html?q=...

   File ini di-load DUA sebelum home.js/movies.js/dst,
   supaya fungsi-fungsi di bawah bisa langsung dipakai.
   ========================================================= */

const WATCHLIST_STORAGE_KEY = 'cinevra_watchlist';
const RECENTLY_VIEWED_KEY = 'cinevra_recently_viewed';
const RECENTLY_VIEWED_MAX = 15;
const INFINITE_SCROLL_STORAGE_KEY = 'cinevra_infinite_scroll';
const LISTS_STORAGE_KEY = 'cinevra_lists';
const SURPRISE_PREFS_KEY = 'cinevra_surprise_prefs';
const LIST_NAME_MAX_LENGTH = 40;
const LISTS_MAX = 20;

/* =========================================================
   NAVBAR
   ========================================================= */

/**
 * Membuka/menutup menu navbar versi mobile (hamburger).
 */
function initNavbarToggle() {
  const toggleBtn = document.getElementById('navToggle');
  const links = document.querySelector('.navbar__links');
  const backdrop = document.getElementById('navBackdrop');
  if (!toggleBtn || !links) return;

  toggleBtn.addEventListener('click', () => {
    const opening = !links.classList.contains('is-open');
    closeMobileSearch(); // biar cuma satu panel yang kebuka dalam satu waktu
    links.classList.toggle('is-open', opening);
    toggleBtn.classList.toggle('is-open', opening);
    toggleBtn.setAttribute('aria-expanded', String(opening));
    toggleBtn.setAttribute('aria-label', opening ? 'Close menu' : 'Open menu');
    updateNavBackdrop();
  });

  // tutup menu saat salah satu link diklik (khusus tampilan mobile)
  links.querySelectorAll('a').forEach((link) => {
    link.addEventListener('click', () => closeMobileMenu());
  });

  if (backdrop) {
    backdrop.addEventListener('click', () => {
      closeMobileMenu();
      closeMobileSearch();
    });
  }
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && links.classList.contains('is-open')) {
      closeMobileMenu();
      toggleBtn.focus();
    }
  });
}

function closeMobileMenu() {
  const toggleBtn = document.getElementById('navToggle');
  const links = document.querySelector('.navbar__links');
  if (!toggleBtn || !links) return;
  links.classList.remove('is-open');
  toggleBtn.classList.remove('is-open');
  toggleBtn.setAttribute('aria-expanded', 'false');
  toggleBtn.setAttribute('aria-label', 'Open menu');
  updateNavBackdrop();
}

function closeMobileSearch() {
  const form = document.querySelector('.navbar__search');
  if (!form) return;
  form.classList.remove('is-mobile-open');
  updateNavBackdrop();
}

/**
 * Backdrop gelap cuma nyala kalau salah satu dari menu hamburger
 * atau search mobile lagi kebuka.
 */
function updateNavBackdrop() {
  const backdrop = document.getElementById('navBackdrop');
  if (!backdrop) return;
  const links = document.querySelector('.navbar__links');
  const search = document.querySelector('.navbar__search');
  const anyOpen =
    (links && links.classList.contains('is-open')) ||
    (search && search.classList.contains('is-mobile-open'));
  backdrop.classList.toggle('is-open', Boolean(anyOpen));
}

/**
 * Tombol search khusus tampilan mobile: buka/tutup search bar
 * yang melayang di bawah navbar (di desktop, search box selalu tampil
 * jadi tombol ini disembunyikan lewat CSS).
 */
function initMobileSearchToggle() {
  const btn = document.getElementById('mobileSearchBtn');
  const form = document.querySelector('.navbar__search');
  const closeBtn = document.getElementById('searchCloseBtn');
  if (!btn || !form) return;

  const input = form.querySelector('input');
  const resultsBox = form.querySelector('.navbar__search-results');

  btn.addEventListener('click', () => {
    const opening = !form.classList.contains('is-mobile-open');
    closeMobileMenu(); // biar cuma satu panel yang kebuka dalam satu waktu
    form.classList.toggle('is-mobile-open', opening);
    updateNavBackdrop();

    if (opening && input) {
      setTimeout(() => input.focus(), 60); // nunggu transisi buka kelar dulu
    }
  });

  if (closeBtn) {
    closeBtn.addEventListener('click', () => {
      closeMobileSearch();
      if (input) input.value = '';
      if (resultsBox) {
        resultsBox.classList.remove('is-open');
        resultsBox.innerHTML = '';
      }
    });
  }
}

/**
 * Menandai link navbar yang sesuai dengan halaman saat ini
 * dengan class "is-active" (dibaca dari nama file di URL).
 */
function highlightActiveNavLink() {
  const currentPage = window.location.pathname.split('/').pop() || 'index.html';
  document.querySelectorAll('.navbar__links a[data-page]').forEach((link) => {
    if (link.dataset.page === (currentPage === 'diary.html' ? 'my-space.html' : currentPage)) {
      link.classList.add('is-active');
    }
  });
}

// request controller untuk cancel request yang keburu usang (search autocomplete)
let currentSearchController = null;

/**
 * Menghubungkan kotak search di navbar:
 * - ketik 2+ huruf -> muncul dropdown hasil pencarian live (debounced)
 * - tekan Enter / klik "Lihat semua hasil" -> pindah ke search.html?q=...
 * - klik salah satu hasil -> langsung ke halaman detail/person yang sesuai
 */
function initNavbarSearch() {
  const form = document.querySelector('.navbar__search');
  if (!form) return;

  const input = form.querySelector('input');
  const resultsBox = form.querySelector('.navbar__search-results');
  if (!input || !resultsBox) return;

  // nyimpen AbortController request yang lagi jalan, supaya kalau user
  // ngetik lagi sebelum request sebelumnya selesai, request lama itu
  // dibatalin duluan (biar hasilnya gak balapan/numpuk dan kerasa lebih responsif)
  let activeController = null;

  const runSearch = debounce(async (query) => {
    if (activeController) activeController.abort();

    if (query.length < 2) {
      resultsBox.classList.remove('is-open');
      resultsBox.innerHTML = '';
      return;
    }

    // kasih feedback instan duluan, sebelum data-nya beneran datang,
    // biar gak kerasa "diem" nunggu tanpa kejelasan
    showSearchLoading(resultsBox);

    activeController = new AbortController();

    try {
      const data = await searchMulti(query, 1, activeController.signal);
      renderSearchDropdown(resultsBox, data.results || [], query);
    } catch (error) {
      if (error.name === 'AbortError') return; // request ini emang sengaja dibatalin, bukan error beneran
      console.error('Gagal mencari:', error);
      resultsBox.innerHTML = `<p class="navbar__search-empty">Failed to load search results.</p>`;
      resultsBox.classList.add('is-open');
    }
  }, 250);

  input.addEventListener('input', () => runSearch(input.value.trim()));

  input.addEventListener('focus', () => {
    if (resultsBox.innerHTML.trim()) resultsBox.classList.add('is-open');
  });

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const query = input.value.trim();
    if (query) {
      window.location.href = `search.html?q=${encodeURIComponent(query)}`;
    }
  });

  // tutup dropdown kalau klik di luar kotak search
  document.addEventListener('click', (event) => {
    if (!form.contains(event.target)) {
      resultsBox.classList.remove('is-open');
    }
  });

  // tutup dropdown dengan tombol Escape (dan search bar mobile kalau lagi kebuka)
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      resultsBox.classList.remove('is-open');
      closeMobileSearch();
      input.blur();
    }
  });
}

/**
 * Nunjukkin indikator loading ringan di dropdown search, dipanggil
 * langsung begitu user berhenti ngetik (sebelum request API selesai),
 * biar keliatan sistemnya lagi kerja bukannya nge-hang.
 */
function showSearchLoading(resultsBox) {
  resultsBox.innerHTML = `<p class="navbar__search-empty">Mencari...</p>`;
  resultsBox.classList.add('is-open');
}

/**
 * Merender hasil TMDB /search/multi (bisa berupa movie, tv, atau person)
 * jadi daftar dropdown di bawah kotak search navbar.
 * Dibangun lewat DOM API (bukan innerHTML) supaya judul/nama dari luar
 * gak bisa nyuntik HTML.
 */
function renderSearchDropdown(resultsBox, results, query) {
  resultsBox.innerHTML = ''; // kosongkan dulu, isi ulang dari nol

  // hanya ambil movie/tv/person yang punya judul & gambar, maksimal 6 item
  const items = results
    .filter((r) => r.media_type === 'movie' || r.media_type === 'tv' || r.media_type === 'person')
    .slice(0, 6);

  if (items.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'navbar__search-empty';
    empty.textContent = `No results for "${query}"`;
    resultsBox.appendChild(empty);
    resultsBox.classList.add('is-open');
    return;
  }

  items.forEach((item) => {
    resultsBox.appendChild(buildSearchResultRow(item));
  });

  const seeAll = document.createElement('a');
  seeAll.className = 'navbar__search-seeall';
  seeAll.href = `search.html?q=${encodeURIComponent(query)}`;
  seeAll.textContent = `See all results for "${query}"`;
  resultsBox.appendChild(seeAll);

  resultsBox.classList.add('is-open');
}

/**
 * Membuat satu baris hasil pencarian (movie/tv/person) buat dropdown search.
 */
function buildSearchResultRow(item) {
  const row = document.createElement('a');
  row.className = 'navbar__search-item';

  const thumb = document.createElement('span');
  thumb.className = 'navbar__search-item__thumb';

  const info = document.createElement('span');
  info.className = 'navbar__search-item__info';

  const titleEl = document.createElement('span');
  titleEl.className = 'navbar__search-item__title';

  const metaEl = document.createElement('span');
  metaEl.className = 'navbar__search-item__meta';

  if (item.media_type === 'person') {
    row.href = `person.html?id=${item.id}`;
    thumb.classList.add('navbar__search-item__thumb--round');

    const photo = getImageUrl(item.profile_path, 'profile');
    if (photo) {
      const img = document.createElement('img');
      img.src = photo;
      img.alt = item.name;
      attachImageFallback(img);
      thumb.appendChild(img);
    }

    titleEl.textContent = item.name;
    metaEl.textContent = 'Actor / Crew';
  } else {
    const title = item.media_type === 'movie' ? item.title : item.name;
    const date = item.media_type === 'movie' ? item.release_date : item.first_air_date;
    const poster = getImageUrl(item.poster_path, 'posterSmall');

    row.href = `detail.html?id=${item.id}&type=${item.media_type}`;

    if (poster) {
      const img = document.createElement('img');
      img.src = poster;
      img.alt = title;
      attachImageFallback(img);
      thumb.appendChild(img);
    }

    titleEl.textContent = title;
    metaEl.textContent = `${item.media_type === 'movie' ? 'Movie' : 'TV Show'} · ${formatYear(date)}`;
  }

  info.appendChild(titleEl);
  info.appendChild(metaEl);
  row.appendChild(thumb);
  row.appendChild(info);

  return row;
}

/* =========================================================
   DIALOG (dasar buat Surprise Me dan Add to List)
   Pakai elemen <dialog> bawaan browser, jadi fokus otomatis
   terkunci di dalam dialog dan tombol Escape langsung nutup.
   ========================================================= */

/**
 * Membuat <dialog> kosong yang sudah dipasang ke body. Klik di area
 * gelap (backdrop) menutup dialog, dan elemennya dibuang dari DOM
 * begitu ditutup supaya gak numpuk.
 */
function createDialog(extraClass = '') {
  const dialog = document.createElement('dialog');
  dialog.className = `dialog ${extraClass}`.trim();

  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close();
  });
  dialog.addEventListener('close', () => dialog.remove());

  document.body.appendChild(dialog);
  return dialog;
}

function buildDialogHeader(titleText, subtitleText) {
  const header = document.createElement('div');
  header.className = 'dialog__header';

  const title = document.createElement('h2');
  title.className = 'dialog__title';
  title.textContent = titleText;
  header.appendChild(title);

  if (subtitleText) {
    const subtitle = document.createElement('p');
    subtitle.className = 'dialog__subtitle';
    subtitle.textContent = subtitleText;
    header.appendChild(subtitle);
  }

  return header;
}

// tombol X di pojok kanan atas dialog
function buildDialogCloseButton(dialog) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'dialog__close';
  btn.setAttribute('aria-label', 'Close');
  btn.innerHTML =
    '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>';
  btn.addEventListener('click', () => dialog.close());
  return btn;
}

/* =========================================================
   SURPRISE ME
   Tombol di navbar, ada di semua halaman. Kalau diklik, muncul dialog
   buat milih selera (film/TV, genre, durasi maksimal, rating minimum,
   dan apakah judul yang sudah ditonton dikecualikan). Hasilnya dipilih
   acak dari TMDB Discover sesuai pilihan itu. Pilihan terakhir disimpan
   di localStorage supaya gak perlu diisi ulang tiap kali.
   ========================================================= */

const SURPRISE_MAX_PAGE = 15; // acak dari 15 halaman teratas, sekitar 300 judul paling populer yang cocok
const SURPRISE_MAX_ATTEMPTS = 3;

const SURPRISE_TYPES = [
  { value: 'both', label: 'Both' },
  { value: 'movie', label: 'Movies' },
  { value: 'tv', label: 'TV Shows' },
];

// value-nya durasi maksimal dalam menit, kosong artinya bebas
const SURPRISE_DURATIONS = [
  { value: '', label: 'Any length' },
  { value: '90', label: 'Up to 90 min' },
  { value: '120', label: 'Up to 2 hours' },
  { value: '150', label: 'Up to 2.5 hours' },
];

const SURPRISE_RATINGS = [
  { value: '', label: 'Any rating' },
  { value: '6', label: '6 and up' },
  { value: '7', label: '7 and up' },
  { value: '8', label: '8 and up' },
];

// genre TV di TMDB sebagian digabung (misal "Action & Adventure"), jadi nama
// genre film dipetakan dulu. Genre tanpa padanan (Horror, Romance, dst) memang
// gak ada di TV, jadi dilewati.
const SURPRISE_TV_GENRE_ALIASES = {
  Action: 'Action & Adventure',
  Adventure: 'Action & Adventure',
  'Science Fiction': 'Sci-Fi & Fantasy',
  Fantasy: 'Sci-Fi & Fantasy',
  War: 'War & Politics',
};

// genre khusus TV yang gak ditampilkan karena jarang dicari buat "mau nonton apa"
const SURPRISE_TV_GENRE_SKIP = ['News', 'Talk'];

// Genre TMDB cuma belasan, jadi ditambah subgenre dari keyword TMDB. ID-nya sudah
// dicek ke /search/keyword dan semuanya punya cukup banyak judul populer
// (vote_count >= 200) di film maupun TV.
const SURPRISE_KEYWORD_GROUPS = [
  {
    label: 'Action & thrills',
    items: [
      { id: 9715, name: 'Superhero' },
      { id: 779, name: 'Martial Arts' },
      { id: 10051, name: 'Heist' },
      { id: 470, name: 'Spy' },
      { id: 9748, name: 'Revenge' },
      { id: 10714, name: 'Serial Killer' },
      { id: 12565, name: 'Psychological Thriller' },
      { id: 10410, name: 'Conspiracy' },
      { id: 703, name: 'Detective' },
      { id: 3149, name: 'Gangster' },
    ],
  },
  {
    label: 'Sci-fi & fantasy',
    items: [
      { id: 4379, name: 'Time Travel' },
      { id: 9882, name: 'Space' },
      { id: 9951, name: 'Alien' },
      { id: 4565, name: 'Dystopia' },
      { id: 4458, name: 'Post-Apocalyptic' },
      { id: 12190, name: 'Cyberpunk' },
      { id: 310, name: 'Artificial Intelligence' },
      { id: 14544, name: 'Robot' },
      { id: 2343, name: 'Magic' },
      { id: 12554, name: 'Dragon' },
    ],
  },
  {
    label: 'Spooky',
    items: [
      { id: 12377, name: 'Zombie' },
      { id: 3133, name: 'Vampire' },
      { id: 162846, name: 'Ghost' },
      { id: 6152, name: 'Supernatural' },
      { id: 12339, name: 'Slasher' },
      { id: 163053, name: 'Found Footage' },
      { id: 3358, name: 'Haunted House' },
      { id: 1299, name: 'Monster' },
      { id: 616, name: 'Witch' },
    ],
  },
  {
    label: 'Story & mood',
    items: [
      { id: 210024, name: 'Anime' },
      { id: 9672, name: 'Based on a True Story' },
      { id: 9717, name: 'Based on a Comic' },
      { id: 818, name: 'Based on a Book' },
      { id: 5565, name: 'Biography' },
      { id: 10683, name: 'Coming of Age' },
      { id: 6270, name: 'High School' },
      { id: 6054, name: 'Friendship' },
      { id: 10123, name: 'Dark Comedy' },
      { id: 8201, name: 'Satire' },
      { id: 4344, name: 'Musical' },
      { id: 7312, name: 'Road Trip' },
      { id: 10349, name: 'Survival' },
      { id: 207317, name: 'Christmas' },
    ],
  },
];

const SURPRISE_KEYWORD_IDS = new Set(SURPRISE_KEYWORD_GROUPS.flatMap((g) => g.items.map((k) => k.id)));

const SURPRISE_DEFAULT_PREFS = {
  type: 'both',
  genres: [],
  keywords: [],
  maxRuntime: '',
  minRating: '',
  skipWatched: true,
};

function loadSurprisePrefs() {
  try {
    const saved = JSON.parse(localStorage.getItem(SURPRISE_PREFS_KEY));
    if (!saved || typeof saved !== 'object') return { ...SURPRISE_DEFAULT_PREFS };
    const isOption = (list, value) => list.some((o) => o.value === value);
    return {
      type: isOption(SURPRISE_TYPES, saved.type) ? saved.type : 'both',
      genres: Array.isArray(saved.genres) ? saved.genres.filter((g) => typeof g === 'string') : [],
      keywords: Array.isArray(saved.keywords) ? saved.keywords.filter((id) => SURPRISE_KEYWORD_IDS.has(id)) : [],
      maxRuntime: isOption(SURPRISE_DURATIONS, saved.maxRuntime) ? saved.maxRuntime : '',
      minRating: isOption(SURPRISE_RATINGS, saved.minRating) ? saved.minRating : '',
      skipWatched: saved.skipWatched !== false,
    };
  } catch (error) {
    return { ...SURPRISE_DEFAULT_PREFS };
  }
}

function saveSurprisePrefs(prefs) {
  try {
    localStorage.setItem(SURPRISE_PREFS_KEY, JSON.stringify(prefs));
  } catch (error) {
    // storage penuh atau diblokir, pilihan gak tersimpan tapi fitur tetap jalan
  }
}

/**
 * Ubah nama genre yang dipilih user jadi id genre TMDB buat satu tipe.
 */
function resolveSurpriseGenreIds(type, names, genreList) {
  const ids = new Set();
  names.forEach((name) => {
    const target = type === 'tv' ? SURPRISE_TV_GENRE_ALIASES[name] || name : name;
    const genre = genreList.find((g) => g.name === target);
    if (genre) ids.add(genre.id);
  });
  return [...ids];
}

function randomInt(max) {
  return Math.floor(Math.random() * max);
}

/**
 * Pilih satu judul acak dari satu tipe (movie atau tv) sesuai filter.
 * Return null kalau gak ada yang cocok.
 */
async function pickSurpriseFromType(type, match, prefs, skipKeys) {
  const filters = { ...match, maxRuntime: prefs.maxRuntime, minRating: prefs.minRating };
  const triedPages = new Set();
  let page = randomInt(SURPRISE_MAX_PAGE) + 1;

  for (let attempt = 0; attempt < SURPRISE_MAX_ATTEMPTS; attempt += 1) {
    triedPages.add(page);
    const data = await fetchDiscoverForSurprise(type, { ...filters, page });
    if (!data.total_results) return null; // filter-nya terlalu ketat, gak ada yang cocok sama sekali

    const candidates = (data.results || []).filter((r) => r.poster_path && !skipKeys.has(`${type}:${r.id}`));
    if (candidates.length > 0) {
      const r = candidates[randomInt(candidates.length)];
      return {
        id: r.id,
        type,
        title: type === 'movie' ? r.title : r.name,
        posterPath: r.poster_path,
        backdropPath: r.backdrop_path || '',
        genreIds: Array.isArray(r.genre_ids) ? r.genre_ids : [],
        rating: r.vote_average,
        year: formatYear(type === 'movie' ? r.release_date : r.first_air_date),
        overview: r.overview || '',
      };
    }

    // halaman ini kosong (atau semuanya sudah pernah muncul), coba halaman lain yang belum dicoba
    const totalPages = Math.min(data.total_pages || 0, SURPRISE_MAX_PAGE);
    const untried = [];
    for (let p = 1; p <= totalPages; p += 1) if (!triedPages.has(p)) untried.push(p);
    if (untried.length === 0) return null;
    page = untried[randomInt(untried.length)];
  }
  return null;
}

/**
 * Pilih judul acak sesuai selera. Kalau tipenya "Both", urutan film/TV
 * diacak, dan kalau satu tipe kosong, tipe satunya dicoba.
 */
async function pickSurprise(prefs, genreData, seenKeys) {
  const skipKeys = new Set(seenKeys);
  if (prefs.skipWatched) {
    getWatchlist().forEach((item) => {
      if (item.watched) skipKeys.add(`${item.type}:${item.id}`);
    });
  }

  const types = prefs.type === 'both' ? (Math.random() < 0.5 ? ['movie', 'tv'] : ['tv', 'movie']) : [prefs.type];

  for (const type of types) {
    // TMDB menggabungkan with_genres dan with_keywords pakai AND, padahal di sini
    // cukup cocok salah satu pilihan. Jadi genre dan subgenre dicoba terpisah,
    // urutannya diacak sebanding jumlah pilihan masing-masing.
    const matches = [];
    if (prefs.genres.length > 0) {
      const genreIds = resolveSurpriseGenreIds(type, prefs.genres, genreData[type]);
      if (genreIds.length > 0) matches.push({ genreIds, weight: prefs.genres.length });
    }
    if (prefs.keywords.length > 0) {
      matches.push({ keywordIds: prefs.keywords, weight: prefs.keywords.length });
    }

    const hasSelection = prefs.genres.length > 0 || prefs.keywords.length > 0;
    if (hasSelection && matches.length === 0) continue; // pilihan genre gak ada di tipe ini
    if (!hasSelection) matches.push({ weight: 1 });

    if (matches.length === 2) {
      const total = matches[0].weight + matches[1].weight;
      if (Math.random() * total >= matches[0].weight) matches.reverse();
    }

    for (const { weight, ...match } of matches) {
      const pick = await pickSurpriseFromType(type, match, prefs, skipKeys);
      if (pick) return pick;
    }
  }
  return null;
}

function initSurpriseMeButton() {
  const btn = document.getElementById('surpriseMeBtn');
  if (!btn) return;
  btn.addEventListener('click', () => openSurpriseDialog());
}

function buildSurpriseSelect(options, value, label, onChange) {
  const select = document.createElement('select');
  select.className = 'dialog__input';
  select.setAttribute('aria-label', label);
  options.forEach((opt) => {
    const option = document.createElement('option');
    option.value = opt.value;
    option.textContent = opt.label;
    select.appendChild(option);
  });
  select.value = value;
  select.addEventListener('change', () => onChange(select.value));
  return select;
}

function buildSurpriseField(labelText, control, hintText) {
  const field = document.createElement('div');
  field.className = 'dialog__field';
  const label = document.createElement('span');
  label.className = 'dialog__label';
  label.textContent = labelText;
  field.appendChild(label);
  field.appendChild(control);
  if (hintText) {
    const hint = document.createElement('p');
    hint.className = 'dialog__hint';
    hint.textContent = hintText;
    field.appendChild(hint);
  }
  return field;
}

/**
 * Pemilih genre bentuk dropdown: tombol ringkasan, tag pilihan yang bisa
 * dihapus satu-satu, dan panel berisi kotak cari + daftar genre per kelompok.
 * Panelnya membuka di dalam alur form (bukan melayang) supaya gak kepotong
 * scroll dialog dan tetap enak di layar HP.
 *
 * Pilihan disimpan langsung ke prefs.genres (nama genre TMDB) dan
 * prefs.keywords (id keyword TMDB).
 */
function buildSurpriseGenrePicker(prefs) {
  const root = document.createElement('div');
  root.className = 'genre-picker';

  const trigger = document.createElement('button');
  trigger.type = 'button';
  trigger.className = 'genre-picker__trigger';
  trigger.id = 'surpriseGenreTrigger';
  trigger.setAttribute('aria-expanded', 'false');
  trigger.setAttribute('aria-controls', 'surpriseGenrePanel');
  const summary = document.createElement('span');
  summary.className = 'genre-picker__summary';
  trigger.appendChild(summary);
  trigger.insertAdjacentHTML(
    'beforeend',
    '<svg class="genre-picker__chevron" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"></polyline></svg>'
  );

  const tags = document.createElement('ul');
  tags.className = 'genre-picker__tags';
  tags.setAttribute('aria-label', 'Selected genres');

  const panel = document.createElement('div');
  panel.className = 'genre-picker__panel';
  panel.id = 'surpriseGenrePanel';
  panel.hidden = true;

  const search = document.createElement('input');
  search.type = 'search';
  search.className = 'dialog__input genre-picker__search';
  search.placeholder = 'Search, e.g. anime, heist';
  search.setAttribute('aria-label', 'Search genres');
  search.autocomplete = 'off';

  const list = document.createElement('div');
  list.className = 'genre-picker__list';
  list.textContent = 'Loading genres...';

  const empty = document.createElement('p');
  empty.className = 'genre-picker__empty';
  empty.hidden = true;

  const actions = document.createElement('div');
  actions.className = 'genre-picker__actions';
  const clearBtn = document.createElement('button');
  clearBtn.type = 'button';
  clearBtn.className = 'dialog__link-btn';
  clearBtn.textContent = 'Clear all';
  const doneBtn = document.createElement('button');
  doneBtn.type = 'button';
  doneBtn.className = 'btn btn--primary genre-picker__done';
  doneBtn.textContent = 'Done';
  actions.append(clearBtn, doneBtn);

  panel.append(search, list, empty, actions);
  root.append(trigger, tags, panel);

  // key -> { input, label (nama tampilan), option (elemen baris) }
  // key-nya "g:Comedy" buat genre TMDB, "k:210024" buat keyword
  const options = new Map();
  let genreData = { movie: [], tv: [] };

  const isSelected = (key) =>
    key.startsWith('g:') ? prefs.genres.includes(key.slice(2)) : prefs.keywords.includes(Number(key.slice(2)));

  function setSelected(key, selected) {
    if (key.startsWith('g:')) {
      const name = key.slice(2);
      prefs.genres = prefs.genres.filter((g) => g !== name);
      if (selected) prefs.genres.push(name);
    } else {
      const id = Number(key.slice(2));
      prefs.keywords = prefs.keywords.filter((k) => k !== id);
      if (selected) prefs.keywords.push(id);
    }
  }

  function selectedKeys() {
    return [...prefs.genres.map((g) => `g:${g}`), ...prefs.keywords.map((k) => `k:${k}`)].filter((key) =>
      options.has(key)
    );
  }

  function renderSelection() {
    const keys = selectedKeys();
    const labels = keys.map((key) => options.get(key).label);

    summary.textContent = '';
    if (labels.length === 0) {
      summary.textContent = 'Any genre';
      summary.classList.add('is-placeholder');
    } else {
      summary.classList.remove('is-placeholder');
      const text = document.createElement('span');
      text.className = 'genre-picker__summary-text';
      text.textContent = labels.join(', ');
      const count = document.createElement('span');
      count.className = 'genre-picker__count';
      count.textContent = labels.length;
      summary.append(text, count);
    }
    trigger.setAttribute(
      'aria-label',
      labels.length > 0 ? `Genre: ${labels.join(', ')}. Change genres` : 'Genre: any genre. Choose genres'
    );

    tags.textContent = '';
    keys.forEach((key) => {
      const li = document.createElement('li');
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'genre-picker__tag';
      remove.setAttribute('aria-label', `Remove ${options.get(key).label}`);
      remove.textContent = options.get(key).label;
      remove.insertAdjacentHTML(
        'beforeend',
        '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>'
      );
      remove.addEventListener('click', () => {
        setSelected(key, false);
        options.get(key).input.checked = false;
        renderSelection();
        trigger.focus();
      });
      li.appendChild(remove);
      tags.appendChild(li);
    });
    tags.hidden = keys.length === 0;
    clearBtn.hidden = keys.length === 0;
  }

  // sembunyikan baris yang gak cocok sama pencarian atau gak tersedia di tipe terpilih
  function applyFilter() {
    const query = search.value.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    let visibleCount = 0;
    list.querySelectorAll('.genre-picker__group').forEach((group) => {
      let groupVisible = 0;
      group.querySelectorAll('.genre-option').forEach((option) => {
        // cocok kalau ada kata (di nama genre atau nama kelompoknya) yang diawali teks pencarian
        const show = !option.dataset.unavailable && (!query || ` ${option.dataset.search}`.includes(` ${query}`));
        option.hidden = !show;
        if (show) groupVisible += 1;
      });
      group.hidden = groupVisible === 0;
      visibleCount += groupVisible;
    });
    empty.hidden = visibleCount > 0 || options.size === 0;
    empty.textContent = `No genre matches "${search.value.trim()}".`;
  }

  function buildGroup(title, items) {
    const group = document.createElement('fieldset');
    group.className = 'genre-picker__group';
    const legend = document.createElement('legend');
    legend.textContent = title;
    const grid = document.createElement('div');
    grid.className = 'genre-picker__grid';
    items.forEach(({ key, label }) => {
      const option = document.createElement('label');
      option.className = 'genre-option';
      option.dataset.search = `${label} ${title}`.toLowerCase().replace(/[^a-z0-9]+/g, ' ');
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.checked = isSelected(key);
      input.addEventListener('change', () => {
        setSelected(key, input.checked);
        renderSelection();
      });
      const text = document.createElement('span');
      text.textContent = label;
      option.append(input, text);
      grid.appendChild(option);
      options.set(key, { input, label, option });
    });
    group.append(legend, grid);
    return group;
  }

  function open() {
    panel.hidden = false;
    trigger.setAttribute('aria-expanded', 'true');
    root.classList.add('is-open');
    search.focus();
  }

  function close({ focusTrigger = true } = {}) {
    if (panel.hidden) return;
    panel.hidden = true;
    trigger.setAttribute('aria-expanded', 'false');
    root.classList.remove('is-open');
    search.value = '';
    applyFilter();
    if (focusTrigger) trigger.focus();
  }

  trigger.addEventListener('click', () => (panel.hidden ? open() : close()));
  doneBtn.addEventListener('click', () => close());
  search.addEventListener('input', applyFilter);
  // Enter di kotak cari jangan sampai submit form
  search.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') event.preventDefault();
  });
  // Escape nutup panel dulu, bukan langsung nutup dialog
  root.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !panel.hidden) {
      event.preventDefault();
      event.stopPropagation();
      close();
    }
  });
  clearBtn.addEventListener('click', () => {
    prefs.genres = [];
    prefs.keywords = [];
    options.forEach(({ input }) => {
      input.checked = false;
    });
    renderSelection();
  });

  renderSelection();

  return {
    element: root,
    close,

    setGenreData(data) {
      genreData = data;
      // gabungan genre film + genre yang cuma ada di TV (Reality, Kids, dst).
      // Genre TV gabungan ("Action & Adventure") sudah terwakili nama genre film-nya.
      const aliasTargets = new Set(Object.values(SURPRISE_TV_GENRE_ALIASES));
      const movieNames = data.movie.map((g) => g.name).filter((name) => name !== 'TV Movie');
      const tvOnlyNames = data.tv
        .map((g) => g.name)
        .filter((name) => !aliasTargets.has(name) && !movieNames.includes(name) && !SURPRISE_TV_GENRE_SKIP.includes(name));
      const names = [...movieNames, ...tvOnlyNames].sort((a, b) => a.localeCompare(b));

      list.textContent = '';
      if (names.length > 0) {
        prefs.genres = prefs.genres.filter((name) => names.includes(name));
        list.appendChild(buildGroup('Main genres', names.map((name) => ({ key: `g:${name}`, label: name }))));
      } else {
        prefs.genres = [];
      }
      SURPRISE_KEYWORD_GROUPS.forEach((group) => {
        list.appendChild(buildGroup(group.label, group.items.map((k) => ({ key: `k:${k.id}`, label: k.name }))));
      });
      this.refresh();
    },

    // dipanggil saat tipe (Both / Movies / TV Shows) berubah
    refresh() {
      options.forEach(({ input, option }, key) => {
        if (!key.startsWith('g:')) return;
        const name = key.slice(2);
        const available =
          prefs.type === 'both' || resolveSurpriseGenreIds(prefs.type, [name], genreData[prefs.type]).length > 0;
        if (available) delete option.dataset.unavailable;
        else option.dataset.unavailable = 'true';
        if (!available && input.checked) {
          input.checked = false;
          setSelected(key, false);
        }
      });
      applyFilter();
      renderSelection();
    },

    reset() {
      options.forEach(({ input }) => {
        input.checked = false;
      });
      close({ focusTrigger: false });
      this.refresh();
    },
  };
}

function openSurpriseDialog() {
  if (document.querySelector('.dialog--surprise')) return; // cegah dialog dobel

  const prefs = loadSurprisePrefs();
  const seenKeys = new Set(); // judul yang sudah muncul, biar "Try another" gak ngulang
  let genreData = { movie: [], tv: [] };

  const dialog = createDialog('dialog--surprise');

  // ---------- tampilan 1, form selera ----------
  const form = document.createElement('form');
  form.className = 'dialog__body';
  form.noValidate = true;
  form.appendChild(buildDialogHeader('Surprise Me', 'Tell us what you are in the mood for and we will pick something.'));

  // tipe, radio yang disembunyikan dan dibungkus label (gaya .segmented)
  const segmented = document.createElement('div');
  segmented.className = 'segmented';
  segmented.setAttribute('role', 'radiogroup');
  segmented.setAttribute('aria-label', 'Movies or TV shows');
  SURPRISE_TYPES.forEach((opt) => {
    const label = document.createElement('label');
    label.className = 'segmented__option';
    const radio = document.createElement('input');
    radio.type = 'radio';
    radio.name = 'surpriseType';
    radio.value = opt.value;
    radio.checked = prefs.type === opt.value;
    radio.addEventListener('change', () => {
      prefs.type = opt.value;
      genrePicker.refresh();
    });
    label.appendChild(radio);
    label.appendChild(document.createTextNode(opt.label));
    segmented.appendChild(label);
  });
  form.appendChild(buildSurpriseField('Type', segmented));

  const genrePicker = buildSurpriseGenrePicker(prefs);
  form.appendChild(
    buildSurpriseField('Genre', genrePicker.element, 'Pick as many as you like, a title only needs to match one.')
  );

  const durationSelect = buildSurpriseSelect(SURPRISE_DURATIONS, prefs.maxRuntime, 'Duration', (v) => {
    prefs.maxRuntime = v;
  });
  const ratingSelect = buildSurpriseSelect(SURPRISE_RATINGS, prefs.minRating, 'Minimum rating', (v) => {
    prefs.minRating = v;
  });
  const row = document.createElement('div');
  row.className = 'dialog__row';
  row.appendChild(buildSurpriseField('Duration', durationSelect));
  row.appendChild(buildSurpriseField('Minimum rating', ratingSelect));
  form.appendChild(row);
  const durationHint = document.createElement('p');
  durationHint.className = 'dialog__hint';
  durationHint.textContent = 'For TV shows the duration is the length of one episode.';
  form.appendChild(durationHint);

  const skipLabel = document.createElement('label');
  skipLabel.className = 'check';
  const skipInput = document.createElement('input');
  skipInput.type = 'checkbox';
  skipInput.checked = prefs.skipWatched;
  skipInput.addEventListener('change', () => {
    prefs.skipWatched = skipInput.checked;
  });
  skipLabel.appendChild(skipInput);
  skipLabel.appendChild(document.createTextNode('Skip titles I already marked as watched'));
  form.appendChild(skipLabel);

  const messageEl = document.createElement('p');
  messageEl.className = 'dialog__error';
  messageEl.setAttribute('role', 'alert');
  messageEl.hidden = true;
  form.appendChild(messageEl);

  const footer = document.createElement('div');
  footer.className = 'dialog__footer';

  const resetBtn = document.createElement('button');
  resetBtn.type = 'button';
  resetBtn.className = 'btn btn--ghost';
  resetBtn.textContent = 'Reset';

  const submitBtn = document.createElement('button');
  submitBtn.type = 'submit';
  submitBtn.className = 'btn btn--primary';
  submitBtn.textContent = 'Surprise me';

  footer.appendChild(resetBtn);
  footer.appendChild(submitBtn);
  form.appendChild(footer);

  // ---------- tampilan 2, hasil ----------
  const resultView = document.createElement('div');
  resultView.className = 'dialog__body surprise-result';
  resultView.hidden = true;

  dialog.appendChild(form);
  dialog.appendChild(resultView);
  dialog.appendChild(buildDialogCloseButton(dialog)); // ditaruh terakhir supaya fokus awal tetap di form
  dialog.showModal();

  // ---------- genre ----------
  Promise.allSettled([fetchMovieGenres(), fetchTVGenres()]).then(([movieRes, tvRes]) => {
    genreData = {
      movie: movieRes.status === 'fulfilled' ? movieRes.value.genres || [] : [],
      tv: tvRes.status === 'fulfilled' ? tvRes.value.genres || [] : [],
    };
    genrePicker.setGenreData(genreData);
  });

  resetBtn.addEventListener('click', () => {
    Object.assign(prefs, SURPRISE_DEFAULT_PREFS, { genres: [], keywords: [] });
    segmented.querySelectorAll('input').forEach((radio) => {
      radio.checked = radio.value === prefs.type;
    });
    genrePicker.reset();
    durationSelect.value = prefs.maxRuntime;
    ratingSelect.value = prefs.minRating;
    skipInput.checked = prefs.skipWatched;
    showMessage('');
  });

  // ---------- aksi ----------
  function showMessage(text) {
    messageEl.textContent = text;
    messageEl.hidden = !text;
  }

  // return judul yang terpilih, atau null kalau gagal (pesannya sudah ditampilkan)
  async function runPick() {
    showMessage('');
    submitBtn.disabled = true;
    submitBtn.classList.add('is-loading');
    submitBtn.textContent = 'Picking...';
    saveSurprisePrefs(prefs);

    try {
      const pick = await pickSurprise(prefs, genreData, seenKeys);
      if (!pick) {
        showMessage(
          seenKeys.size > 0
            ? 'No more new matches for these filters. Try loosening them a bit.'
            : 'Nothing matched these filters. Try loosening them a bit.'
        );
        return null;
      }
      seenKeys.add(`${pick.type}:${pick.id}`);
      return pick;
    } catch (error) {
      console.error('Gagal memilih judul acak:', error);
      showMessage('Could not reach TMDB, please try again.');
      return null;
    } finally {
      submitBtn.disabled = false;
      submitBtn.classList.remove('is-loading');
      submitBtn.textContent = 'Surprise me';
    }
  }

  function showForm() {
    resultView.hidden = true;
    form.hidden = false;
  }

  function renderResult(pick) {
    resultView.textContent = '';

    const detailUrl = `detail.html?id=${pick.id}&type=${pick.type}`;

    // backdrop judul diredupkan di belakang kartu, biar terasa "sinematik"
    const card = document.createElement('div');
    card.className = 'surprise-card';
    if (pick.backdropPath) {
      const backdrop = document.createElement('img');
      backdrop.className = 'surprise-card__backdrop';
      backdrop.src = getImageUrl(pick.backdropPath, 'backdropSmall');
      backdrop.alt = '';
      backdrop.addEventListener('error', () => backdrop.remove());
      card.appendChild(backdrop);
    }

    const eyebrow = document.createElement('p');
    eyebrow.className = 'surprise-card__eyebrow';
    eyebrow.textContent = 'Tonight, how about…';
    card.appendChild(eyebrow);

    const posterLink = document.createElement('a');
    posterLink.className = 'surprise-result__poster';
    posterLink.href = detailUrl;
    posterLink.setAttribute('aria-label', `${pick.title}, view details`);
    const img = document.createElement('img');
    img.src = getImageUrl(pick.posterPath, 'posterSmall');
    img.alt = '';
    attachImageFallback(img);
    posterLink.appendChild(img);

    const info = document.createElement('div');
    info.className = 'surprise-result__info';

    const title = document.createElement('h3');
    title.className = 'surprise-result__title';
    title.textContent = pick.title;

    // baris info singkat: tipe, tahun, rating
    const meta = document.createElement('div');
    meta.className = 'surprise-result__meta';
    const typeTag = document.createElement('span');
    typeTag.className = 'surprise-result__type';
    typeTag.textContent = pick.type === 'movie' ? 'Movie' : 'TV Show';
    meta.appendChild(typeTag);
    if (pick.year && pick.year !== '-') {
      const year = document.createElement('span');
      year.textContent = pick.year;
      meta.appendChild(year);
    }
    if (pick.rating) {
      const rating = document.createElement('span');
      rating.className = 'surprise-result__rating';
      rating.setAttribute('aria-label', `Rated ${formatRating(pick.rating)} out of 10`);
      rating.innerHTML =
        '<svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"></path></svg>';
      rating.appendChild(document.createTextNode(formatRating(pick.rating)));
      meta.appendChild(rating);
    }

    info.appendChild(title);
    info.appendChild(meta);

    // genre judul ini (maksimal 3), yang cocok sama pilihan user ditandai
    const genreLookup = new Map(genreData[pick.type].map((g) => [g.id, g.name]));
    const chosenIds = new Set(resolveSurpriseGenreIds(pick.type, prefs.genres, genreData[pick.type]));
    const pickGenres = pick.genreIds.filter((id) => genreLookup.has(id)).slice(0, 3);
    if (pickGenres.length > 0) {
      const tags = document.createElement('ul');
      tags.className = 'surprise-result__genres';
      tags.setAttribute('aria-label', 'Genres');
      pickGenres.forEach((id) => {
        const tag = document.createElement('li');
        tag.textContent = genreLookup.get(id);
        if (chosenIds.has(id)) tag.classList.add('is-match');
        tags.appendChild(tag);
      });
      info.appendChild(tags);
    }

    const overview = document.createElement('p');
    overview.className = 'surprise-result__overview';
    overview.textContent = pick.overview || 'No description available yet.';
    info.appendChild(overview);

    const resultRow = document.createElement('div');
    resultRow.className = 'surprise-result__row';
    resultRow.appendChild(posterLink);
    resultRow.appendChild(info);
    card.appendChild(resultRow);
    resultView.appendChild(card);

    const resultFooter = document.createElement('div');
    resultFooter.className = 'dialog__footer surprise-result__footer';

    const backBtn = document.createElement('button');
    backBtn.type = 'button';
    backBtn.className = 'btn btn--ghost';
    backBtn.textContent = 'Change filters';
    backBtn.addEventListener('click', showForm);

    const againBtn = document.createElement('button');
    againBtn.type = 'button';
    againBtn.className = 'btn btn--outline';
    againBtn.textContent = 'Try another';
    againBtn.addEventListener('click', async () => {
      againBtn.disabled = true;
      againBtn.textContent = 'Picking...';
      const next = await runPick();
      if (next) renderResult(next);
      else showForm(); // gagal atau habis, balik ke form supaya pesannya kelihatan
    });

    const openLink = document.createElement('a');
    openLink.className = 'btn btn--primary';
    openLink.href = detailUrl;
    openLink.textContent = 'View details';

    resultFooter.appendChild(backBtn);
    resultFooter.appendChild(againBtn);
    resultFooter.appendChild(openLink);
    resultView.appendChild(resultFooter);

    form.hidden = true;
    resultView.hidden = false;
    openLink.focus();
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    genrePicker.close({ focusTrigger: false });
    const pick = await runPick();
    if (pick) renderResult(pick);
  });
}

/* =========================================================
   WATCHLIST (localStorage)
   Struktur data yang disimpan (array of object):
   {
     id: number,
     type: 'movie' | 'tv',
     title: string,
     posterPath: string,
     rating: number,
     year: string
   }
   ========================================================= */

function getWatchlist() {
  try {
    const raw = typeof CinevraCloud !== 'undefined' ? CinevraCloud.read(WATCHLIST_STORAGE_KEY) : localStorage.getItem(WATCHLIST_STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch (error) {
    // kalau data di localStorage rusak/corrupt, mulai dari array kosong
    console.error('Gagal membaca watchlist dari localStorage:', error);
    return [];
  }
}

async function saveWatchlist(list) {
  if (typeof CinevraCloud !== 'undefined') await CinevraCloud.write(WATCHLIST_STORAGE_KEY, JSON.stringify(list));
  else localStorage.setItem(WATCHLIST_STORAGE_KEY, JSON.stringify(list));
  window.dispatchEvent(new CustomEvent('watchlist:change', { detail: list }));
}

function isInWatchlist(id, type) {
  return getWatchlist().some((item) => item.id === id && item.type === type);
}

async function addToWatchlist(item) {
  const list = getWatchlist();
  if (isInWatchlist(item.id, item.type)) return;
  list.unshift(item); // item baru ditaruh di paling depan
  await saveWatchlist(list);
}

async function removeFromWatchlist(id, type) {
  const list = getWatchlist().filter((item) => !(item.id === id && item.type === type));
  await saveWatchlist(list);
}

/**
 * Menambah jika belum ada, menghapus jika sudah ada.
 * @returns {boolean} true jika sekarang ADA di watchlist, false jika dihapus
 */
async function toggleWatchlist(item) {
  if (isInWatchlist(item.id, item.type)) {
    await removeFromWatchlist(item.id, item.type);
    showToast('Removed from Watchlist');
    return false;
  }
  await addToWatchlist(item);
  showToast('Added to Watchlist');
  return true;
}

/**
 * Status "sudah ditonton" untuk satu item watchlist. Disimpan sebagai
 * field tambahan (watched: boolean) di object item yang sama, jadi
 * gak butuh key localStorage terpisah.
 */
function isWatched(id, type) {
  const item = getWatchlist().find((i) => i.id === id && i.type === type);
  return Boolean(item && item.watched);
}

async function setWatchedStatus(id, type, watched) {
  const list = getWatchlist();
  const item = list.find((i) => i.id === id && i.type === type);
  if (!item) return;
  item.watched = watched;
  await saveWatchlist(list);
}

async function toggleWatchedStatus(id, type) {
  const nowWatched = !isWatched(id, type);
  await setWatchedStatus(id, type, nowWatched);
  return nowWatched;
}

/**
 * Menghapus sekelompok item watchlist sekaligus (dipakai tombol "Clear All"
 * di watchlist.html, biasanya buat item yang lagi kelihatan di tab/filter aktif).
 * Item yang dihapus, ditambah SELURUH isi watchlist sebelum dihapus,
 * dikembalikan supaya pemanggilnya bisa nawarin "Undo" lewat toast.
 * @param {Array} itemsToRemove - array item watchlist yang mau dihapus
 * @returns {Array} snapshot seluruh watchlist SEBELUM item-item itu dihapus
 */
async function clearWatchlistItems(itemsToRemove) {
  const snapshot = getWatchlist();
  const removeKeys = new Set(itemsToRemove.map((i) => `${i.type}:${i.id}`));
  const remaining = snapshot.filter((item) => !removeKeys.has(`${item.type}:${item.id}`));
  await saveWatchlist(remaining);
  return snapshot;
}

/**
 * Mengembalikan watchlist persis seperti snapshot yang diberikan.
 * Dipakai buat tombol "Undo" setelah clearWatchlistItems().
 */
async function restoreWatchlist(snapshot) {
  if (typeof CinevraCloud !== 'undefined' && CinevraCloud.state().user) {
    snapshot = [...new Map([...snapshot, ...getWatchlist()].map(item => [`${item.type}:${item.id}`, item])).values()];
  }
  await saveWatchlist(snapshot);
}

/**
 * Mainin animasi "pop" (.is-pop) di tombol wishlist tiap kali di-toggle.
 * Class-nya dilepas dulu + dipaksa reflow, supaya animasi tetap jalan
 * meskipun tombol yang sama diklik berkali-kali secara beruntun.
 */
function playWatchBtnPop(btn) {
  btn.classList.remove('is-pop');
  void btn.offsetWidth; // force reflow biar animasi bisa di-restart
  btn.classList.add('is-pop');
  btn.addEventListener('animationend', () => btn.classList.remove('is-pop'), { once: true });
}

/* =========================================================
   RECENTLY VIEWED (localStorage)
   Struktur data sama persis kayak watchlist: array of object
   { id, type, title, posterPath, rating, year }, tapi ini
   dicatat otomatis tiap kali user buka halaman detail
   (bukan hasil aksi manual seperti watchlist).
   ========================================================= */

function getRecentlyViewed() {
  const raw = localStorage.getItem(RECENTLY_VIEWED_KEY);
  try {
    return raw ? JSON.parse(raw) : [];
  } catch (error) {
    console.error('Gagal membaca recently viewed dari localStorage:', error);
    return [];
  }
}

/**
 * Mencatat satu item sebagai "baru saja dilihat".
 * Kalau item yang sama sudah pernah dicatat, dipindah ke paling depan
 * (bukan digandakan), lalu daftar dibatasi maksimal RECENTLY_VIEWED_MAX item.
 */
function addRecentlyViewed(item) {
  let list = getRecentlyViewed();
  list = list.filter((i) => !(i.id === item.id && i.type === item.type));
  list.unshift(item);
  list = list.slice(0, RECENTLY_VIEWED_MAX);
  localStorage.setItem(RECENTLY_VIEWED_KEY, JSON.stringify(list));
}

/**
 * Mengosongkan daftar "Recently Viewed" (dipakai tombol "Clear" di
 * section itu). Gak ada undo di sini karena datanya cuma catatan
 * otomatis, bukan sesuatu yang sengaja disusun user seperti watchlist.
 */
function clearRecentlyViewed() {
  localStorage.removeItem(RECENTLY_VIEWED_KEY);
}

/* =========================================================
   DAFTAR BUATAN PENGGUNA (localStorage)
   Selain watchlist utama, user bisa bikin daftar sendiri
   seperti "Nonton Weekend" atau "Horor Favorit". Disimpan di key
   terpisah (LISTS_STORAGE_KEY), watchlist utama tidak diubah.
   Struktur data (array of object):
   {
     id: string,
     name: string,
     items: [{ id, type, title, posterPath, rating, year }]
   }
   ========================================================= */

function getCustomLists() {
  try {
    const parsed = JSON.parse(typeof CinevraCloud !== 'undefined' ? CinevraCloud.read(LISTS_STORAGE_KEY) : localStorage.getItem(LISTS_STORAGE_KEY));
    if (!Array.isArray(parsed)) return [];
    // buang entri yang bentuknya rusak supaya halaman gak error
    return parsed.filter(
      (list) => list && typeof list.id === 'string' && typeof list.name === 'string' && Array.isArray(list.items)
    );
  } catch (error) {
    console.error('Gagal membaca daftar dari localStorage:', error);
    return [];
  }
}

async function saveCustomLists(lists) {
  if (typeof CinevraCloud !== 'undefined') await CinevraCloud.write(LISTS_STORAGE_KEY, JSON.stringify(lists));
  else localStorage.setItem(LISTS_STORAGE_KEY, JSON.stringify(lists));
  window.dispatchEvent(new CustomEvent('lists:change', { detail: lists }));
}

function getCustomList(listId) {
  return getCustomLists().find((list) => list.id === listId) || null;
}

/**
 * Cek nama daftar. Return teks error, atau null kalau namanya oke.
 * @param {string} name
 * @param {string} [ignoreId] - id daftar yang lagi di-rename (boleh sama dengan namanya sendiri)
 */
function validateListName(name, ignoreId) {
  const trimmed = name.trim();
  if (!trimmed) return 'Give your list a name.';
  if (trimmed.length > LIST_NAME_MAX_LENGTH) return `Keep the name under ${LIST_NAME_MAX_LENGTH} characters.`;

  const lowered = trimmed.toLowerCase();
  const taken =
    lowered === 'watchlist' ||
    getCustomLists().some((list) => list.id !== ignoreId && list.name.toLowerCase() === lowered);
  if (taken) return 'You already have a list with that name.';

  if (!ignoreId && getCustomLists().length >= LISTS_MAX) return `You can have up to ${LISTS_MAX} lists.`;
  return null;
}

/**
 * Membuat daftar baru.
 * @returns {{list: Object}|{error: string}}
 */
async function createCustomList(name, items = []) {
  const error = validateListName(name);
  if (error) return { error };

  const list = {
    id: `l${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    name: name.trim(),
    items,
  };
  await saveCustomLists([...getCustomLists(), list]);
  return { list };
}

async function renameCustomList(listId, name) {
  const error = validateListName(name, listId);
  if (error) return { error };

  const lists = getCustomLists();
  const list = lists.find((l) => l.id === listId);
  if (!list) return { error: 'That list no longer exists.' };
  list.name = name.trim();
  await saveCustomLists(lists);
  return { list };
}

/**
 * Menghapus daftar. Snapshot seluruh daftar sebelum dihapus dikembalikan
 * supaya pemanggilnya bisa nawarin "Undo" lewat toast.
 */
async function deleteCustomList(listId) {
  const snapshot = getCustomLists();
  await saveCustomLists(snapshot.filter((list) => list.id !== listId));
  return snapshot;
}

async function restoreCustomLists(snapshot) {
  if (typeof CinevraCloud !== 'undefined' && CinevraCloud.state().user) {
    const merged = new Map(snapshot.map(list => [list.id, list]));
    getCustomLists().forEach(list => {
      const old = merged.get(list.id);
      merged.set(list.id, { ...list, items: [...new Map([...(old?.items || []), ...list.items].map(item => [`${item.type}:${item.id}`, item])).values()] });
    });
    snapshot = [...merged.values()];
  }
  await saveCustomLists(snapshot);
}

function isInCustomList(listId, id, type) {
  const list = getCustomList(listId);
  return Boolean(list && list.items.some((item) => item.id === id && item.type === type));
}

async function addToCustomList(listId, item) {
  const lists = getCustomLists();
  const list = lists.find((l) => l.id === listId);
  if (!list || list.items.some((i) => i.id === item.id && i.type === item.type)) return;
  list.items.unshift(item); // item baru di paling depan, sama kayak watchlist
  await saveCustomLists(lists);
}

async function removeFromCustomList(listId, id, type) {
  const lists = getCustomLists();
  const list = lists.find((l) => l.id === listId);
  if (!list) return;
  list.items = list.items.filter((i) => !(i.id === id && i.type === type));
  await saveCustomLists(lists);
}

/**
 * Menghapus sekelompok item dari satu daftar sekaligus (tombol "Clear All").
 * @returns {Array} snapshot seluruh daftar sebelum dihapus, buat "Undo"
 */
async function clearCustomListItems(listId, itemsToRemove) {
  const snapshot = getCustomLists();
  const removeKeys = new Set(itemsToRemove.map((i) => `${i.type}:${i.id}`));
  const lists = getCustomLists();
  const list = lists.find((l) => l.id === listId);
  if (list) {
    list.items = list.items.filter((i) => !removeKeys.has(`${i.type}:${i.id}`));
    await saveCustomLists(lists);
  }
  return snapshot;
}

/**
 * Dialog kecil buat isi nama daftar (dipakai buat bikin dan rename).
 * @param {Object} options
 *   title        - judul dialog
 *   initial      - isi awal kolom nama
 *   confirmLabel - teks tombol utama
 *   onSubmit     - dipanggil dengan nama, return teks error kalau gagal
 *                  atau kosong kalau berhasil (dialog ditutup)
 */
function openNameDialog({ title, initial = '', confirmLabel = 'Save', onSubmit }) {
  const dialog = createDialog('dialog--small');

  const form = document.createElement('form');
  form.className = 'dialog__body';
  form.noValidate = true;
  form.appendChild(buildDialogHeader(title));

  const field = document.createElement('label');
  field.className = 'dialog__field';
  const label = document.createElement('span');
  label.className = 'dialog__label';
  label.textContent = 'List name';
  const input = document.createElement('input');
  input.type = 'text';
  input.className = 'dialog__input';
  input.maxLength = LIST_NAME_MAX_LENGTH;
  input.placeholder = 'Weekend Watch, Favorite Horror...';
  input.value = initial;
  field.appendChild(label);
  field.appendChild(input);
  form.appendChild(field);

  const errorEl = document.createElement('p');
  errorEl.className = 'dialog__error';
  errorEl.setAttribute('role', 'alert');
  errorEl.hidden = true;
  form.appendChild(errorEl);

  const footer = document.createElement('div');
  footer.className = 'dialog__footer';
  const cancelBtn = document.createElement('button');
  cancelBtn.type = 'button';
  cancelBtn.className = 'btn btn--ghost';
  cancelBtn.textContent = 'Cancel';
  cancelBtn.addEventListener('click', () => dialog.close());
  const confirmBtn = document.createElement('button');
  confirmBtn.type = 'submit';
  confirmBtn.className = 'btn btn--primary';
  confirmBtn.textContent = confirmLabel;
  footer.appendChild(cancelBtn);
  footer.appendChild(confirmBtn);
  form.appendChild(footer);

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    confirmBtn.disabled = true;
    let error;
    try { error = await onSubmit(input.value); }
    catch (failure) { error = failure.message || 'Could not save. Please retry.'; }
    finally { confirmBtn.disabled = false; }
    if (error) {
      errorEl.textContent = error;
      errorEl.hidden = false;
      input.focus();
      return;
    }
    dialog.close();
  });

  dialog.appendChild(form);
  dialog.showModal();
  input.focus();
  input.select();
}

/**
 * Dialog "Save to list" buat satu judul. Isinya watchlist utama dan semua
 * daftar buatan user dalam bentuk checkbox, plus kolom buat bikin daftar baru.
 * Perubahan langsung tersimpan begitu checkbox diklik.
 * @param {Object} item - { id, type, title, posterPath, rating, year }
 * @param {Function} [onClose] - dipanggil saat dialog ditutup, buat update tombol di halaman
 */
function openListPicker(item, onClose) {
  const dialog = createDialog('dialog--small');
  const body = document.createElement('div');
  body.className = 'dialog__body';
  dialog.appendChild(body);

  function render() {
    body.innerHTML = '';
    body.appendChild(buildDialogHeader('Save to list', item.title));

    const options = document.createElement('div');
    options.className = 'list-picker';

    const rows = [
      {
        name: 'Watchlist',
        count: getWatchlist().length,
        checked: isInWatchlist(item.id, item.type),
        toggle: async (on) => (on ? await addToWatchlist(item) : await removeFromWatchlist(item.id, item.type)),
      },
      ...getCustomLists().map((list) => ({
        name: list.name,
        count: list.items.length,
        checked: list.items.some((i) => i.id === item.id && i.type === item.type),
        toggle: async (on) => (on ? await addToCustomList(list.id, item) : await removeFromCustomList(list.id, item.id, item.type)),
      })),
    ];

    rows.forEach((row) => {
      const label = document.createElement('label');
      label.className = 'check list-picker__row';

      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.checked = row.checked;
      checkbox.addEventListener('change', async () => {
        const rowIndex = rows.indexOf(row);
        checkbox.disabled = true;
        try { await row.toggle(checkbox.checked); }
        catch (error) { checkbox.checked = !checkbox.checked; showToast(error.message); }
        finally { checkbox.disabled = false; }
        render();
        // fokus dikembalikan ke checkbox yang sama setelah render ulang
        const same = body.querySelectorAll('.list-picker input')[rowIndex];
        if (same) same.focus();
      });

      const name = document.createElement('span');
      name.className = 'list-picker__name';
      name.textContent = row.name;

      const count = document.createElement('span');
      count.className = 'list-picker__count';
      count.textContent = row.count;

      label.appendChild(checkbox);
      label.appendChild(name);
      label.appendChild(count);
      options.appendChild(label);
    });
    body.appendChild(options);

    const createForm = document.createElement('form');
    createForm.className = 'list-picker__create';
    createForm.noValidate = true;

    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'dialog__input';
    input.maxLength = LIST_NAME_MAX_LENGTH;
    input.placeholder = 'New list name';
    input.setAttribute('aria-label', 'New list name');

    const createBtn = document.createElement('button');
    createBtn.type = 'submit';
    createBtn.className = 'btn btn--outline';
    createBtn.textContent = 'Create';

    createForm.appendChild(input);
    createForm.appendChild(createBtn);
    body.appendChild(createForm);

    const errorEl = document.createElement('p');
    errorEl.className = 'dialog__error';
    errorEl.setAttribute('role', 'alert');
    errorEl.hidden = true;
    body.appendChild(errorEl);

    createForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      const result = await createCustomList(input.value, [item]);
      if (result.error) {
        errorEl.textContent = result.error;
        errorEl.hidden = false;
        input.focus();
        return;
      }
      render();
    });

    const footer = document.createElement('div');
    footer.className = 'dialog__footer';
    const doneBtn = document.createElement('button');
    doneBtn.type = 'button';
    doneBtn.className = 'btn btn--primary';
    doneBtn.textContent = 'Done';
    doneBtn.addEventListener('click', () => dialog.close());
    footer.appendChild(doneBtn);
    body.appendChild(footer);
  }

  render();
  dialog.addEventListener('close', () => {
    if (typeof onClose === 'function') onClose();
  });
  dialog.showModal();
}

/**
 * Mendapatkan metadata list untuk preview dan display.
 * @param {string} listId
 * @returns {Object|null} - { itemCount, lastUpdated, isEmpty, previewPosters }
 */
function getListMetadata(listId) {
  const list = getCustomList(listId);
  if (!list) return null;

  const itemCount = list.items.length;
  const isEmpty = itemCount === 0;
  
  // ambil maksimal 4 poster untuk preview thumbnail
  const previewPosters = list.items.slice(0, 4).map(item => item.posterPath).filter(Boolean);
  
  // timestamp terakhir ditambahkan item (atau created time jika list kosong)
  const lastUpdated = list.items.length > 0 
    ? list.items[0].addedAt || Date.now() 
    : list.createdAt || Date.now();
  
  return { itemCount, lastUpdated, isEmpty, previewPosters };
}

/**
 * Import list dari shared URL (membuat copy list baru di custom lists).
 * @param {Object} listData - { name, items: [{ id, type, title, posterPath, rating, year }] }
 * @returns {{list: Object}|{error: string}}
 */
async function importSharedList(listData) {
  if (!listData || !listData.name || !Array.isArray(listData.items)) {
    return { error: 'Invalid list data.' };
  }

  let name = listData.name.trim();
  
  // validasi nama, tambahkan suffix jika duplicate
  let attempt = 0;
  let candidateName = name;
  while (validateListName(candidateName) === 'You already have a list with that name.') {
    attempt += 1;
    candidateName = `${name} (${attempt + 1})`;
    if (attempt > 50) return { error: 'Could not find an available name for this list.' };
  }
  
  // cek limit
  const error = validateListName(candidateName);
  if (error && error.includes('up to')) {
    return { error };
  }
  
  return await createCustomList(candidateName, [...listData.items]);
}

/**
 * Mendapatkan statistik global tentang custom lists.
 * @returns {Object} - { totalLists, totalItems, maxItemsInList, listsRemaining }
 */
function getListStats() {
  const lists = getCustomLists();
  const totalLists = lists.length;
  const totalItems = lists.reduce((sum, list) => sum + list.items.length, 0);
  const maxItemsInList = lists.length > 0 
    ? Math.max(...lists.map(list => list.items.length))
    : 0;
  const listsRemaining = Math.max(0, LISTS_MAX - totalLists);
  
  return { totalLists, totalItems, maxItemsInList, listsRemaining };
}

/* =========================================================
   META TAGS (SEO / Open Graph)
   index.html, movies.html, dst sudah punya tag description & og
   statis di <head>. Fungsi ini dipakai detail.js & person.js buat
   nimpa isinya sesuai judul yang lagi dibuka, karena kontennya baru
   ketahuan setelah data TMDB selesai di-fetch.
   ========================================================= */

/**
 * @param {Object} options - { description, title, image }
 *   Semua opsional, cuma tag yang datanya dikasih yang ditimpa.
 */
function updateMetaTags({ description, title, image } = {}) {
  if (description) {
    const trimmed = description.length > 160 ? `${description.slice(0, 157).trim()}...` : description;
    setMetaContent('meta[name="description"]', trimmed);
    setMetaContent('meta[property="og:description"]', trimmed);
  }
  if (title) {
    setMetaContent('meta[property="og:title"]', title);
  }
  if (image) {
    setMetaContent('meta[property="og:image"]', image);
  }
}

function setMetaContent(selector, content) {
  const tag = document.querySelector(selector);
  if (tag) tag.setAttribute('content', content);
}

/* =========================================================
   TOAST
   ========================================================= */

let toastTimeout = null;

/**
 * Menampilkan toast notifikasi kecil di bawah layar.
 * @param {string} message
 * @param {Object} [options]
 *   actionLabel - teks tombol aksi opsional (misal "Undo")
 *   onAction    - dipanggil kalau tombol aksi diklik
 *   duration    - berapa lama toast tampil sebelum hilang sendiri (ms)
 */
function showToast(message, options = {}) {
  let toast = document.querySelector('.toast');

  // buat elemen toast sekali saja, lalu dipakai ulang
  if (!toast) {
    toast = document.createElement('div');
    toast.className = 'toast';
    toast.setAttribute('role', 'status');
    toast.setAttribute('aria-live', 'polite');
    document.body.appendChild(toast);
  }

  toast.innerHTML = ''; // kosongkan dulu, siapa tahu toast sebelumnya masih ada tombol aksi

  const text = document.createElement('span');
  text.className = 'toast__text';
  text.textContent = message;
  toast.appendChild(text);

  if (options.actionLabel && typeof options.onAction === 'function') {
    const actionBtn = document.createElement('button');
    actionBtn.type = 'button';
    actionBtn.className = 'toast__action';
    actionBtn.textContent = options.actionLabel;
    actionBtn.addEventListener('click', async () => {
      clearTimeout(toastTimeout);
      toast.classList.remove('is-visible');
      await options.onAction();
    });
    toast.appendChild(actionBtn);
  }

  toast.classList.add('is-visible');

  clearTimeout(toastTimeout);
  toastTimeout = setTimeout(() => {
    toast.classList.remove('is-visible');
  }, options.duration || 2200);
}

/* =========================================================
   FORMAT HELPERS
   ========================================================= */

function formatYear(dateString) {
  if (!dateString) return '-';
  return dateString.slice(0, 4);
}

function formatRating(voteAverage) {
  if (!voteAverage) return 'N/A';
  return voteAverage.toFixed(1);
}

function formatRuntime(minutes) {
  if (!minutes) return '-';
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

/**
 * Format angka dolar (budget, revenue) jadi ringkas, misal 165000000 jadi
 * "$165M". TMDB ngirim 0 kalau datanya memang belum ada, jadi 0 dianggap
 * kosong dan return string kosong, biar pemanggilnya tinggal cek falsy.
 */
function formatMoney(amount) {
  if (!amount) return '';
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    notation: 'compact',
    minimumFractionDigits: 0,
    maximumFractionDigits: 1,
  }).format(amount);
}

/**
 * Format tanggal rilis TMDB ("2026-10-03") jadi "3 Okt 2026". Tanggalnya
 * dipecah manual, bukan lewat new Date(string), supaya gak geser sehari
 * gara-gara beda zona waktu.
 */
function formatReleaseDate(dateString) {
  if (!dateString) return '';
  const [year, month, day] = dateString.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' });
}

function formatGenres(genres = []) {
  return genres.map((g) => g.name).join(', ');
}

/**
 * Format tanggal review TMDB ("2024-03-11T08:12:00.000Z") jadi
 * bentuk yang gampang dibaca ("11 Mar 2024"). Return string kosong
 * kalau tanggalnya tidak valid, biar pemanggilnya tinggal cek falsy.
 */
function formatReviewDate(dateString) {
  if (!dateString) return '';
  const date = new Date(dateString);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' });
}

/**
 * Menunda eksekusi fungsi sampai user berhenti mengetik sebentar.
 * Dipakai untuk search-as-you-type supaya tidak fetch di setiap huruf.
 */
function debounce(fn, delay = 400) {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), delay);
  };
}

/* =========================================================
   MOVIE CARD (komponen reusable)
   Dipakai di home.js, movies.js, tv-shows.js, watchlist.js, detail.js
   supaya tidak menulis ulang HTML card di setiap file.
   ========================================================= */

/* =========================================================
   FALLBACK GAMBAR RUSAK
   Kalau URL poster/backdrop dari TMDB gagal dimuat (link mati,
   koneksi putus, dll), tampilan bakal ganti ke ikon placeholder
   ini daripada nunjukkin ikon broken-image bawaan browser.
   ========================================================= */

const IMAGE_FALLBACK_SRC = buildImageFallbackSrc();

function buildImageFallbackSrc() {
  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 450">
      <rect width="300" height="450" fill="#18181d"/>
      <g fill="none" stroke="#3a3a42" stroke-width="8" stroke-linecap="round" stroke-linejoin="round">
        <rect x="70" y="150" width="160" height="120" rx="10"/>
        <circle cx="150" cy="210" r="20"/>
        <path d="M70 240 L118 195 L158 225 L198 185 L230 212"/>
      </g>
    </svg>`;
  return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
}

/**
 * Pasang fallback ke sebuah elemen <img>: kalau gambar aslinya gagal
 * dimuat, otomatis diganti ke placeholder lokal (bukan fetch ke server
 * lagi), jadi gak ada broken-image icon yang keliatan ke user.
 * @param {HTMLImageElement} img
 */
/**
 * Poster kartu pakai dua ukuran, browser yang milih sesuai lebar kartu
 * dan kerapatan layar. Layar biasa cukup 185px, layar HP dan retina
 * tetap dapet 342px biar gak buram. Dipasang sebelum src biar browser
 * gak sempat download ukuran yang salah.
 */
function applyPosterSrcset(img, posterPath) {
  img.sizes = '(max-width: 640px) 32vw, 180px';
  img.srcset = `${getImageUrl(posterPath, 'posterTiny')} 185w, ${getImageUrl(posterPath, 'posterSmall')} 342w`;
}

/**
 * Poster di .card-row yang di luar layar ditahan dulu. loading="lazy" doang
 * gak cukup, browser tetap ikut download poster di samping kanan yang belum
 * digeser. Kartunya tetap lengkap di DOM (judul, link, fokus keyboard aman),
 * cuma gambarnya yang nyusul begitu row digeser atau kena fokus.
 * Panggil setelah semua kartu row selesai di-append.
 */
const deferredRowListeners = new WeakMap();

function deferRowPosters(row) {
  deferredRowListeners.get(row)?.abort();
  const cards = [...row.querySelectorAll('.movie-card')];
  const gap = parseFloat(getComputedStyle(row).columnGap) || 0;
  const step = cards[0] ? cards[0].offsetWidth + gap : 0;
  // row yang lagi disembunyiin lebarnya nol, serahin ke lazy loading biasa
  if (!step) return;

  const keep = Math.ceil(row.clientWidth / step) + 1;
  const later = cards.slice(keep).map((card) => card.querySelector('img')).filter(Boolean);
  if (later.length === 0) return;

  later.forEach((img) => {
    img.dataset.deferSrc = img.getAttribute('src') || '';
    img.dataset.deferSrcset = img.getAttribute('srcset') || '';
    img.removeAttribute('srcset');
    img.removeAttribute('src');
  });

  const controller = new AbortController();
  deferredRowListeners.set(row, controller);
  const restore = () => {
    controller.abort();
    later.forEach((img) => {
      if (img.dataset.deferSrcset) img.srcset = img.dataset.deferSrcset;
      if (img.dataset.deferSrc) img.src = img.dataset.deferSrc;
      delete img.dataset.deferSrc;
      delete img.dataset.deferSrcset;
    });
  };
  row.addEventListener('scroll', restore, { passive: true, signal: controller.signal });
  row.addEventListener('focusin', restore, { signal: controller.signal });
}

function attachImageFallback(img) {
  img.addEventListener(
    'error',
    () => {
      img.onerror = null; // cegah infinite loop kalau placeholder-nya sendiri somehow gagal
      // srcset dibuang dulu, kalau enggak browser tetap pakai srcset dan src baru diabaikan
      img.removeAttribute('srcset');
      img.removeAttribute('sizes');
      img.src = IMAGE_FALLBACK_SRC;
      img.classList.add('img-fallback');
    },
    { once: true }
  );
}

/**
 * Membuat satu elemen kartu film/TV show.
 * Semua teks yang berasal dari luar (judul, dsb) di-set lewat
 * textContent / properti elemen (bukan innerHTML), supaya aman
 * dari XSS kalau ada karakter HTML nyelip di data TMDB/localStorage.
 * @param {Object} item - { id, type, title, posterPath, rating, year }
 *   Opsional metaText buat ganti teks di bawah judul (misal tanggal rilis
 *   lengkap di row Upcoming). Cuma buat tampilan, gak ikut disimpan ke watchlist.
 * @returns {HTMLElement}
 */
function createMovieCard(item) {
  const card = document.createElement('article');
  card.className = 'movie-card';

  const posterWrap = document.createElement('div');
  posterWrap.className = 'movie-card__poster-wrap';

  const detailUrl = `detail.html?id=${item.id}&type=${item.type}`;

  // poster dibungkus <a> asli (bukan div + click listener) supaya card bisa
  // difokus keyboard, kebaca screen reader sebagai link, dan bisa dibuka di
  // tab baru lewat ctrl/cmd-klik atau klik tengah
  const posterLink = document.createElement('a');
  posterLink.className = 'movie-card__poster-link';
  posterLink.href = detailUrl;
  posterLink.setAttribute('aria-label', item.title);

  const poster = item.posterPath ? getImageUrl(item.posterPath, 'posterSmall') : null;

  if (poster) {
    const img = document.createElement('img');
    applyPosterSrcset(img, item.posterPath);
    img.src = poster;
    img.alt = ''; // dekoratif, nama link-nya udah kebaca dari aria-label di posterLink
    img.loading = 'lazy';
    img.decoding = 'async';
    attachImageFallback(img);
    posterLink.appendChild(img);
  } else {
    const noPoster = document.createElement('div');
    noPoster.className = 'movie-card__no-poster';
    noPoster.textContent = item.title;
    posterLink.appendChild(noPoster);
  }

  posterWrap.appendChild(posterLink);

  const ratingBadge = document.createElement('span');
  ratingBadge.className = 'movie-card__rating';
  // SVG di sini konten statis (bukan dari luar), aman dipasang lewat innerHTML
  ratingBadge.innerHTML =
    '<svg viewBox="0 0 24 24"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/></svg>';
  ratingBadge.appendChild(document.createTextNode(formatRating(item.rating)));
  posterWrap.appendChild(ratingBadge);

  const watchBtn = document.createElement('button');
  watchBtn.type = 'button';
  const alreadySaved = isInWatchlist(item.id, item.type);
  watchBtn.className = `movie-card__watch-btn${alreadySaved ? ' is-active' : ''}`;
  watchBtn.setAttribute('aria-label', 'Add to Watchlist');
  watchBtn.setAttribute('aria-pressed', String(alreadySaved));
  watchBtn.disabled = typeof CinevraCloud !== 'undefined' && CinevraCloud.state().phase !== 'ready';
  watchBtn.innerHTML =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 5c0-1.1.9-2 2-2h10a2 2 0 0 1 2 2v16l-7-4-7 4V5z"/></svg>';
  posterWrap.appendChild(watchBtn);

  // judul juga dibungkus <a> sendiri (bukan cuma poster), pola umum di
  // card film/TV, biar tetap bisa diklik/di-tap walau posternya gagal load
  const titleLink = document.createElement('a');
  titleLink.className = 'movie-card__title-link';
  titleLink.href = detailUrl;

  const title = document.createElement('h3');
  title.className = 'movie-card__title';
  title.textContent = item.title;
  titleLink.appendChild(title);

  const meta = document.createElement('p');
  meta.className = 'movie-card__meta';
  meta.textContent = item.metaText || item.year || '-';

  card.appendChild(posterWrap);
  card.appendChild(titleLink);
  card.appendChild(meta);

  // tombol watchlist di dalam card (sibling dari posterLink, bukan nested
  // di dalamnya, jadi klik di sini gak ikut mentrigger navigasi <a>)
  watchBtn.addEventListener('click', async (event) => {
    event.stopPropagation();
    const { metaText, ...savedItem } = item;
    const nowActive = await toggleWatchlist(savedItem);
    watchBtn.classList.toggle('is-active', nowActive);
    watchBtn.setAttribute('aria-pressed', String(nowActive));
    playWatchBtnPop(watchBtn);
  });

  return card;
}

/**
 * Membuat kartu orang (aktor/kru) dengan tampilan sejajar kartu film,
 * dipakai di hasil pencarian. Nama diset lewat textContent, bukan innerHTML.
 * @param {Object} person - { id, name, profilePath, department }
 * @returns {HTMLElement}
 */
function createPersonCard(person) {
  const card = document.createElement('article');
  card.className = 'movie-card';

  const posterWrap = document.createElement('div');
  posterWrap.className = 'movie-card__poster-wrap';

  const personUrl = `person.html?id=${person.id}`;

  const posterLink = document.createElement('a');
  posterLink.className = 'movie-card__poster-link';
  posterLink.href = personUrl;
  posterLink.setAttribute('aria-label', person.name);

  const photo = person.profilePath ? getImageUrl(person.profilePath, 'profileCard') : null;
  if (photo) {
    const img = document.createElement('img');
    img.src = photo;
    img.alt = '';
    img.loading = 'lazy';
    attachImageFallback(img);
    posterLink.appendChild(img);
  } else {
    const noPhoto = document.createElement('div');
    noPhoto.className = 'movie-card__no-poster';
    noPhoto.textContent = person.name;
    posterLink.appendChild(noPhoto);
  }
  posterWrap.appendChild(posterLink);

  const titleLink = document.createElement('a');
  titleLink.className = 'movie-card__title-link';
  titleLink.href = personUrl;

  const title = document.createElement('h3');
  title.className = 'movie-card__title';
  title.textContent = person.name;
  titleLink.appendChild(title);

  const meta = document.createElement('p');
  meta.className = 'movie-card__meta';
  meta.textContent = person.department || 'Person';

  card.appendChild(posterWrap);
  card.appendChild(titleLink);
  card.appendChild(meta);
  return card;
}

/**
 * Menampilkan beberapa kartu skeleton (placeholder) sementara data dimuat.
 * @param {HTMLElement} container
 * @param {number} count
 */
function renderCardSkeletons(container, count = 6) {
  container.innerHTML = '';
  for (let i = 0; i < count; i += 1) {
    const skeleton = document.createElement('div');
    skeleton.className = 'movie-card skeleton-card';
    skeleton.innerHTML = `
      <div class="movie-card__poster-wrap skeleton"></div>
      <div class="skeleton-text skeleton"></div>
      <div class="skeleton-text skeleton-text--sm skeleton"></div>
    `;
    container.appendChild(skeleton);
  }
}

/**
 * Mengisi <select id="yearFilter"> dengan pilihan tahun,
 * dari tahun sekarang (+1 buat film yang akan rilis) mundur ke 1950.
 * Dipakai bareng di movies.js & tv-shows.js.
 */
function populateYearFilter(selectElement) {
  const currentYear = new Date().getFullYear();
  for (let y = currentYear + 1; y >= 1950; y -= 1) {
    const option = document.createElement('option');
    option.value = y;
    option.textContent = y;
    selectElement.appendChild(option);
  }
}

/**
 * Membuat komponen dropdown multi-select (dipakai buat filter Genre
 * di movies.js & tv-shows.js, karena user bisa pilih lebih dari satu genre).
 * @param {Object} options
 *   fetchGenres  - fungsi async yang return { genres: [{id, name}] }
 *   initialIds   - array genre id yang sudah aktif dari awal (misal dari URL)
 *   onChange     - dipanggil dengan array genre id terbaru tiap kali berubah
 */
function initGenreMultiSelect({ fetchGenres, initialIds = [], onChange }) {
  const toggle = document.getElementById('genreToggle');
  const toggleLabel = document.getElementById('genreToggleLabel');
  const panel = document.getElementById('genrePanel');
  if (!toggle || !panel) return;

  let selected = initialIds.map(String);
  let genreList = [];

  function updateLabel() {
    if (selected.length === 0) {
      toggleLabel.textContent = 'All Genres';
    } else if (selected.length === 1) {
      const genre = genreList.find((g) => String(g.id) === selected[0]);
      toggleLabel.textContent = genre ? genre.name : '1 Genre';
    } else {
      toggleLabel.textContent = `${selected.length} Genres`;
    }
  }

  fetchGenres()
    .then((data) => {
      genreList = data.genres || [];

      // nama genre dari TMDB -> bikin elemen lalu isi lewat textContent
      panel.innerHTML = '';
      genreList.forEach((g) => {
        const label = document.createElement('label');
        label.className = 'multi-select__option';

        const checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        checkbox.value = g.id;
        checkbox.checked = selected.includes(String(g.id));

        label.appendChild(checkbox);
        label.appendChild(document.createTextNode(g.name));
        panel.appendChild(label);
      });

      const clearBtn = document.createElement('button');
      clearBtn.type = 'button';
      clearBtn.className = 'multi-select__clear';
      clearBtn.id = 'genreClearBtn';
      clearBtn.textContent = 'Clear all';
      panel.appendChild(clearBtn);

      updateLabel();

      panel.querySelectorAll('input[type="checkbox"]').forEach((checkbox) => {
        checkbox.addEventListener('change', () => {
          selected = checkbox.checked
            ? [...selected, checkbox.value]
            : selected.filter((id) => id !== checkbox.value);
          updateLabel();
          onChange([...selected]);
        });
      });

      document.getElementById('genreClearBtn').addEventListener('click', () => {
        selected = [];
        panel.querySelectorAll('input[type="checkbox"]').forEach((cb) => {
          cb.checked = false;
        });
        updateLabel();
        onChange([...selected]);
      });
    })
    .catch((error) => {
      console.error('Gagal memuat daftar genre:', error);
      panel.innerHTML = `<p class="navbar__search-empty">Failed to load genres.</p>`;
    });

  toggle.addEventListener('click', (event) => {
    event.stopPropagation();
    const isOpen = panel.classList.toggle('is-open');
    toggle.classList.toggle('is-open', isOpen);
    toggle.setAttribute('aria-expanded', String(isOpen));
  });

  document.addEventListener('click', (event) => {
    if (!toggle.contains(event.target) && !panel.contains(event.target)) {
      panel.classList.remove('is-open');
      toggle.classList.remove('is-open');
      toggle.setAttribute('aria-expanded', 'false');
    }
  });

  // Escape nutup dropdown-nya, balikin fokus ke tombol toggle
  panel.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    panel.classList.remove('is-open');
    toggle.classList.remove('is-open');
    toggle.setAttribute('aria-expanded', 'false');
    toggle.focus();
  });
}

/* =========================================================
   SCROLL REVEAL
   Dipakai untuk elemen yang mau fade-up pas discroll ke viewport.
   IntersectionObserver dibuat sekali (revealObserver), lalu dipakai
   ulang tiap kali ada elemen baru yang perlu di-observe.
   ========================================================= */

let revealObserver = null;

function getRevealObserver() {
  if (revealObserver) return revealObserver;

  revealObserver = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          revealObserver.unobserve(entry.target); // cukup sekali animasi per elemen
        }
      });
    },
    { threshold: 0.12, rootMargin: '0px 0px -40px 0px' }
  );

  return revealObserver;
}

/**
 * Mendaftarkan satu elemen supaya di-fade-up otomatis pas masuk viewport.
 * @param {HTMLElement} el
 * @param {number} index - urutan elemen (buat delay cascade), opsional
 */
function observeReveal(el, index = 0) {
  if (!el) return;
  el.classList.add('reveal');
  el.style.setProperty('--reveal-index', index);
  getRevealObserver().observe(el);
}

/**
 * Mendaftarkan semua elemen yang sudah punya class "reveal" di HTML
 * (dipanggil sekali di awal, buat elemen statis kayak section di home).
 */
function initScrollReveal() {
  document.querySelectorAll('.reveal').forEach((el) => getRevealObserver().observe(el));
}

/* =========================================================
   SCROLL TO TOP BUTTON
   ========================================================= */

function initScrollTopButton() {
  const btn = document.createElement('button');
  btn.className = 'scroll-top-btn';
  btn.type = 'button';
  btn.setAttribute('aria-label', 'Back to top');
  btn.innerHTML = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="19" x2="12" y2="5"></line><polyline points="5 12 12 5 19 12"></polyline></svg>`;
  document.body.appendChild(btn);

  btn.addEventListener('click', () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });

  window.addEventListener('scroll', () => {
    btn.classList.toggle('is-visible', window.scrollY > 500);
  });
}

/* =========================================================
   PAGE PROGRESS BAR
   ========================================================= */

let progressHideTimer = null;

/**
 * Menampilkan progress bar tipis di atas layar dan
   menganimasikannya maju sampai ~78% (belum penuh, nunggu
   dipanggil hidePageProgress() saat data selesai diambil).
 */
function showPageProgress() {
  let bar = document.getElementById('pageProgress');
  if (!bar) {
    bar = document.createElement('div');
    bar.id = 'pageProgress';
    bar.className = 'page-progress';
    document.body.prepend(bar);
  }

  clearTimeout(progressHideTimer);
  bar.classList.remove('is-done');
  // reset dulu ke 0% sebelum dianimasikan lagi, biar transition-nya kelihatan
  bar.style.transition = 'none';
  bar.style.width = '0%';
  // force reflow supaya reset di atas benar-benar diterapkan sebelum class baru ditambahkan
  void bar.offsetWidth;
  bar.style.transition = '';
  bar.classList.add('is-loading');
}

/**
 * Menyelesaikan progress bar (lompat ke 100%) lalu memudarkannya.
 */
function hidePageProgress() {
  const bar = document.getElementById('pageProgress');
  if (!bar) return;

  bar.classList.remove('is-loading');
  bar.classList.add('is-done');

  progressHideTimer = setTimeout(() => {
    bar.classList.remove('is-done');
    bar.style.opacity = '0';
    bar.style.width = '0%';
  }, 400);
}

/* =========================================================
   INFINITE SCROLL (opsional, dipakai di movies.html & tv-shows.html)
   Tombol "Load More" yang sudah ada TETAP berfungsi normal.
   Toggle ini cuma nambahin opsi: kalau dinyalakan, tombol yang sama
   otomatis "diklik" begitu kelihatan di layar waktu di-scroll,
   jadi browsing di HP gak perlu tap-tap manual tiap mau lanjut.
   Preferensi disimpan di localStorage biar diingat di kunjungan berikutnya.
   ========================================================= */

function isInfiniteScrollEnabled() {
  try {
    return localStorage.getItem(INFINITE_SCROLL_STORAGE_KEY) === 'true';
  } catch (error) {
    return false;
  }
}

function setInfiniteScrollEnabled(enabled) {
  try {
    localStorage.setItem(INFINITE_SCROLL_STORAGE_KEY, enabled ? 'true' : 'false');
  } catch (error) {
    // localStorage gak tersedia (mode private ketat, dsb), preferensi
    // cukup berlaku untuk sesi ini saja, gak masalah
  }
}

/**
 * @param {HTMLButtonElement} loadMoreBtn - tombol Load More yang sudah ada di halaman
 */
function initInfiniteScroll(loadMoreBtn) {
  const toggleInput = document.getElementById('infiniteScrollToggle');
  if (!toggleInput || !loadMoreBtn) return;

  toggleInput.checked = isInfiniteScrollEnabled();
  let observer = null;

  const observerCallback = (entries) => {
    entries.forEach((entry) => {
      // .click() otomatis gak akan ngapa-ngapain kalau tombolnya
      // sedang disabled (lagi loading) atau disembunyikan (data habis),
      // jadi gak perlu pengecekan tambahan di sini
      if (entry.isIntersecting) loadMoreBtn.click();
    });
  };

  const startObserving = () => {
    if (observer) return;
    // rootMargin dibuat lebar biar mulai loading sebelum tombolnya
    // beneran keliatan penuh, jadi transisinya berasa mulus
    observer = new IntersectionObserver(observerCallback, { rootMargin: '400px' });
    observer.observe(loadMoreBtn);
  };

  const stopObserving = () => {
    if (!observer) return;
    observer.disconnect();
    observer = null;
  };

  if (toggleInput.checked) startObserving();

  toggleInput.addEventListener('change', () => {
    setInfiniteScrollEnabled(toggleInput.checked);
    toggleInput.checked ? startObserving() : stopObserving();
  });
}

/* =========================================================
   NAVBAR AUTO-HIDE (mobile)
   Header disembunyikan pas user scroll ke bawah, biar layar HP
   lebih lega buat lihat poster/konten. Muncul lagi begitu di-scroll
   ke atas dikit aja, jadi menu/search tetap gampang dijangkau.
   Class .navbar--hidden cuma berefek di breakpoint mobile (lihat style.css).
   ========================================================= */

function initNavbarAutoHide() {
  const navbar = document.querySelector('.navbar');
  if (!navbar) return;

  let lastScrollY = window.scrollY;
  let ticking = false;
  const REVEAL_THRESHOLD = 80; // di atas titik ini (deket puncak halaman), header selalu tampil

  const updateNavbar = () => {
    const currentScrollY = window.scrollY;

    // jangan sembunyikan header selagi menu hamburger atau search mobile lagi kebuka,
    // biar panelnya gak keliatan "ngambang" tanpa header di atasnya
    const menuOpen =
      document.querySelector('.navbar__links.is-open') ||
      document.querySelector('.navbar__search.is-mobile-open');

    if (menuOpen || currentScrollY <= REVEAL_THRESHOLD) {
      navbar.classList.remove('navbar--hidden');
    } else if (currentScrollY > lastScrollY) {
      navbar.classList.add('navbar--hidden'); // lagi scroll ke bawah
    } else {
      navbar.classList.remove('navbar--hidden'); // lagi scroll ke atas
    }

    lastScrollY = currentScrollY;
    ticking = false;
  };

  window.addEventListener('scroll', () => {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(updateNavbar);
  });
}

/* =========================================================
  INIT - dijalankan di semua halaman
   ========================================================= */

document.addEventListener('DOMContentLoaded', () => {
  initNavbarToggle();
  highlightActiveNavLink();
  initNavbarSearch();
  initMobileSearchToggle();
  initScrollReveal();
  initScrollTopButton();
  initNavbarAutoHide();
  initSurpriseMeButton();
});
// Pilihan platform mengikuti negara dan jenis katalog, bukan daftar hardcode.
function initStreamingFilters({ type, state, onChange }) {
  const country = document.getElementById('streamingCountry');
  const platform = document.getElementById('streamingPlatform');
  const hint = document.getElementById('streamingHint');
  let request = 0;
  let providersLoading = false;
  const sync = () => {
    if (state.watchRegion && ![...country.options].some(option => option.value === state.watchRegion)) {
      country.add(new Option(state.watchRegion, state.watchRegion));
    }
    country.value = state.watchRegion;
    const search = Boolean(state.searchQuery);
    country.disabled = search;
    platform.disabled = search || !state.watchRegion || providersLoading;
    hint.textContent = search
      ? 'Clear the title search to browse by streaming platform and country.'
      : 'Streaming availability by JustWatch. Includes subscriptions, free streaming and ads.';
  };
  const loadProviders = async () => {
    const version = ++request;
    providersLoading = true;
    platform.replaceChildren(new Option('All platforms', ''));
    if (state.providerId) {
      platform.add(new Option(`Selected platform ${state.providerId}`, state.providerId));
      platform.value = state.providerId;
    }
    sync();
    if (!state.watchRegion) { providersLoading = false; sync(); return; }
    try {
      const data = await fetchStreamingProviders(type, state.watchRegion);
      if (version !== request) return;
      platform.replaceChildren(new Option('All platforms', ''));
      (data.results || []).sort((a, b) => a.provider_name.localeCompare(b.provider_name)).forEach(provider => {
        platform.add(new Option(provider.provider_name, provider.provider_id));
      });
      if (state.providerId && ![...platform.options].some(option => option.value === state.providerId)) {
        state.providerId = '';
        onChange();
      }
      platform.value = state.providerId;
      providersLoading = false;
      sync();
    } catch {
      if (version !== request) return;
      providersLoading = false;
      sync();
      platform.disabled = true;
      hint.textContent = 'Could not load platforms. Change country to retry.';
    }
  };
  country.addEventListener('change', () => {
    state.watchRegion = country.value;
    state.providerId = '';
    state.list = '';
    loadProviders();
    onChange();
  });
  platform.addEventListener('change', () => {
    state.providerId = platform.value;
    state.list = '';
    onChange();
  });
  fetchStreamingRegions().then(data => {
    const regions = data.results || [];
    country.replaceChildren(new Option('All countries', ''));
    regions.sort((a, b) => (a.english_name || a.iso_3166_1).localeCompare(b.english_name || b.iso_3166_1)).forEach(region => {
      country.add(new Option(region.english_name || region.iso_3166_1, region.iso_3166_1));
    });
    if (state.watchRegion && !regions.some(region => region.iso_3166_1 === state.watchRegion)) {
      state.watchRegion = '';
      state.providerId = '';
      onChange();
    }
    sync();
    loadProviders();
  }).catch(() => {
    sync();
    loadProviders();
  });
  sync();
  return sync;
}

/* =========================================================
   CINEVRA - js/storage.js
   Penyimpanan Watchlist, Recently Viewed, dan Custom Lists
   (localStorage + sinkronisasi CinevraCloud bila login).
   Di-load sebelum js/main.js.
   ========================================================= */

const WATCHLIST_STORAGE_KEY = 'cinevra_watchlist';
const RECENTLY_VIEWED_KEY = 'cinevra_recently_viewed';
const RECENTLY_VIEWED_MAX = 15;
const RECENT_SEARCHES_KEY = 'cinevra_recent_searches';
const RECENT_SEARCHES_MAX = 8;
const LISTS_STORAGE_KEY = 'cinevra_lists';
const LIST_NAME_MAX_LENGTH = 40;
const LIST_DESCRIPTION_MAX_LENGTH = 200;
const LISTS_MAX = 20;
const WATCH_REGION_STORAGE_KEY = 'cinevra_watch_region';
const CONTENT_LANGUAGE_STORAGE_KEY = 'cinevra_content_language';
const SUPPORTED_CONTENT_LANGUAGES = ['en-US', 'id-ID'];
const THEME_STORAGE_KEY = 'cinevra_theme';
const SUPPORTED_THEMES = ['dark', 'oled', 'light'];
const SPOILER_FREE_STORAGE_KEY = 'cinevra_spoiler_free';
const GRID_DENSITY_STORAGE_KEY = 'cinevra_grid_density';
const SUPPORTED_GRID_DENSITIES = ['comfortable', 'compact'];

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
   RECENT SEARCHES (localStorage)
   Menyimpan riwayat kata kunci pencarian terakhir (maksimal 8)
   supaya user gampang ngulang pencarian dari navbar atau search.html.
   ========================================================= */

function notifyRecentSearchesChange(list) {
  if (
    typeof window !== 'undefined' &&
    window &&
    typeof window.dispatchEvent === 'function' &&
    typeof CustomEvent === 'function'
  ) {
    window.dispatchEvent(new CustomEvent('recentSearches:change', { detail: list }));
  }
}

function getRecentSearches() {
  try {
    const raw = localStorage.getItem(RECENT_SEARCHES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item) => typeof item === 'string')
      .map((item) => item.trim())
      .filter(Boolean)
      .slice(0, RECENT_SEARCHES_MAX);
  } catch (error) {
    // kalau data di localStorage rusak/corrupt atau akses ditolak, mulai dari array kosong
    return [];
  }
}

/**
 * Menambah satu query ke riwayat pencarian.
 * Query dipangkas spasinya, diabaikan kalau < 2 atau > 80 karakter,
 * dideduplikasi tanpa peduli huruf besar/kecil (yang terbaru ditaruh paling depan),
 * lalu dibatasi maksimal RECENT_SEARCHES_MAX item.
 * @param {string} query
 * @returns {string[]} daftar riwayat pencarian terbaru
 */
function addRecentSearch(query) {
  try {
    const current = getRecentSearches();
    if (typeof query !== 'string') return current;
    const cleaned = query.trim();
    if (cleaned.length < 2 || cleaned.length > 80) return current;

    const lowered = cleaned.toLowerCase();
    const next = [
      cleaned,
      ...current.filter((item) => item.toLowerCase() !== lowered),
    ].slice(0, RECENT_SEARCHES_MAX);

    localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(next));
    notifyRecentSearchesChange(next);
    return next;
  } catch (error) {
    return [];
  }
}

/**
 * Menghapus satu kata kunci dari riwayat pencarian (case-insensitive).
 * @param {string} query
 * @returns {string[]} daftar riwayat pencarian terbaru
 */
function removeRecentSearch(query) {
  try {
    const current = getRecentSearches();
    if (typeof query !== 'string') return current;
    const lowered = query.trim().toLowerCase();
    if (!lowered) return current;

    const next = current.filter((item) => item.toLowerCase() !== lowered);
    localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(next));
    notifyRecentSearchesChange(next);
    return next;
  } catch (error) {
    return [];
  }
}

/**
 * Mengosongkan seluruh riwayat pencarian dari localStorage.
 */
function clearRecentSearches() {
  try {
    localStorage.removeItem(RECENT_SEARCHES_KEY);
    notifyRecentSearchesChange([]);
  } catch (error) {
    // abaikan kalau localStorage gak tersedia/akses ditolak
  }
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

function normalizeListDescription(description) {
  if (typeof description !== 'string') return '';
  return description.trim().slice(0, LIST_DESCRIPTION_MAX_LENGTH);
}

function normalizeListCoverPath(coverPath) {
  if (typeof coverPath !== 'string') return '';
  const trimmed = coverPath.trim();
  return /^\/[a-zA-Z0-9_-]+\.(jpg|png|webp)$/i.test(trimmed) ? trimmed : '';
}

/**
 * Membuat daftar baru.
 * @returns {{list: Object}|{error: string}}
 */
async function createCustomList(name, items = [], options = {}) {
  const error = validateListName(name);
  if (error) return { error };

  const description = normalizeListDescription(options && options.description);
  const coverPath = normalizeListCoverPath(options && options.coverPath);
  const list = {
    id: `l${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    name: name.trim(),
    items,
  };
  if (description) list.description = description;
  if (coverPath) list.coverPath = coverPath;
  await saveCustomLists([...getCustomLists(), list]);
  return { list };
}

async function renameCustomList(listId, name) {
  return await updateCustomList(listId, { name });
}

/**
 * Memperbarui nama, deskripsi, dan/atau poster cover sebuah custom list.
 * @param {string} listId
 * @param {{ name?: string, description?: string, coverPath?: string }} patch
 * @returns {{list: Object}|{error: string}}
 */
async function updateCustomList(listId, patch = {}) {
  const lists = getCustomLists();
  const list = lists.find((l) => l.id === listId);
  if (!list) return { error: 'That list no longer exists.' };

  if (Object.prototype.hasOwnProperty.call(patch, 'name')) {
    const error = validateListName(patch.name, listId);
    if (error) return { error };
    list.name = patch.name.trim();
  }

  if (Object.prototype.hasOwnProperty.call(patch, 'description')) {
    const cleanDesc = normalizeListDescription(patch.description);
    if (cleanDesc) list.description = cleanDesc;
    else delete list.description;
  }

  if (Object.prototype.hasOwnProperty.call(patch, 'coverPath')) {
    const cleanCover = normalizeListCoverPath(patch.coverPath);
    if (cleanCover) list.coverPath = cleanCover;
    else delete list.coverPath;
  }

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
  
  return await createCustomList(candidateName, [...listData.items], {
    description: listData.description || '',
    coverPath: listData.coverPath || '',
  });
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
   DEFAULT STREAMING REGION (localStorage)
   Menyimpan kode negara 2 huruf ISO (misal 'ID', 'US') pilihan
   user di Where to Watch supaya diingat di semua halaman detail.
   ========================================================= */

function getPreferredWatchRegion() {
  try {
    const raw = localStorage.getItem(WATCH_REGION_STORAGE_KEY);
    if (typeof raw !== 'string') return '';
    const normalized = raw.trim().toUpperCase();
    return /^[A-Z]{2}$/.test(normalized) ? normalized : '';
  } catch (error) {
    return '';
  }
}

/**
 * Simpan atau hapus preferensi region streaming user.
 * Input kosong/null/undefined menghapus preferensi; input invalid ditolak.
 * @param {string|null|undefined} code
 * @returns {string} kode 2 huruf yang tersimpan, atau '' jika dihapus/invalid
 */
function setPreferredWatchRegion(code) {
  try {
    if (code === null || code === undefined || (typeof code === 'string' && code.trim() === '')) {
      localStorage.removeItem(WATCH_REGION_STORAGE_KEY);
      return '';
    }
    if (typeof code !== 'string') return '';
    const normalized = code.trim().toUpperCase();
    if (!/^[A-Z]{2}$/.test(normalized)) return '';
    localStorage.setItem(WATCH_REGION_STORAGE_KEY, normalized);
    return normalized;
  } catch (error) {
    return '';
  }
}

/* =========================================================
   BAHASA KONTEN TMDB (localStorage)
   Menyimpan pilihan bahasa konten ('en-US' atau 'id-ID') untuk
   request TMDB API. Saat bahasa diubah, cache sessionStorage
   (cinevra_cache:*) dibersihkan supaya data terlokalisasi baru
   langsung diambil tanpa ketahan cache lama.
   ========================================================= */

function getPreferredLanguage() {
  try {
    const raw = localStorage.getItem(CONTENT_LANGUAGE_STORAGE_KEY);
    return raw === 'id-ID' ? 'id-ID' : 'en-US';
  } catch (error) {
    return 'en-US';
  }
}

/**
 * Simpan preferensi bahasa konten TMDB dan bersihkan cache API di sessionStorage.
 * Nilai di luar SUPPORTED_CONTENT_LANGUAGES ditolak tanpa mengubah storage.
 * @param {string} lang - 'en-US' atau 'id-ID'
 * @returns {string|null} kode bahasa yang tersimpan, atau null kalau invalid/gagal
 */
function setPreferredLanguage(lang) {
  if (typeof lang !== 'string' || !SUPPORTED_CONTENT_LANGUAGES.includes(lang)) {
    return null;
  }

  try {
    localStorage.setItem(CONTENT_LANGUAGE_STORAGE_KEY, lang);
  } catch (error) {
    return null;
  }

  if (typeof sessionStorage !== 'undefined' && sessionStorage && typeof sessionStorage.key === 'function') {
    try {
      const keysToRemove = [];
      for (let i = 0; i < sessionStorage.length; i += 1) {
        const key = sessionStorage.key(i);
        if (typeof key === 'string' && key.startsWith('cinevra_cache:')) {
          keysToRemove.push(key);
        }
      }
      keysToRemove.forEach((key) => sessionStorage.removeItem(key));
    } catch (error) {
      // sessionStorage gak tersedia atau akses ditolak, lanjut aja
    }
  }

  return lang;
}

/* =========================================================
   TEMA TAMPILAN (dark / oled / light) & MODE SPOILER-FREE
   Disimpan di localStorage dan diterapkan seawal mungkin ke
   <html data-theme="..." data-spoiler-free="true"> supaya
   tampilan langsung sesuai preferensi user tanpa kedip.
   ========================================================= */

function getPreferredTheme() {
  try {
    const raw = localStorage.getItem(THEME_STORAGE_KEY);
    return SUPPORTED_THEMES.includes(raw) ? raw : 'dark';
  } catch (error) {
    return 'dark';
  }
}

function applyThemePreference(theme) {
  const safeTheme = SUPPORTED_THEMES.includes(theme) ? theme : 'dark';
  if (typeof document !== 'undefined' && document && document.documentElement) {
    if (typeof document.documentElement.setAttribute === 'function') {
      document.documentElement.setAttribute('data-theme', safeTheme);
    }
    if (typeof document.querySelector === 'function') {
      const metaTheme = document.querySelector('meta[name="theme-color"]');
      if (metaTheme && typeof metaTheme.setAttribute === 'function') {
        const colors = { dark: '#0b0b0e', oled: '#000000', light: '#f6f4ef' };
        metaTheme.setAttribute('content', colors[safeTheme]);
      }
    }
  }
  return safeTheme;
}

function setPreferredTheme(theme) {
  if (typeof theme !== 'string' || !SUPPORTED_THEMES.includes(theme)) {
    return null;
  }
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch (error) {
    return null;
  }
  applyThemePreference(theme);
  if (typeof window !== 'undefined' && window && typeof window.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
    window.dispatchEvent(new CustomEvent('theme:change', { detail: theme }));
  }
  return theme;
}

function isSpoilerFreeEnabled() {
  try {
    return localStorage.getItem(SPOILER_FREE_STORAGE_KEY) === 'true';
  } catch (error) {
    return false;
  }
}

function applySpoilerFreePreference(enabled) {
  const active = Boolean(enabled);
  if (typeof document !== 'undefined' && document && document.documentElement) {
    if (active && typeof document.documentElement.setAttribute === 'function') {
      document.documentElement.setAttribute('data-spoiler-free', 'true');
    } else if (!active && typeof document.documentElement.removeAttribute === 'function') {
      document.documentElement.removeAttribute('data-spoiler-free');
    }
  }
  return active;
}

function setSpoilerFreeEnabled(enabled) {
  const active = Boolean(enabled);
  try {
    localStorage.setItem(SPOILER_FREE_STORAGE_KEY, active ? 'true' : 'false');
  } catch (error) {
    return null;
  }
  applySpoilerFreePreference(active);
  if (typeof window !== 'undefined' && window && typeof window.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
    window.dispatchEvent(new CustomEvent('spoilerFree:change', { detail: active }));
  }
  return active;
}

function getPreferredGridDensity() {
  try {
    const raw = localStorage.getItem(GRID_DENSITY_STORAGE_KEY);
    return SUPPORTED_GRID_DENSITIES.includes(raw) ? raw : 'comfortable';
  } catch (error) {
    return 'comfortable';
  }
}

function applyGridDensityPreference(density) {
  const safeDensity = SUPPORTED_GRID_DENSITIES.includes(density) ? density : 'comfortable';
  if (typeof document !== 'undefined' && document && document.documentElement) {
    if (typeof document.documentElement.setAttribute === 'function') {
      document.documentElement.setAttribute('data-grid-density', safeDensity);
    }
  }
  return safeDensity;
}

function setPreferredGridDensity(density) {
  if (typeof density !== 'string' || !SUPPORTED_GRID_DENSITIES.includes(density)) {
    return null;
  }
  try {
    localStorage.setItem(GRID_DENSITY_STORAGE_KEY, density);
  } catch (error) {
    return null;
  }
  applyGridDensityPreference(density);
  if (typeof window !== 'undefined' && window && typeof window.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
    window.dispatchEvent(new CustomEvent('gridDensity:change', { detail: density }));
  }
  return density;
}

// Terapkan tema, spoiler-free, dan kerapatan grid seawal mungkin begitu storage.js dimuat
applyThemePreference(getPreferredTheme());
applySpoilerFreePreference(isSpoilerFreeEnabled());
applyGridDensityPreference(getPreferredGridDensity());

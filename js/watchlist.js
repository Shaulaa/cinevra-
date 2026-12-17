/* =========================================================
  CINEVRA - js/watchlist.js
   Logic untuk watchlist.html.
   Semua datanya dari localStorage (lihat getWatchlist() dan
   getCustomLists() di main.js), TIDAK ada fetch ke TMDB di halaman ini.
   Halaman ini nampilin satu daftar dalam satu waktu, yaitu watchlist
   utama atau salah satu daftar buatan user (dipilih lewat ?list=id).
   ========================================================= */

let activeFilter = 'all'; // 'all' | 'movie' | 'tv'
let activeStatus = 'all'; // 'all' | 'watched' | 'unwatched'
let activeDecade = 'all'; // 'all' | '2020s' | '2010s' | '2000s' | '1990s' | 'older'
let activePersonalRating = 'all'; // 'all' | '8+' | '6+' | 'unrated'
let activeRuntime = 'all'; // 'all' | 'short' | 'medium' | 'long'
let activeSort = 'added-desc';
let searchQuery = '';
const DEFAULT_LIST_ID = 'watchlist';
let activeListId = DEFAULT_LIST_ID;

const RUNTIME_CACHE_KEY = 'cinevra_runtime_cache';
const runtimeCache = loadRuntimeCache();
let runtimeFetchToken = 0;
let draggedItemKey = null;
let comingUpEntries = [];
let comingUpLoaded = false;

CinevraCloud.boot( () => {
  const requested = new URLSearchParams(window.location.search).get('list');
  if (requested && getCustomList(requested)) activeListId = requested;

  renderListSwitcher();
  renderWatchlistPage();
  bindTabs();
  bindControls();
  bindListActions();
  bindShareButton();
  bindPickFromListButton();

  // muat hitung mundur upcoming di background biar render awal tetap instan
  loadComingUpSection();
  window.addEventListener('watchlist:change', () => {
    loadComingUpSection();
  });
});

function loadRuntimeCache() {
  const map = new Map();
  try {
    const raw = sessionStorage.getItem(RUNTIME_CACHE_KEY);
    if (!raw) return map;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      Object.entries(parsed).forEach(([key, value]) => {
        map.set(key, typeof value === 'number' ? value : null);
      });
    }
  } catch {
    // sessionStorage penuh atau diblokir, cukup pakai cache memori
  }
  return map;
}

function persistRuntimeCache() {
  try {
    sessionStorage.setItem(RUNTIME_CACHE_KEY, JSON.stringify(Object.fromEntries(runtimeCache)));
  } catch {
    // abaikan jika sessionStorage penuh
  }
}

function readPersonalRating(item) {
  if (typeof getPersonalRecord === 'function') {
    const record = getPersonalRecord(item.type, item.id);
    return record ? record.rating : '';
  }
  if (typeof getPersonalEntry === 'function') {
    const entry = getPersonalEntry(item.type, item.id);
    return entry ? entry.rating : '';
  }
  return '';
}

function getCachedRuntime(item) {
  const key = getLibraryItemKey(item);
  return runtimeCache.has(key) ? runtimeCache.get(key) : null;
}

/**
 * Ambil durasi TMDB secara malas (hanya saat filter runtime dipakai)
 * dengan concurrency terbatas supaya tidak membebani browser.
 */
async function ensureRuntimesForItems(items) {
  const missing = items.filter((item) => !runtimeCache.has(getLibraryItemKey(item)));
  const statusEl = document.getElementById('watchlistFilterStatus');
  if (missing.length === 0) {
    if (statusEl) statusEl.hidden = true;
    return;
  }

  const token = ++runtimeFetchToken;
  if (statusEl) {
    statusEl.textContent = `Loading runtimes for ${missing.length} ${missing.length === 1 ? 'title' : 'titles'}...`;
    statusEl.hidden = false;
  }

  await mapWithConcurrency(missing, 4, async (item) => {
    const details = item.type === 'movie'
      ? await fetchMovieDetails(item.id)
      : await fetchTVDetails(item.id);
    const minutes = extractRuntimeMinutes(item.type, details);
    runtimeCache.set(getLibraryItemKey(item), minutes);
    return minutes;
  });

  // tandai item yang gagal fetch sebagai null supaya tidak di-fetch berulang kali
  missing.forEach((item) => {
    const key = getLibraryItemKey(item);
    if (!runtimeCache.has(key)) runtimeCache.set(key, null);
  });
  persistRuntimeCache();

  if (token !== runtimeFetchToken) return;
  if (statusEl) statusEl.hidden = true;
  if (activeRuntime !== 'all') renderWatchlistPage();
}

/**
 * Muat section "Coming Up" dari watchlist utama tanpa menghambat render awal.
 */
async function loadComingUpSection() {
  const section = document.getElementById('comingUpSection');
  if (!section || typeof fetchUpcomingCountdowns !== 'function') return;

  try {
    const watchlist = getWatchlist();
    comingUpEntries = await fetchUpcomingCountdowns(watchlist, { concurrency: 4 });
    comingUpLoaded = true;
    renderComingUpSection();
  } catch {
    comingUpEntries = [];
    comingUpLoaded = true;
    renderComingUpSection();
  }
}

function renderComingUpSection() {
  const section = document.getElementById('comingUpSection');
  const listEl = document.getElementById('comingUpList');
  if (!section || !listEl) return;

  if (!isDefaultList() || !comingUpLoaded || comingUpEntries.length === 0) {
    section.hidden = true;
    listEl.innerHTML = '';
    return;
  }

  section.hidden = false;
  listEl.innerHTML = '';

  comingUpEntries.forEach((entry) => {
    const card = document.createElement('a');
    card.className = 'coming-up__card';
    card.href = `detail.html?id=${entry.id}&type=${entry.type}`;

    const thumb = document.createElement('div');
    thumb.className = 'coming-up__poster';
    const posterUrl = entry.posterPath ? getImageUrl(entry.posterPath, 'posterTiny') : null;
    if (posterUrl) {
      const img = document.createElement('img');
      img.src = posterUrl;
      img.alt = '';
      img.loading = 'lazy';
      img.decoding = 'async';
      attachImageFallback(img);
      thumb.appendChild(img);
    } else {
      thumb.textContent = Array.from(entry.title || '?')[0];
    }

    const info = document.createElement('div');
    info.className = 'coming-up__info';

    const badgeRow = document.createElement('div');
    badgeRow.className = 'coming-up__badges';

    const countdownPill = document.createElement('span');
    countdownPill.className = `coming-up__countdown${entry.daysUntil <= 1 ? ' is-soon' : ''}`;
    countdownPill.textContent = entry.countdownText;
    badgeRow.appendChild(countdownPill);

    if (entry.episodeLabel) {
      const epPill = document.createElement('span');
      epPill.className = 'coming-up__episode';
      epPill.textContent = entry.episodeLabel;
      badgeRow.appendChild(epPill);
    }

    const title = document.createElement('h3');
    title.className = 'coming-up__name';
    title.textContent = entry.title;

    const meta = document.createElement('p');
    meta.className = 'coming-up__date';
    const formattedDate = typeof formatReleaseDate === 'function' ? formatReleaseDate(entry.date) : entry.date;
    meta.textContent = entry.type === 'movie'
      ? `Movie release \u00b7 ${formattedDate}`
      : formattedDate;

    info.append(badgeRow, title, meta);
    card.append(thumb, info);
    listEl.appendChild(card);
  });
}

function isDefaultList() {
  return activeListId === DEFAULT_LIST_ID;
}

/**
 * Item dari daftar yang lagi dibuka. Kalau daftarnya ternyata sudah
 * gak ada (misal baru dihapus), balik ke watchlist utama.
 */
function getActiveItems() {
  if (isDefaultList()) return getWatchlist();
  const list = getCustomList(activeListId);
  if (list) return list.items;
  switchList(DEFAULT_LIST_ID);
  return getWatchlist();
}

function switchList(listId) {
  activeListId = listId;
  activeStatus = 'all';
  document.getElementById('watchlistStatusFilter').value = 'all';

  // URL ikut diubah biar daftar yang dibuka bisa di-bookmark atau dibagi
  const url = new URL(window.location.href);
  if (listId === DEFAULT_LIST_ID) url.searchParams.delete('list');
  else url.searchParams.set('list', listId);
  history.replaceState(null, '', url);

  renderListSwitcher();
  renderComingUpSection();
  renderWatchlistPage();
  if (activeRuntime !== 'all') ensureRuntimesForItems(getActiveItems());
}

/**
 * Baris tombol buat pindah antar daftar, plus tombol "New list".
 */
function renderListSwitcher() {
  const switcher = document.getElementById('listSwitcher');
  switcher.innerHTML = '';

  const entries = [
    { id: DEFAULT_LIST_ID, name: 'Watchlist', count: getWatchlist().length },
    ...getCustomLists().map((list) => ({ id: list.id, name: list.name, count: list.items.length })),
  ];

  entries.forEach((entry) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `list-chip${entry.id === activeListId ? ' is-active' : ''}`;
    btn.setAttribute('aria-pressed', String(entry.id === activeListId));

    const name = document.createElement('span');
    name.className = 'list-chip__name';
    name.textContent = entry.name;

    const count = document.createElement('span');
    count.className = 'list-chip__count';
    count.textContent = entry.count;

    btn.appendChild(name);
    btn.appendChild(count);
    btn.addEventListener('click', () => switchList(entry.id));
    switcher.appendChild(btn);
  });

  const newBtn = document.createElement('button');
  newBtn.type = 'button';
  newBtn.className = 'list-chip list-chip--new';
  newBtn.innerHTML =
    '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>';
  newBtn.appendChild(document.createTextNode('New list'));
  newBtn.addEventListener('click', handleCreateList);
  switcher.appendChild(newBtn);
}

function handleCreateList() {
  openNameDialog({
    title: 'New list',
    confirmLabel: 'Create',
    showMeta: true,
    onSubmit: async (name, meta = {}) => {
      const result = await createCustomList(name, [], {
        description: meta.description || '',
        coverPath: meta.coverPath || '',
      });
      if (result.error) return result.error;
      switchList(result.list.id);
      return null;
    },
  });
}

/**
 * Tombol Ranked list, Rename, dan Delete di header, cuma tampil untuk daftar buatan user.
 */
function bindListActions() {
  const rankedToggle = document.getElementById('rankedListToggle');
  if (rankedToggle) {
    rankedToggle.addEventListener('click', async () => {
      const lists = getCustomLists();
      const list = lists.find((l) => l.id === activeListId);
      if (!list) return;

      list.ranked = !list.ranked;
      try {
        await saveCustomLists(lists);
        showToast(list.ranked ? 'Ranked list enabled' : 'Ranked list turned off');
        renderWatchlistPage();
      } catch (error) {
        showToast(error.message || 'Could not update list setting.');
      }
    });
  }

  document.getElementById('renameListBtn').addEventListener('click', () => {
    const list = getCustomList(activeListId);
    if (!list) return;

    openNameDialog({
      title: 'Edit list',
      initial: list.name,
      initialDescription: list.description || '',
      initialCoverPath: list.coverPath || '',
      coverCandidates: list.items || [],
      showMeta: true,
      confirmLabel: 'Save',
      onSubmit: async (name, meta = {}) => {
        const result = await updateCustomList(list.id, {
          name,
          description: meta.description ?? '',
          coverPath: meta.coverPath ?? '',
        });
        if (result.error) return result.error;
        showToast('List updated');
        renderListSwitcher();
        renderWatchlistPage();
        return null;
      },
    });
  });

  document.getElementById('deleteListBtn').addEventListener('click', async () => {
    const list = getCustomList(activeListId);
    if (!list) return;

    const snapshot = await deleteCustomList(list.id);
    switchList(DEFAULT_LIST_ID);

    // sama kayak Clear All, ada Undo supaya gak hilang permanen kalau kepencet
    showToast(`"${list.name}" deleted`, {
      actionLabel: 'Undo',
      duration: 5000,
      onAction: async () => {
        await restoreCustomLists(snapshot);
        switchList(list.id);
        showToast('List restored');
      },
    });
  });
}

/**
 * Tombol Share di header untuk berbagi watchlist atau custom list.
 */
function bindShareButton() {
  const shareBtn = document.getElementById('shareListBtn');
  if (!shareBtn) return;

  shareBtn.addEventListener('click', () => {
    if (isDefaultList()) {
      // Watchlist: pass 'watchlist' as the listId
      openShareModal('watchlist');
    } else {
      // Custom list: pass the list ID
      openShareModal(activeListId);
    }
  });
}

function bindTabs() {
  const tabs = Array.from(document.querySelectorAll('.watchlist-tab'));

  function activateTab(tab) {
    tabs.forEach((t) => {
      t.classList.remove('is-active');
      t.setAttribute('aria-selected', 'false');
      t.tabIndex = -1;
    });
    tab.classList.add('is-active');
    tab.setAttribute('aria-selected', 'true');
    tab.tabIndex = 0;

    activeFilter = tab.dataset.filter;
    renderWatchlistPage();
  }

  tabs.forEach((tab, index) => {
    tab.addEventListener('click', () => activateTab(tab));

    // navigasi panah kiri/kanan antar tab, pola standar ARIA tablist
    tab.addEventListener('keydown', (event) => {
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      event.preventDefault();
      const nextIndex = event.key === 'ArrowRight' ? (index + 1) % tabs.length : (index - 1 + tabs.length) % tabs.length;
      activateTab(tabs[nextIndex]);
      tabs[nextIndex].focus();
    });
  });
}

/**
 * Menghubungkan kotak search, dropdown status/decade/rating/runtime/sort, dan tombol Clear All.
 */
function bindControls() {
  const searchInput = document.getElementById('watchlistSearchInput');
  const clearSearchBtn = document.getElementById('watchlistSearchClearBtn');
  const statusFilter = document.getElementById('watchlistStatusFilter');
  const decadeFilter = document.getElementById('watchlistDecadeFilter');
  const ratingFilter = document.getElementById('watchlistRatingFilter');
  const runtimeFilter = document.getElementById('watchlistRuntimeFilter');
  const sortFilter = document.getElementById('watchlistSortFilter');
  const clearAllBtn = document.getElementById('watchlistClearAllBtn');

  const runSearch = debounce(() => {
    searchQuery = searchInput.value.trim().toLowerCase();
    clearSearchBtn.hidden = searchQuery.length === 0;
    renderWatchlistPage();
  }, 200);

  searchInput.addEventListener('input', runSearch);

  clearSearchBtn.addEventListener('click', () => {
    searchInput.value = '';
    searchQuery = '';
    clearSearchBtn.hidden = true;
    renderWatchlistPage();
    searchInput.focus();
  });

  statusFilter.addEventListener('change', () => {
    activeStatus = statusFilter.value;
    renderWatchlistPage();
  });

  if (decadeFilter) {
    decadeFilter.addEventListener('change', () => {
      activeDecade = decadeFilter.value;
      renderWatchlistPage();
    });
  }

  if (ratingFilter) {
    ratingFilter.addEventListener('change', () => {
      activePersonalRating = ratingFilter.value;
      renderWatchlistPage();
    });
  }

  if (runtimeFilter) {
    runtimeFilter.addEventListener('change', () => {
      activeRuntime = runtimeFilter.value;
      if (activeRuntime !== 'all') {
        ensureRuntimesForItems(getActiveItems());
      } else {
        const statusEl = document.getElementById('watchlistFilterStatus');
        if (statusEl) statusEl.hidden = true;
      }
      renderWatchlistPage();
    });
  }

  sortFilter.addEventListener('change', () => {
    activeSort = sortFilter.value;
    renderWatchlistPage();
  });

  clearAllBtn.addEventListener('click', handleClearAll);
}

function getFilteredItems(list) {
  return filterWatchlistItems(
    list,
    {
      type: activeFilter,
      status: isDefaultList() ? activeStatus : 'all',
      search: searchQuery,
      decade: activeDecade,
      personalRating: activePersonalRating,
      runtime: activeRuntime,
    },
    {
      getPersonalRating: readPersonalRating,
      getRuntime: getCachedRuntime,
    }
  );
}

async function persistReorderedList(nextItems) {
  if (isDefaultList()) {
    await saveWatchlist(nextItems);
    return;
  }
  const lists = getCustomLists();
  const target = lists.find((l) => l.id === activeListId);
  if (!target) return;
  target.items = nextItems;
  await saveCustomLists(lists);
}

async function handleMoveItem(itemKey, direction, visibleKeys, focusDirection) {
  const list = getActiveItems();
  const next = shiftListItem(list, itemKey, direction, visibleKeys);
  if (!next) return;
  try {
    await persistReorderedList(next);
    renderWatchlistPage();
    // kembalikan fokus ke tombol geser pada kartu yang sama biar navigasi keyboard nyaman
    const selector = `.movie-card[data-item-key="${itemKey}"] .movie-card__reorder-btn[data-dir="${focusDirection}"]`;
    const btn = document.querySelector(selector);
    if (btn && !btn.disabled) btn.focus();
    else {
      const fallback = document.querySelector(`.movie-card[data-item-key="${itemKey}"] .movie-card__reorder-btn:not(:disabled)`);
      if (fallback) fallback.focus();
    }
  } catch (error) {
    showToast(error.message || 'Could not reorder this list.');
  }
}

async function handleDropReorder(fromKey, toKey) {
  const list = getActiveItems();
  const next = reorderListItems(list, fromKey, toKey);
  if (!next) return;
  try {
    await persistReorderedList(next);
    renderWatchlistPage();
  } catch (error) {
    showToast(error.message || 'Could not reorder this list.');
  }
}

/**
 * Mengurutkan array watchlist sesuai pilihan di dropdown Sort.
 * "Baru Ditambahkan" gak perlu diapa-apain karena getWatchlist() sudah
 * mengembalikan item terbaru di paling depan (lihat addToWatchlist di main.js).
 */
function sortWatchlist(list) {
  const sorted = list.slice();
  switch (activeSort) {
    case 'title-asc':
      return sorted.sort((a, b) => a.title.localeCompare(b.title));
    case 'title-desc':
      return sorted.sort((a, b) => b.title.localeCompare(a.title));
    case 'rating-desc':
      return sorted.sort((a, b) => (b.rating || 0) - (a.rating || 0));
    case 'year-desc':
      return sorted.sort((a, b) => (b.year || '').localeCompare(a.year || ''));
    default:
      return sorted;
  }
}

/**
 * Mengambil data watchlist dari localStorage, lalu merender
 * grid + counter tab + empty state sesuai filter, status, sort, dan
 * pencarian yang aktif.
 */
function renderWatchlistPage() {
  const list = getActiveItems();
  const customList = isDefaultList() ? null : getCustomList(activeListId);
  renderListSwitcher();

  document.getElementById('watchlistTitle').textContent = customList ? customList.name : 'My Watchlist';
  document.getElementById('listActions').hidden = !customList;
  // status "sudah ditonton" cuma ada di watchlist utama
  document.getElementById('watchlistStatusFilter').hidden = Boolean(customList);

  // tampilkan deskripsi & cover banner kustom bila custom list mengaturnya
  const headEl = document.getElementById('watchlistHead');
  const bannerEl = document.getElementById('watchlistBanner');
  const coverThumbEl = document.getElementById('watchlistCoverThumb');
  const descEl = document.getElementById('watchlistDescription');
  const customDesc = customList && typeof customList.description === 'string' ? customList.description.trim() : '';
  const customCover = customList && typeof customList.coverPath === 'string' ? customList.coverPath.trim() : '';

  if (descEl) {
    descEl.textContent = customDesc;
    descEl.hidden = !customDesc;
  }
  if (headEl && bannerEl && coverThumbEl) {
    const coverUrl = customCover && typeof getImageUrl === 'function' ? getImageUrl(customCover, 'poster') : null;
    if (coverUrl) {
      headEl.classList.add('watchlist-head--has-cover');
      bannerEl.hidden = false;
      bannerEl.innerHTML = '';
      const bgImg = document.createElement('img');
      bgImg.src = coverUrl;
      bgImg.alt = '';
      bgImg.decoding = 'async';
      attachImageFallback(bgImg);
      bannerEl.appendChild(bgImg);

      coverThumbEl.hidden = false;
      coverThumbEl.innerHTML = '';
      const thumbImg = document.createElement('img');
      thumbImg.src = getImageUrl(customCover, 'posterSmall') || coverUrl;
      thumbImg.alt = '';
      thumbImg.decoding = 'async';
      attachImageFallback(thumbImg);
      coverThumbEl.appendChild(thumbImg);
    } else {
      headEl.classList.remove('watchlist-head--has-cover');
      bannerEl.hidden = true;
      bannerEl.innerHTML = '';
      coverThumbEl.hidden = true;
      coverThumbEl.innerHTML = '';
    }
  }

  // sinkronkan tombol toggle Ranked list untuk custom list
  const rankedToggle = document.getElementById('rankedListToggle');
  if (rankedToggle && customList) {
    const isRanked = Boolean(customList.ranked);
    rankedToggle.classList.toggle('is-active', isRanked);
    rankedToggle.setAttribute('aria-pressed', String(isRanked));
    const labelEl = document.getElementById('rankedListToggleText');
    if (labelEl) labelEl.textContent = isRanked ? 'Ranked: On' : 'Ranked list';
  }

  // update angka di tiap tab (angkanya tetap berdasarkan tipe saja,
  // gak ikut kepengaruh status/search, biar tab tetap jadi acuan total)
  document.getElementById('countAll').textContent = list.length;
  document.getElementById('countMovies').textContent = list.filter((i) => i.type === 'movie').length;
  document.getElementById('countTV').textContent = list.filter((i) => i.type === 'tv').length;

  document.getElementById('watchlistSubtitle').textContent =
    list.length > 0
      ? `${list.length} ${list.length === 1 ? 'title' : 'titles'} saved${customList && customList.ranked ? ' \u00b7 Ranked' : ''}`
      : customList
        ? 'Movies and TV shows you put in this list'
        : 'Movies and TV shows you saved';

  let filtered = getFilteredItems(list);
  filtered = sortWatchlist(filtered);

  const grid = document.getElementById('watchlistGrid');
  const emptyState = document.getElementById('emptyState');
  const clearAllBtn = document.getElementById('watchlistClearAllBtn');
  clearAllBtn.disabled = filtered.length === 0;
  const pickFromListBtn = document.getElementById('pickFromListBtn');
  if (pickFromListBtn) pickFromListBtn.disabled = filtered.length === 0;

  grid.innerHTML = '';

  if (filtered.length === 0) {
    grid.style.display = 'none';
    emptyState.style.display = 'flex';
    updateEmptyStateText(list.length === 0, customList);
    return;
  }

  grid.style.display = 'grid';
  emptyState.style.display = 'none';

  const isRanked = Boolean(customList && customList.ranked);
  const rankMap = new Map(list.map((item, idx) => [getLibraryItemKey(item), idx + 1]));
  const canReorder = activeSort === 'added-desc' && filtered.length > 1;
  const visibleKeys = filtered.map(getLibraryItemKey);

  filtered.forEach((item, index) => {
    const key = getLibraryItemKey(item);
    const card = renderWatchlistCard(item, {
      rank: isRanked ? rankMap.get(key) : null,
      canReorder,
      index,
      total: filtered.length,
      visibleKeys,
    });
    grid.appendChild(card);
    observeReveal(card, index % 10);
  });
}

/**
 * Menyesuaikan pesan empty state, beda teks tergantung apakah watchlist
 * benar-benar kosong, atau cuma hasil filter/pencarian yang kosong.
 */
function updateEmptyStateText(isTrulyEmpty, customList) {
  const title = document.getElementById('emptyTitle');
  const desc = document.getElementById('emptyDesc');

  if (isTrulyEmpty && customList) {
    title.textContent = 'This list is empty';
    desc.textContent = 'Open any movie or TV show and tap Add to List to put it here.';
    return;
  }

  if (isTrulyEmpty) {
    title.textContent = 'Your watchlist is empty';
    desc.textContent = 'Start exploring movies and TV shows, then tap the bookmark icon to save them here.';
    return;
  }

  if (searchQuery) {
    title.textContent = `No results for "${searchQuery}"`;
    desc.textContent = 'Try another keyword, or clear the search to see all titles.';
    return;
  }

  title.textContent = `No ${activeFilter === 'movie' ? 'movies' : activeFilter === 'tv' ? 'TV shows' : 'titles'} here yet`;
  desc.textContent = 'Try another tab or filter, or add more titles from the Movies or TV Shows pages.';
}

/**
 * Menghapus semua item yang SEDANG TERLIHAT (sudah kena filter tab,
 * status, dan pencarian aktif), lalu nawarin "Undo" lewat toast supaya
 * gak beneran ilang permanen kalau ternyata gak sengaja.
 */
async function handleClearAll() {
  const list = getActiveItems();
  const visible = getFilteredItems(list);

  if (visible.length === 0) return;

  const listId = activeListId;
  const listName = isDefaultList() ? 'Watchlist' : getCustomList(listId).name;
  const snapshot = isDefaultList() ? await clearWatchlistItems(visible) : await clearCustomListItems(listId, visible);
  renderWatchlistPage();

  showToast(`${visible.length} titles removed from ${listName}`, {
    actionLabel: 'Undo',
    duration: 5000,
    onAction: async () => {
      if (listId === DEFAULT_LIST_ID) await restoreWatchlist(snapshot);
      else await restoreCustomLists(snapshot);
      renderWatchlistPage();
      showToast(`${listName} restored`);
    },
  });
}

/**
 * Membuat satu kartu watchlist. Mirip createMovieCard() di main.js,
 * tapi ada tombol "Remove" (bukan toggle add/remove, karena di halaman
 * ini semua item yang ditampilkan sudah pasti tersimpan) dan tombol
 * toggle status "sudah ditonton".
 */
function renderWatchlistCard(item, options = {}) {
  const { rank = null, canReorder = false, index = 0, total = 0, visibleKeys = [] } = options;
  const itemKey = getLibraryItemKey(item);
  const card = document.createElement('article');
  const showWatched = isDefaultList();
  card.className = `movie-card${showWatched && item.watched ? ' is-watched' : ''}${canReorder ? ' is-reorderable' : ''}`;
  card.dataset.itemKey = itemKey;

  if (canReorder) {
    card.draggable = true;
    card.addEventListener('dragstart', (event) => {
      if (event.target.closest('button')) {
        event.preventDefault();
        return;
      }
      draggedItemKey = itemKey;
      card.classList.add('is-dragging');
      if (event.dataTransfer) {
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('text/plain', itemKey);
      }
    });
    card.addEventListener('dragover', (event) => {
      if (!draggedItemKey || draggedItemKey === itemKey) return;
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
      card.classList.add('is-drag-over');
    });
    card.addEventListener('dragleave', () => {
      card.classList.remove('is-drag-over');
    });
    card.addEventListener('drop', (event) => {
      event.preventDefault();
      card.classList.remove('is-drag-over');
      const sourceKey = draggedItemKey || (event.dataTransfer && event.dataTransfer.getData('text/plain'));
      draggedItemKey = null;
      if (sourceKey && sourceKey !== itemKey) {
        handleDropReorder(sourceKey, itemKey);
      }
    });
    card.addEventListener('dragend', () => {
      draggedItemKey = null;
      card.classList.remove('is-dragging');
      document.querySelectorAll('.movie-card.is-drag-over').forEach((el) => el.classList.remove('is-drag-over'));
    });
  }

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
  ratingBadge.innerHTML =
    '<svg viewBox="0 0 24 24"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/></svg>';
  ratingBadge.appendChild(document.createTextNode(formatRating(item.rating)));
  posterWrap.appendChild(ratingBadge);

  // badge peringkat #1, #2, ... kalau custom list sedang mode Ranked
  if (rank !== null) {
    const rankBadge = document.createElement('span');
    rankBadge.className = `movie-card__rank-badge${rank <= 3 ? ' movie-card__rank-badge--top' : ''}`;
    rankBadge.textContent = `#${rank}`;
    rankBadge.setAttribute('aria-label', `Rank ${rank}`);
    posterWrap.appendChild(rankBadge);
  }

  // badge "Watched" kecil di pojok kiri atas, cuma muncul kalau statusnya aktif
  if (showWatched && item.watched) {
    const watchedBadge = document.createElement('span');
    watchedBadge.className = 'movie-card__watched-badge';
    watchedBadge.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><polyline points="20 6 9 17 4 12"></polyline></svg>';
    watchedBadge.appendChild(document.createTextNode('Watched'));
    posterWrap.appendChild(watchedBadge);
  }

  const watchedBtn = document.createElement('button');
  watchedBtn.type = 'button';
  watchedBtn.className = `movie-card__watched-btn${item.watched ? ' is-active' : ''}`;
  watchedBtn.setAttribute('aria-label', item.watched ? 'Mark as unwatched' : 'Mark as watched');
  watchedBtn.setAttribute('aria-pressed', String(Boolean(item.watched)));
  watchedBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"></polyline></svg>';
  // daftar buatan user gak punya status ditonton, tombolnya cuma ada di watchlist utama
  if (showWatched) posterWrap.appendChild(watchedBtn);

  const removeBtn = document.createElement('button');
  removeBtn.type = 'button';
  removeBtn.className = 'movie-card__remove-btn';
  removeBtn.setAttribute('aria-label', showWatched ? 'Remove from Watchlist' : 'Remove from this list');
  removeBtn.innerHTML = `
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
      <polyline points="3 6 5 6 21 6"></polyline>
      <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"></path>
      <path d="M10 11v6"></path>
      <path d="M14 11v6"></path>
    </svg>
  `;
  posterWrap.appendChild(removeBtn);

  // judul juga dibungkus <a> sendiri, pola sama seperti createMovieCard() di main.js
  const titleLink = document.createElement('a');
  titleLink.className = 'movie-card__title-link';
  titleLink.href = detailUrl;

  const title = document.createElement('h3');
  title.className = 'movie-card__title';
  title.textContent = item.title;
  titleLink.appendChild(title);

  const meta = document.createElement('p');
  meta.className = 'movie-card__meta';
  meta.textContent = item.year || '-';

  card.appendChild(posterWrap);
  card.appendChild(titleLink);
  card.appendChild(meta);

  // kontrol Move Up / Move Down yang aksesibel (keyboard & sentuh) saat urutan custom aktif
  if (canReorder) {
    const reorderBar = document.createElement('div');
    reorderBar.className = 'movie-card__reorder';

    const upBtn = document.createElement('button');
    upBtn.type = 'button';
    upBtn.className = 'movie-card__reorder-btn';
    upBtn.dataset.dir = 'up';
    upBtn.disabled = index === 0;
    upBtn.setAttribute('aria-label', `Move ${item.title} up`);
    upBtn.title = 'Move up';
    upBtn.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><polyline points="18 15 12 9 6 15"></polyline></svg>';
    upBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      handleMoveItem(itemKey, -1, visibleKeys, 'up');
    });

    const downBtn = document.createElement('button');
    downBtn.type = 'button';
    downBtn.className = 'movie-card__reorder-btn';
    downBtn.dataset.dir = 'down';
    downBtn.disabled = index === total - 1;
    downBtn.setAttribute('aria-label', `Move ${item.title} down`);
    downBtn.title = 'Move down';
    downBtn.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><polyline points="6 9 12 15 18 9"></polyline></svg>';
    downBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      handleMoveItem(itemKey, 1, visibleKeys, 'down');
    });

    reorderBar.append(upBtn, downBtn);
    card.appendChild(reorderBar);
  }

  // toggle status "sudah ditonton", render ulang biar badge & posisi (kalau lagi difilter status) ikut update
  watchedBtn.addEventListener('click', async (e) => {
    e.stopPropagation();
    const nowWatched = await toggleWatchedStatus(item.id, item.type);
    showToast(nowWatched ? 'Marked as watched' : 'Marked as unwatched');
    renderWatchlistPage();
  });

  // tombol remove: animasi fade-out dulu, baru dihapus dari localStorage + DOM
  removeBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    card.classList.add('is-removing');
    setTimeout(async () => {
      try {
        if (showWatched) await removeFromWatchlist(item.id, item.type);
        else await removeFromCustomList(activeListId, item.id, item.type);
        showToast(showWatched ? 'Removed from Watchlist' : 'Removed from list');
        renderWatchlistPage();
      } catch (error) {
        card.classList.remove('is-removing');
        showToast(error.message || 'Could not remove this title. Please retry.');
      } // render ulang supaya counter & empty state ikut update
    }, 200);
  });

  return card;
}

/* =========================================================
   ROULETTE: "Pick one for me" dari daftar yang sedang tampil
   ========================================================= */

/**
 * Ambil key unik item untuk tracking roulette tanpa tergantung library.js
 * supaya helper tetap bisa dites secara mandiri.
 */
function getRouletteItemKey(item) {
  return `${item.type}:${item.id}`;
}

/**
 * Tentukan pool kandidat roulette dari item yang lagi tampil.
 * Di watchlist utama, item yang belum ditonton diutamakan selama minimal
 * ada satu; kalau semua sudah ditonton (atau lagi buka custom list),
 * pakai seluruh item yang terlihat.
 * @param {Array} visibleItems
 * @param {Object} [options]
 * @param {boolean} [options.isMainWatchlist=false]
 * @returns {{ pool: Array, unwatchedOnly: boolean }}
 */
function getRoulettePool(visibleItems, { isMainWatchlist = false } = {}) {
  const items = Array.isArray(visibleItems) ? visibleItems : [];
  if (isMainWatchlist) {
    const unwatched = items.filter((item) => !item.watched);
    if (unwatched.length > 0) {
      return { pool: unwatched, unwatchedOnly: true };
    }
  }
  return { pool: items.slice(), unwatchedOnly: false };
}

/**
 * Pilih satu judul secara acak dari pool tanpa mengulang item yang key-nya
 * sudah ada di seenKeys. Kalau seluruh pool sudah pernah keluar, seenKeys
 * di-reset dan memilih ulang dari seluruh pool (menghindari pilihan persis
 * sebelumnya kalau pool berisi lebih dari 1 item).
 * @param {Array} pool
 * @param {Set<string>} [seenKeys]
 * @param {Function} [randomFn=Math.random]
 * @returns {Object|null}
 */
function pickRouletteItem(pool, seenKeys, randomFn = Math.random) {
  if (!Array.isArray(pool) || pool.length === 0) return null;

  const isSet = seenKeys instanceof Set;
  const trackedSet = isSet
    ? seenKeys
    : new Set(Array.isArray(seenKeys) ? seenKeys : []);

  let candidates = pool.filter((item) => !trackedSet.has(getRouletteItemKey(item)));

  if (candidates.length === 0) {
    // cari pilihan terakhir yang ada di pool sebelum putaran di-reset
    const poolKeys = new Set(pool.map(getRouletteItemKey));
    let lastKey = null;
    for (const key of trackedSet) {
      if (poolKeys.has(key)) lastKey = key;
    }

    if (isSet) trackedSet.clear();

    if (pool.length > 1 && lastKey) {
      const withoutLast = pool.filter((item) => getRouletteItemKey(item) !== lastKey);
      candidates = withoutLast.length > 0 ? withoutLast : pool;
    } else {
      candidates = pool;
    }
  }

  const raw = typeof randomFn === 'function' ? randomFn() : Math.random();
  const safeRandom = Number.isFinite(raw) ? Math.min(Math.max(raw, 0), 0.9999999999999999) : 0;
  const chosen = candidates[Math.floor(safeRandom * candidates.length)];

  if (isSet && chosen) {
    trackedSet.add(getRouletteItemKey(chosen));
  }

  return chosen || null;
}

/**
 * Hubungkan tombol "Pick one for me" di header daftar.
 */
function bindPickFromListButton() {
  const pickBtn = document.getElementById('pickFromListBtn');
  if (!pickBtn) return;

  pickBtn.addEventListener('click', () => {
    const isMainWatchlist = isDefaultList();
    const visible = getFilteredItems(getActiveItems());
    const { pool, unwatchedOnly } = getRoulettePool(visible, { isMainWatchlist });
    if (pool.length === 0) return;

    const customList = isMainWatchlist ? null : getCustomList(activeListId);
    const listName = customList ? customList.name : 'Watchlist';
    openRouletteDialog({ pool, unwatchedOnly, listName, isMainWatchlist });
  });
}

function readRoulettePersonalNote(item) {
  if (typeof getPersonalRecord === 'function') {
    const record = getPersonalRecord(item.type, item.id);
    if (record && typeof record.note === 'string' && record.note.trim()) {
      return record.note.trim();
    }
  }
  return '';
}

/**
 * Buka dialog roulette untuk memilih judul acak dari daftar aktif.
 */
function openRouletteDialog({ pool, unwatchedOnly, listName, isMainWatchlist }) {
  if (document.querySelector('.dialog--roulette')) return; // cegah dialog dobel

  const seenKeys = new Set();
  const dialog = createDialog('dialog--small dialog--roulette');

  const body = document.createElement('div');
  body.className = 'dialog__body';

  const countLabel = `${pool.length} ${pool.length === 1 ? 'title' : 'titles'}`;
  const subtitleText = unwatchedOnly
    ? `Picked from ${pool.length} unwatched ${pool.length === 1 ? 'title' : 'titles'}`
    : `Picked from ${countLabel}`;
  body.appendChild(buildDialogHeader(`Pick from ${listName}`, subtitleText));

  const cardSlot = document.createElement('div');
  cardSlot.className = 'roulette-stage';
  cardSlot.setAttribute('aria-live', 'polite');
  body.appendChild(cardSlot);

  const footer = document.createElement('div');
  footer.className = 'dialog__footer roulette-footer';

  const spinBtn = document.createElement('button');
  spinBtn.type = 'button';
  spinBtn.className = 'btn btn--outline';
  spinBtn.disabled = pool.length <= 1;
  spinBtn.innerHTML =
    '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="23 4 23 10 17 10"></polyline><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"></path></svg>';
  spinBtn.appendChild(document.createTextNode('Spin again'));

  const detailLink = document.createElement('a');
  detailLink.className = 'btn btn--primary';
  detailLink.textContent = 'View details';

  footer.append(spinBtn, detailLink);
  body.appendChild(footer);

  function renderPick(item, animate) {
    if (!item) return;

    const safeType = item.type === 'tv' ? 'tv' : 'movie';
    const detailUrl = `detail.html?id=${encodeURIComponent(item.id)}&type=${safeType}`;
    detailLink.href = detailUrl;

    cardSlot.textContent = '';

    const card = document.createElement('div');
    card.className = `roulette-card${animate ? ' is-spinning' : ''}`;

    const posterLink = document.createElement('a');
    posterLink.className = 'roulette-card__poster';
    posterLink.href = detailUrl;
    posterLink.setAttribute('aria-label', `${item.title || 'Title'}, view details`);

    const posterUrl = item.posterPath ? getImageUrl(item.posterPath, 'posterSmall') : null;
    if (posterUrl) {
      const img = document.createElement('img');
      img.src = posterUrl;
      img.alt = '';
      img.decoding = 'async';
      attachImageFallback(img);
      posterLink.appendChild(img);
    } else {
      const noPoster = document.createElement('div');
      noPoster.className = 'roulette-card__no-poster';
      noPoster.textContent = item.title || 'No poster';
      posterLink.appendChild(noPoster);
    }

    const info = document.createElement('div');
    info.className = 'roulette-card__info';

    const title = document.createElement('h3');
    title.className = 'roulette-card__title';
    title.textContent = item.title || 'Untitled';
    info.appendChild(title);

    const meta = document.createElement('div');
    meta.className = 'roulette-card__meta';

    const typePill = document.createElement('span');
    typePill.className = 'roulette-card__type';
    typePill.textContent = safeType === 'tv' ? 'TV Show' : 'Movie';
    meta.appendChild(typePill);

    if (item.year && item.year !== '-') {
      const year = document.createElement('span');
      year.className = 'roulette-card__year';
      year.textContent = String(item.year);
      meta.appendChild(year);
    }

    if (typeof item.rating === 'number' && item.rating > 0) {
      const formatted = typeof formatRating === 'function' ? formatRating(item.rating) : item.rating.toFixed(1);
      const rating = document.createElement('span');
      rating.className = 'roulette-card__rating';
      rating.setAttribute('aria-label', `Rated ${formatted} out of 10`);
      rating.textContent = `\u2605 ${formatted}`;
      meta.appendChild(rating);
    }

    info.appendChild(meta);

    // tampilkan sinopsis kalau ada, atau catatan pribadi / ringkasan metadata lokal
    const overviewText = typeof item.overview === 'string' ? item.overview.trim() : '';
    const noteText = !overviewText ? readRoulettePersonalNote(item) : '';

    if (overviewText) {
      const overview = document.createElement('p');
      overview.className = 'roulette-card__overview';
      overview.textContent = overviewText;
      info.appendChild(overview);
    } else if (noteText) {
      const note = document.createElement('p');
      note.className = 'roulette-card__overview';
      note.textContent = noteText;
      info.appendChild(note);
    }

    const extraMetaParts = [];
    if (isMainWatchlist) {
      extraMetaParts.push(item.watched ? 'Watched' : 'Not watched yet');
    }
    const personalRating = readPersonalRating(item);
    if (personalRating) {
      extraMetaParts.push(`Your rating: ${personalRating}/10`);
    }
    const cachedRuntime = getCachedRuntime(item);
    if (cachedRuntime) {
      extraMetaParts.push(`${cachedRuntime} min`);
    }
    if (extraMetaParts.length === 0 && !overviewText && !noteText) {
      extraMetaParts.push(`Saved in ${listName}`);
    }

    if (extraMetaParts.length > 0) {
      const submeta = document.createElement('p');
      submeta.className = 'roulette-card__submeta';
      submeta.textContent = extraMetaParts.join(' \u00b7 ');
      info.appendChild(submeta);
    }

    card.append(posterLink, info);
    cardSlot.appendChild(card);
  }

  spinBtn.addEventListener('click', () => {
    const next = pickRouletteItem(pool, seenKeys);
    renderPick(next, true);
    spinBtn.focus();
  });

  renderPick(pickRouletteItem(pool, seenKeys), false);

  dialog.appendChild(body);
  dialog.appendChild(buildDialogCloseButton(dialog));
  dialog.showModal();
}

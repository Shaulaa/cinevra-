/* =========================================================
   CINEVRA - js/compare.js
   Logika halaman Compare & Watch Together:
   - Tab 1: Compare Titles (bandingkan 2 film/TV side by side)
   - Tab 2: Watch Together (cari irisan & gabungan 2 daftar tontonan)
   ========================================================= */

/* =========================================================
   PURE HELPERS (bisa dites langsung lewat Node)
   ========================================================= */

/**
 * Parse token URL seperti "movie:550" atau "tv:1399" jadi { type, id }.
 * Return null kalau formatnya gak valid.
 */
function parseCompareToken(token) {
  if (typeof token !== 'string') return null;
  const trimmed = token.trim().toLowerCase();
  const match = trimmed.match(/^(movie|tv):(\d+)$/);
  if (!match) return null;
  const id = Number(match[2]);
  if (!Number.isSafeInteger(id) || id <= 0) return null;
  return { type: match[1], id };
}

/**
 * Format { type, id } balik ke token URL "movie:550".
 */
function formatCompareToken(item) {
  if (!item || (item.type !== 'movie' && item.type !== 'tv')) return '';
  const id = Number(item.id);
  if (!Number.isSafeInteger(id) || id <= 0) return '';
  return `${item.type}:${id}`;
}

/**
 * Tentukan siapa yang punya rating lebih tinggi antara A dan B.
 * Return 'a', 'b', atau null kalau seri / salah satu belum ada rating valid.
 */
function getRatingWinner(ratingA, ratingB) {
  const a = typeof ratingA === 'number' && Number.isFinite(ratingA) && ratingA > 0 ? ratingA : null;
  const b = typeof ratingB === 'number' && Number.isFinite(ratingB) && ratingB > 0 ? ratingB : null;
  if (a === null || b === null) return null;
  const roundedA = Math.round(a * 10);
  const roundedB = Math.round(b * 10);
  if (roundedA === roundedB) return null;
  return roundedA > roundedB ? 'a' : 'b';
}

/**
 * Format durasi film (menit) atau jumlah season/episode untuk TV show.
 */
function formatCompareLength(item) {
  if (!item) return '-';
  if (item.type === 'movie') {
    const minutes = Number(item.runtime);
    if (!minutes || minutes <= 0) return '-';
    if (typeof formatRuntime === 'function') return formatRuntime(minutes);
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    return h > 0 ? `${h}h ${m}m` : `${m}m`;
  }
  const seasons = Number(item.numberOfSeasons || 0);
  const episodes = Number(item.numberOfEpisodes || 0);
  const parts = [];
  if (seasons > 0) parts.push(`${seasons} ${seasons === 1 ? 'season' : 'seasons'}`);
  if (episodes > 0) parts.push(`${episodes} ${episodes === 1 ? 'episode' : 'episodes'}`);
  return parts.length > 0 ? parts.join(' · ') : '-';
}

/**
 * Ambil daftar watch providers untuk region prioritas:
 * preferredRegion -> 'US' -> 'ID' -> region pertama yang tersedia.
 */
function resolveWatchProviders(providersData, preferredRegion = '') {
  const results = providersData && providersData.results ? providersData.results : null;
  if (!results || typeof results !== 'object') {
    return { region: null, providers: [] };
  }

  const candidates = [];
  if (preferredRegion && typeof preferredRegion === 'string') {
    candidates.push(preferredRegion.toUpperCase());
  }
  if (!candidates.includes('US')) candidates.push('US');
  if (!candidates.includes('ID')) candidates.push('ID');

  const availableKeys = Object.keys(results);
  let chosenRegion = candidates.find((code) => results[code]) || availableKeys[0] || null;
  if (!chosenRegion) return { region: null, providers: [] };

  const entry = results[chosenRegion];
  const buckets = ['flatrate', 'free', 'ads', 'rent', 'buy'];
  const seen = new Set();
  const providers = [];

  buckets.forEach((bucket) => {
    const list = Array.isArray(entry && entry[bucket]) ? entry[bucket] : [];
    list.forEach((provider) => {
      if (!provider || !provider.provider_id || seen.has(provider.provider_id)) return;
      seen.add(provider.provider_id);
      providers.push({
        id: provider.provider_id,
        name: provider.provider_name || 'Unknown',
        logoPath: provider.logo_path || null,
      });
    });
  });

  return { region: chosenRegion, providers: providers.slice(0, 8) };
}

/**
 * Normalisasi data detail + credits + providers dari TMDB jadi objek ringkas
 * yang gampang dirender maupun dites.
 */
function normalizeCompareTitle(type, details, credits, providersData, preferredRegion = '') {
  if (!details || !details.id) return null;
  const mediaType = type === 'tv' ? 'tv' : 'movie';
  const releaseDate = mediaType === 'movie' ? details.release_date : details.first_air_date;
  const year = releaseDate ? String(releaseDate).slice(0, 4) : '-';
  const rawCast = Array.isArray(credits && credits.cast) ? credits.cast : [];
  const topCast = rawCast
    .filter((person) => person && person.name)
    .slice(0, 5)
    .map((person) => ({ id: person.id || null, name: person.name }));

  const genres = Array.isArray(details.genres)
    ? details.genres.map((g) => g && g.name).filter(Boolean)
    : [];

  return {
    id: Number(details.id),
    type: mediaType,
    title: details.title || details.name || 'Untitled',
    tagline: details.tagline || '',
    posterPath: details.poster_path || null,
    rating: typeof details.vote_average === 'number' ? details.vote_average : 0,
    year,
    runtime: details.runtime || 0,
    numberOfSeasons: details.number_of_seasons || 0,
    numberOfEpisodes: details.number_of_episodes || 0,
    genres,
    cast: topCast,
    watchProviders: resolveWatchProviders(providersData, preferredRegion),
  };
}

/**
 * Bangun baris-baris perbandingan terstruktur dari Title A dan Title B.
 */
function buildComparisonRows(titleA, titleB) {
  const ratingA = titleA && titleA.rating > 0 ? titleA.rating : null;
  const ratingB = titleB && titleB.rating > 0 ? titleB.rating : null;
  const ratingWinner = getRatingWinner(ratingA, ratingB);

  return {
    rating: {
      label: 'Rating',
      valueA: ratingA,
      valueB: ratingB,
      textA: ratingA !== null ? `${ratingA.toFixed(1)} / 10` : 'N/A',
      textB: ratingB !== null ? `${ratingB.toFixed(1)} / 10` : 'N/A',
      winner: ratingWinner,
    },
    year: {
      label: 'Release Year',
      valueA: titleA ? (titleA.year || '-') : null,
      valueB: titleB ? (titleB.year || '-') : null,
    },
    length: {
      label: 'Runtime / Episodes',
      valueA: titleA ? formatCompareLength(titleA) : null,
      valueB: titleB ? formatCompareLength(titleB) : null,
    },
    genres: {
      label: 'Genres',
      valueA: titleA ? (Array.isArray(titleA.genres) ? titleA.genres : []) : null,
      valueB: titleB ? (Array.isArray(titleB.genres) ? titleB.genres : []) : null,
    },
    cast: {
      label: 'Top 5 Cast',
      valueA: titleA ? (Array.isArray(titleA.cast) ? titleA.cast.slice(0, 5) : []) : null,
      valueB: titleB ? (Array.isArray(titleB.cast) ? titleB.cast.slice(0, 5) : []) : null,
    },
    providers: {
      label: 'Where to Watch',
      valueA: titleA ? (titleA.watchProviders || { region: null, providers: [] }) : null,
      valueB: titleB ? (titleB.watchProviders || { region: null, providers: [] }) : null,
    },
  };
}

/**
 * Ekstrak hash daftar shared Cinevra dari input user (bisa full URL,
 * "shared.html#v=1&...", "#v=1&...", atau langsung "v=1&...").
 * Return string hash tanpa '#' di depan, atau null kalau gak valid.
 */
function extractSharedHashFromInput(rawInput) {
  if (typeof rawInput !== 'string') return null;
  const trimmed = rawInput.trim();
  if (!trimmed) return null;

  let hashPart = trimmed;
  const hashIndex = trimmed.indexOf('#');
  const queryIndex = trimmed.indexOf('?');
  if (hashIndex !== -1) {
    hashPart = trimmed.slice(hashIndex + 1);
  } else if (queryIndex !== -1) {
    hashPart = trimmed.slice(queryIndex + 1);
  }

  hashPart = hashPart.replace(/^[#?]/, '').trim();
  if (!hashPart) return null;

  // Pastikan minimal ada parameter v= dan i= biar gak nerima URL asal-asalan
  if (!/(^|&)v=/.test(hashPart) || !/(^|&)i=/.test(hashPart)) {
    return null;
  }

  return hashPart;
}

/**
 * Gabung metadata dua item dengan ID & type sama, biar field yang lengkap
 * (judul, poster, rating, year) menang atas item minimalis { id, type }.
 */
function mergeWatchTogetherItem(base, extra) {
  return {
    id: Number(base.id),
    type: base.type,
    title: base.title || extra.title || '',
    posterPath: base.posterPath || extra.posterPath || null,
    rating: typeof base.rating === 'number' && base.rating > 0
      ? base.rating
      : (typeof extra.rating === 'number' ? extra.rating : 0),
    year: base.year || extra.year || '',
  };
}

/**
 * Hitung irisan (shared) dan gabungan tanpa duplikat (combined) dari 2 daftar.
 * @param {Array} listA
 * @param {Array} listB
 * @returns {{ shared: Array, combined: Array }}
 */
function computeWatchTogether(listA = [], listB = []) {
  const mapA = new Map();
  const mapB = new Map();

  const ingest = (list, targetMap) => {
    if (!Array.isArray(list)) return;
    list.forEach((raw) => {
      if (!raw) return;
      const type = raw.type === 'tv' ? 'tv' : raw.type === 'movie' ? 'movie' : null;
      const id = Number(raw.id);
      if (!type || !Number.isSafeInteger(id) || id <= 0) return;
      const key = `${type}:${id}`;
      const normalized = {
        id,
        type,
        title: raw.title || '',
        posterPath: raw.posterPath || null,
        rating: typeof raw.rating === 'number' ? raw.rating : 0,
        year: raw.year ? String(raw.year) : '',
      };
      if (targetMap.has(key)) {
        targetMap.set(key, mergeWatchTogetherItem(targetMap.get(key), normalized));
      } else {
        targetMap.set(key, normalized);
      }
    });
  };

  ingest(listA, mapA);
  ingest(listB, mapB);

  const shared = [];
  const combinedMap = new Map();

  mapA.forEach((itemA, key) => {
    if (mapB.has(key)) {
      const merged = mergeWatchTogetherItem(itemA, mapB.get(key));
      shared.push(merged);
      combinedMap.set(key, merged);
    } else {
      combinedMap.set(key, itemA);
    }
  });

  mapB.forEach((itemB, key) => {
    if (!combinedMap.has(key)) {
      combinedMap.set(key, itemB);
    }
  });

  return {
    shared,
    combined: Array.from(combinedMap.values()),
  };
}

/**
 * Pilih satu judul secara acak: prioritaskan Shared Picks dulu kalau ada,
 * baru fallback ke Combined Pool kalau belum ada yang cocok bareng.
 * @param {Array} shared
 * @param {Array} combined
 * @param {Function} [rng]
 * @returns {{ item: Object, source: 'shared' | 'combined' } | null}
 */
function pickWatchTogetherChoice(shared = [], combined = [], rng = Math.random) {
  const pool = Array.isArray(shared) && shared.length > 0
    ? shared
    : (Array.isArray(combined) && combined.length > 0 ? combined : null);
  if (!pool) return null;

  const source = Array.isArray(shared) && shared.length > 0 ? 'shared' : 'combined';
  const rawRoll = typeof rng === 'function' ? Number(rng()) : Math.random();
  const clamped = Number.isFinite(rawRoll) ? Math.min(Math.max(rawRoll, 0), 0.999999999) : 0;
  const index = Math.floor(clamped * pool.length);
  return { item: pool[index], source };
}

/* =========================================================
   UI STATE & CONTROLLER (khusus browser)
   ========================================================= */

const compareState = {
  activeTab: 'titles',
  slots: {
    a: null,
    b: null,
  },
  loadingSlot: {
    a: false,
    b: false,
  },
  searchControllers: {
    a: null,
    b: null,
  },
  together: {
    a: null, // { name, items }
    b: null,
    shared: [],
    combined: [],
  },
  hydratedCache: new Map(), // key "type:id" -> full card item
};

function getComparePreferredRegion() {
  if (typeof getPreferredWatchRegion === 'function') {
    const region = getPreferredWatchRegion();
    if (region) return region;
  }
  return 'US';
}

/* ---------- TABS ---------- */

function initCompareTabs() {
  const tabs = Array.from(document.querySelectorAll('.compare-tab[role="tab"]'));
  if (tabs.length === 0) return;

  const activateTab = (tabName, { focus = false, updateUrl = true } = {}) => {
    compareState.activeTab = tabName === 'together' ? 'together' : 'titles';
    tabs.forEach((tab) => {
      const isSelected = tab.dataset.tab === compareState.activeTab;
      tab.classList.toggle('is-active', isSelected);
      tab.setAttribute('aria-selected', String(isSelected));
      tab.tabIndex = isSelected ? 0 : -1;
      const panelId = tab.getAttribute('aria-controls');
      const panel = panelId ? document.getElementById(panelId) : null;
      if (panel) panel.hidden = !isSelected;
      if (isSelected && focus) tab.focus();
    });

    if (updateUrl) syncCompareUrl();
  };

  tabs.forEach((tab, index) => {
    tab.addEventListener('click', () => activateTab(tab.dataset.tab));
    tab.addEventListener('keydown', (event) => {
      if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
      event.preventDefault();
      const nextIndex = event.key === 'ArrowRight'
        ? (index + 1) % tabs.length
        : (index - 1 + tabs.length) % tabs.length;
      activateTab(tabs[nextIndex].dataset.tab, { focus: true });
    });
  });

  const params = new URLSearchParams(window.location.search);
  const initialTab = params.get('tab') === 'together' ? 'together' : 'titles';
  activateTab(initialTab, { updateUrl: false });
}

function syncCompareUrl() {
  try {
    const url = new URL(window.location.href);
    const tokenA = formatCompareToken(compareState.slots.a);
    const tokenB = formatCompareToken(compareState.slots.b);

    if (tokenA) url.searchParams.set('a', tokenA);
    else url.searchParams.delete('a');

    if (tokenB) url.searchParams.set('b', tokenB);
    else url.searchParams.delete('b');

    if (compareState.activeTab === 'together') url.searchParams.set('tab', 'together');
    else url.searchParams.delete('tab');

    window.history.replaceState(null, '', url.toString());
  } catch (error) {
    // abaikan kalau history API dibatasi browser
  }
}

/* ---------- TAB 1: COMPARE TITLES ---------- */

function getSlotElements(slot) {
  const upper = slot.toUpperCase();
  return {
    picker: document.querySelector(`.compare-picker[data-slot="${slot}"]`),
    input: document.getElementById(`compareSearch${upper}`),
    dropdown: document.getElementById(`compareDropdown${upper}`),
    list: document.getElementById(`compareDropdownList${upper}`),
    closeBtn: document.querySelector(`[data-close-dropdown="${slot}"]`),
  };
}

function closeCompareDropdown(slot, { restoreFocus = false } = {}) {
  const { input, dropdown } = getSlotElements(slot);
  if (!dropdown) return;
  dropdown.hidden = true;
  if (input) {
    input.setAttribute('aria-expanded', 'false');
    if (restoreFocus) input.focus();
  }
}

function openCompareDropdown(slot) {
  const other = slot === 'a' ? 'b' : 'a';
  closeCompareDropdown(other);
  const { input, dropdown } = getSlotElements(slot);
  if (!dropdown) return;
  dropdown.hidden = false;
  if (input) input.setAttribute('aria-expanded', 'true');
}

function renderDropdownStatus(slot, message) {
  const { list } = getSlotElements(slot);
  if (!list) return;
  list.innerHTML = '';
  const p = document.createElement('p');
  p.className = 'compare-dropdown__status';
  p.textContent = message;
  list.appendChild(p);
  openCompareDropdown(slot);
}

function renderDropdownResults(slot, results) {
  const { list } = getSlotElements(slot);
  if (!list) return;
  list.innerHTML = '';

  if (results.length === 0) {
    renderDropdownStatus(slot, 'No matching movies or TV shows found.');
    return;
  }

  results.slice(0, 8).forEach((entry) => {
    const type = entry.media_type === 'tv' ? 'tv' : 'movie';
    const title = entry.title || entry.name || 'Untitled';
    const dateStr = type === 'movie' ? entry.release_date : entry.first_air_date;
    const year = dateStr ? String(dateStr).slice(0, 4) : 'TBA';
    const rating = entry.vote_average ? entry.vote_average.toFixed(1) : 'N/A';

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'compare-dropdown__item';

    const posterUrl = entry.poster_path && typeof getImageUrl === 'function'
      ? getImageUrl(entry.poster_path, 'posterTiny')
      : null;

    if (posterUrl) {
      const img = document.createElement('img');
      img.className = 'compare-dropdown__thumb';
      img.src = posterUrl;
      img.alt = '';
      img.loading = 'lazy';
      if (typeof attachImageFallback === 'function') attachImageFallback(img);
      btn.appendChild(img);
    } else {
      const placeholder = document.createElement('span');
      placeholder.className = 'compare-dropdown__thumb compare-dropdown__thumb--empty';
      placeholder.textContent = Array.from(title)[0] || '?';
      btn.appendChild(placeholder);
    }

    const info = document.createElement('span');
    info.className = 'compare-dropdown__info';

    const nameEl = document.createElement('span');
    nameEl.className = 'compare-dropdown__name';
    nameEl.textContent = title;

    const metaEl = document.createElement('span');
    metaEl.className = 'compare-dropdown__meta';
    metaEl.textContent = `${type === 'tv' ? 'TV Show' : 'Movie'} · ${year} · ★ ${rating}`;

    info.append(nameEl, metaEl);
    btn.appendChild(info);

    btn.addEventListener('click', () => {
      closeCompareDropdown(slot);
      const { input } = getSlotElements(slot);
      if (input) input.value = title;
      selectCompareTitle(slot, type, entry.id);
    });

    list.appendChild(btn);
  });

  openCompareDropdown(slot);
}

function initComparePickers() {
  ['a', 'b'].forEach((slot) => {
    const { input, closeBtn } = getSlotElements(slot);
    if (!input) return;

    const runSearch = debounce(async (rawQuery) => {
      const query = rawQuery.trim();
      if (query.length < 2) {
        closeCompareDropdown(slot);
        return;
      }

      if (compareState.searchControllers[slot]) {
        compareState.searchControllers[slot].abort();
      }
      const controller = new AbortController();
      compareState.searchControllers[slot] = controller;

      renderDropdownStatus(slot, 'Searching...');

      try {
        const data = await searchMulti(query, 1, controller.signal);
        const filtered = (data && Array.isArray(data.results) ? data.results : []).filter(
          (item) => item && (item.media_type === 'movie' || item.media_type === 'tv')
        );
        renderDropdownResults(slot, filtered);
      } catch (error) {
        if (error && error.name === 'AbortError') return;
        console.error('Gagal mencari judul untuk compare:', error);
        renderDropdownStatus(slot, 'Search failed. Please try again.');
      }
    }, 300);

    input.addEventListener('input', () => {
      runSearch(input.value);
    });

    input.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        closeCompareDropdown(slot, { restoreFocus: true });
      }
    });

    if (closeBtn) {
      closeBtn.addEventListener('click', () => {
        closeCompareDropdown(slot, { restoreFocus: true });
      });
    }
  });

  // Tutup dropdown saat klik di luar picker atau tekan Escape secara global
  document.addEventListener('click', (event) => {
    ['a', 'b'].forEach((slot) => {
      const { picker, dropdown } = getSlotElements(slot);
      if (!dropdown || dropdown.hidden) return;
      if (picker && !picker.contains(event.target)) {
        closeCompareDropdown(slot);
      }
    });
  });

  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    ['a', 'b'].forEach((slot) => {
      const { dropdown } = getSlotElements(slot);
      if (dropdown && !dropdown.hidden) {
        closeCompareDropdown(slot, { restoreFocus: true });
      }
    });
  });

  const swapBtn = document.getElementById('swapTitlesBtn');
  if (swapBtn) {
    swapBtn.addEventListener('click', () => {
      const prevA = compareState.slots.a;
      compareState.slots.a = compareState.slots.b;
      compareState.slots.b = prevA;
      const inputA = getSlotElements('a').input;
      const inputB = getSlotElements('b').input;
      if (inputA) inputA.value = compareState.slots.a ? compareState.slots.a.title : '';
      if (inputB) inputB.value = compareState.slots.b ? compareState.slots.b.title : '';
      syncCompareUrl();
      renderCompareBoard();
    });
  }

  const copyBtn = document.getElementById('copyCompareLinkBtn');
  if (copyBtn) {
    copyBtn.addEventListener('click', async () => {
      syncCompareUrl();
      const shareUrl = window.location.href;
      try {
        await navigator.clipboard.writeText(shareUrl);
        if (typeof showToast === 'function') showToast('Comparison link copied');
      } catch (error) {
        if (typeof showToast === 'function') showToast('Could not copy link');
      }
    });
  }
}

async function selectCompareTitle(slot, type, id) {
  compareState.loadingSlot[slot] = true;
  renderCompareBoard();

  try {
    const isTV = type === 'tv';
    const [details, credits, providers] = await Promise.all([
      isTV ? fetchTVDetails(id) : fetchMovieDetails(id),
      (isTV ? fetchTVCredits(id) : fetchMovieCredits(id)).catch(() => null),
      (isTV ? fetchTVWatchProviders(id) : fetchMovieWatchProviders(id)).catch(() => null),
    ]);

    const normalized = normalizeCompareTitle(
      type,
      details,
      credits,
      providers,
      getComparePreferredRegion()
    );

    compareState.slots[slot] = normalized;
    const { input } = getSlotElements(slot);
    if (input && normalized) input.value = normalized.title;
  } catch (error) {
    console.error(`Gagal memuat detail Title ${slot.toUpperCase()}:`, error);
    if (typeof showToast === 'function') showToast('Could not load title details');
  } finally {
    compareState.loadingSlot[slot] = false;
    syncCompareUrl();
    renderCompareBoard();
  }
}

function clearCompareSlot(slot) {
  compareState.slots[slot] = null;
  const { input } = getSlotElements(slot);
  if (input) input.value = '';
  syncCompareUrl();
  renderCompareBoard();
}

function buildCompareHero(slot, item, isLoading) {
  const hero = document.createElement('div');
  hero.className = 'compare-hero';

  if (isLoading) {
    hero.classList.add('compare-hero--empty');
    const loadingText = document.createElement('p');
    loadingText.textContent = `Loading Title ${slot.toUpperCase()}...`;
    hero.appendChild(loadingText);
    return hero;
  }

  if (!item) {
    hero.classList.add('compare-hero--empty');
    const placeholder = document.createElement('p');
    placeholder.textContent = `Pick Title ${slot.toUpperCase()} above to compare`;
    hero.appendChild(placeholder);
    return hero;
  }

  const detailUrl = `detail.html?id=${item.id}&type=${item.type}`;

  const posterLink = document.createElement('a');
  posterLink.className = 'compare-hero__poster-link';
  posterLink.href = detailUrl;
  posterLink.setAttribute('aria-label', item.title);

  const posterUrl = item.posterPath && typeof getImageUrl === 'function'
    ? getImageUrl(item.posterPath, 'posterSmall')
    : null;

  if (posterUrl) {
    const img = document.createElement('img');
    img.className = 'compare-hero__poster';
    img.src = posterUrl;
    img.alt = '';
    if (typeof attachImageFallback === 'function') attachImageFallback(img);
    posterLink.appendChild(img);
  } else {
    const noPoster = document.createElement('div');
    noPoster.className = 'compare-hero__no-poster';
    noPoster.textContent = item.title;
    posterLink.appendChild(noPoster);
  }

  const body = document.createElement('div');
  body.className = 'compare-hero__body';

  const typeBadge = document.createElement('span');
  typeBadge.className = 'compare-hero__type';
  typeBadge.textContent = item.type === 'tv' ? 'TV Show' : 'Movie';

  const titleLink = document.createElement('a');
  titleLink.className = 'compare-hero__title-link';
  titleLink.href = detailUrl;

  const titleEl = document.createElement('h2');
  titleEl.className = 'compare-hero__title';
  titleEl.textContent = item.title;
  titleLink.appendChild(titleEl);

  body.append(typeBadge, titleLink);

  if (item.tagline) {
    const tagline = document.createElement('p');
    tagline.className = 'compare-hero__tagline';
    tagline.textContent = item.tagline;
    body.appendChild(tagline);
  }

  const actions = document.createElement('div');
  actions.className = 'compare-hero__actions';

  const openLink = document.createElement('a');
  openLink.className = 'btn btn--ghost';
  openLink.href = detailUrl;
  openLink.textContent = 'View details';

  const clearBtn = document.createElement('button');
  clearBtn.type = 'button';
  clearBtn.className = 'btn btn--outline';
  clearBtn.textContent = 'Clear';
  clearBtn.addEventListener('click', () => clearCompareSlot(slot));

  actions.append(openLink, clearBtn);
  body.appendChild(actions);

  hero.append(posterLink, body);
  return hero;
}

function buildRatingCell(text, isWinner, hasTitle) {
  const cell = document.createElement('div');
  cell.className = 'compare-row__cell';
  if (!hasTitle) {
    cell.classList.add('compare-row__cell--muted');
    cell.textContent = '—';
    return cell;
  }

  const wrap = document.createElement('span');
  wrap.className = `compare-rating${isWinner ? ' is-winner' : ''}`;

  const star = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  star.setAttribute('viewBox', '0 0 24 24');
  star.setAttribute('aria-hidden', 'true');
  star.setAttribute('class', 'compare-rating__star');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', 'M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z');
  star.appendChild(path);

  wrap.append(star, document.createTextNode(text));

  if (isWinner) {
    const badge = document.createElement('span');
    badge.className = 'compare-rating__badge';
    badge.textContent = 'Higher';
    wrap.appendChild(badge);
  }

  cell.appendChild(wrap);
  return cell;
}

function buildTextCell(value) {
  const cell = document.createElement('div');
  cell.className = 'compare-row__cell';
  if (!value) {
    cell.classList.add('compare-row__cell--muted');
    cell.textContent = '—';
    return cell;
  }
  cell.textContent = value;
  return cell;
}

function buildGenresCell(genres) {
  const cell = document.createElement('div');
  cell.className = 'compare-row__cell';
  if (!genres) {
    cell.classList.add('compare-row__cell--muted');
    cell.textContent = '—';
    return cell;
  }
  if (genres.length === 0) {
    cell.classList.add('compare-row__cell--muted');
    cell.textContent = 'No genres listed';
    return cell;
  }
  const list = document.createElement('div');
  list.className = 'compare-chip-list';
  genres.forEach((name) => {
    const chip = document.createElement('span');
    chip.className = 'compare-chip';
    chip.textContent = name;
    list.appendChild(chip);
  });
  cell.appendChild(list);
  return cell;
}

function buildCastCell(cast) {
  const cell = document.createElement('div');
  cell.className = 'compare-row__cell';
  if (!cast) {
    cell.classList.add('compare-row__cell--muted');
    cell.textContent = '—';
    return cell;
  }
  if (cast.length === 0) {
    cell.classList.add('compare-row__cell--muted');
    cell.textContent = 'Cast unavailable';
    return cell;
  }
  const list = document.createElement('div');
  list.className = 'compare-chip-list';
  cast.forEach((person) => {
    const el = person.id ? document.createElement('a') : document.createElement('span');
    el.className = 'compare-chip';
    if (person.id) el.href = `person.html?id=${person.id}`;
    el.textContent = person.name;
    list.appendChild(el);
  });
  cell.appendChild(list);
  return cell;
}

function buildProvidersCell(providerInfo) {
  const cell = document.createElement('div');
  cell.className = 'compare-row__cell';
  if (!providerInfo) {
    cell.classList.add('compare-row__cell--muted');
    cell.textContent = '—';
    return cell;
  }

  const providers = Array.isArray(providerInfo.providers) ? providerInfo.providers : [];
  if (providers.length === 0) {
    cell.classList.add('compare-row__cell--muted');
    cell.textContent = 'No streaming info available';
    return cell;
  }

  if (providerInfo.region) {
    const regionLabel = document.createElement('span');
    regionLabel.className = 'compare-provider__region';
    regionLabel.textContent = `Region: ${providerInfo.region}`;
    cell.appendChild(regionLabel);
  }

  const list = document.createElement('div');
  list.className = 'compare-chip-list';
  providers.forEach((provider) => {
    const chip = document.createElement('span');
    chip.className = 'compare-chip';
    if (provider.logoPath && typeof getImageUrl === 'function') {
      const img = document.createElement('img');
      img.className = 'compare-provider__logo';
      img.src = getImageUrl(provider.logoPath, 'providerLogo');
      img.alt = '';
      img.loading = 'lazy';
      chip.appendChild(img);
    }
    chip.appendChild(document.createTextNode(provider.name));
    list.appendChild(chip);
  });

  cell.appendChild(list);
  return cell;
}

function buildCompareRow(labelText, cellA, cellB) {
  const row = document.createElement('div');
  row.className = 'compare-row';
  const label = document.createElement('div');
  label.className = 'compare-row__label';
  label.textContent = labelText;
  row.append(label, cellA, cellB);
  return row;
}

function renderCompareBoard() {
  const board = document.getElementById('compareBoard');
  const toolbar = document.getElementById('compareToolbar');
  if (!board) return;

  const titleA = compareState.slots.a;
  const titleB = compareState.slots.b;
  const anyLoading = compareState.loadingSlot.a || compareState.loadingSlot.b;
  const hasAny = Boolean(titleA || titleB);

  if (toolbar) toolbar.hidden = !hasAny;

  board.innerHTML = '';

  if (!hasAny && !anyLoading) {
    const empty = document.createElement('div');
    empty.className = 'state-block compare-empty';
    const heading = document.createElement('h2');
    heading.className = 'state-block__title';
    heading.textContent = 'Pick two titles to compare';
    const desc = document.createElement('p');
    desc.className = 'state-block__desc';
    desc.textContent = 'Search for any movie or TV show above to see ratings, runtime, genres, cast, and streaming options side by side.';
    empty.append(heading, desc);
    board.appendChild(empty);
    return;
  }

  const card = document.createElement('div');
  card.className = 'compare-card';

  const heroes = document.createElement('div');
  heroes.className = 'compare-heroes';
  heroes.append(
    buildCompareHero('a', titleA, compareState.loadingSlot.a),
    buildCompareHero('b', titleB, compareState.loadingSlot.b)
  );
  card.appendChild(heroes);

  const rowsData = buildComparisonRows(titleA, titleB);
  const rowsWrap = document.createElement('div');
  rowsWrap.className = 'compare-rows';

  rowsWrap.append(
    buildCompareRow(
      rowsData.rating.label,
      buildRatingCell(rowsData.rating.textA, rowsData.rating.winner === 'a', Boolean(titleA)),
      buildRatingCell(rowsData.rating.textB, rowsData.rating.winner === 'b', Boolean(titleB))
    ),
    buildCompareRow(
      rowsData.year.label,
      buildTextCell(rowsData.year.valueA),
      buildTextCell(rowsData.year.valueB)
    ),
    buildCompareRow(
      rowsData.length.label,
      buildTextCell(rowsData.length.valueA),
      buildTextCell(rowsData.length.valueB)
    ),
    buildCompareRow(
      rowsData.genres.label,
      buildGenresCell(rowsData.genres.valueA),
      buildGenresCell(rowsData.genres.valueB)
    ),
    buildCompareRow(
      rowsData.cast.label,
      buildCastCell(rowsData.cast.valueA),
      buildCastCell(rowsData.cast.valueB)
    ),
    buildCompareRow(
      rowsData.providers.label,
      buildProvidersCell(rowsData.providers.valueA),
      buildProvidersCell(rowsData.providers.valueB)
    )
  );

  card.appendChild(rowsWrap);
  board.appendChild(card);
}

async function hydrateCompareFromUrl() {
  const params = new URLSearchParams(window.location.search);
  const tokenA = parseCompareToken(params.get('a'));
  const tokenB = parseCompareToken(params.get('b'));

  const jobs = [];
  if (tokenA) jobs.push(selectCompareTitle('a', tokenA.type, tokenA.id));
  if (tokenB) jobs.push(selectCompareTitle('b', tokenB.type, tokenB.id));
  if (jobs.length > 0) await Promise.all(jobs);
}

/* ---------- TAB 2: WATCH TOGETHER ---------- */

function getOwnedListsForSelect() {
  const watchlist = typeof getWatchlist === 'function' ? getWatchlist() : [];
  const customLists = typeof getCustomLists === 'function' ? getCustomLists() : [];
  return [
    { id: 'watchlist', name: 'My Watchlist', items: watchlist },
    ...customLists.map((list) => ({ id: list.id, name: list.name, items: list.items || [] })),
  ];
}

function populateTogetherSelects() {
  const owned = getOwnedListsForSelect();
  ['a', 'b'].forEach((side) => {
    const select = document.getElementById(`togetherSelect${side.toUpperCase()}`);
    if (!select) return;
    const prevValue = select.value;
    select.innerHTML = '';

    const placeholder = document.createElement('option');
    placeholder.value = '';
    placeholder.textContent = 'Select a list...';
    select.appendChild(placeholder);

    owned.forEach((list) => {
      const opt = document.createElement('option');
      opt.value = list.id;
      const count = list.items.length;
      opt.textContent = `${list.name} (${count} ${count === 1 ? 'title' : 'titles'})`;
      select.appendChild(opt);
    });

    if (prevValue && owned.some((l) => l.id === prevValue)) {
      select.value = prevValue;
    }
  });
}

function setTogetherStatus(side, message, stateClass = '') {
  const el = document.getElementById(`togetherStatus${side.toUpperCase()}`);
  if (!el) return;
  el.textContent = message;
  el.className = `together-source__status${stateClass ? ` ${stateClass}` : ''}`;
}

function initWatchTogether() {
  populateTogetherSelects();

  ['a', 'b'].forEach((side) => {
    const upper = side.toUpperCase();
    const select = document.getElementById(`togetherSelect${upper}`);
    const urlInput = document.getElementById(`togetherUrl${upper}`);
    const loadBtn = document.getElementById(`togetherLoad${upper}`);

    if (select) {
      select.addEventListener('change', () => {
        const chosenId = select.value;
        if (urlInput) urlInput.value = '';
        if (!chosenId) {
          compareState.together[side] = null;
          setTogetherStatus(side, '');
          updateWatchTogetherResults();
          return;
        }
        const owned = getOwnedListsForSelect();
        const found = owned.find((l) => l.id === chosenId);
        if (!found) return;
        compareState.together[side] = { name: found.name, items: found.items };
        setTogetherStatus(side, `Loaded "${found.name}" (${found.items.length} titles)`, 'is-ok');
        updateWatchTogetherResults();
      });
    }

    const loadSharedFromInput = () => {
      if (!urlInput) return;
      const hash = extractSharedHashFromInput(urlInput.value);
      if (!hash) {
        setTogetherStatus(side, 'Paste a valid Cinevra shared list link (shared.html#v=1&...).', 'is-error');
        return;
      }
      const decoded = typeof decodeURLToListData === 'function' ? decodeURLToListData(`#${hash}`) : null;
      if (!decoded || !Array.isArray(decoded.items) || decoded.items.length === 0) {
        setTogetherStatus(side, 'Could not read that shared list link.', 'is-error');
        return;
      }
      if (select) select.value = '';
      compareState.together[side] = { name: decoded.name, items: decoded.items };
      setTogetherStatus(side, `Loaded shared list "${decoded.name}" (${decoded.items.length} titles)`, 'is-ok');
      updateWatchTogetherResults();
    };

    if (loadBtn) {
      loadBtn.addEventListener('click', loadSharedFromInput);
    }
    if (urlInput) {
      urlInput.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          loadSharedFromInput();
        }
      });
    }
  });

  const pickBtn = document.getElementById('pickForUsBtn');
  if (pickBtn) {
    pickBtn.addEventListener('click', () => {
      const pick = pickWatchTogetherChoice(compareState.together.shared, compareState.together.combined);
      renderTogetherSpotlight(pick);
    });
  }

  // Refresh dropdown kalau watchlist/custom lists berubah di tab/cloud
  window.addEventListener('watchlist:change', populateTogetherSelects);
  window.addEventListener('lists:change', populateTogetherSelects);
}

/**
 * Lengkapi item yang cuma punya { id, type } (dari shared URL) lewat TMDB API
 * supaya bisa dirender lengkap pakai createMovieCard().
 */
async function hydrateWatchTogetherItems(items) {
  const needsFetch = items.filter((item) => {
    const key = `${item.type}:${item.id}`;
    return !item.title && !compareState.hydratedCache.has(key);
  });

  if (needsFetch.length > 0) {
    const BATCH_SIZE = 6;
    for (let i = 0; i < needsFetch.length; i += BATCH_SIZE) {
      const batch = needsFetch.slice(i, i + BATCH_SIZE);
      await Promise.all(
        batch.map(async (item) => {
          const key = `${item.type}:${item.id}`;
          try {
            const details = item.type === 'tv'
              ? await fetchTVDetails(item.id)
              : await fetchMovieDetails(item.id);
            const dateStr = item.type === 'tv' ? details.first_air_date : details.release_date;
            compareState.hydratedCache.set(key, {
              id: item.id,
              type: item.type,
              title: details.title || details.name || 'Untitled',
              posterPath: details.poster_path || null,
              rating: typeof details.vote_average === 'number' ? details.vote_average : 0,
              year: dateStr ? String(dateStr).slice(0, 4) : '-',
            });
          } catch (error) {
            compareState.hydratedCache.set(key, {
              id: item.id,
              type: item.type,
              title: `${item.type === 'tv' ? 'TV' : 'Movie'} #${item.id}`,
              posterPath: null,
              rating: 0,
              year: '-',
            });
          }
        })
      );
    }
  }

  return items.map((item) => {
    const key = `${item.type}:${item.id}`;
    if (item.title) return item;
    return compareState.hydratedCache.get(key) || {
      ...item,
      title: `${item.type === 'tv' ? 'TV' : 'Movie'} #${item.id}`,
      year: '-',
    };
  });
}

function renderTogetherSpotlight(pick) {
  const spotlight = document.getElementById('togetherSpotlight');
  if (!spotlight) return;
  spotlight.innerHTML = '';

  if (!pick || !pick.item) {
    spotlight.hidden = true;
    return;
  }

  const item = pick.item;
  const detailUrl = `detail.html?id=${item.id}&type=${item.type}`;

  const posterUrl = item.posterPath && typeof getImageUrl === 'function'
    ? getImageUrl(item.posterPath, 'posterSmall')
    : null;
  if (posterUrl) {
    const img = document.createElement('img');
    img.className = 'together-spotlight__poster';
    img.src = posterUrl;
    img.alt = '';
    if (typeof attachImageFallback === 'function') attachImageFallback(img);
    spotlight.appendChild(img);
  }

  const body = document.createElement('div');
  body.className = 'together-spotlight__body';

  const kicker = document.createElement('span');
  kicker.className = 'together-spotlight__kicker';
  kicker.textContent = pick.source === 'shared' ? 'Picked from Shared Picks' : 'Picked from Combined Pool';

  const titleLink = document.createElement('a');
  titleLink.href = detailUrl;
  const titleEl = document.createElement('h3');
  titleEl.className = 'together-spotlight__title';
  titleEl.textContent = item.title || 'Untitled';
  titleLink.appendChild(titleEl);

  const meta = document.createElement('p');
  meta.className = 'together-spotlight__meta';
  const ratingText = item.rating > 0 ? `★ ${item.rating.toFixed(1)}` : 'N/A';
  meta.textContent = `${item.type === 'tv' ? 'TV Show' : 'Movie'} · ${item.year || '-'} · ${ratingText}`;

  const actions = document.createElement('div');
  actions.className = 'together-spotlight__actions';

  const openBtn = document.createElement('a');
  openBtn.className = 'btn btn--primary';
  openBtn.href = detailUrl;
  openBtn.textContent = 'Open details';

  const rerollBtn = document.createElement('button');
  rerollBtn.type = 'button';
  rerollBtn.className = 'btn btn--outline';
  rerollBtn.textContent = 'Pick again';
  rerollBtn.addEventListener('click', () => {
    const next = pickWatchTogetherChoice(compareState.together.shared, compareState.together.combined);
    renderTogetherSpotlight(next);
  });

  actions.append(openBtn, rerollBtn);
  body.append(kicker, titleLink, meta, actions);

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'together-spotlight__close';
  closeBtn.setAttribute('aria-label', 'Close pick');
  closeBtn.innerHTML = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>';
  closeBtn.addEventListener('click', () => {
    spotlight.hidden = true;
  });

  spotlight.append(body, closeBtn);
  spotlight.hidden = false;
}

function buildTogetherSection(headingText, badgeText, items, emptyMessage) {
  const section = document.createElement('section');
  section.className = 'together-section';

  const head = document.createElement('div');
  head.className = 'together-section__head';

  const heading = document.createElement('h2');
  heading.className = 'together-section__title';
  heading.textContent = headingText;

  const badge = document.createElement('span');
  badge.className = 'together-badge';
  badge.textContent = badgeText;

  head.append(heading, badge);
  section.appendChild(head);

  if (items.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'together-section__empty';
    empty.textContent = emptyMessage;
    section.appendChild(empty);
    return section;
  }

  const grid = document.createElement('div');
  grid.className = 'card-grid';
  items.forEach((item) => {
    if (typeof createMovieCard === 'function') {
      grid.appendChild(createMovieCard(item));
    }
  });
  section.appendChild(grid);
  return section;
}

let togetherRenderVersion = 0;

async function updateWatchTogetherResults() {
  const summary = document.getElementById('togetherSummary');
  const resultsEl = document.getElementById('togetherResults');
  const sharedCountEl = document.getElementById('togetherSharedCount');
  const combinedCountEl = document.getElementById('togetherCombinedCount');
  const pickBtn = document.getElementById('pickForUsBtn');
  const spotlight = document.getElementById('togetherSpotlight');

  if (!resultsEl) return;
  if (spotlight) spotlight.hidden = true;

  const listA = compareState.together.a;
  const listB = compareState.together.b;

  if (!listA || !listB) {
    if (summary) summary.hidden = true;
    resultsEl.innerHTML = '';
    const empty = document.createElement('div');
    empty.className = 'state-block compare-empty';
    const title = document.createElement('h2');
    title.className = 'state-block__title';
    title.textContent = 'Pick two lists to combine';
    const desc = document.createElement('p');
    desc.className = 'state-block__desc';
    desc.textContent = 'Select two of your saved lists or paste a friend\'s Cinevra shared list link to see what overlaps.';
    empty.append(title, desc);
    resultsEl.appendChild(empty);
    return;
  }

  const version = ++togetherRenderVersion;
  const { shared, combined } = computeWatchTogether(listA.items, listB.items);

  if (summary) summary.hidden = false;
  if (sharedCountEl) {
    sharedCountEl.textContent = `${shared.length} Shared ${shared.length === 1 ? 'Pick' : 'Picks'}`;
  }
  if (combinedCountEl) {
    combinedCountEl.textContent = `${combined.length} Combined Pool`;
  }
  if (pickBtn) pickBtn.disabled = combined.length === 0;

  resultsEl.innerHTML = '';
  const loading = document.createElement('p');
  loading.className = 'together-section__empty';
  loading.textContent = 'Loading titles...';
  resultsEl.appendChild(loading);

  const hydratedCombined = await hydrateWatchTogetherItems(combined);
  if (version !== togetherRenderVersion) return;

  const hydratedMap = new Map(hydratedCombined.map((item) => [`${item.type}:${item.id}`, item]));
  const hydratedShared = shared.map((item) => hydratedMap.get(`${item.type}:${item.id}`) || item);

  compareState.together.shared = hydratedShared;
  compareState.together.combined = hydratedCombined;

  resultsEl.innerHTML = '';
  resultsEl.append(
    buildTogetherSection(
      'Shared Picks',
      `${hydratedShared.length} in both lists`,
      hydratedShared,
      'No titles appear in both lists yet. Try picking from the combined pool below!'
    ),
    buildTogetherSection(
      'Combined Pool',
      `${hydratedCombined.length} unique titles`,
      hydratedCombined,
      'Both selected lists are empty.'
    )
  );
}

/* ---------- INIT ---------- */

if (typeof document !== 'undefined') {
  document.addEventListener('DOMContentLoaded', () => {
    initCompareTabs();
    initComparePickers();
    initWatchTogether();
    hydrateCompareFromUrl();
  });
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    parseCompareToken,
    formatCompareToken,
    getRatingWinner,
    formatCompareLength,
    resolveWatchProviders,
    normalizeCompareTitle,
    buildComparisonRows,
    extractSharedHashFromInput,
    computeWatchTogether,
    pickWatchTogetherChoice,
  };
}

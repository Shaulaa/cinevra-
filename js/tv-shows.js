/* =========================================================
  CINEVRA - js/tv-shows.js
   Logic khusus untuk tv-shows.html.
   Strukturnya mirip movies.js, bedanya:
   - pakai endpoint TMDB untuk TV (/discover/tv, /genre/tv/list)
   - field judul & tanggal TV Show namanya "name" & "first_air_date"
     (bukan "title" & "release_date" seperti di movie)
   ========================================================= */

const tvState = {
  page: 1,
  totalPages: 1,
  watchRegion: '',
  providerId: '',
  genreIds: [],
  year: '',
  sortBy: 'popularity.desc',
  searchQuery: '',
  list: '', // kategori dari tombol See all di home ('trending')
};

// kategori yang pakai endpoint TMDB sendiri, jadi filter genre/tahun/sort gak berlaku
const TV_LISTS = {
  trending: {
    title: 'Trending TV Shows',
    subtitle: 'TV shows everyone is watching this week',
  },
};

/**
 * Menentukan judul dan subjudul banner sesuai kondisi halaman.
 */
function getTVHeading() {
  if (tvState.searchQuery) {
    return { title: 'Search results', subtitle: `Showing results for "${tvState.searchQuery}"` };
  }
  if (TV_LISTS[tvState.list]) return TV_LISTS[tvState.list];
  return {
    title: 'Popular TV Shows',
    subtitle: 'Explore TV shows from around the world, from drama to animation',
  };
}

function syncTVQueryState() {
  const params = new URLSearchParams();
  params.set('country', tvState.watchRegion);
  if (tvState.providerId) params.set('platform', tvState.providerId);
  if (tvState.searchQuery) params.set('search', tvState.searchQuery);
  if (!tvState.searchQuery && tvState.list) params.set('list', tvState.list);
  if (tvState.genreIds.length) params.set('genre', tvState.genreIds.join(','));
  if (tvState.year) params.set('year', tvState.year);
  if (tvState.sortBy && tvState.sortBy !== 'popularity.desc') params.set('sort', tvState.sortBy);

  const queryString = params.toString();
  const nextUrl = `${window.location.pathname}${queryString ? `?${queryString}` : ''}`;
  window.history.replaceState({}, '', nextUrl);
}

let syncTVStreaming = () => {};
// backdrop banner diminta duluan tanpa nunggu sesi akun siap
fetchTrendingTV('week').catch(() => {});

CinevraCloud.boot( () => {
  const params = new URLSearchParams(window.location.search);
  const savedRegion = typeof getPreferredWatchRegion === 'function' ? getPreferredWatchRegion() : '';
  tvState.watchRegion = params.has('country') ? params.get('country') : (params.has('search') || params.has('list') ? '' : (savedRegion || 'ID'));
  tvState.providerId = /^\d+$/.test(params.get('platform') || '') ? params.get('platform') : '';
  syncTVStreaming = initStreamingFilters({ type: 'tv', state: tvState, onChange: () => {
    tvState.page = 1;
    syncTVQueryState();
    setupTVSearchMode();
    loadTVShows({ reset: true });
  } });
  tvState.searchQuery = params.get('search') || '';
  const urlGenre = params.get('genre');
  if (urlGenre) tvState.genreIds = urlGenre.split(',').filter(Boolean);
  tvState.year = params.get('year') || '';
  tvState.sortBy = params.get('sort') || 'popularity.desc';
  const urlList = params.get('list');
  if (TV_LISTS[urlList]) tvState.list = urlList;

  setupTVSearchMode();
  initGenreMultiSelect({
    fetchGenres: fetchTVGenres,
    initialIds: tvState.genreIds,
    onChange: (ids) => {
      tvState.genreIds = ids;
      tvState.page = 1;
      syncTVQueryState();
      loadTVShows({ reset: true });
    },
  });
  populateYearFilter(document.getElementById('yearFilter'));
  // pilihan dari URL harus kelihatan di dropdown, bukan cuma masuk ke state
  document.getElementById('yearFilter').value = tvState.year;
  document.getElementById('sortFilter').value = tvState.sortBy;
  bindTVFilterEvents();
  loadTVShows({ reset: true });
  loadListHeroBackdrop();

  const loadMoreBtn = document.getElementById('loadMoreBtn');
  loadMoreBtn.addEventListener('click', () => {
    tvState.page += 1;
    loadTVShows({ reset: false });
  });
  initInfiniteScroll(loadMoreBtn);
});

/**
 * Mengisi backdrop di banner atas halaman dengan gambar dari
 * salah satu TV show trending.
 */
async function loadListHeroBackdrop() {
  try {
    const data = await fetchTrendingTV('week');
    const show = (data.results || []).find((s) => s.backdrop_path);
    if (!show) return;

    const hero = document.getElementById('listHero');
    const backdrop = document.createElement('div');
    backdrop.className = 'list-hero__backdrop';
    const img = document.createElement('img');
    img.src = getImageUrl(show.backdrop_path, 'backdrop');
    img.alt = '';
    attachImageFallback(img);
    backdrop.appendChild(img);
    hero.prepend(backdrop);
  } catch (error) {
    console.error('Gagal memuat backdrop hero:', error);
  }
}

function setupTVSearchMode() {
  syncTVStreaming();
  const pageSearchInput = document.getElementById('pageSearchInput');
  const pageSearchClearBtn = document.getElementById('pageSearchClearBtn');
  const isSearchActive = Boolean(tvState.searchQuery);
  const isFilterLocked = isSearchActive || Boolean(TV_LISTS[tvState.list]);

  if (pageSearchInput) {
    pageSearchInput.value = tvState.searchQuery;
  }

  if (pageSearchClearBtn) {
    pageSearchClearBtn.hidden = !isSearchActive;
  }

  const heading = getTVHeading();
  document.getElementById('pageTitle').textContent = heading.title;
  document.getElementById('pageSubtitle').textContent = heading.subtitle;

  document.getElementById('genreToggle').disabled = isFilterLocked;
  document.getElementById('yearFilter').disabled = isFilterLocked;
  document.getElementById('sortFilter').disabled = isFilterLocked;

  const searchInput = document.querySelector('.navbar__search input');
  if (isSearchActive && searchInput) searchInput.value = tvState.searchQuery;
}

function bindTVFilterEvents() {
  const pageSearchInput = document.getElementById('pageSearchInput');
  const pageSearchClearBtn = document.getElementById('pageSearchClearBtn');

  if (pageSearchInput) {
    let searchTimer = null;
    pageSearchInput.addEventListener('input', () => {
      const nextQuery = pageSearchInput.value.trim();
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => {
        tvState.searchQuery = nextQuery;
        tvState.list = '';
        tvState.page = 1;
        syncTVQueryState();
        setupTVSearchMode();
        loadTVShows({ reset: true });
      }, 300);
    });
  }

  if (pageSearchClearBtn) {
    pageSearchClearBtn.addEventListener('click', () => {
      tvState.searchQuery = '';
      tvState.list = '';
      if (pageSearchInput) pageSearchInput.value = '';
      tvState.page = 1;
      syncTVQueryState();
      setupTVSearchMode();
      loadTVShows({ reset: true });
    });
  }

  document.getElementById('yearFilter').addEventListener('change', (e) => {
    tvState.year = e.target.value;
    tvState.page = 1;
    syncTVQueryState();
    loadTVShows({ reset: true });
  });

  document.getElementById('sortFilter').addEventListener('change', (e) => {
    tvState.sortBy = e.target.value;
    tvState.page = 1;
    syncTVQueryState();
    loadTVShows({ reset: true });
  });
}

// request controller untuk cancel request yang keburu usang (filter/search)
let currentTVController = null;

async function loadTVShows({ reset }) {
  const grid = document.getElementById('tvGrid');
  const loadMoreBtn = document.getElementById('loadMoreBtn');
  const emptyState = document.getElementById('emptyState');

  // cancel request lama kalau ada (biar respons lama gak nimpa yang baru)
  if (currentTVController) {
    currentTVController.abort();
  }
  currentTVController = new AbortController();
  const controller = currentTVController;

  // simpan page sebelum fetch, agar kalau loadMore gagal page tetap di halaman yang sama
  const currentPage = tvState.page;

  showPageProgress();
  emptyState.style.display = 'none';
  loadMoreBtn.textContent = 'Loading...';
  loadMoreBtn.disabled = true;

  if (reset) {
    renderCardSkeletons(grid, 10);
    // judul banner ikut kondisi terbaru (search atau kategori)
    const heading = getTVHeading();
    document.getElementById('pageTitle').textContent = heading.title;
    document.getElementById('pageSubtitle').textContent = heading.subtitle;
  }

  try {
    let data;
    if (tvState.searchQuery) {
      data = await searchTV(tvState.searchQuery, tvState.page);
    } else if (tvState.list === 'trending') {
      data = await fetchTrendingTV('week', tvState.page);
    } else {
      data = await fetchTVByFilter({
        page: tvState.page,
        genreId: tvState.genreIds.join('|'),
        year: tvState.year,
        sortBy: tvState.sortBy,
        providerId: tvState.providerId,
        watchRegion: tvState.watchRegion,
        signal: currentTVController.signal,
      });
    }

    if (controller.signal.aborted) return;
    tvState.totalPages = data.total_pages || 1;

    if (reset) grid.innerHTML = '';

    const results = data.results || [];

    if (reset && results.length === 0) {
      emptyState.style.display = 'flex';
      loadMoreBtn.style.display = 'none';
    } else {
      results.forEach((show, index) => {
        const card = createMovieCard({
          id: show.id,
          type: 'tv',
          title: show.name,
          posterPath: show.poster_path,
          rating: show.vote_average,
          year: formatYear(show.first_air_date),
        });
        grid.appendChild(card);
        observeReveal(card, index % 10);
      });
      loadMoreBtn.style.display = tvState.page >= tvState.totalPages ? 'none' : 'inline-flex';
    }

    document.getElementById('resultCount').textContent =
      data.total_results !== undefined ? `${data.total_results.toLocaleString('en-US')} TV shows found` : '';

    const pageSearchInput = document.getElementById('pageSearchInput');
    if (pageSearchInput && tvState.searchQuery) {
      pageSearchInput.value = tvState.searchQuery;
    }
  } catch (error) {
    if (controller.signal.aborted) return;
    console.error('Gagal memuat TV shows:', error);
    // kalau ini bukan abort error (request sengaja dibatalkan), baru tampilkan error
    if (error.name !== 'AbortError') {
      if (reset) {
        grid.innerHTML = '';
        emptyState.style.display = 'flex';
        document.querySelector('.state-block__title').textContent = 'Failed to load data';
        document.querySelector('.state-block__desc').textContent =
          'Something went wrong while fetching data from TMDB. Check your API key or internet connection.';
      }
    }
    // kalau loadMore gagal, kembalikan page ke yang sebelumnya (jangan kelewat)
    if (!reset && error.name !== 'AbortError') {
      tvState.page = currentPage;
    }
  } finally {
    if (currentTVController === controller) {
      loadMoreBtn.textContent = 'Load More';
      loadMoreBtn.disabled = false;
      hidePageProgress();
      // reset controller agar bisa dipakai lagi di load berikutnya
      currentTVController = null;
    }
  }
}

/* =========================================================
  CINEVRA - js/home.js
   Logic khusus untuk index.html:
   1. Hero carousel dari film trending (5 film teratas)
   2. Section "Trending Movies"
   3. Section "Popular Movies" dan "Popular TV Shows"
   4. Section "Upcoming Movies"
   ========================================================= */

// state kecil untuk carousel hero
let heroMovies = [];
let heroIndex = 0;
let heroAutoTimer = null;

// data hero diminta duluan tanpa nunggu sesi akun siap, nanti pas boot
// jalan pemanggil yang sama tinggal nebeng request ini atau cache-nya
fetchTrendingMovies('week').catch(() => {});

CinevraCloud.boot( () => {
  showPageProgress();

  // cuma hero dan row pertama yang dimuat langsung, sisanya nunggu
  // hampir kelihatan biar bandwidth gak direbut poster yang belum dilihat
  Promise.allSettled([
    loadHero(),
    loadTrendingRow(),
  ]).finally(hidePageProgress);

  loadWhenNear('trendingTVRow', loadTrendingTVRow);
  loadWhenNear('popularRow', loadPopularRow);
  loadWhenNear('popularTVRow', loadPopularTVRow);
  loadWhenNear('topRatedRow', loadTopRatedRow);
  loadWhenNear('nowPlayingRow', loadNowPlayingRow);
  loadWhenNear('upcomingRow', loadUpcomingRow);
  loadWhenNear('genreChipRow', loadGenreChips);

  loadContinueWatchlistRow(); // dari localStorage, gak perlu ditunggu progress bar
  loadContinueTVRow(); // progres episode TV dari catatan personal
  loadComingUpFromWatchlist(); // jalan di background, tidak menghambat render awal
  loadRecentlyViewedRow();
  loadPersonalRecommendations(); // rekomendasi personal berdasarkan tontonan/rating user
  bindRecentlyViewedClear();

  document.getElementById('heroPrev').addEventListener('click', () => moveHero(-1));
  document.getElementById('heroNext').addEventListener('click', () => moveHero(1));
  bindHeroAutoplayPause();
  bindHeroSwipe();

  // render ulang row "Continue Your Watchlist", "Continue Watching TV", & "Coming Up"
  // tiap kali ada perubahan watchlist atau sinkronisasi library di halaman ini
  window.addEventListener('watchlist:change', () => {
    loadContinueWatchlistRow();
    loadContinueTVRow();
    loadComingUpFromWatchlist();
    loadPersonalRecommendations();
  });
  window.addEventListener('library:state', () => {
    loadContinueTVRow();
    loadPersonalRecommendations();
  });
});

/**
 * Jalanin loader row begitu elemennya mendekati layar (sekitar satu layar
 * sebelum kelihatan), biar pas di-scroll isinya udah siap. Browser yang gak
 * punya IntersectionObserver langsung dimuat aja kayak dulu.
 */
function loadWhenNear(id, loader) {
  const el = document.getElementById(id);
  if (!el) return;
  // skeleton dipasang duluan biar row kosong gak setinggi nol, kalau nol
  // semua row bakal kebaca "dekat layar" dan kemuat barengan lagi
  if (el.classList.contains('card-row')) renderCardSkeletons(el, 7);
  if (!('IntersectionObserver' in window)) {
    loader();
    return;
  }
  const observer = new IntersectionObserver((entries) => {
    if (!entries.some((entry) => entry.isIntersecting)) return;
    observer.disconnect();
    loader();
  }, { rootMargin: '100% 0px' });
  observer.observe(el);
}

/* =========================================================
   HERO CAROUSEL
   ========================================================= */

async function loadHero() {
  try {
    const data = await fetchTrendingMovies('week');
    heroMovies = (data.results || []).slice(0, 5);

    if (heroMovies.length === 0) {
      showHeroError();
      return;
    }

    renderHeroDots();
    renderHero(0);
    startHeroAutoplay();
  } catch (error) {
    console.error('Gagal memuat hero:', error);
    showHeroError();
  }
}

function renderHero(index) {
  const movie = heroMovies[index];
  if (!movie) return;
  heroIndex = index;

  const heroSection = document.getElementById('hero');
  heroSection.classList.remove('hero--loading');

  // backdrop
  let backdropWrap = heroSection.querySelector('.hero__backdrop');
  if (!backdropWrap) {
    backdropWrap = document.createElement('div');
    backdropWrap.className = 'hero__backdrop';
    heroSection.prepend(backdropWrap);
  }
  const backdropUrl = getImageUrl(movie.backdrop_path, 'backdrop');
  backdropWrap.innerHTML = ''; // kosongkan dulu
  if (backdropUrl) {
    const img = document.createElement('img');
    // backdrop hero itu gambar terbesar di layar pertama, jadi didahulukan
    img.fetchPriority = 'high';
    img.decoding = 'async';
    img.src = backdropUrl;
    img.alt = ''; // dekoratif, judulnya sudah dibaca dari h1 hero
    attachImageFallback(img);
    backdropWrap.appendChild(img);
  }

  // teks
  document.getElementById('heroTitle').textContent = movie.title;
  document.getElementById('heroOverview').textContent = movie.overview || 'No synopsis available for this movie.';

  document.getElementById('heroMeta').innerHTML = `
    <span class="hero__rating">
      <svg viewBox="0 0 24 24"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/></svg>
      ${movie.vote_average ? `${formatRating(movie.vote_average)}/10` : 'Not rated yet'}
    </span>
    <span class="dot"></span>
    <span>${formatYear(movie.release_date)}</span>
  `;

  // tombol trailer
  const trailerBtn = document.getElementById('heroTrailerBtn');
  trailerBtn.onclick = () => playTrailer(movie.id);

  // tombol watchlist
  const watchlistItem = {
    id: movie.id,
    type: 'movie',
    title: movie.title,
    posterPath: movie.poster_path,
    rating: movie.vote_average,
    year: formatYear(movie.release_date),
  };
  const watchlistBtn = document.getElementById('heroWatchlistBtn');
  updateHeroWatchlistBtn(watchlistBtn, watchlistItem);
  watchlistBtn.onclick = async () => {
    await toggleWatchlist(watchlistItem);
    updateHeroWatchlistBtn(watchlistBtn, watchlistItem);
    playWatchBtnPop(watchlistBtn);
  };

  updateHeroDots();
}

function updateHeroWatchlistBtn(btn, item) {
  const inList = isInWatchlist(item.id, item.type);
  btn.innerHTML = inList
    ? `<svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor"><path d="M5 5c0-1.1.9-2 2-2h10a2 2 0 0 1 2 2v16l-7-4-7 4V5z"/></svg> In Watchlist`
    : `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 5c0-1.1.9-2 2-2h10a2 2 0 0 1 2 2v16l-7-4-7 4V5z"/></svg> Add to Watchlist`;
}

function renderHeroDots() {
  const dotsWrap = document.getElementById('heroDots');
  dotsWrap.innerHTML = '';

  heroMovies.forEach((movie, i) => {
    const dot = document.createElement('button');
    dot.type = 'button';
    dot.className = 'hero__dot';
    dot.setAttribute('aria-label', `Show ${movie.title}`); // aman: setAttribute, bukan innerHTML
    dot.addEventListener('click', () => {
      renderHero(i);
      startHeroAutoplay();
    });
    dotsWrap.appendChild(dot);
  });
}

function updateHeroDots() {
  document.querySelectorAll('.hero__dot').forEach((dot, i) => {
    const isActive = i === heroIndex;
    dot.classList.toggle('is-active', isActive);
    if (isActive) dot.setAttribute('aria-current', 'true');
    else dot.removeAttribute('aria-current');
  });
}

function moveHero(direction) {
  const nextIndex = (heroIndex + direction + heroMovies.length) % heroMovies.length;
  renderHero(nextIndex);
  startHeroAutoplay();
}

// autoplay berhenti selama kursor/fokus keyboard ada di hero atau tab lagi
// disembunyikan, biar orang sempat baca. Kalau user minta reduced motion,
// carousel gak geser sendiri sama sekali.
let heroPaused = false;
const heroReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

function startHeroAutoplay() {
  clearInterval(heroAutoTimer);
  if (heroPaused || heroReducedMotion.matches || document.hidden || heroMovies.length < 2) return;
  heroAutoTimer = setInterval(() => moveHero(1), 7000);
}

function setHeroPaused(paused) {
  heroPaused = paused;
  if (paused) clearInterval(heroAutoTimer);
  else startHeroAutoplay();
}

function bindHeroAutoplayPause() {
  const heroSection = document.getElementById('hero');
  // cuma kursor mouse beneran dan fokus keyboard yang bikin pause. Tap di
  // layar sentuh juga nembak mouseenter dan focus, tapi di HP gak pernah ada
  // mouseleave, jadi dulu sekali tap dot autoplay-nya berhenti selamanya.
  let heroHovered = false;
  const keyboardFocusInside = () =>
    heroSection.contains(document.activeElement) && document.activeElement.matches(':focus-visible');

  heroSection.addEventListener('pointerenter', (event) => {
    if (event.pointerType !== 'mouse') return;
    heroHovered = true;
    setHeroPaused(true);
  });
  heroSection.addEventListener('pointerleave', (event) => {
    if (event.pointerType !== 'mouse') return;
    heroHovered = false;
    setHeroPaused(keyboardFocusInside());
  });
  heroSection.addEventListener('focusin', (event) => {
    if (event.target.matches(':focus-visible')) setHeroPaused(true);
  });
  heroSection.addEventListener('focusout', (event) => {
    if (!heroSection.contains(event.relatedTarget)) setHeroPaused(heroHovered);
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) clearInterval(heroAutoTimer);
    else startHeroAutoplay();
  });
}

/**
 * Geser hero pakai jari di layar sentuh. Di HP panah hero disembunyiin,
 * jadi tanpa ini satu-satunya cara ganti slide cuma lewat dot kecil.
 * Gerakan yang lebih condong ke atas bawah dianggap scroll halaman.
 */
function bindHeroSwipe() {
  const heroSection = document.getElementById('hero');
  const MIN_DISTANCE = 50;
  let start = null;

  heroSection.addEventListener('touchstart', (event) => {
    // lebih dari satu jari itu pinch zoom, bukan swipe
    if (event.touches.length !== 1) { start = null; return; }
    start = { x: event.touches[0].clientX, y: event.touches[0].clientY };
  }, { passive: true });

  heroSection.addEventListener('touchend', (event) => {
    if (!start || heroMovies.length < 2) return;
    const touch = event.changedTouches[0];
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    start = null;
    if (Math.abs(dx) < MIN_DISTANCE || Math.abs(dx) < Math.abs(dy) * 1.5) return;
    moveHero(dx < 0 ? 1 : -1);
  }, { passive: true });

  heroSection.addEventListener('touchcancel', () => { start = null; }, { passive: true });
}

function showHeroError() {
  const heroSection = document.getElementById('hero');
  heroSection.classList.remove('hero--loading');
  document.getElementById('heroTitle').textContent = 'Failed to load movie data';
  document.getElementById('heroOverview').textContent =
    'Something went wrong while fetching data from TMDB. Check your internet connection or API key, then reload the page.';
  document.getElementById('heroMeta').innerHTML = '';
}

/**
 * Membuka trailer YouTube resmi (kalau tersedia) di tab baru.
 */
async function playTrailer(movieId) {
  try {
    const data = await fetchMovieVideos(movieId);
    const trailer = (data.results || []).find(
      (v) => v.site === 'YouTube' && v.type === 'Trailer'
    );
    if (trailer) {
      window.open(`https://www.youtube.com/watch?v=${trailer.key}`, '_blank');
    } else {
      showToast('Trailer is not available for this movie');
    }
  } catch (error) {
    console.error('Gagal memuat trailer:', error);
    showToast('Failed to load trailer');
  }
}

/* =========================================================
   TRENDING MOVIES ROW
   ========================================================= */

async function loadTrendingRow() {
  const row = document.getElementById('trendingRow');
  renderCardSkeletons(row, 7);

  try {
    const data = await fetchTrendingMovies('week');
    renderMovieRow(row, data.results || []);
  } catch (error) {
    console.error('Gagal memuat trending movies:', error);
    row.innerHTML = `<p class="state-block__desc">Failed to load data. Try reloading the page.</p>`;
  }
}

/* =========================================================
   POPULAR MOVIES ROW
   ========================================================= */

async function loadPopularRow() {
  const row = document.getElementById('popularRow');
  renderCardSkeletons(row, 7);

  try {
    const data = await fetchPopularMovies(1);
    renderMovieRow(row, data.results || []);
  } catch (error) {
    console.error('Gagal memuat popular movies:', error);
    row.innerHTML = `<p class="state-block__desc">Failed to load data. Try reloading the page.</p>`;
  }
}

/**
 * Mengubah hasil TMDB (array film mentah) menjadi kartu-kartu di dalam container.
 */
function renderMovieRow(container, movies, showReleaseDate = false) {
  container.innerHTML = '';

  if (movies.length === 0) {
    container.innerHTML = `<p class="state-block__desc">No movies to display.</p>`;
    return;
  }

  movies.forEach((movie) => {
    const card = createMovieCard({
      id: movie.id,
      type: 'movie',
      title: movie.title,
      posterPath: movie.poster_path,
      rating: movie.vote_average,
      year: formatYear(movie.release_date),
      // row Upcoming lebih berguna kalau nampilin tanggal rilis lengkap, bukan tahun doang
      metaText: showReleaseDate ? formatReleaseDate(movie.release_date) : undefined,
    });
    container.appendChild(card);
  });
  deferRowPosters(container);
}

/* =========================================================
   POPULAR TV SHOWS ROW
   ========================================================= */

async function loadPopularTVRow() {
  const row = document.getElementById('popularTVRow');
  renderCardSkeletons(row, 7);

  try {
    const data = await fetchPopularTV(1);
    renderTVRow(row, data.results || []);
  } catch (error) {
    console.error('Gagal memuat popular TV shows:', error);
    row.innerHTML = `<p class="state-block__desc">Failed to load data. Try reloading the page.</p>`;
  }
}

/* =========================================================
   UPCOMING MOVIES ROW
   ========================================================= */

async function loadUpcomingRow() {
  const row = document.getElementById('upcomingRow');
  renderCardSkeletons(row, 7);

  try {
    const data = await fetchUpcomingMovies(1);
    // TMDB gak selalu ngurutin berdasarkan tanggal rilis, jadi diurutkan sendiri
    // dari yang paling dekat. Film tanpa tanggal ditaruh paling belakang.
    const movies = (data.results || [])
      .slice()
      .sort((a, b) => (a.release_date || '9999').localeCompare(b.release_date || '9999'));
    renderMovieRow(row, movies, true);
  } catch (error) {
    console.error('Gagal memuat upcoming movies:', error);
    row.innerHTML = `<p class="state-block__desc">Failed to load data. Try reloading the page.</p>`;
  }
}

/* =========================================================
   TRENDING TV SHOWS ROW
   ========================================================= */

async function loadTrendingTVRow() {
  const row = document.getElementById('trendingTVRow');
  renderCardSkeletons(row, 7);

  try {
    const data = await fetchTrendingTV('week');
    renderTVRow(row, data.results || []);
  } catch (error) {
    console.error('Gagal memuat trending TV shows:', error);
    row.innerHTML = `<p class="state-block__desc">Failed to load data. Try reloading the page.</p>`;
  }
}

function renderTVRow(container, shows) {
  container.innerHTML = '';

  if (shows.length === 0) {
    container.innerHTML = `<p class="state-block__desc">No TV shows to display.</p>`;
    return;
  }

  shows.forEach((show) => {
    const card = createMovieCard({
      id: show.id,
      type: 'tv',
      title: show.name,
      posterPath: show.poster_path,
      rating: show.vote_average,
      year: formatYear(show.first_air_date),
    });
    container.appendChild(card);
  });
  deferRowPosters(container);
}

/* =========================================================
   TOP RATED MOVIES ROW
   ========================================================= */

async function loadTopRatedRow() {
  const row = document.getElementById('topRatedRow');
  renderCardSkeletons(row, 7);

  try {
    const data = await fetchTopRatedMovies(1);
    renderMovieRow(row, data.results || []);
  } catch (error) {
    console.error('Gagal memuat top rated movies:', error);
    row.innerHTML = `<p class="state-block__desc">Failed to load data. Try reloading the page.</p>`;
  }
}

/* =========================================================
   NOW PLAYING ROW
   ========================================================= */

async function loadNowPlayingRow() {
  const row = document.getElementById('nowPlayingRow');
  renderCardSkeletons(row, 7);

  try {
    const data = await fetchNowPlayingMovies(1);
    renderMovieRow(row, data.results || []);
  } catch (error) {
    console.error('Gagal memuat now playing movies:', error);
    row.innerHTML = `<p class="state-block__desc">Failed to load data. Try reloading the page.</p>`;
  }
}

/* =========================================================
   CONTINUE YOUR WATCHLIST (dari localStorage, tanpa fetch)
   ========================================================= */

function loadContinueWatchlistRow() {
  const list = getWatchlist();
  const section = document.getElementById('continueSection');
  const row = document.getElementById('continueRow');

  if (list.length === 0) {
    // watchlist kosong (atau baru aja jadi kosong lagi setelah di-unwish
    // semua) -> sembunyikan section, bukan cuma dibiarkan gak keisi
    section.style.display = 'none';
    row.innerHTML = '';
    return;
  }

  section.style.display = 'block';
  row.innerHTML = ''; // kosongkan dulu supaya gak dobel pas dirender ulang

  // cukup tampilkan 10 item terbaru yang ditambahkan
  list.slice(0, 10).forEach((item) => {
    row.appendChild(
      createMovieCard({
        id: item.id,
        type: item.type,
        title: item.title,
        posterPath: item.posterPath,
        rating: item.rating,
        year: item.year,
      })
    );
  });
  deferRowPosters(row);
}

/* =========================================================
   CONTINUE WATCHING TV (progres episode dari cinevra_personal)
   ========================================================= */

const CONTINUE_TV_MAX_ITEMS = 12;
const CONTINUE_TV_FETCH_CONCURRENCY = 4;
let continueTVToken = 0;

/**
 * Parse key episode berformat "S:E" (misal "2:5") jadi { season, episode }.
 * Mengembalikan null kalau format tidak valid atau angka season/episode < 1.
 */
function parseEpisodeKey(key) {
  if (typeof key !== 'string') return null;
  const match = /^(\d+):(\d+)$/.exec(key);
  if (!match) return null;
  const season = Number(match[1]);
  const episode = Number(match[2]);
  if (!Number.isSafeInteger(season) || !Number.isSafeInteger(episode)) return null;
  if (season < 1 || episode < 1) return null;
  return { season, episode };
}

/**
 * Ekstrak daftar serial TV yang punya minimal 1 episode ditonton dari
 * peta catatan personal (`cinevra_personal`), lengkap dengan episode terakhir
 * yang ditonton, tebakan "Up next", dan fallback metadata dari watchlist.
 */
function computeContinueTVEntries(personalMap, watchlist = []) {
  if (!personalMap || typeof personalMap !== 'object' || Array.isArray(personalMap)) {
    return [];
  }

  // index watchlist khusus TV biar lookup metadata O(1)
  const watchlistById = new Map();
  if (Array.isArray(watchlist)) {
    watchlist.forEach((item) => {
      if (item && item.type === 'tv' && item.id != null) {
        watchlistById.set(String(item.id), item);
      }
    });
  }

  const entries = [];
  Object.entries(personalMap).forEach(([key, record]) => {
    const match = /^tv:([1-9]\d*)$/.exec(key);
    if (!match) return;
    const id = Number(match[1]);
    if (!Number.isSafeInteger(id)) return;
    if (!record || typeof record !== 'object' || !Array.isArray(record.episodes)) return;

    // parse dan deduplikasi key episode yang valid supaya jumlah tontonan akurat
    const uniqueEpisodes = new Map();
    record.episodes.forEach((epKey) => {
      const parsed = parseEpisodeKey(epKey);
      if (!parsed) return;
      uniqueEpisodes.set(`${parsed.season}:${parsed.episode}`, parsed);
    });
    if (uniqueEpisodes.size === 0) return;

    // cari episode tertinggi secara numerik (season desc, lalu episode desc)
    const sortedEpisodes = [...uniqueEpisodes.values()].sort(
      (a, b) => (b.season - a.season) || (b.episode - a.episode)
    );
    const highest = sortedEpisodes[0];

    const recordItem = record.item && typeof record.item === 'object' ? record.item : null;
    const wlItem = watchlistById.get(String(id)) || null;

    const title = (recordItem && typeof recordItem.title === 'string' && recordItem.title.trim())
      || (wlItem && typeof wlItem.title === 'string' && wlItem.title.trim())
      || '';
    const posterPath = (recordItem && typeof recordItem.posterPath === 'string' && recordItem.posterPath.trim())
      || (wlItem && typeof wlItem.posterPath === 'string' && wlItem.posterPath.trim())
      || null;
    const year = (recordItem && recordItem.year ? String(recordItem.year) : '')
      || (wlItem && wlItem.year ? String(wlItem.year) : '')
      || '';
    const watchedOn = typeof record.watchedOn === 'string' ? record.watchedOn.trim() : '';

    entries.push({
      id,
      type: 'tv',
      title,
      posterPath,
      year,
      watchedCount: uniqueEpisodes.size,
      watchedOn,
      lastSeason: highest.season,
      lastEpisode: highest.episode,
      lastWatched: { season: highest.season, episode: highest.episode },
      lastLabel: `S${highest.season} \u00b7 E${highest.episode}`,
      upNextLabel: `Up next: S${highest.season} \u00b7 E${highest.episode + 1}`,
    });
  });

  // urutkan berdasarkan tanggal tonton terbaru, lalu jumlah episode terbanyak
  entries.sort((a, b) => {
    if (a.watchedOn !== b.watchedOn) {
      return b.watchedOn > a.watchedOn ? 1 : -1;
    }
    if (a.watchedCount !== b.watchedCount) {
      return b.watchedCount - a.watchedCount;
    }
    return a.id - b.id;
  });

  return entries.slice(0, CONTINUE_TV_MAX_ITEMS);
}

/**
 * Hitung label "Up next" yang akurat berdasarkan detail serial dari TMDB:
 * - kalau sudah sampai episode terbaru yang tayang -> "Caught up"
 * - kalau season berjalan sudah tamat & ada season berikutnya -> "Up next: S{s+1} · E1"
 * - kalau sudah tamat di season terakhir -> "Caught up"
 * - selain itu -> "Up next: S{s} · E{e+1}"
 */
function resolveContinueTVUpNext(lastSeason, lastEpisode, details) {
  const fallback = {
    label: `Up next: S${lastSeason} \u00b7 E${lastEpisode + 1}`,
    caughtUp: false,
  };
  if (!details || typeof details !== 'object') return fallback;

  const aired = details.last_episode_to_air;
  if (
    aired &&
    typeof aired === 'object' &&
    Number.isInteger(aired.season_number) && aired.season_number > 0 &&
    Number.isInteger(aired.episode_number) && aired.episode_number > 0
  ) {
    const reachedLatestAired = lastSeason > aired.season_number
      || (lastSeason === aired.season_number && lastEpisode >= aired.episode_number);
    if (reachedLatestAired) {
      return { label: 'Caught up', caughtUp: true };
    }
  }

  const seasons = (Array.isArray(details.seasons) ? details.seasons : [])
    .filter((s) => s && Number.isInteger(s.season_number) && s.season_number > 0 && Number.isInteger(s.episode_count) && s.episode_count > 0)
    .sort((a, b) => a.season_number - b.season_number);

  const currentSeason = seasons.find((s) => s.season_number === lastSeason);
  if (currentSeason && lastEpisode >= currentSeason.episode_count) {
    const nextSeason = seasons.find((s) => s.season_number > lastSeason);
    if (nextSeason) {
      return {
        label: `Up next: S${nextSeason.season_number} \u00b7 E1`,
        caughtUp: false,
      };
    }
    return { label: 'Caught up', caughtUp: true };
  }

  return fallback;
}

/**
 * Baca peta catatan personal mentah dari CinevraCloud / localStorage.
 */
function readPersonalRecordsMap() {
  try {
    const raw = typeof CinevraCloud !== 'undefined' && typeof CinevraCloud.read === 'function'
      ? CinevraCloud.read('cinevra_personal')
      : (typeof localStorage !== 'undefined' ? localStorage.getItem('cinevra_personal') : null);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function setContinueTVPoster(posterEl, posterPath, fallbackTitle) {
  posterEl.innerHTML = '';
  const posterUrl = posterPath && typeof getImageUrl === 'function'
    ? getImageUrl(posterPath, 'posterTiny')
    : null;
  if (posterUrl) {
    const img = document.createElement('img');
    img.src = posterUrl;
    img.alt = '';
    img.loading = 'lazy';
    img.decoding = 'async';
    if (typeof attachImageFallback === 'function') attachImageFallback(img);
    posterEl.appendChild(img);
    return;
  }
  const initial = fallbackTitle ? Array.from(fallbackTitle)[0] : 'TV';
  posterEl.textContent = initial || 'TV';
}

function applyContinueTVDetails(target, details) {
  const { entry, posterEl, titleEl, pillEl } = target;
  const resolvedTitle = (typeof details.name === 'string' && details.name.trim())
    || (typeof details.title === 'string' && details.title.trim())
    || entry.title
    || 'TV Show';
  titleEl.textContent = resolvedTitle;

  const resolvedPoster = entry.posterPath
    || (typeof details.poster_path === 'string' && details.poster_path.trim() ? details.poster_path : null);
  if (!entry.posterPath && resolvedPoster) {
    setContinueTVPoster(posterEl, resolvedPoster, resolvedTitle);
  } else if (!resolvedPoster) {
    setContinueTVPoster(posterEl, null, resolvedTitle);
  }

  const upNext = resolveContinueTVUpNext(entry.lastSeason, entry.lastEpisode, details);
  pillEl.textContent = upNext.label;
  pillEl.classList.toggle('continue-tv-card__pill--caught-up', Boolean(upNext.caughtUp));
}

async function hydrateContinueTVCards(targets, token, concurrency = CONTINUE_TV_FETCH_CONCURRENCY) {
  if (!targets.length || typeof fetchTVDetails !== 'function') return;
  let cursor = 0;
  const workerCount = Math.min(concurrency, targets.length);
  const workers = Array.from({ length: workerCount }, async () => {
    while (cursor < targets.length) {
      if (token !== continueTVToken) return;
      const target = targets[cursor++];
      try {
        const details = await fetchTVDetails(target.entry.id);
        if (token !== continueTVToken || !details || typeof details !== 'object') continue;
        applyContinueTVDetails(target, details);
      } catch {
        // kalau detail gagal diambil, biarkan tampilan awal tanpa memunculkan error
      }
    }
  });
  await Promise.all(workers);
}

function loadContinueTVRow() {
  const section = document.getElementById('continueTVSection');
  const row = document.getElementById('continueTVRow');
  if (!section || !row) return;

  const token = ++continueTVToken;
  const personalMap = readPersonalRecordsMap();
  const watchlist = typeof getWatchlist === 'function' ? getWatchlist() : [];
  const entries = computeContinueTVEntries(personalMap, watchlist);

  if (entries.length === 0) {
    section.style.display = 'none';
    row.innerHTML = '';
    return;
  }

  section.style.display = 'block';
  section.classList.add('is-visible');
  row.innerHTML = '';

  const needsHydration = [];

  entries.forEach((entry) => {
    const card = document.createElement('a');
    card.className = 'continue-tv-card';
    card.href = `detail.html?id=${entry.id}&type=tv#episodeSection`;

    const posterEl = document.createElement('div');
    posterEl.className = 'continue-tv-card__poster';
    setContinueTVPoster(posterEl, entry.posterPath, entry.title);

    const bodyEl = document.createElement('div');
    bodyEl.className = 'continue-tv-card__body';

    const pillEl = document.createElement('span');
    pillEl.className = 'continue-tv-card__pill';
    pillEl.textContent = entry.upNextLabel;

    const titleEl = document.createElement('h3');
    titleEl.className = 'continue-tv-card__title';
    titleEl.textContent = entry.title || 'TV Show';

    const metaEl = document.createElement('p');
    metaEl.className = 'continue-tv-card__meta';
    metaEl.textContent = `${entry.watchedCount} ${entry.watchedCount === 1 ? 'episode' : 'episodes'} watched`;

    bodyEl.append(pillEl, titleEl, metaEl);
    card.append(posterEl, bodyEl);
    row.appendChild(card);

    if (!entry.title || !entry.posterPath) {
      needsHydration.push({ entry, posterEl, titleEl, pillEl });
    }
  });

  if (needsHydration.length > 0) {
    hydrateContinueTVCards(needsHydration, token, CONTINUE_TV_FETCH_CONCURRENCY);
  }
}

/* =========================================================
   COMING UP FROM YOUR WATCHLIST (countdown rilis & episode)
   ========================================================= */

let comingUpHomeToken = 0;

async function loadComingUpFromWatchlist() {
  const section = document.getElementById('comingUpHomeSection');
  const row = document.getElementById('comingUpHomeRow');
  if (!section || !row || typeof fetchUpcomingCountdowns !== 'function') return;

  const list = getWatchlist();
  if (list.length === 0) {
    section.style.display = 'none';
    row.innerHTML = '';
    return;
  }

  const token = ++comingUpHomeToken;
  try {
    const entries = await fetchUpcomingCountdowns(list, { concurrency: 4 });
    if (token !== comingUpHomeToken) return;

    if (entries.length === 0) {
      section.style.display = 'none';
      row.innerHTML = '';
      return;
    }

    section.style.display = 'block';
    section.classList.add('is-visible');
    row.innerHTML = '';

    entries.slice(0, 8).forEach((entry) => {
      const card = document.createElement('a');
      card.className = 'coming-up-tile';
      card.href = `detail.html?id=${entry.id}&type=${entry.type}`;

      const poster = document.createElement('div');
      poster.className = 'coming-up-tile__poster';
      const posterUrl = entry.posterPath ? getImageUrl(entry.posterPath, 'posterTiny') : null;
      if (posterUrl) {
        const img = document.createElement('img');
        img.src = posterUrl;
        img.alt = '';
        img.loading = 'lazy';
        img.decoding = 'async';
        attachImageFallback(img);
        poster.appendChild(img);
      } else {
        poster.textContent = Array.from(entry.title || '?')[0];
      }

      const body = document.createElement('div');
      body.className = 'coming-up-tile__body';

      const badges = document.createElement('div');
      badges.className = 'coming-up-tile__badges';

      const countdown = document.createElement('span');
      countdown.className = `coming-up-tile__countdown${entry.daysUntil <= 1 ? ' is-soon' : ''}`;
      countdown.textContent = entry.countdownText;
      badges.appendChild(countdown);

      if (entry.episodeLabel) {
        const ep = document.createElement('span');
        ep.className = 'coming-up-tile__ep';
        ep.textContent = entry.episodeLabel;
        badges.appendChild(ep);
      }

      const title = document.createElement('h3');
      title.className = 'coming-up-tile__title';
      title.textContent = entry.title;

      const date = document.createElement('p');
      date.className = 'coming-up-tile__date';
      const formattedDate = typeof formatReleaseDate === 'function' ? formatReleaseDate(entry.date) : entry.date;
      date.textContent = entry.type === 'movie'
        ? `Movie release \u00b7 ${formattedDate}`
        : formattedDate;

      body.append(badges, title, date);
      card.append(poster, body);
      row.appendChild(card);
    });
  } catch {
    if (token !== comingUpHomeToken) return;
    section.style.display = 'none';
    row.innerHTML = '';
  }
}

/* =========================================================
   RECENTLY VIEWED (dari localStorage, tanpa fetch)
   ========================================================= */

function loadRecentlyViewedRow() {
  const list = getRecentlyViewed();
  const section = document.getElementById('recentSection');

  if (list.length === 0) {
    section.style.display = 'none'; // baru aja di-clear, atau memang belum pernah buka detail apapun
    return;
  }

  const row = document.getElementById('recentRow');
  section.style.display = 'block';
  row.innerHTML = ''; // kosongkan dulu supaya gak dobel pas dirender ulang setelah Clear

  list.forEach((item) => {
    row.appendChild(
      createMovieCard({
        id: item.id,
        type: item.type,
        title: item.title,
        posterPath: item.posterPath,
        rating: item.rating,
        year: item.year,
      })
    );
  });
  deferRowPosters(row);
}

/**
 * Tombol "Clear" di section Recently Viewed. Gak ada Undo di sini
 * (beda dari Clear All di watchlist) karena datanya cuma catatan
 * otomatis, bukan hasil pilihan sadar user seperti watchlist.
 */
function bindRecentlyViewedClear() {
  const btn = document.getElementById('recentClearBtn');
  if (!btn) return;

  btn.addEventListener('click', () => {
    clearRecentlyViewed();
    loadRecentlyViewedRow();
    showToast('Recently Viewed cleared');
  });
}

/* =========================================================
   REKOMENDASI PERSONAL ("BECAUSE YOU WATCHED / LIKED ...")
   Memilih judul benih terbaik dari catatan rating/diary, watchlist,
   atau recently viewed user lalu mengambil rekomendasi TMDB
   (fallback ke similar bila kosong) sambil menyaring judul yang
   sudah ada di watchlist/diary supaya rekomendasi terasa segar.
   ========================================================= */

const PERSONAL_RECS_MAX_ROWS = 2;
const PERSONAL_RECS_ROW_LIMIT = 12;
let personalRecsToken = 0;
let personalRecsOffset = 0;

/**
 * Bangun daftar judul benih (seed) terurut berdasarkan relevansi:
 * 1. Rating pribadi >= 7 (liked) -> urut rating desc lalu tanggal tonton desc
 * 2. Sudah ditonton (watched) -> dari diary watchedOn atau watchlist.watched
 * 3. Watchlist aktif (watchlist)
 * 4. Recently viewed (viewed)
 */
function selectRecommendationSeeds(personalMap, watchlist = [], recentlyViewed = [], maxSeeds = PERSONAL_RECS_MAX_ROWS, offset = 0) {
  const candidates = [];
  const seen = new Set();

  // peta judul cadangan dari watchlist & recently viewed kalau personal record gak nyimpan item.title
  const fallbackTitleByKey = new Map();
  if (Array.isArray(watchlist)) {
    watchlist.forEach((item) => {
      if (item && (item.type === 'movie' || item.type === 'tv') && Number.isSafeInteger(Number(item.id)) && item.title) {
        fallbackTitleByKey.set(`${item.type}:${Number(item.id)}`, String(item.title).trim());
      }
    });
  }
  if (Array.isArray(recentlyViewed)) {
    recentlyViewed.forEach((item) => {
      if (item && (item.type === 'movie' || item.type === 'tv') && Number.isSafeInteger(Number(item.id)) && item.title) {
        const key = `${item.type}:${Number(item.id)}`;
        if (!fallbackTitleByKey.has(key)) fallbackTitleByKey.set(key, String(item.title).trim());
      }
    });
  }

  const pushCandidate = (entry) => {
    const key = `${entry.type}:${entry.id}`;
    if (seen.has(key) || !entry.title) return;
    seen.add(key);
    candidates.push(entry);
  };

  // 1 & 2. Dari personalMap (rating tinggi dulu, lalu baru ditonton)
  const likedEntries = [];
  const watchedEntries = [];
  if (personalMap && typeof personalMap === 'object' && !Array.isArray(personalMap)) {
    Object.entries(personalMap).forEach(([key, rec]) => {
      const match = /^(movie|tv):([1-9]\d*)$/.exec(key);
      if (!match || !rec || typeof rec !== 'object') return;
      const type = match[1];
      const id = Number(match[2]);
      if (!Number.isSafeInteger(id)) return;
      const title = (rec.item && typeof rec.item.title === 'string' && rec.item.title.trim())
        || fallbackTitleByKey.get(`${type}:${id}`)
        || '';
      if (!title) return;

      const rating = Number.isInteger(rec.rating) ? rec.rating : 0;
      const watchedOn = typeof rec.watchedOn === 'string' ? rec.watchedOn.trim() : '';
      const hasEpisodes = Array.isArray(rec.episodes) && rec.episodes.length > 0;

      if (rating >= 7) {
        likedEntries.push({ id, type, title, reason: 'liked', rating, watchedOn });
      } else if (watchedOn || hasEpisodes) {
        watchedEntries.push({ id, type, title, reason: 'watched', rating, watchedOn });
      }
    });
  }

  likedEntries
    .sort((a, b) => (b.rating - a.rating) || b.watchedOn.localeCompare(a.watchedOn) || (b.id - a.id))
    .forEach(pushCandidate);

  watchedEntries
    .sort((a, b) => b.watchedOn.localeCompare(a.watchedOn) || (b.rating - a.rating) || (b.id - a.id))
    .forEach(pushCandidate);

  // 2b. Watchlist yang ditandai watched
  if (Array.isArray(watchlist)) {
    watchlist.forEach((item) => {
      if (!item || !item.watched) return;
      if ((item.type !== 'movie' && item.type !== 'tv') || !Number.isSafeInteger(Number(item.id))) return;
      const title = typeof item.title === 'string' ? item.title.trim() : '';
      if (!title) return;
      pushCandidate({ id: Number(item.id), type: item.type, title, reason: 'watched', rating: 0, watchedOn: '' });
    });

    // 3. Watchlist lainnya
    watchlist.forEach((item) => {
      if (!item || item.watched) return;
      if ((item.type !== 'movie' && item.type !== 'tv') || !Number.isSafeInteger(Number(item.id))) return;
      const title = typeof item.title === 'string' ? item.title.trim() : '';
      if (!title) return;
      pushCandidate({ id: Number(item.id), type: item.type, title, reason: 'watchlist', rating: 0, watchedOn: '' });
    });
  }

  // 4. Fallback terakhir: Recently Viewed
  if (Array.isArray(recentlyViewed)) {
    recentlyViewed.forEach((item) => {
      if (!item || (item.type !== 'movie' && item.type !== 'tv') || !Number.isSafeInteger(Number(item.id))) return;
      const title = typeof item.title === 'string' ? item.title.trim() : '';
      if (!title) return;
      pushCandidate({ id: Number(item.id), type: item.type, title, reason: 'viewed', rating: 0, watchedOn: '' });
    });
  }

  if (candidates.length === 0) return { seeds: [], totalCandidates: 0 };

  const safeMax = Math.max(1, Number(maxSeeds) || PERSONAL_RECS_MAX_ROWS);
  const start = ((Number(offset) || 0) % candidates.length + candidates.length) % candidates.length;
  const picked = [];
  for (let i = 0; i < Math.min(safeMax, candidates.length); i += 1) {
    picked.push(candidates[(start + i) % candidates.length]);
  }
  return { seeds: picked, totalCandidates: candidates.length };
}

/**
 * Saring hasil rekomendasi TMDB supaya tidak menampilkan judul yang
 * sudah ditonton, sudah ada di watchlist, atau duplikat antar baris.
 */
function filterRecommendedItems(rawResults, type, excludedKeys = new Set(), limit = PERSONAL_RECS_ROW_LIMIT) {
  if (!Array.isArray(rawResults)) return [];
  const clean = [];
  const localSeen = new Set();

  for (const item of rawResults) {
    if (!item || !Number.isSafeInteger(Number(item.id))) continue;
    const id = Number(item.id);
    const key = `${type}:${id}`;
    if (excludedKeys.has(key) || localSeen.has(key)) continue;
    const title = type === 'tv' ? item.name : item.title;
    if (!title || !String(title).trim()) continue;
    localSeen.add(key);
    clean.push({
      id,
      type,
      title: String(title).trim(),
      posterPath: item.poster_path || null,
      rating: item.vote_average || 0,
      year: typeof formatYear === 'function'
        ? formatYear(type === 'tv' ? item.first_air_date : item.release_date)
        : String((type === 'tv' ? item.first_air_date : item.release_date) || '').slice(0, 4) || '-',
    });
    if (clean.length >= limit) break;
  }
  return clean;
}

function buildRecommendationHeading(seed) {
  if (seed.reason === 'liked') return `Because you liked ${seed.title}`;
  if (seed.reason === 'watched') return `Because you watched ${seed.title}`;
  if (seed.reason === 'watchlist') return `Inspired by ${seed.title}`;
  return `More like ${seed.title}`;
}

async function fetchSeedRecommendations(seed) {
  const fetchRecs = seed.type === 'tv'
    ? (typeof fetchRecommendedTV === 'function' ? fetchRecommendedTV : null)
    : (typeof fetchRecommendedMovies === 'function' ? fetchRecommendedMovies : null);
  const fetchSimilar = seed.type === 'tv'
    ? (typeof fetchSimilarTV === 'function' ? fetchSimilarTV : null)
    : (typeof fetchSimilarMovies === 'function' ? fetchSimilarMovies : null);

  if (fetchRecs) {
    try {
      const data = await fetchRecs(seed.id, 1);
      if (data && Array.isArray(data.results) && data.results.length > 0) {
        return data.results;
      }
    } catch {
      // lanjut ke fallback similar
    }
  }
  if (fetchSimilar) {
    try {
      const data = await fetchSimilar(seed.id);
      if (data && Array.isArray(data.results) && data.results.length > 0) {
        return data.results;
      }
    } catch {
      return [];
    }
  }
  return [];
}

async function loadPersonalRecommendations() {
  const container = document.getElementById('personalRecsContainer');
  if (!container) return;

  const token = ++personalRecsToken;
  const personalMap = readPersonalRecordsMap();
  const watchlist = typeof getWatchlist === 'function' ? getWatchlist() : [];
  const recentlyViewed = typeof getRecentlyViewed === 'function' ? getRecentlyViewed() : [];

  const { seeds, totalCandidates } = selectRecommendationSeeds(
    personalMap,
    watchlist,
    recentlyViewed,
    PERSONAL_RECS_MAX_ROWS,
    personalRecsOffset
  );

  if (seeds.length === 0) {
    container.hidden = true;
    container.innerHTML = '';
    return;
  }

  // kecualikan judul yang sudah disimpan/ditonton user supaya saran terasa baru
  const excludedKeys = new Set();
  watchlist.forEach((w) => {
    if (w && (w.type === 'movie' || w.type === 'tv') && w.id != null) excludedKeys.add(`${w.type}:${Number(w.id)}`);
  });
  Object.keys(personalMap).forEach((k) => {
    if (/^(movie|tv):[1-9]\d*$/.test(k)) excludedKeys.add(k);
  });
  seeds.forEach((s) => excludedKeys.add(`${s.type}:${s.id}`));

  const settled = await Promise.allSettled(seeds.map((seed) => fetchSeedRecommendations(seed)));
  if (token !== personalRecsToken) return;

  const renderedSections = [];
  seeds.forEach((seed, idx) => {
    const res = settled[idx];
    const raw = res && res.status === 'fulfilled' ? res.value : [];
    const items = filterRecommendedItems(raw, seed.type, excludedKeys, PERSONAL_RECS_ROW_LIMIT);
    if (items.length === 0) return;

    // hindari judul yang sama muncul dua kali di baris rekomendasi kedua
    items.forEach((item) => excludedKeys.add(`${item.type}:${item.id}`));
    renderedSections.push({ seed, items });
  });

  if (renderedSections.length === 0) {
    container.hidden = true;
    container.innerHTML = '';
    return;
  }

  container.innerHTML = '';
  container.hidden = false;

  renderedSections.forEach(({ seed, items }, index) => {
    const section = document.createElement('section');
    section.className = 'section home-recs-section';

    const head = document.createElement('div');
    head.className = 'section__head';

    const title = document.createElement('h2');
    title.className = 'section__title';
    title.textContent = buildRecommendationHeading(seed);
    head.appendChild(title);

    const actions = document.createElement('div');
    actions.className = 'home-recs__actions';

    if (index === 0 && totalCandidates > PERSONAL_RECS_MAX_ROWS) {
      const shuffleBtn = document.createElement('button');
      shuffleBtn.type = 'button';
      shuffleBtn.className = 'section__link section__link--btn home-recs__shuffle';
      shuffleBtn.textContent = 'Shuffle picks';
      shuffleBtn.addEventListener('click', () => {
        personalRecsOffset = (personalRecsOffset + PERSONAL_RECS_MAX_ROWS) % totalCandidates;
        loadPersonalRecommendations();
      });
      actions.appendChild(shuffleBtn);
    }

    const seedLink = document.createElement('a');
    seedLink.className = 'section__link';
    seedLink.href = `detail.html?id=${seed.id}&type=${seed.type}`;
    seedLink.textContent = 'View details';
    actions.appendChild(seedLink);

    head.appendChild(actions);

    const row = document.createElement('div');
    row.className = 'card-row';
    items.forEach((item) => row.appendChild(createMovieCard(item)));

    section.append(head, row);
    container.appendChild(section);
    deferRowPosters(row);
  });
}

/* =========================================================
   BROWSE BY GENRE (chip yang ngarah ke movies.html?genre=ID)
   ========================================================= */

async function loadGenreChips() {
  const wrap = document.getElementById('genreChipRow');

  try {
    const data = await fetchMovieGenres();
    const genres = data.genres || [];

    if (genres.length === 0) {
      wrap.innerHTML = `<p class="state-block__desc">Genre list is not available.</p>`;
      return;
    }

    // nama genre dari TMDB -> bikin elemen lalu isi lewat textContent
    wrap.innerHTML = '';
    genres.forEach((g) => {
      const chip = document.createElement('a');
      chip.className = 'genre-chip';
      chip.href = `movies.html?genre=${g.id}`;
      chip.textContent = g.name;
      wrap.appendChild(chip);
    });
  } catch (error) {
    console.error('Gagal memuat daftar genre:', error);
    wrap.innerHTML = `<p class="state-block__desc">Failed to load the genre list.</p>`;
  }
}

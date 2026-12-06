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
  loadComingUpFromWatchlist(); // jalan di background, tidak menghambat render awal
  loadRecentlyViewedRow();
  bindRecentlyViewedClear();

  document.getElementById('heroPrev').addEventListener('click', () => moveHero(-1));
  document.getElementById('heroNext').addEventListener('click', () => moveHero(1));
  bindHeroAutoplayPause();
  bindHeroSwipe();

  // render ulang row "Continue Your Watchlist" & "Coming Up" tiap kali ada perubahan
  // watchlist di halaman ini (klik wishlist di hero atau di row manapun)
  window.addEventListener('watchlist:change', () => {
    loadContinueWatchlistRow();
    loadComingUpFromWatchlist();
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

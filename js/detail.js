/* =========================================================
  CINEVRA - js/detail.js
   Logic untuk detail.html.
   Halaman ini dipakai untuk MOVIE dan TV SHOW sekaligus,
   dibedakan lewat parameter URL: detail.html?id=123&type=movie
   ========================================================= */

// data film/TV yang sedang ditampilkan, disimpan biar bisa dipakai
// ulang oleh tombol watchlist & trailer tanpa fetch lagi
let currentItem = null;

// daftar URL gambar gallery ukuran penuh & index yang lagi kebuka di lightbox
let galleryImages = [];
let lightboxIndex = 0;

// state untuk panel Reviews (dipisah dari loadDetail supaya kalau
// fetch review-nya gagal atau lambat, sisa halaman detail tetap tampil normal)
const reviewState = {
  id: null,
  type: 'movie',
  page: 1,
  totalPages: 1,
};

// simpan state collection yang sedang tampil biar progres watched bisa ikut ke-update
let currentCollectionState = null;

// detail utama diminta duluan tanpa nunggu sesi akun siap, loadDetail
// nanti tinggal nebeng request ini atau cache-nya
(() => {
  const params = new URLSearchParams(window.location.search);
  const id = params.get('id');
  if (!/^\d+$/.test(id || '')) return;
  const request = params.get('type') === 'tv' ? fetchTVDetails(id) : fetchMovieDetails(id);
  request.catch(() => {});
})();

CinevraCloud.boot( () => {
  const params = new URLSearchParams(window.location.search);
  const id = params.get('id');
  const type = params.get('type') === 'tv' ? 'tv' : 'movie';

  if (!id) {
    showDetailError();
    return;
  }

  loadDetail(id, type);
  bindTabs();
  bindLightbox();
});

/* =========================================================
   LOAD DATA UTAMA
   ========================================================= */

async function loadDetail(id, type) {
  showPageProgress();
  try {
    // detail utama WAJIB berhasil dulu, karena semua section lain (sidebar,
    // cast, gallery, dst) butuh data ini buat bisa dirender
    const details = await (type === 'movie' ? fetchMovieDetails(id) : fetchTVDetails(id));
    currentItem = normalizeDetail(details, type);
    renderDetail(currentItem, details);
    initPersonalDetails(currentItem, details);

    // sisanya (credits, videos, similar, recommended, images) masing-masing
    // ngisi SECTION TERPISAH di halaman, jadi dipakai Promise.allSettled,
    // bukan Promise.all: kalau salah satu gagal (misal endpoint images lagi
    // bermasalah), section itu aja yang kosong, section lain & halaman
    // detail-nya sendiri tetap tampil normal
    const [creditsResult, videosResult, similarResult, recommendedResult, imagesResult] = await Promise.allSettled([
      type === 'movie' ? fetchMovieCredits(id) : fetchTVCredits(id),
      type === 'movie' ? fetchMovieVideos(id) : fetchTVVideos(id),
      type === 'movie' ? fetchSimilarMovies(id) : fetchSimilarTV(id),
      type === 'movie' ? fetchRecommendedMovies(id) : fetchRecommendedTV(id),
      type === 'movie' ? fetchMovieImages(id) : fetchTVImages(id),
    ]);

    [creditsResult, videosResult, similarResult, recommendedResult, imagesResult].forEach((result) => {
      if (result.status === 'rejected') {
        console.error('Salah satu bagian di halaman detail gagal dimuat:', result.reason);
      }
    });

    // request yang gagal fallback ke object kosong; semua fungsi render di
    // bawah ini sudah defensif (credits && credits.cast, dst) jadi tinggal
    // nampilin state "kosong"-nya masing-masing, gak nge-throw
    const credits = creditsResult.status === 'fulfilled' ? creditsResult.value : null;
    const videos = videosResult.status === 'fulfilled' ? videosResult.value : null;
    const similar = similarResult.status === 'fulfilled' ? similarResult.value : { results: [] };
    const recommended = recommendedResult.status === 'fulfilled' ? recommendedResult.value : { results: [] };
    const images = imagesResult.status === 'fulfilled' ? imagesResult.value : null;

    renderSidebar(details, credits, type);
    renderFacts(details, type);
    renderCast(credits);
    renderGallery(images, currentItem);
    renderCardRow('similarRow', similar.results || [], type, 'No similar titles found.');
    renderCardRow('recommendedRow', recommended.results || [], type, 'No recommendations for this title yet.');
    setupTrailerButton(videos);
    loadReviews(id, type);
    loadWhereToWatch(id, type);

    // ambil data franchise/collection kalau film masuk seri tertentu (non-blocking)
    if (type === 'movie' && details.belongs_to_collection && details.belongs_to_collection.id) {
      loadCollection(details.belongs_to_collection.id, currentItem.id);
    } else {
      currentCollectionState = null;
      const collectionSection = document.getElementById('collectionSection');
      if (collectionSection) collectionSection.hidden = true;
    }

    // catat sebagai "baru saja dilihat" (localStorage), dipakai buat
    // row "Recently Viewed" di home.html
    addRecentlyViewed({
      id: currentItem.id,
      type: currentItem.type,
      title: currentItem.title,
      posterPath: currentItem.posterPath,
      rating: currentItem.voteAverage,
      year: formatYear(currentItem.releaseDate),
    });
  } catch (error) {
    console.error('Gagal memuat detail:', error);
    showDetailError();
  } finally {
    hidePageProgress();
  }
}

/**
 * Menyatukan struktur data movie & TV show yang field-nya berbeda
 * (title vs name, release_date vs first_air_date, dst) jadi satu bentuk.
 */
function normalizeDetail(data, type) {
  return {
    id: data.id,
    type,
    title: type === 'movie' ? data.title : data.name,
    tagline: data.tagline || '',
    overview: data.overview,
    releaseDate: type === 'movie' ? data.release_date : data.first_air_date,
    runtime: type === 'movie' ? data.runtime : (data.episode_run_time && data.episode_run_time[0]),
    genres: data.genres || [],
    posterPath: data.poster_path,
    backdropPath: data.backdrop_path,
    voteAverage: data.vote_average,
  };
}

/* =========================================================
   RENDER BAGIAN UTAMA (hero backdrop, poster, judul, dsb)
   ========================================================= */

function renderDetail(item) {
  document.title = `${item.title} - Cinevra`;
  updateMetaTags({
    title: `${item.title} - Cinevra`,
    description: item.overview || `See details, cast, and trailer for ${item.title} on Cinevra.`,
    image: getImageUrl(item.backdropPath || item.posterPath, 'backdrop'),
  });

  // backdrop
  const backdropUrl = getImageUrl(item.backdropPath, 'backdrop');
  const heroSection = document.getElementById('detailHero');
  if (backdropUrl) {
    const bgWrap = document.createElement('div');
    bgWrap.className = 'detail-hero__backdrop';
    const bgImg = document.createElement('img');
    bgImg.fetchPriority = 'high';
    bgImg.decoding = 'async';
    bgImg.src = backdropUrl;
    bgImg.alt = `Backdrop ${item.title}`; // aman: properti .alt, bukan innerHTML
    attachImageFallback(bgImg);
    bgWrap.appendChild(bgImg);
    heroSection.prepend(bgWrap);
  }

  // poster
  const posterUrl = getImageUrl(item.posterPath, 'poster');
  const posterWrap = document.getElementById('detailPoster');
  posterWrap.innerHTML = '';
  if (posterUrl) {
    const posterImg = document.createElement('img');
    posterImg.fetchPriority = 'high';
    posterImg.decoding = 'async';
    posterImg.src = posterUrl;
    posterImg.alt = `Poster ${item.title}`;
    attachImageFallback(posterImg);
    posterWrap.appendChild(posterImg);
  }

  // judul & meta
  document.getElementById('detailTitle').textContent = item.title;

  // tagline gak selalu ada (banyak TV show dan film kecil yang kosong), jadi disembunyikan kalau kosong
  const taglineEl = document.getElementById('detailTagline');
  taglineEl.textContent = item.tagline;
  taglineEl.style.display = item.tagline ? 'block' : 'none';
  document.getElementById('detailOverview').textContent = item.overview || 'No synopsis available.';
  document.getElementById('aboutText').textContent = item.overview || 'No synopsis available for this title.';

  // rating/tahun/runtime murni angka hasil format kita sendiri, aman lewat innerHTML
  document.getElementById('detailMeta').innerHTML = `
    <span class="detail-info__rating">
      <svg viewBox="0 0 24 24"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/></svg>
      ${formatRating(item.voteAverage)}/10
    </span>
    <span class="dot"></span>
    <span>${formatYear(item.releaseDate)}</span>
    ${item.runtime ? `<span class="dot"></span><span>${formatRuntime(item.runtime)}</span>` : ''}
  `;

  // nama genre dari TMDB -> pakai textContent, bukan interpolasi ke innerHTML
  const genresWrap = document.getElementById('detailGenres');
  genresWrap.innerHTML = '';
  item.genres.forEach((g) => {
    const tag = document.createElement('span');
    tag.className = 'genre-tag';
    tag.textContent = g.name;
    genresWrap.appendChild(tag);
  });

  // tombol watchlist
  const watchlistItem = {
    id: item.id,
    type: item.type,
    title: item.title,
    posterPath: item.posterPath,
    rating: item.voteAverage,
    year: formatYear(item.releaseDate),
  };
  const watchlistBtn = document.getElementById('detailWatchlistBtn');
  updateDetailWatchlistBtn(watchlistBtn, watchlistItem);
  watchlistBtn.addEventListener('click', async () => {
    await toggleWatchlist(watchlistItem);
    updateDetailWatchlistBtn(watchlistBtn, watchlistItem);
    playWatchBtnPop(watchlistBtn);
  });

  // tombol "Add to List" buat nyimpen ke daftar buatan sendiri
  const listBtn = document.getElementById('detailListBtn');
  updateDetailListBtn(listBtn, watchlistItem);
  listBtn.addEventListener('click', () => {
    openListPicker(watchlistItem, () => {
      // dialog bisa ngubah watchlist juga, jadi dua tombol disinkronkan lagi
      updateDetailWatchlistBtn(watchlistBtn, watchlistItem);
      updateDetailListBtn(listBtn, watchlistItem);
    });
  });

  // tombol Share: di Vercel pakai /share/<type>/<id> biar preview OG tampil poster & judul asli
  const shareBtn = document.getElementById('detailShareBtn');
  if (shareBtn) {
    shareBtn.addEventListener('click', async () => {
      const shareUrl = buildDetailShareUrl(item.type, item.id);
      if (navigator.share) {
        try {
          await navigator.share({ title: `${item.title} — Cinevra`, url: shareUrl });
          return;
        } catch (error) {
          if (error && error.name === 'AbortError') return;
        }
      }
      try {
        await navigator.clipboard.writeText(shareUrl);
        showToast('Link copied to clipboard');
      } catch {
        showToast(shareUrl);
      }
    });
  }
}

function buildDetailShareUrl(type, id) {
  const previewBase =
    typeof window !== 'undefined' &&
    window.CINEVRA_CONFIG &&
    window.CINEVRA_CONFIG.SHARE_PREVIEW_URL;
  if (previewBase && window.location && window.location.origin && window.location.origin !== 'null') {
    return `${window.location.origin}${previewBase}/${type}/${id}`;
  }
  return window.location ? window.location.href : `detail.html?id=${id}&type=${type}`;
}

function updateDetailListBtn(btn, item) {
  const count = getCustomLists().filter((list) =>
    list.items.some((i) => i.id === item.id && i.type === item.type)
  ).length;
  const icon =
    '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="8" y1="6" x2="21" y2="6"></line><line x1="8" y1="12" x2="21" y2="12"></line><line x1="8" y1="18" x2="21" y2="18"></line><line x1="3" y1="6" x2="3.01" y2="6"></line><line x1="3" y1="12" x2="3.01" y2="12"></line><line x1="3" y1="18" x2="3.01" y2="18"></line></svg>';
  btn.innerHTML = icon;
  btn.appendChild(document.createTextNode(count > 0 ? ` In ${count} ${count === 1 ? 'List' : 'Lists'}` : ' Add to List'));
}

function updateDetailWatchlistBtn(btn, item) {
  const inList = isInWatchlist(item.id, item.type);
  btn.setAttribute('aria-pressed', String(inList));
  btn.innerHTML = inList
    ? `<svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor"><path d="M5 5c0-1.1.9-2 2-2h10a2 2 0 0 1 2 2v16l-7-4-7 4V5z"/></svg> In Watchlist`
    : `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 5c0-1.1.9-2 2-2h10a2 2 0 0 1 2 2v16l-7-4-7 4V5z"/></svg> Add to Watchlist`;
}

/* =========================================================
   SIDEBAR (Director/Creator, Writers, Stars)
   ========================================================= */

function renderSidebar(data, credits, type) {
  const sidebar = document.getElementById('detailSidebar');
  sidebar.innerHTML = '';
  const crew = (credits && credits.crew) || [];
  const cast = (credits && credits.cast) || [];

  let directorLabel = 'Director';
  let directorNames = '';

  if (type === 'movie') {
    directorNames = crew.filter((c) => c.job === 'Director').map((c) => c.name).join(', ');
  } else {
    directorLabel = 'Creator';
    directorNames = (data.created_by || []).map((c) => c.name).join(', ');
  }

  const writerNames = crew
    .filter((c) => ['Screenplay', 'Writer', 'Story'].includes(c.job))
    .map((c) => c.name)
    .filter((name, index, arr) => arr.indexOf(name) === index) // hilangkan duplikat
    .slice(0, 3)
    .join(', ');

  const starNames = cast.slice(0, 3).map((c) => c.name).join(', ');

  // nama director/writer/cast berasal dari TMDB (bisa berisi karakter apa saja),
  // jadi di-render lewat textContent, bukan diselipkan ke innerHTML
  [
    [directorLabel, directorNames],
    ['Writers', writerNames],
    ['Stars', starNames],
  ].forEach(([label, value]) => appendSidebarItem(sidebar, label, value));
}

/**
 * Satu baris label + nilai di kartu sidebar. Nilai kosong dilewati.
 * Nilainya bisa berasal dari TMDB, jadi dipasang lewat textContent.
 */
function appendSidebarItem(container, label, value) {
  if (!value) return;

  const item = document.createElement('div');
  item.className = 'sidebar-card__item';

  const labelEl = document.createElement('p');
  labelEl.className = 'sidebar-card__label';
  labelEl.textContent = label;

  const valueEl = document.createElement('p');
  valueEl.className = 'sidebar-card__value';
  valueEl.textContent = value;

  item.appendChild(labelEl);
  item.appendChild(valueEl);
  container.appendChild(item);
}

/* =========================================================
   INFO TAMBAHAN
   TV show dapat status, jumlah season, jumlah episode, dan network.
   Movie dapat budget dan revenue. Kartunya disembunyikan kalau
   semua datanya kosong (TMDB ngirim 0 buat budget/revenue yang belum ada).
   ========================================================= */

function renderFacts(data, type) {
  const card = document.getElementById('detailFacts');
  card.innerHTML = '';

  let facts = [];

  if (type === 'tv') {
    const networkNames = (data.networks || []).slice(0, 3).map((n) => n.name).join(', ');
    facts = [
      ['Status', data.status],
      ['Seasons', data.number_of_seasons ? String(data.number_of_seasons) : ''],
      ['Episodes', data.number_of_episodes ? String(data.number_of_episodes) : ''],
      ['Network', networkNames],
    ];
  } else {
    facts = [
      ['Budget', formatMoney(data.budget)],
      ['Revenue', formatMoney(data.revenue)],
    ];
  }

  facts.forEach(([label, value]) => appendSidebarItem(card, label, value));
  card.style.display = card.children.length > 0 ? 'block' : 'none';
}

/* =========================================================
   CAST GRID
   ========================================================= */

function renderCast(credits) {
  const grid = document.getElementById('castGrid');
  grid.innerHTML = '';
  const cast = ((credits && credits.cast) || []).slice(0, 12);

  if (cast.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'reviews-empty';
    empty.textContent = 'Cast data is not available.';
    grid.appendChild(empty);
    return;
  }

  cast.forEach((person) => {
    const card = document.createElement('a');
    card.className = 'cast-card';
    card.href = `person.html?id=${person.id}`;

    const photoWrap = document.createElement('div');
    photoWrap.className = 'cast-card__photo';

    const photo = getImageUrl(person.profile_path, 'profile');
    if (photo) {
      const img = document.createElement('img');
      img.src = photo;
      img.alt = person.name; // aman: properti .alt, bukan innerHTML
      img.loading = 'lazy';
      attachImageFallback(img);
      photoWrap.appendChild(img);
    }

    const nameEl = document.createElement('p');
    nameEl.className = 'cast-card__name';
    nameEl.textContent = person.name;

    const roleEl = document.createElement('p');
    roleEl.className = 'cast-card__role';
    roleEl.textContent = person.character || '-';

    card.appendChild(photoWrap);
    card.appendChild(nameEl);
    card.appendChild(roleEl);
    grid.appendChild(card);
  });
}

/* =========================================================
   GALLERY (backdrop & poster dari endpoint /images TMDB, bukan cuma
   backdrop_path/poster_path utama, jadi jauh lebih banyak)
   ========================================================= */

function renderGallery(images, item) {
  const row = document.getElementById('galleryRow');
  row.innerHTML = '';

  const backdrops = (images && images.backdrops) || [];
  const posters = (images && images.posters) || [];

  // gambar yang udah kepakai di hero & poster utama gak usah diulang lagi di gallery
  const alreadyShown = new Set([item && item.posterPath, item && item.backdropPath].filter(Boolean));

  // backdrop ditaruh duluan (lebih enak buat preview horizontal), baru poster.
  // di-dedupe pakai file_path karena TMDB kadang ngirim entri yang sama
  // lebih dari sekali (misal beda metadata vote tapi gambarnya identik),
  // dan diurutkan dari vote_average tertinggi biar yang paling beda-beda
  // kualitasnya (bukan cuma variasi crop tipis-tipis) muncul duluan
  const seenPaths = new Set();
  const combined = [...backdrops, ...posters]
    .sort((a, b) => (b.vote_average || 0) - (a.vote_average || 0))
    .filter((image) => {
      if (alreadyShown.has(image.file_path)) return false;
      if (seenPaths.has(image.file_path)) return false;
      seenPaths.add(image.file_path);
      return true;
    })
    .slice(0, 20);

  if (combined.length === 0) {
    galleryImages = [];
    const empty = document.createElement('p');
    empty.className = 'reviews-empty';
    empty.textContent = 'No additional images yet.';
    row.appendChild(empty);
    return;
  }

  // simpan versi ukuran penuh buat ditampilkan di lightbox, terpisah dari
  // versi kecil (backdropSmall) yang dipakai buat thumbnail di gallery-row
  galleryImages = combined.map((image) => getImageUrl(image.file_path, 'backdrop'));

  combined.forEach((image, index) => {
    const img = document.createElement('img');
    // thumbnail cuma 240px, layar biasa cukup 300px, layar rapat tetap 780px
    img.sizes = '240px';
    img.srcset = `${getImageUrl(image.file_path, 'backdropThumb')} 300w, ${getImageUrl(image.file_path, 'backdropSmall')} 780w`;
    img.src = getImageUrl(image.file_path, 'backdropSmall');
    img.alt = `Gallery image ${index + 1}`;
    img.loading = 'lazy';
    img.decoding = 'async';
    attachImageFallback(img);
    img.addEventListener('click', () => openLightbox(index));
    row.appendChild(img);
  });
}

/* =========================================================
   LIGHTBOX (buka gambar Gallery satu per satu, ukuran penuh)
   ========================================================= */

function bindLightbox() {
  const lightbox = document.getElementById('lightbox');
  if (!lightbox) return;

  document.getElementById('lightboxClose').addEventListener('click', closeLightbox);
  document.getElementById('lightboxPrev').addEventListener('click', () => moveLightbox(-1));
  document.getElementById('lightboxNext').addEventListener('click', () => moveLightbox(1));

  // klik area gelap di luar gambar juga menutup lightbox
  lightbox.addEventListener('click', (event) => {
    if (event.target === lightbox) closeLightbox();
  });

  document.addEventListener('keydown', (event) => {
    if (lightbox.style.display === 'none') return;
    if (event.key === 'Escape') closeLightbox();
    if (event.key === 'ArrowLeft') moveLightbox(-1);
    if (event.key === 'ArrowRight') moveLightbox(1);
  });
}

function openLightbox(index) {
  if (galleryImages.length === 0) return;
  lightboxIndex = index;
  renderLightboxImage();
  document.getElementById('lightbox').style.display = 'flex';
  document.body.style.overflow = 'hidden'; // cegah halaman di belakang ikut discroll
}

function closeLightbox() {
  document.getElementById('lightbox').style.display = 'none';
  document.body.style.overflow = '';
}

function moveLightbox(direction) {
  lightboxIndex = (lightboxIndex + direction + galleryImages.length) % galleryImages.length;
  renderLightboxImage();
}

function renderLightboxImage() {
  const img = document.getElementById('lightboxImage');
  img.src = galleryImages[lightboxIndex];
  img.alt = `Gallery image ${lightboxIndex + 1}`;
  document.getElementById('lightboxCounter').textContent = `${lightboxIndex + 1} / ${galleryImages.length}`;

  // tombol prev/next gak berguna kalau gambarnya cuma satu
  const showNav = galleryImages.length > 1;
  document.getElementById('lightboxPrev').style.display = showNav ? 'flex' : 'none';
  document.getElementById('lightboxNext').style.display = showNav ? 'flex' : 'none';
}

/* =========================================================
   REVIEWS (data asli dari TMDB)
   ========================================================= */

/**
 * Ambil halaman pertama review, lalu pasang tombol "Load More Reviews".
 * Dipanggil terpisah dari Promise.all utama di loadDetail supaya kalau
 * TMDB gagal ngirim review untuk judul ini, sisa halaman detail
 * (poster, cast, similar, dst) tetap tampil normal.
 */
async function loadReviews(id, type) {
  reviewState.id = id;
  reviewState.type = type;
  reviewState.page = 1;
  reviewState.totalPages = 1;

  try {
    const first = type === 'movie' ? await fetchMovieReviews(id, 1) : await fetchTVReviews(id, 1);
    reviewState.totalPages = first.total_pages || 1;
    let results = first.results || [];

    // langsung ambil halaman kedua juga kalau memang ada, biar review
    // yang kelihatan di awal lebih banyak, gak perlu klik Load More dulu
    if (reviewState.totalPages > 1) {
      const second = type === 'movie' ? await fetchMovieReviews(id, 2) : await fetchTVReviews(id, 2);
      results = results.concat(second.results || []);
      reviewState.page = 2;
    }

    renderReviews(results, { reset: true });
  } catch (error) {
    console.error('Gagal memuat review:', error);
    renderReviews([], { reset: true });
  }

  document.getElementById('reviewsLoadMoreBtn').onclick = handleLoadMoreReviews;
}

async function handleLoadMoreReviews() {
  const btn = document.getElementById('reviewsLoadMoreBtn');
  btn.textContent = 'Loading...';
  btn.disabled = true;

  try {
    reviewState.page += 1;
    const data =
      reviewState.type === 'movie'
        ? await fetchMovieReviews(reviewState.id, reviewState.page)
        : await fetchTVReviews(reviewState.id, reviewState.page);
    reviewState.totalPages = data.total_pages || 1;
    renderReviews(data.results || [], { reset: false });
  } catch (error) {
    console.error('Gagal memuat review tambahan:', error);
    reviewState.page -= 1; // batal, biar tombolnya bisa dicoba lagi
  } finally {
    btn.textContent = 'Load More Reviews';
    btn.disabled = false;
  }
}

/**
 * Render daftar review ke panel Reviews. reset=true dipakai waktu
 * halaman detail baru dibuka (daftar lama dikosongkan dulu), reset=false
 * dipakai waktu "Load More Reviews" diklik (hasil baru ditambah ke bawah).
 */
function renderReviews(results, { reset }) {
  const list = document.getElementById('reviewsList');
  const emptyState = document.getElementById('reviewsEmpty');
  const loadMoreWrap = document.getElementById('reviewsLoadMoreWrap');

  if (reset) list.innerHTML = '';

  if (reset && results.length === 0) {
    emptyState.style.display = 'block';
    loadMoreWrap.style.display = 'none';
    return;
  }

  emptyState.style.display = 'none';
  results.forEach((review) => list.appendChild(buildReviewCard(review)));
  loadMoreWrap.style.display = reviewState.page >= reviewState.totalPages ? 'none' : 'flex';
}

/**
 * Bikin satu kartu review dari data mentah TMDB. Nama author, isi
 * review, dan avatar berasal dari user TMDB (bisa berisi karakter
 * apa saja), jadi selalu dirender lewat textContent, bukan innerHTML.
 */
function buildReviewCard(review) {
  const card = document.createElement('div');
  card.className = 'review-card';

  const header = document.createElement('div');
  header.className = 'review-card__header';

  const authorDetails = review.author_details || {};

  const avatar = document.createElement('div');
  avatar.className = 'review-card__avatar';
  const avatarUrl = getReviewAvatarUrl(authorDetails.avatar_path);
  if (avatarUrl) {
    const img = document.createElement('img');
    img.src = avatarUrl;
    img.alt = review.author || 'Reviewer';
    img.loading = 'lazy';
    attachImageFallback(img);
    avatar.appendChild(img);
  } else {
    avatar.textContent = (review.author || '?').charAt(0).toUpperCase();
  }

  const meta = document.createElement('div');
  meta.className = 'review-card__meta';

  const authorEl = document.createElement('p');
  authorEl.className = 'review-card__author';
  authorEl.textContent = review.author || 'Anonymous';
  meta.appendChild(authorEl);

  const dateText = formatReviewDate(review.created_at);
  if (dateText) {
    const dateEl = document.createElement('p');
    dateEl.className = 'review-card__date';
    dateEl.textContent = dateText;
    meta.appendChild(dateEl);
  }

  header.appendChild(avatar);
  header.appendChild(meta);

  if (authorDetails.rating) {
    const ratingEl = document.createElement('span');
    ratingEl.className = 'review-card__rating';
    const ratingIcon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    ratingIcon.setAttribute('viewBox', '0 0 24 24');
    ratingIcon.innerHTML = '<path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/>';
    ratingEl.appendChild(ratingIcon);
    ratingEl.appendChild(document.createTextNode(`${authorDetails.rating}/10`));
    header.appendChild(ratingEl);
  }

  const content = document.createElement('p');
  content.className = 'review-card__content';
  content.textContent = review.content || '';

  card.appendChild(header);
  card.appendChild(content);

  // review yang panjang di-ringkas dulu (line-clamp), ada tombol buat buka penuh
  if ((review.content || '').length > 400) {
    content.classList.add('is-clamped');

    const toggleBtn = document.createElement('button');
    toggleBtn.type = 'button';
    toggleBtn.className = 'review-card__toggle';
    toggleBtn.textContent = 'Read more';
    toggleBtn.addEventListener('click', () => {
      const stillClamped = content.classList.toggle('is-clamped');
      toggleBtn.textContent = stillClamped ? 'Read more' : 'Sembunyikan';
    });
    card.appendChild(toggleBtn);
  }

  return card;
}

/**
 * TMDB kadang mengirim avatar_path berupa link Gravatar lengkap
 * (diawali "/https://..."), kadang path relatif TMDB biasa seperti
 * gambar profil lain di aplikasi ini. Fungsi ini menyesuaikan keduanya.
 */
function getReviewAvatarUrl(avatarPath) {
  if (!avatarPath) return null;
  if (avatarPath.startsWith('/http')) return avatarPath.slice(1);
  return getImageUrl(avatarPath, 'profile');
}

/* =========================================================
   SIMILAR & RECOMMENDED MOVIES/TV SHOWS
   Dipakai bareng buat panel Similar dan panel Recommended.
   Similar dari TMDB dicocokkan lewat genre/keyword, sedangkan
   Recommended dicocokkan lewat pola tontonan user lain, jadi
   dua endpoint terpisah tapi cara render-nya sama persis.
   ========================================================= */

function renderCardRow(containerId, items, type, emptyMessage) {
  const row = document.getElementById(containerId);
  row.innerHTML = '';

  if (items.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'reviews-empty';
    empty.textContent = emptyMessage;
    row.appendChild(empty);
    return;
  }

  items.slice(0, 12).forEach((item) => {
    const card = createMovieCard({
      id: item.id,
      type,
      title: type === 'movie' ? item.title : item.name,
      posterPath: item.poster_path,
      rating: item.vote_average,
      year: formatYear(type === 'movie' ? item.release_date : item.first_air_date),
    });
    row.appendChild(card);
  });
  deferRowPosters(row);
}

/* =========================================================
   WHERE TO WATCH
   Data provider streaming/sewa/beli per negara dari TMDB (sumber
   aslinya JustWatch). Negara yang dipakai diprioritaskan ID, lalu
   US, lalu negara pertama yang tersedia di data kalau dua itu
   tidak ada. Section-nya disembunyikan total kalau memang tidak
   ada data provider sama sekali untuk judul ini.
   ========================================================= */

const WATCH_PROVIDER_GROUPS = [
  { key: 'flatrate', label: 'Streaming' },
  { key: 'free', label: 'Free' },
  { key: 'ads', label: 'Free (with ads)' },
  { key: 'rent', label: 'Rent' },
  { key: 'buy', label: 'Buy' },
];

async function loadWhereToWatch(id, type) {
  const section = document.getElementById('whereToWatchSection');
  if (!section) return;

  try {
    const data = type === 'movie' ? await fetchMovieWatchProviders(id) : await fetchTVWatchProviders(id);
    renderWhereToWatch(data.results || {});
  } catch (error) {
    console.error('Gagal memuat data Where to Watch:', error);
    section.style.display = 'none';
  }
}

/**
 * Tentukan negara default untuk Where to Watch: utamakan preferensi user
 * kalau tersedia di judul ini, kalau nggak baru fallback ke ID -> US -> alfabet.
 */
function resolveDefaultWatchRegion(availableCountries, preferredRegion) {
  if (!Array.isArray(availableCountries) || availableCountries.length === 0) return '';
  const preferred = typeof preferredRegion === 'string' ? preferredRegion.trim().toUpperCase() : '';
  if (preferred && availableCountries.includes(preferred)) return preferred;
  if (availableCountries.includes('ID')) return 'ID';
  if (availableCountries.includes('US')) return 'US';
  return availableCountries.slice().sort()[0];
}

/**
 * Section Where to Watch bisa nampilin data provider dari negara mana pun
 * yang tersedia di response TMDB, bukan cuma negara default (ID/US), lewat
 * dropdown pemilih negara. Fetch cuma sekali (loadWhereToWatch), ganti
 * negara di dropdown cuma render ulang dari data yang sudah ada.
 */
function renderWhereToWatch(resultsByCountry) {
  const section = document.getElementById('whereToWatchSection');
  const countrySelect = document.getElementById('watchProvidersCountrySelect');

  // cuma negara yang beneran punya minimal satu provider yang masuk dropdown,
  // biar gak ada opsi kosong yang bikin bingung
  const availableCountries = Object.keys(resultsByCountry).filter((code) =>
    WATCH_PROVIDER_GROUPS.some((g) => (resultsByCountry[code][g.key] || []).length > 0)
  );

  if (availableCountries.length === 0) {
    section.style.display = 'none';
    return;
  }

  section.style.display = 'block';

  const preferredRegion = typeof getPreferredWatchRegion === 'function' ? getPreferredWatchRegion() : '';
  const defaultCountry = resolveDefaultWatchRegion(availableCountries, preferredRegion);

  countrySelect.innerHTML = '';
  availableCountries
    .slice()
    .sort((a, b) => getCountryDisplayName(a).localeCompare(getCountryDisplayName(b)))
    .forEach((code) => {
      const option = document.createElement('option');
      option.value = code;
      option.textContent = `${getCountryDisplayName(code)} (${code})`;
      countrySelect.appendChild(option);
    });
  countrySelect.value = defaultCountry;

  renderWatchProviderGroups(resultsByCountry[defaultCountry]);
  countrySelect.onchange = () => {
    const selectedCode = countrySelect.value;
    if (typeof setPreferredWatchRegion === 'function') {
      setPreferredWatchRegion(selectedCode);
    }
    renderWatchProviderGroups(resultsByCountry[selectedCode]);
    if (typeof showToast === 'function') {
      showToast('Default streaming region saved');
    }
  };
}

/**
 * Render grup provider (Streaming/Sewa/Beli/dst) buat SATU negara.
 * Dipisah dari renderWhereToWatch supaya bisa dipanggil ulang tiap kali
 * negara di dropdown diganti, tanpa perlu fetch atau isi ulang dropdown-nya.
 */
function renderWatchProviderGroups(countryData) {
  const groupsWrap = document.getElementById('watchProvidersGroups');
  groupsWrap.innerHTML = '';

  WATCH_PROVIDER_GROUPS.forEach((group) => {
    const providers = (countryData && countryData[group.key]) || [];
    if (providers.length === 0) return;

    const groupEl = document.createElement('div');
    groupEl.className = 'watch-providers__group';

    const labelEl = document.createElement('p');
    labelEl.className = 'watch-providers__group-label';
    labelEl.textContent = group.label;
    groupEl.appendChild(labelEl);

    const logosWrap = document.createElement('div');
    logosWrap.className = 'watch-providers__logos';

    providers
      .slice()
      .sort((a, b) => (a.display_priority || 0) - (b.display_priority || 0))
      .forEach((provider) => {
        const watchUrl = buildProviderWatchUrl(provider, currentItem && currentItem.title, countryData.link);
        logosWrap.appendChild(buildProviderLogo(provider, watchUrl));
      });

    groupEl.appendChild(logosWrap);
    groupsWrap.appendChild(groupEl);
  });
}

/**
 * Satu logo provider (Netflix, Disney+, dst). Dibuat jadi link keluar
 * langsung ke halaman pencarian judul ini di situs providernya sendiri
 * (lihat buildProviderWatchUrl), bukan muter dulu lewat TMDB. Kalau
 * gak ada URL yang bisa dibuat, tilenya dibikin non-interaktif aja.
 */
function buildProviderLogo(provider, watchUrl) {
  const tile = document.createElement(watchUrl ? 'a' : 'div');
  if (watchUrl) {
    tile.href = watchUrl;
    tile.target = '_blank';
    tile.rel = 'noopener noreferrer';
  }
  tile.className = 'watch-providers__logo';
  tile.title = provider.provider_name;
  tile.setAttribute('aria-label', provider.provider_name);

  const logoUrl = getImageUrl(provider.logo_path, 'providerLogo');
  if (logoUrl) {
    const img = document.createElement('img');
    img.src = logoUrl;
    img.alt = provider.provider_name;
    img.loading = 'lazy';
    attachImageFallback(img);
    tile.appendChild(img);
  } else {
    tile.textContent = provider.provider_name;
  }

  return tile;
}

/* =========================================================
   MOVIE COLLECTION / FRANCHISE
   Menampilkan daftar film lain dalam satu franchise/koleksi
   secara kronologis beserta progres berapa yang sudah ditonton.
   ========================================================= */

/**
 * Urutkan daftar film dalam koleksi secara kronologis (release_date naik).
 * Film yang belum punya tanggal rilis (kosong/TBA) ditaruh paling belakang.
 */
function sortCollectionParts(parts) {
  if (!Array.isArray(parts)) return [];
  return parts
    .filter((part) => part && part.id != null)
    .slice()
    .sort((a, b) => {
      const dateA = typeof a.release_date === 'string' && a.release_date.trim() ? a.release_date.trim() : '';
      const dateB = typeof b.release_date === 'string' && b.release_date.trim() ? b.release_date.trim() : '';
      if (dateA && dateB) {
        if (dateA !== dateB) return dateA.localeCompare(dateB);
      } else if (dateA) {
        return -1;
      } else if (dateB) {
        return 1;
      }
      return (a.id || 0) - (b.id || 0);
    });
}

function isCollectionPartWatched(partId) {
  const watchedInList = typeof isWatched === 'function' && isWatched(partId, 'movie');
  const watchedInDiary =
    typeof getPersonalRecord === 'function' && Boolean(getPersonalRecord('movie', partId)?.watchedOn);
  return watchedInList || watchedInDiary;
}

/**
 * Hitung jumlah film yang sudah ditonton dan persentase progres koleksi.
 */
function computeCollectionProgress(parts, checkWatched = isCollectionPartWatched) {
  const list = Array.isArray(parts) ? parts : [];
  const total = list.length;
  let watchedCount = 0;
  const watchedIds = new Set();

  list.forEach((part) => {
    if (part && part.id != null && checkWatched(part.id)) {
      watchedCount += 1;
      watchedIds.add(part.id);
    }
  });

  const percent = total > 0 ? Math.round((watchedCount / total) * 100) : 0;
  return { watchedCount, total, percent, watchedIds };
}

function formatCollectionHeading(name) {
  const trimmed = typeof name === 'string' ? name.trim() : '';
  if (!trimmed) return 'Movie Collection';
  return /^the\s+/i.test(trimmed) ? `Part of ${trimmed}` : `Part of the ${trimmed}`;
}

async function loadCollection(collectionId, currentMovieId) {
  const section = document.getElementById('collectionSection');
  if (!section || !collectionId) return;

  try {
    const collection = await fetchCollectionDetails(collectionId);
    const sortedParts = sortCollectionParts(collection && collection.parts);

    // cuma tampilkan kalau franchise punya minimal 2 film
    if (sortedParts.length < 2) {
      currentCollectionState = null;
      section.hidden = true;
      return;
    }

    currentCollectionState = { collection, sortedParts, currentMovieId };
    renderCollection(collection, sortedParts, currentMovieId);
  } catch (error) {
    // kalau endpoint collection gagal, sembunyikan diam-diam biar halaman detail tetap normal
    console.error('Gagal memuat data collection:', error);
    currentCollectionState = null;
    section.hidden = true;
  }
}

function renderCollection(collection, sortedParts, currentMovieId) {
  const section = document.getElementById('collectionSection');
  const titleEl = document.getElementById('collectionTitle');
  const badgeEl = document.getElementById('collectionProgressBadge');
  const barEl = document.getElementById('collectionProgressBar');
  const fillEl = document.getElementById('collectionProgressFill');
  const listEl = document.getElementById('collectionList');
  if (!section || !titleEl || !badgeEl || !barEl || !fillEl || !listEl) return;

  const progress = computeCollectionProgress(sortedParts);

  titleEl.textContent = formatCollectionHeading(collection && collection.name);
  badgeEl.textContent = `${progress.watchedCount} of ${progress.total} watched`;
  barEl.setAttribute('aria-valuenow', String(progress.percent));
  fillEl.style.width = `${progress.percent}%`;

  listEl.innerHTML = '';
  sortedParts.forEach((part) => {
    const isCurrent = part.id === currentMovieId;
    const watched = progress.watchedIds.has(part.id);
    listEl.appendChild(buildCollectionCard(part, { isCurrent, watched }));
  });

  section.hidden = false;
}

function buildCollectionCard(part, { isCurrent, watched }) {
  const card = document.createElement('a');
  card.className = 'collection-card';
  if (isCurrent) {
    card.classList.add('is-current');
    card.setAttribute('aria-current', 'page');
  }
  if (watched) card.classList.add('is-watched');
  card.href = `detail.html?id=${part.id}&type=movie`;

  const posterWrap = document.createElement('div');
  posterWrap.className = 'collection-card__poster';

  const posterUrl = typeof getImageUrl === 'function' ? getImageUrl(part.poster_path, 'posterSmall') : null;
  if (posterUrl) {
    const img = document.createElement('img');
    img.src = posterUrl;
    img.alt = part.title ? `Poster ${part.title}` : 'Movie poster';
    img.loading = 'lazy';
    img.decoding = 'async';
    if (typeof attachImageFallback === 'function') attachImageFallback(img);
    posterWrap.appendChild(img);
  } else {
    const placeholder = document.createElement('div');
    placeholder.className = 'collection-card__placeholder';
    placeholder.textContent = part.title || 'Untitled';
    posterWrap.appendChild(placeholder);
  }

  if (isCurrent) {
    const currentPill = document.createElement('span');
    currentPill.className = 'collection-card__pill';
    currentPill.textContent = 'Current';
    posterWrap.appendChild(currentPill);
  }

  if (watched) {
    const watchedBadge = document.createElement('span');
    watchedBadge.className = 'collection-card__watched';
    watchedBadge.title = 'Watched';
    watchedBadge.setAttribute('aria-label', 'Watched');
    const checkIcon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    checkIcon.setAttribute('width', '13');
    checkIcon.setAttribute('height', '13');
    checkIcon.setAttribute('viewBox', '0 0 24 24');
    checkIcon.setAttribute('fill', 'none');
    checkIcon.setAttribute('stroke', 'currentColor');
    checkIcon.setAttribute('stroke-width', '3');
    checkIcon.setAttribute('aria-hidden', 'true');
    const polyline = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
    polyline.setAttribute('points', '20 6 9 17 4 12');
    checkIcon.appendChild(polyline);
    watchedBadge.appendChild(checkIcon);
    posterWrap.appendChild(watchedBadge);
  }

  const body = document.createElement('div');
  body.className = 'collection-card__body';

  const titleEl = document.createElement('p');
  titleEl.className = 'collection-card__title';
  titleEl.textContent = part.title || 'Untitled';

  const metaEl = document.createElement('div');
  metaEl.className = 'collection-card__meta';

  const yearEl = document.createElement('span');
  const yearText = typeof formatYear === 'function' ? formatYear(part.release_date) : '';
  yearEl.textContent = yearText && yearText !== '-' ? yearText : 'TBA';
  metaEl.appendChild(yearEl);

  if (part.vote_average > 0) {
    const ratingEl = document.createElement('span');
    ratingEl.className = 'collection-card__rating';
    const starIcon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    starIcon.setAttribute('width', '11');
    starIcon.setAttribute('height', '11');
    starIcon.setAttribute('viewBox', '0 0 24 24');
    starIcon.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', 'M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z');
    starIcon.appendChild(path);
    ratingEl.appendChild(starIcon);
    const ratingValue = typeof formatRating === 'function' ? formatRating(part.vote_average) : String(part.vote_average);
    ratingEl.appendChild(document.createTextNode(ratingValue));
    metaEl.appendChild(ratingEl);
  }

  body.appendChild(titleEl);
  body.appendChild(metaEl);

  card.appendChild(posterWrap);
  card.appendChild(body);
  return card;
}

if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  window.addEventListener('watchlist:change', () => {
    if (currentCollectionState) {
      renderCollection(
        currentCollectionState.collection,
        currentCollectionState.sortedParts,
        currentCollectionState.currentMovieId
      );
    }
  });
}

/* =========================================================
   TABS
   ========================================================= */

function bindTabs() {
  const tabs = Array.from(document.querySelectorAll('.detail-tab'));

  function activateTab(tab) {
    tabs.forEach((t) => {
      t.classList.remove('is-active');
      t.setAttribute('aria-selected', 'false');
      t.tabIndex = -1;
    });
    document.querySelectorAll('.detail-tab-panel').forEach((p) => p.classList.remove('is-active'));

    tab.classList.add('is-active');
    tab.setAttribute('aria-selected', 'true');
    tab.tabIndex = 0;
    document.getElementById(`tabPanel-${tab.dataset.tab}`).classList.add('is-active');
  }

  tabs.forEach((tab, index) => {
    tab.addEventListener('click', () => {
      activateTab(tab);
      tab.focus();
    });

    // navigasi panah kiri/kanan antar tab, pola standar ARIA tablist
    // (fokus + aktivasi langsung pindah bareng, gak cuma fokus doang)
    tab.addEventListener('keydown', (event) => {
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      event.preventDefault();
      const nextIndex = event.key === 'ArrowRight' ? (index + 1) % tabs.length : (index - 1 + tabs.length) % tabs.length;
      activateTab(tabs[nextIndex]);
      tabs[nextIndex].focus();
    });
  });
}

/* =========================================================
   TRAILER (embed langsung di halaman)
   Tombol "Watch Trailer" nge-toggle player yang nempel di halaman,
   bukan buka modal/popup dan bukan pindah ke YouTube.
   ========================================================= */

function setupTrailerButton(videos) {
  const trailer = ((videos && videos.results) || []).find(
    (v) => v.site === 'YouTube' && (v.type === 'Trailer' || v.type === 'Teaser')
  );

  const btn = document.getElementById('detailTrailerBtn');
  const btnText = document.getElementById('detailTrailerBtnText');

  // trailer lama (kalau ada) ditutup dulu setiap kali halaman detail baru dimuat
  closeInlineTrailer();

  if (!trailer) {
    btn.disabled = true;
    if (btnText) btnText.textContent = 'Trailer Unavailable';
    return;
  }

  btn.disabled = false;
  if (btnText) btnText.textContent = 'Watch Trailer';
  btn.onclick = () => toggleInlineTrailer(trailer.key, btnText);
}

function toggleInlineTrailer(youtubeKey, btnText) {
  const section = document.getElementById('trailerInline');
  const isOpen = section.style.display !== 'none';

  if (isOpen) {
    closeInlineTrailer();
    return;
  }

  const wrap = document.getElementById('trailerInlineWrap');
  const iframe = document.createElement('iframe');
  iframe.src = `https://www.youtube.com/embed/${youtubeKey}?autoplay=1`;
  iframe.title = 'Trailer';
  iframe.allow = 'autoplay; encrypted-media';
  iframe.allowFullscreen = true;
  wrap.innerHTML = '';
  wrap.appendChild(iframe);

  section.style.display = 'block';
  if (btnText) btnText.textContent = 'Hide Trailer';
  section.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function closeInlineTrailer() {
  const section = document.getElementById('trailerInline');
  const wrap = document.getElementById('trailerInlineWrap');
  const btnText = document.getElementById('detailTrailerBtnText');
  if (!section) return;

  section.style.display = 'none';
  if (wrap) wrap.innerHTML = ''; // hentikan video begitu ditutup
  if (btnText && (btnText.textContent === 'Hide Trailer' || btnText.textContent === 'Sembunyikan Trailer')) {
    const isId = typeof getPreferredLanguage === 'function' && getPreferredLanguage() === 'id-ID';
    btnText.textContent = isId ? 'Tonton Trailer' : 'Watch Trailer';
  }
}

/* =========================================================
   ERROR STATE
   ========================================================= */

function showDetailError() {
  document.getElementById('detailContent').style.display = 'none';
  document.getElementById('detailErrorState').style.display = 'flex';
}

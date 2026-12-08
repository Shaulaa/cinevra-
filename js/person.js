/* =========================================================
  CINEVRA - js/person.js
   Logic untuk person.html (profil aktor/crew).
   Diakses lewat: person.html?id=123
   ========================================================= */

let filmographyItems = []; // menyimpan semua data filmography, difilter ulang saat ganti tab
let activeFilmographyFilter = 'all'; // tab kategori aktif: 'all' | 'movie' | 'tv'
let filmographyUnwatchedOnly = false; // status toggle filter "Unwatched only"

if (typeof CinevraCloud !== 'undefined') {
  CinevraCloud.boot(() => {
    const params = new URLSearchParams(window.location.search);
    const id = params.get('id');

    if (!id) {
      showPersonError();
      return;
    }

    loadPerson(id);
    bindFilmographyTabs();
    bindWatchlistRefresh();
  });
}

async function loadPerson(id) {
  showPageProgress();
  try {
    const [person, credits] = await Promise.all([
      fetchPersonDetails(id),
      fetchPersonCombinedCredits(id),
    ]);

    renderPerson(person);
    prepareFilmography(credits);
    renderFilmographyProgress();
    renderFilmography(activeFilmographyFilter);
  } catch (error) {
    console.error('Gagal memuat data person:', error);
    showPersonError();
  } finally {
    hidePageProgress();
  }
}

function renderPerson(person) {
  document.title = `${person.name} - Cinevra`;
  updateMetaTags({
    title: `${person.name} - Cinevra`,
    description: person.biography || `See the profile and filmography of ${person.name} on Cinevra.`,
    image: getImageUrl(person.profile_path, 'poster'),
  });

  const photoUrl = getImageUrl(person.profile_path, 'poster');
  const photoWrap = document.getElementById('personPhoto');
  photoWrap.innerHTML = '';
  if (photoUrl) {
    const img = document.createElement('img');
    img.src = photoUrl;
    img.alt = person.name; // aman: properti .alt, bukan innerHTML
    attachImageFallback(img);
    photoWrap.appendChild(img);
  }

  document.getElementById('personName').textContent = person.name;

  const metaWrap = document.getElementById('personMeta');
  metaWrap.innerHTML = '';
  const metaItems = [];

  if (person.known_for_department) {
    metaItems.push(['Known For', person.known_for_department]);
  }
  if (person.birthday) {
    metaItems.push(['Birthday', formatPersonDate(person.birthday)]);
  }
  if (person.place_of_birth) {
    metaItems.push(['Place of Birth', person.place_of_birth]);
  }
  if (person.deathday) {
    metaItems.push(['Died', formatPersonDate(person.deathday)]);
  }

  // known_for_department & place_of_birth berasal dari TMDB (bisa berisi
  // karakter apa saja), jadi dirender lewat textContent, bukan innerHTML
  metaItems.forEach(([label, value]) => {
    const item = document.createElement('div');
    item.className = 'person-info__meta-item';

    const labelEl = document.createElement('span');
    labelEl.className = 'person-info__meta-label';
    labelEl.textContent = label;

    const valueEl = document.createElement('span');
    valueEl.className = 'person-info__meta-value';
    valueEl.textContent = value;

    item.appendChild(labelEl);
    item.appendChild(valueEl);
    metaWrap.appendChild(item);
  });

  const bioEl = document.getElementById('personBio');
  const toggleBtn = document.getElementById('bioToggleBtn');
  bioEl.textContent = person.biography || 'No biography available for this person yet.';

  // tombol "Read more" cuma muncul kalau teksnya kepotong (lebih dari 6 baris)
  requestAnimationFrame(() => {
    if (bioEl.scrollHeight > bioEl.clientHeight + 4) {
      toggleBtn.style.display = 'inline-block';
    }
  });

  toggleBtn.addEventListener('click', () => {
    const isClamped = bioEl.classList.toggle('is-clamped');
    toggleBtn.textContent = isClamped ? 'Read more' : 'Show less';
  });
}

function formatPersonDate(dateString) {
  const date = new Date(dateString);
  return date.toLocaleDateString('en-US', { day: 'numeric', month: 'long', year: 'numeric' });
}

/**
 * Cek apakah satu kredit filmografi sudah ditonton user:
 * bisa dari status watched di watchlist, atau punya tanggal tonton (watchedOn)
 * di catatan personal (konsisten dengan isCollectionPartWatched di detail.js).
 */
function isPersonCreditWatched(credit) {
  if (!credit || credit.id == null) return false;
  const type = credit.type || credit.media_type;
  if (!type) return false;

  const watchedInList = typeof isWatched === 'function' && isWatched(credit.id, type);
  const watchedInDiary =
    typeof getPersonalRecord === 'function' && Boolean(getPersonalRecord(type, credit.id)?.watchedOn);
  return Boolean(watchedInList || watchedInDiary);
}

/**
 * Hitung progres tontonan dari daftar kredit filmografi.
 * Dideduplikasi berdasarkan `${type}:${id}` supaya judul yang muncul lebih dari sekali
 * tidak terhitung ganda.
 */
function computeFilmographyProgress(credits) {
  if (!Array.isArray(credits) || credits.length === 0) {
    return { watched: 0, total: 0, percent: 0 };
  }

  const seen = new Set();
  let watched = 0;
  let total = 0;

  credits.forEach((credit) => {
    if (!credit || credit.id == null) return;
    const type = credit.type || credit.media_type;
    if (!type) return;

    const key = `${type}:${credit.id}`;
    if (seen.has(key)) return;
    seen.add(key);

    total += 1;
    if (isPersonCreditWatched(credit)) {
      watched += 1;
    }
  });

  const percent = total > 0 ? Math.round((watched / total) * 100) : 0;
  return { watched, total, percent };
}

/**
 * Filter daftar kredit berdasarkan opsi `unwatchedOnly`.
 * Selalu mengembalikan array baru tanpa memutasi array input.
 */
function filterFilmographyCredits(credits, { unwatchedOnly = false } = {}) {
  if (!Array.isArray(credits)) return [];
  if (!unwatchedOnly) return credits.slice();
  return credits.filter((credit) => !isPersonCreditWatched(credit));
}

function formatFilmographyProgressText(progress) {
  const unit = progress.total === 1 ? 'title' : 'titles';
  return `Watched ${progress.watched} of ${progress.total} ${unit} · ${progress.percent}%`;
}

/**
 * Render bar progres dan counter filmografi di atas daftar judul.
 * Disembunyikan otomatis kalau total filmografi kosong (0).
 */
function renderFilmographyProgress() {
  const wrap = document.getElementById('filmographyProgress');
  const textEl = document.getElementById('filmographyProgressText');
  const barEl = document.getElementById('filmographyProgressBar');
  const fillEl = document.getElementById('filmographyProgressFill');
  if (!wrap || !textEl || !barEl || !fillEl) return;

  const progress = computeFilmographyProgress(filmographyItems);
  if (progress.total === 0) {
    wrap.hidden = true;
    return;
  }

  wrap.hidden = false;
  textEl.textContent = formatFilmographyProgressText(progress);
  barEl.setAttribute('aria-valuenow', String(progress.percent));
  fillEl.style.width = `${progress.percent}%`;
}

function createFilmographyWatchedBadge() {
  const badge = document.createElement('span');
  badge.className = 'filmography-card__watched';
  badge.title = 'Watched';
  badge.setAttribute('aria-label', 'Watched');

  const checkIcon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  checkIcon.setAttribute('width', '13');
  checkIcon.setAttribute('height', '13');
  checkIcon.setAttribute('viewBox', '0 0 24 24');
  checkIcon.setAttribute('fill', 'none');
  checkIcon.setAttribute('stroke', 'currentColor');
  checkIcon.setAttribute('stroke-width', '3');
  checkIcon.setAttribute('stroke-linecap', 'round');
  checkIcon.setAttribute('stroke-linejoin', 'round');
  checkIcon.setAttribute('aria-hidden', 'true');

  const polyline = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
  polyline.setAttribute('points', '20 6 9 17 4 12');
  checkIcon.appendChild(polyline);
  badge.appendChild(checkIcon);
  return badge;
}

function updateFilmographyCardWatchedBadge(card, watched) {
  if (!card) return;
  card.classList.toggle('is-watched', Boolean(watched));

  const posterWrap = typeof card.querySelector === 'function' ? card.querySelector('.movie-card__poster-wrap') : null;
  if (!posterWrap) return;

  const existing = typeof posterWrap.querySelector === 'function' ? posterWrap.querySelector('.filmography-card__watched') : null;
  if (watched && !existing) {
    posterWrap.appendChild(createFilmographyWatchedBadge());
  } else if (!watched && existing && existing.parentNode) {
    existing.parentNode.removeChild(existing);
  }
}

function syncFilmographyWatchedBadges() {
  const grid = document.getElementById('filmographyGrid');
  if (!grid || typeof grid.querySelectorAll !== 'function') return;

  grid.querySelectorAll('.movie-card').forEach((card) => {
    const rawId = card.dataset && card.dataset.mediaId;
    const type = card.dataset && card.dataset.mediaType;
    if (!rawId || !type) return;
    const numericId = Number(rawId);
    const id = Number.isNaN(numericId) ? rawId : numericId;
    updateFilmographyCardWatchedBadge(card, isPersonCreditWatched({ id, type }));
  });
}

/**
 * Menggabungkan cast movie & TV dari combined_credits jadi satu daftar,
 * menghapus duplikat (kadang satu judul muncul 2x kalau orangnya
 * berperan lebih dari satu karakter), lalu urutkan dari yang paling populer.
 */
function prepareFilmography(credits) {
  const rawList = (credits && credits.cast) || [];
  const seen = new Set();
  const deduped = [];

  rawList.forEach((item) => {
    if (!item || item.id == null || !item.media_type) return;
    const key = `${item.media_type}:${item.id}`;
    if (seen.has(key)) return;
    seen.add(key);
    deduped.push(item);
  });

  deduped.sort((a, b) => (b.popularity || 0) - (a.popularity || 0));
  filmographyItems = deduped;
}

function bindFilmographyTabs() {
  document.querySelectorAll('.filmography-tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('.filmography-tab').forEach((t) => t.classList.remove('is-active'));
      tab.classList.add('is-active');
      activeFilmographyFilter = tab.dataset.filter || 'all';
      renderFilmography(activeFilmographyFilter);
    });
  });

  const unwatchedBtn = document.getElementById('unwatchedOnlyBtn');
  if (unwatchedBtn) {
    unwatchedBtn.addEventListener('click', () => {
      filmographyUnwatchedOnly = !filmographyUnwatchedOnly;
      unwatchedBtn.setAttribute('aria-pressed', String(filmographyUnwatchedOnly));
      unwatchedBtn.classList.toggle('is-active', filmographyUnwatchedOnly);
      renderFilmography(activeFilmographyFilter);
    });
  }
}

function refreshFilmographyProgressState() {
  renderFilmographyProgress();
  if (filmographyUnwatchedOnly) {
    renderFilmography(activeFilmographyFilter);
  } else {
    syncFilmographyWatchedBadges();
  }
}

function bindWatchlistRefresh() {
  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('watchlist:change', refreshFilmographyProgressState);
  }
}

function getFilmographyEmptyMessage(filter, hasCategoryItems) {
  if (filmographyUnwatchedOnly && hasCategoryItems) {
    if (filter === 'movie') {
      return 'You have watched every movie in this filmography! Turn off "Unwatched only" to browse them again.';
    }
    if (filter === 'tv') {
      return 'You have watched every TV show in this filmography! Turn off "Unwatched only" to browse them again.';
    }
    return 'You have watched everything in this filmography! Turn off "Unwatched only" to see all titles again.';
  }
  return 'No filmography data for this category yet.';
}

function renderFilmography(filter) {
  const activeFilter = filter || activeFilmographyFilter || 'all';
  activeFilmographyFilter = activeFilter;

  const grid = document.getElementById('filmographyGrid');
  const emptyState = document.getElementById('filmographyEmpty');
  const emptyText = document.getElementById('filmographyEmptyText') || (emptyState && emptyState.querySelector('.state-block__desc'));
  if (!grid || !emptyState) return;
  grid.innerHTML = '';

  const categoryItems =
    activeFilter === 'all' ? filmographyItems : filmographyItems.filter((i) => i.media_type === activeFilter);
  const items = filterFilmographyCredits(categoryItems, { unwatchedOnly: filmographyUnwatchedOnly });

  if (items.length === 0) {
    grid.style.display = 'none';
    emptyState.style.display = 'flex';
    if (emptyText) {
      emptyText.textContent = getFilmographyEmptyMessage(activeFilter, categoryItems.length > 0);
    }
    return;
  }

  grid.style.display = 'grid';
  emptyState.style.display = 'none';

  items.slice(0, 24).forEach((item, index) => {
    const card = createMovieCard({
      id: item.id,
      type: item.media_type,
      title: item.media_type === 'movie' ? item.title : item.name,
      posterPath: item.poster_path,
      rating: item.vote_average,
      year: formatYear(item.media_type === 'movie' ? item.release_date : item.first_air_date),
    });
    if (card.dataset) {
      card.dataset.mediaId = String(item.id);
      card.dataset.mediaType = item.media_type;
    }
    updateFilmographyCardWatchedBadge(card, isPersonCreditWatched(item));
    grid.appendChild(card);
    observeReveal(card, index % 10);
  });
}

function showPersonError() {
  document.getElementById('personContent').style.display = 'none';
  document.getElementById('personErrorState').style.display = 'flex';
}

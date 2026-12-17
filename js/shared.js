/* =========================================================
  CINEVRA - js/shared.js
   Shared list view: display list from shareable URL
   ========================================================= */

// DOM references
let sharedHeader, sharedTitle, sharedMeta, sharedDescription;
let sharedGrid, errorState;
let importListBtn;
let listData = null;
// data lengkap (judul, poster, rating) hasil fetch TMDB, dipakai pas import
const loadedItemData = new Map();

/**
 * Init: parse URL dan load list
 */
async function init() {
  sharedHeader = document.getElementById('sharedHeader');
  sharedTitle = document.getElementById('sharedTitle');
  sharedMeta = document.getElementById('sharedMeta');
  sharedDescription = document.getElementById('sharedDescription');
  sharedGrid = document.getElementById('sharedGrid');
  errorState = document.getElementById('errorState');
  importListBtn = document.getElementById('importListBtn');

  // Parse URL hash (atau query fallback untuk link /share/list?...)
  const hash = window.location.hash || window.location.search;
  if (!hash) {
    showError('No list data found in URL');
    return;
  }

  // Decode list data
  listData = decodeURLToListData(hash);
  if (!listData) {
    showError('Invalid list data in URL');
    return;
  }

  // Validate
  const validationError = validateEncodedList(listData);
  if (validationError) {
    showError(validationError);
    return;
  }

  // Show header
  if (sharedHeader) sharedHeader.hidden = false;
  if (sharedTitle) sharedTitle.textContent = listData.name;
  if (sharedMeta) {
    const itemCount = listData.items.length;
    const itemText = itemCount === 1 ? 'item' : 'items';
    const rankedPart = listData.ranked ? ' \u00b7 Ranked list' : '';
    sharedMeta.textContent = `${itemCount} ${itemText}${rankedPart} \u00b7 Shared from Cinevra`;
  }
  if (sharedDescription && listData.description) {
    sharedDescription.textContent = listData.description;
    sharedDescription.hidden = false;
  }

  const sharedBanner = document.getElementById('sharedBanner');
  const sharedCover = document.getElementById('sharedCover');
  if (listData.coverPath && sharedHeader && sharedBanner && sharedCover && typeof getImageUrl === 'function') {
    const coverUrl = getImageUrl(listData.coverPath, 'poster');
    if (coverUrl) {
      sharedHeader.classList.add('shared-header--has-cover');
      sharedBanner.hidden = false;
      sharedBanner.innerHTML = '';
      const bgImg = document.createElement('img');
      bgImg.src = coverUrl;
      bgImg.alt = '';
      attachImageFallback(bgImg);
      sharedBanner.appendChild(bgImg);

      sharedCover.hidden = false;
      sharedCover.innerHTML = '';
      const thumbImg = document.createElement('img');
      thumbImg.src = getImageUrl(listData.coverPath, 'posterSmall') || coverUrl;
      thumbImg.alt = '';
      attachImageFallback(thumbImg);
      sharedCover.appendChild(thumbImg);
    }
  }

  // Show import button jika localStorage available
  if (importListBtn && typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem('test', 'test');
      localStorage.removeItem('test');
      importListBtn.hidden = false;
      importListBtn.addEventListener('click', handleImport);
    } catch (error) {
      // localStorage tidak available (private mode, dll)
      importListBtn.hidden = true;
    }
  }

  // Update meta tags
  updateMetaTags({
    title: `${listData.name} - Shared List`,
    description: listData.description || `A curated list of ${listData.items.length} movies and TV shows shared on Cinevra`
  });

  // Load dan render items
  await loadAndRenderItems();
}

/**
 * Load items dari TMDB dan render grid
 */
async function loadAndRenderItems() {
  if (!sharedGrid) return;

  // Show loading skeletons
  renderCardSkeletons(sharedGrid, Math.min(listData.items.length, 12));

  // Fetch items dari TMDB dengan retry
  const itemsWithData = await fetchListItems(listData.items);

  // Render cards
  sharedGrid.innerHTML = '';
  itemsWithData.forEach((item, index) => {
    const card = createMovieCard(item);
    if (listData.ranked) {
      const posterWrap = card.querySelector('.movie-card__poster-wrap');
      if (posterWrap) {
        const rankBadge = document.createElement('span');
        rankBadge.className = `movie-card__rank-badge${index < 3 ? ' movie-card__rank-badge--top' : ''}`;
        rankBadge.textContent = `#${index + 1}`;
        rankBadge.setAttribute('aria-label', `Rank ${index + 1}`);
        posterWrap.appendChild(rankBadge);
      }
    }
    sharedGrid.appendChild(card);
  });

  // Empty state jika semua fetch gagal
  if (itemsWithData.length === 0) {
    showError('Could not load list items. Please check your connection and try again.');
  }
}

/**
 * Fetch list items dari TMDB dengan retry logic
 */
async function fetchListItems(items) {
  const results = [];
  const maxRetries = 3;

  for (const item of items) {
    let retries = 0;
    let success = false;

    while (retries < maxRetries && !success) {
      try {
        const data = item.type === 'movie'
          ? await fetchMovieDetails(item.id)
          : await fetchTVDetails(item.id);
        
        // createMovieCard butuh bentuk data yang sudah dirapikan, bukan field mentah TMDB
        const normalized = {
          id: data.id,
          type: item.type,
          title: item.type === 'movie' ? data.title : data.name,
          posterPath: data.poster_path,
          rating: data.vote_average,
          year: formatYear(item.type === 'movie' ? data.release_date : data.first_air_date),
        };
        loadedItemData.set(`${item.type}:${item.id}`, normalized);
        results.push(normalized);
        success = true;
      } catch (error) {
        retries++;
        if (retries >= maxRetries) {
          console.error(`Failed to fetch ${item.type} ${item.id} after ${maxRetries} attempts:`, error);
          // Use minimal data sebagai fallback
          results.push({
            id: item.id,
            type: item.type,
            title: item.type === 'movie' ? 'Movie' : 'TV Show',
            posterPath: null,
            rating: 0,
            year: '',
          });
        } else {
          // Wait before retry (exponential backoff)
          await new Promise(resolve => setTimeout(resolve, 1000 * retries));
        }
      }
    }
  }

  return results;
}

/**
 * Show error state
 */
function showError(message) {
  if (sharedHeader) sharedHeader.hidden = true;
  if (sharedGrid) sharedGrid.hidden = true;
  if (errorState) {
    errorState.hidden = false;
    const errorDesc = document.getElementById('errorDesc');
    if (errorDesc) errorDesc.textContent = message;
  }
}

/**
 * Handle import list
 */
async function handleImport() {
  if (!listData) return;

  // link share cuma bawa id dan tipe, jadi lengkapi pakai data yang sudah
  // dimuat biar kartu list di My Space punya poster dan judul
  const items = listData.items.map(item => loadedItemData.get(`${item.type}:${item.id}`) || item);
  const result = await importSharedList({ ...listData, items });
  if (result.error) {
    showToast(result.error);
    return;
  }

  // pertahankan status ranked jika list yang di-share berperingkat
  if (listData.ranked && result.list) {
    const lists = getCustomLists();
    const saved = lists.find(l => l.id === result.list.id);
    if (saved) {
      saved.ranked = true;
      await saveCustomLists(lists);
    }
  }

  showToast(`List "${result.list.name}" saved`);
  
  // Redirect ke my-space setelah 1.5 detik
  setTimeout(() => {
    window.location.href = `my-space.html?list=${result.list.id}`;
  }, 1500);
}

// Initialize saat page load
CinevraCloud.boot(init);

// link shared lain yang ditempel di tab yang sama cuma ganti hash,
// browser gak reload sendiri, jadi muat ulang biar list-nya ikut ganti
window.addEventListener('hashchange', () => window.location.reload());

/* =========================================================
  CINEVRA - js/library.js
   Share Manager: fungsi untuk sharing custom lists
   - URL encoding/decoding untuk shareable links
   - Social media integrations
   - Canvas image export
   ========================================================= */

/* =========================================================
   URL ENCODING/DECODING
   Format hash: #v=1&n=encoded_name&d=encoded_desc&r=1&i=id1:m,id2:t,...
   - v: version (untuk backward compatibility)
   - n: list name (URL encoded)
   - d: description (optional, URL encoded)
   - r: ranked flag (optional, '1' jika list berperingkat)
   - i: items (comma-separated id:type pairs, m=movie, t=tv)
   ========================================================= */

/**
 * Encode list data menjadi shareable URL dengan hash parameters.
 * @param {Object} list - { name, description?, ranked?, items: [{ id, type, ... }] }
 * @param {string} baseURL - base URL untuk shared view (default: shared.html)
 * @returns {string} - complete URL dengan encoded hash
 */
function encodeListToURL(list, baseURL = 'shared.html') {
  if (!list || !list.name) return '';
  
  // batasi items maksimal 100 untuk URL yang tidak terlalu panjang
  const items = (list.items || []).slice(0, 100);
  
  // encode items: id:type dengan type disingkat (m/t)
  const itemsStr = items
    .map(item => `${item.id}:${item.type === 'movie' ? 'm' : 't'}`)
    .join(',');
  
  // build hash parameters
  const params = new URLSearchParams({
    v: '1',
    n: list.name,
    i: itemsStr
  });
  
  // tambahkan description jika ada
  if (list.description) {
    params.set('d', list.description);
  }

  // tambahkan flag ranked jika aktif (opsional biar backward compatible)
  if (list.ranked) {
    params.set('r', '1');
  }

  // tambahkan cover poster kustom jika valid TMDB path
  if (typeof list.coverPath === 'string' && /^\/[a-zA-Z0-9_-]+\.(jpg|png|webp)$/i.test(list.coverPath.trim())) {
    params.set('c', list.coverPath.trim());
  }
  
  // di Vercel, pakai route /share/list?... biar preview link (WhatsApp/Discord/X)
  // menampilkan judul, deskripsi, dan poster asli list-nya
  const sharePreviewBase =
    baseURL === 'shared.html' &&
    typeof window !== 'undefined' &&
    window.CINEVRA_CONFIG &&
    window.CINEVRA_CONFIG.SHARE_PREVIEW_URL;
  if (sharePreviewBase) {
    return `${window.location.origin}${sharePreviewBase}/list?${params.toString()}`;
  }

  // gabungkan base URL dengan hash (dev lokal & fallback statis)
  const origin = window.location.origin + window.location.pathname.replace(/[^\/]+$/, '');
  return `${origin}${baseURL}#${params.toString()}`;
}

/**
 * Decode URL hash menjadi list data.
 * @param {string} urlString - full URL atau hash string
 * @returns {Object|null} - { name, description?, ranked, items: [{ id, type }] } atau null jika invalid
 */
function decodeURLToListData(urlString) {
  try {
    // extract hash (#...) atau query (?...) dari URL
    let hash = urlString;
    if (urlString.includes('#')) {
      hash = urlString.split('#')[1];
    } else if (urlString.includes('?')) {
      hash = urlString.split('?')[1];
    }
    if (!hash) return null;
    
    // parse parameters
    const params = new URLSearchParams(hash);
    const version = params.get('v');
    const name = params.get('n');
    const itemsStr = params.get('i');
    
    // validasi basic
    if (!version || !name || !itemsStr) return null;
    
    // parse items
    const itemPairs = itemsStr.split(',').filter(Boolean);
    const items = itemPairs
      .map(pair => {
        const [id, typeCode] = pair.split(':');
        const numId = parseInt(id, 10);
        if (!numId || !typeCode) return null;
        
        const type = typeCode === 'm' ? 'movie' : typeCode === 't' ? 'tv' : null;
        if (!type) return null;
        
        return { id: numId, type };
      })
      .filter(Boolean);
    
    if (items.length === 0) return null;
    
    const result = {
      name,
      ranked: params.get('r') === '1',
      items
    };
    
    // tambahkan description jika ada
    const description = params.get('d');
    if (description) {
      result.description = description;
    }

    // tambahkan coverPath jika valid TMDB poster path
    const cover = params.get('c');
    if (cover && /^\/[a-zA-Z0-9_-]+\.(jpg|png|webp)$/i.test(cover.trim())) {
      result.coverPath = cover.trim();
    }
    
    return result;
  } catch (error) {
    console.error('Failed to decode URL:', error);
    return null;
  }
}

/**
 * Validasi encoded list data.
 * @param {Object} data - decoded list data
 * @returns {string|null} - error message atau null jika valid
 */
function validateEncodedList(data) {
  if (!data) return 'Invalid list data';
  if (!data.name || data.name.length > 100) return 'List name is invalid or too long';
  if (!Array.isArray(data.items)) return 'Items must be an array';
  if (data.items.length === 0) return 'List must have at least one item';
  if (data.items.length > 100) return 'List has too many items (max 100)';
  
  // validasi setiap item
  for (const item of data.items) {
    if (!item.id || typeof item.id !== 'number') return 'Invalid item ID';
    if (item.type !== 'movie' && item.type !== 'tv') return 'Invalid item type';
  }
  
  return null;
}


/* =========================================================
   SHARE MODAL
   ========================================================= */

/**
 * Membuka share modal untuk list atau watchlist.
 * @param {string} listId - ID list atau 'watchlist' untuk watchlist utama
 */
function openShareModal(listId) {
  if (document.querySelector('.dialog--share')) return; // prevent double modal

  let list;
  if (listId === 'watchlist') {
    const watchlist = getWatchlist();
    list = {
      id: 'watchlist',
      name: 'My Watchlist',
      items: watchlist
    };
  } else {
    list = getCustomList(listId);
  }

  if (!list) {
    showToast('List not found');
    return;
  }

  // shared.html menolak list kosong, jadi jangan bikin link yang pasti gagal
  if (!list.items || list.items.length === 0) {
    showToast('Add at least one title before sharing this list');
    return;
  }

  const dialog = createDialog('dialog--share');
  const body = document.createElement('div');
  body.className = 'dialog__body';

  // Header
  const header = buildDialogHeader('Share your list', 'Send a link or create an image to keep.');
  header.querySelector('.dialog__title').id = 'shareDialogTitle';
  dialog.setAttribute('aria-labelledby', 'shareDialogTitle');
  body.appendChild(header);
  body.appendChild(buildShareListSummary(list));

  // Shareable URL section
  const urlSection = document.createElement('div');
  urlSection.className = 'share-section';

  const urlTitle = document.createElement('h3');
  urlTitle.className = 'share-section__title';
  urlTitle.textContent = 'List link';
  urlTitle.id = 'shareLinkLabel';
  urlSection.appendChild(urlTitle);

  const shareUrl = encodeListToURL(list);
  const urlContainer = document.createElement('div');
  urlContainer.className = 'share-url';

  const urlInput = document.createElement('input');
  urlInput.type = 'text';
  urlInput.className = 'share-url__input';
  urlInput.value = shareUrl;
  urlInput.readOnly = true;
  urlInput.id = 'shareUrlInput';
  urlInput.setAttribute('aria-labelledby', 'shareLinkLabel');

  const copyBtn = document.createElement('button');
  copyBtn.className = 'btn btn--primary';
  copyBtn.textContent = 'Copy link';
  copyBtn.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      copyBtn.textContent = 'Copied';
      showToast('Link copied to clipboard');
      setTimeout(() => {
        copyBtn.textContent = 'Copy link';
      }, 2000);
    } catch (error) {
      // Fallback untuk browser yang tidak support clipboard API
      urlInput.select();
      document.execCommand('copy');
      copyBtn.textContent = 'Copied';
      showToast('Link copied to clipboard');
      setTimeout(() => {
        copyBtn.textContent = 'Copy link';
      }, 2000);
    }
  });

  urlContainer.appendChild(urlInput);
  urlContainer.appendChild(copyBtn);
  urlSection.appendChild(urlContainer);
  const linkHint = document.createElement('p');
  linkHint.className = 'dialog__hint';
  linkHint.textContent = 'Anyone with the link can view this list.';
  urlSection.appendChild(linkHint);
  body.appendChild(urlSection);

  // Social media section
  const socialSection = document.createElement('div');
  socialSection.className = 'share-section';

  const socialTitle = document.createElement('h3');
  socialTitle.className = 'share-section__title';
  socialTitle.textContent = 'Share to';
  socialSection.appendChild(socialTitle);

  const socialButtons = document.createElement('div');
  socialButtons.className = 'share-buttons';

  // Check Web Share API support first (for mobile)
  if (navigator.share) {
    const nativeShareBtn = document.createElement('button');
    nativeShareBtn.className = 'share-btn share-btn--native';
    nativeShareBtn.innerHTML = `
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <circle cx="18" cy="5" r="3"></circle>
        <circle cx="6" cy="12" r="3"></circle>
        <circle cx="18" cy="19" r="3"></circle>
        <line x1="8.59" y1="13.51" x2="15.42" y2="17.49"></line>
        <line x1="15.41" y1="6.51" x2="8.59" y2="10.49"></line>
      </svg>
      Share...
    `;
    nativeShareBtn.addEventListener('click', () => shareViaWebShareAPI(list, shareUrl));
    socialButtons.appendChild(nativeShareBtn);
  }

  // Twitter button
  const twitterBtn = document.createElement('button');
  twitterBtn.className = 'share-btn share-btn--twitter';
  twitterBtn.innerHTML = `
    <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/>
    </svg>
    X / Twitter
  `;
  twitterBtn.addEventListener('click', () => shareToTwitter(list, shareUrl));
  socialButtons.appendChild(twitterBtn);

  // Facebook button
  const facebookBtn = document.createElement('button');
  facebookBtn.className = 'share-btn share-btn--facebook';
  facebookBtn.innerHTML = `
    <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
      <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z"/>
    </svg>
    Facebook
  `;
  facebookBtn.addEventListener('click', () => shareToFacebook(shareUrl));
  socialButtons.appendChild(facebookBtn);

  // WhatsApp button
  const whatsappBtn = document.createElement('button');
  whatsappBtn.className = 'share-btn share-btn--whatsapp';
  whatsappBtn.innerHTML = `
    <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
      <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z"/>
    </svg>
    WhatsApp
  `;
  whatsappBtn.addEventListener('click', () => shareToWhatsApp(list, shareUrl));
  socialButtons.appendChild(whatsappBtn);

  socialSection.appendChild(socialButtons);
  body.appendChild(socialSection);

  // Image export section
  const imageSection = document.createElement('div');
  imageSection.className = 'share-section share-section--image';

  const imageTitle = document.createElement('h3');
  imageTitle.className = 'share-section__title';
  imageTitle.textContent = 'Make it a picture';
  imageSection.appendChild(imageTitle);

  const imageDesc = document.createElement('p');
  imageDesc.className = 'dialog__hint';
  imageDesc.textContent = 'Choose a layout, preview your posters, then download.';
  imageSection.appendChild(imageDesc);

  const imageBtn = document.createElement('button');
  imageBtn.className = 'btn btn--outline share-image-action';
  imageBtn.disabled = list.items.length === 0;
  imageBtn.innerHTML = `
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
      <rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect>
      <circle cx="8.5" cy="8.5" r="1.5"></circle>
      <polyline points="21 15 16 10 5 21"></polyline>
    </svg>
    Create image
  `;
  imageBtn.addEventListener('click', () => {
    dialog.close();
    openImageExportDialog(list.id);
  });
  imageSection.appendChild(imageBtn);

  body.appendChild(imageSection);

  // Footer
  const footer = document.createElement('div');
  footer.className = 'dialog__footer';

  const closeBtn = document.createElement('button');
  closeBtn.className = 'btn btn--ghost';
  closeBtn.textContent = 'Close';
  closeBtn.addEventListener('click', () => dialog.close());

  footer.appendChild(closeBtn);
  body.appendChild(footer);

  dialog.appendChild(body);
  dialog.appendChild(buildDialogCloseButton(dialog));
  dialog.showModal();

  // Focus copy button
  copyBtn.focus();


}


// Ringkasan yang sama dipakai di dialog share dan pembuat gambar.
function buildShareListSummary(list) {
  const summary = document.createElement('div');
  summary.className = 'share-list-summary';
  const posters = document.createElement('div');
  posters.className = 'share-list-summary__posters';
  posters.setAttribute('aria-hidden', 'true');
  list.items.slice(0, 3).forEach(item => {
    const frame = document.createElement('span');
    frame.className = 'share-list-summary__poster';
    frame.textContent = Array.from(item.title || '?')[0];
    const url = getImageUrl(item.posterPath, 'posterSmall');
    if (url) {
      const image = document.createElement('img');
      image.src = url;
      image.alt = '';
      image.addEventListener('error', () => image.remove());
      frame.appendChild(image);
    }
    posters.appendChild(frame);
  });
  const info = document.createElement('div');
  info.className = 'share-list-summary__info';
  const name = document.createElement('p');
  name.className = 'share-list-summary__name';
  name.textContent = list.name;
  const count = document.createElement('p');
  count.className = 'share-list-summary__meta';
  count.textContent = `${list.items.length} ${list.items.length === 1 ? 'title' : 'titles'}`;
  info.append(name, count);
  summary.append(posters, info);
  return summary;
}


/* =========================================================
   SOCIAL MEDIA SHARING FUNCTIONS
   ========================================================= */

/**
 * Share list ke Twitter/X.
 * @param {Object} list - list object
 * @param {string} url - shareable URL
 */
function shareToTwitter(list, url) {
  const text = `Check out my "${list.name}" list on Cinevra`;
  const twitterUrl = `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}&url=${encodeURIComponent(url)}`;
  
  try {
    window.open(twitterUrl, '_blank', 'width=550,height=420');
  } catch (error) {
    console.error('Failed to open Twitter share:', error);
    showToast('Could not open Twitter. Check your popup blocker settings.');
  }
}

/**
 * Share list ke Facebook.
 * @param {string} url - shareable URL
 */
function shareToFacebook(url) {
  const facebookUrl = `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`;
  
  try {
    window.open(facebookUrl, '_blank', 'width=550,height=420');
  } catch (error) {
    console.error('Failed to open Facebook share:', error);
    showToast('Could not open Facebook. Check your popup blocker settings.');
  }
}

/**
 * Share list ke WhatsApp.
 * @param {Object} list - list object
 * @param {string} url - shareable URL
 */
function shareToWhatsApp(list, url) {
  const text = `Check out my "${list.name}" list on Cinevra: ${url}`;
  const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(text)}`;
  
  try {
    window.open(whatsappUrl, '_blank');
  } catch (error) {
    console.error('Failed to open WhatsApp share:', error);
    showToast('Could not open WhatsApp. Check your popup blocker settings.');
  }
}

/**
 * Share list menggunakan Web Share API (native mobile sharing).
 * @param {Object} list - list object
 * @param {string} url - shareable URL
 */
async function shareViaWebShareAPI(list, url) {
  if (!navigator.share) {
    showToast('Sharing is not supported in this browser');
    return;
  }

  try {
    await navigator.share({
      title: list.name,
      text: `Check out my "${list.name}" list on Cinevra`,
      url: url
    });
  } catch (error) {
    // AbortError terjadi ketika user cancel share dialog, ini normal
    if (error.name !== 'AbortError') {
      console.error('Share failed:', error);
      showToast('Could not share. Try another option.');
    }
  }
}


/* =========================================================
   REORDER HELPERS
   Urutan item di watchlist / custom list tanpa mengubah array asli.
   ========================================================= */

function getLibraryItemKey(item) {
  return `${item.type}:${item.id}`;
}

/**
 * Pindahkan satu item ke posisi item target di array.
 * Return array baru, atau null jika tidak ada perubahan.
 */
function reorderListItems(items, fromKey, toKey) {
  if (!Array.isArray(items) || !fromKey || !toKey || fromKey === toKey) return null;
  const fromIndex = items.findIndex((item) => getLibraryItemKey(item) === fromKey);
  const toIndex = items.findIndex((item) => getLibraryItemKey(item) === toKey);
  if (fromIndex === -1 || toIndex === -1 || fromIndex === toIndex) return null;

  const next = items.slice();
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next;
}

/**
 * Geser satu item naik (-1) atau turun (+1) terhadap tetangganya
 * yang sedang terlihat (mendukung kasus ketika filter sedang aktif).
 */
function shiftListItem(items, itemKey, direction, visibleKeys = null) {
  if (!Array.isArray(items) || (direction !== -1 && direction !== 1)) return null;
  const order = Array.isArray(visibleKeys) && visibleKeys.length > 0
    ? visibleKeys
    : items.map(getLibraryItemKey);
  const pos = order.indexOf(itemKey);
  const neighborPos = pos + direction;
  if (pos === -1 || neighborPos < 0 || neighborPos >= order.length) return null;
  return reorderListItems(items, itemKey, order[neighborPos]);
}


/* =========================================================
   UPCOMING & EPISODE COUNTDOWN
   Menghitung hitung mundur rilis film atau episode TV terbaru
   dari isi watchlist tanpa menghambat render awal halaman.
   ========================================================= */

function getLocalTodayString(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Selisih hari kalender antara dua tanggal YYYY-MM-DD (UTC midnight
 * supaya tidak meleset gara-gara timezone / DST).
 */
function daysBetweenDates(fromDateStr, toDateStr) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fromDateStr || '') || !/^\d{4}-\d{2}-\d{2}$/.test(toDateStr || '')) {
    return null;
  }
  const [fy, fm, fd] = fromDateStr.split('-').map(Number);
  const [ty, tm, td] = toDateStr.split('-').map(Number);
  const fromMs = Date.UTC(fy, fm - 1, fd);
  const toMs = Date.UTC(ty, tm - 1, td);
  return Math.round((toMs - fromMs) / 86400000);
}

/**
 * Label hitung mundur yang ramah dibaca.
 */
function formatCountdownLabel(daysUntil) {
  if (daysUntil <= 0) return 'Today';
  if (daysUntil === 1) return 'Tomorrow';
  return `in ${daysUntil} days`;
}

/**
 * Pilih kandidat watchlist yang layak di-fetch detail TMDB-nya:
 * semua TV show (bisa punya episode baru kapan saja) dan film yang
 * tahunnya kosong atau >= tahun berjalan.
 */
function getCountdownCandidates(watchlist, currentYear = new Date().getFullYear()) {
  if (!Array.isArray(watchlist)) return [];
  return watchlist.filter((item) => {
    if (!item || !item.id) return false;
    if (item.type === 'tv') return true;
    if (item.type === 'movie') {
      const yearStr = String(item.year || '').trim();
      if (!yearStr || yearStr === '-') return true;
      const yearNum = Number(yearStr);
      return Number.isNaN(yearNum) || yearNum >= currentYear;
    }
    return false;
  });
}

/**
 * Ekstrak data countdown dari detail TMDB untuk satu item watchlist.
 * Return null jika sudah rilis / tidak ada episode mendatang.
 */
function extractUpcomingEntry(item, details, todayStr = getLocalTodayString()) {
  if (!item || !details) return null;

  if (item.type === 'movie') {
    const releaseDate = details.release_date;
    const days = daysBetweenDates(todayStr, releaseDate);
    if (days === null || days <= 0) return null;
    return {
      id: item.id,
      type: 'movie',
      title: item.title || details.title || 'Untitled',
      posterPath: item.posterPath || details.poster_path || null,
      date: releaseDate,
      daysUntil: days,
      countdownText: formatCountdownLabel(days),
      episodeLabel: '',
    };
  }

  if (item.type === 'tv') {
    const nextEp = details.next_episode_to_air;
    if (!nextEp || !nextEp.air_date) return null;
    const days = daysBetweenDates(todayStr, nextEp.air_date);
    if (days === null || days < 0) return null;
    const hasNumbers = Number.isInteger(nextEp.season_number) && Number.isInteger(nextEp.episode_number);
    return {
      id: item.id,
      type: 'tv',
      title: item.title || details.name || 'Untitled',
      posterPath: item.posterPath || details.poster_path || null,
      date: nextEp.air_date,
      daysUntil: days,
      countdownText: formatCountdownLabel(days),
      episodeLabel: hasNumbers ? `S${nextEp.season_number} \u00b7 E${nextEp.episode_number}` : 'New episode',
      episodeName: nextEp.name || '',
    };
  }

  return null;
}

/**
 * Jalankan worker async dengan batas concurrency tertentu.
 */
async function mapWithConcurrency(items, concurrency, worker) {
  const limit = Math.max(1, Math.min(concurrency || 4, items.length || 1));
  const results = new Array(items.length);
  let cursor = 0;

  async function run() {
    while (cursor < items.length) {
      const idx = cursor++;
      try {
        results[idx] = await worker(items[idx], idx);
      } catch {
        results[idx] = null;
      }
    }
  }

  await Promise.all(Array.from({ length: limit }, run));
  return results;
}

/**
 * Ambil daftar countdown upcoming untuk watchlist dengan concurrency terbatas (maks 4).
 * Error per item diabaikan diam-diam agar tidak mengganggu halaman.
 */
async function fetchUpcomingCountdowns(watchlist, options = {}) {
  const concurrency = options.concurrency || 4;
  const todayStr = options.todayStr || getLocalTodayString();
  const currentYear = Number(todayStr.slice(0, 4)) || new Date().getFullYear();
  const fetchMovie = options.fetchMovieDetails || (typeof fetchMovieDetails === 'function' ? fetchMovieDetails : null);
  const fetchTV = options.fetchTVDetails || (typeof fetchTVDetails === 'function' ? fetchTVDetails : null);

  if (!fetchMovie || !fetchTV) return [];

  const candidates = getCountdownCandidates(watchlist, currentYear);
  if (candidates.length === 0) return [];

  const entries = await mapWithConcurrency(candidates, concurrency, async (item) => {
    const details = item.type === 'movie'
      ? await fetchMovie(item.id)
      : await fetchTV(item.id);
    return extractUpcomingEntry(item, details, todayStr);
  });

  return entries
    .filter(Boolean)
    .sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title));
}


/* =========================================================
   WATCHLIST FILTER HELPERS (decade, my rating, runtime)
   ========================================================= */

/**
 * Ambil durasi (menit) dari detail TMDB untuk film atau TV show.
 */
function extractRuntimeMinutes(type, details) {
  if (!details) return null;
  if (type === 'movie') {
    const minutes = Number(details.runtime);
    return Number.isFinite(minutes) && minutes > 0 ? minutes : null;
  }
  if (type === 'tv') {
    if (Array.isArray(details.episode_run_time) && details.episode_run_time.length > 0) {
      const valid = details.episode_run_time.map(Number).filter((n) => Number.isFinite(n) && n > 0);
      if (valid.length > 0) return valid[0];
    }
    const lastEp = Number(details.last_episode_to_air && details.last_episode_to_air.runtime);
    if (Number.isFinite(lastEp) && lastEp > 0) return lastEp;
  }
  return null;
}

function matchesDecadeFilter(yearValue, decade) {
  if (!decade || decade === 'all') return true;
  const year = parseInt(String(yearValue || '').trim(), 10);
  if (!Number.isFinite(year)) return false;
  switch (decade) {
    case '2020s': return year >= 2020 && year <= 2029;
    case '2010s': return year >= 2010 && year <= 2019;
    case '2000s': return year >= 2000 && year <= 2009;
    case '1990s': return year >= 1990 && year <= 1999;
    case 'older': return year < 1990;
    default: return true;
  }
}

function matchesPersonalRatingFilter(personalRating, ratingFilter) {
  if (!ratingFilter || ratingFilter === 'all') return true;
  const num = Number(personalRating);
  const hasRating = Number.isFinite(num) && num > 0;
  switch (ratingFilter) {
    case '8+': return hasRating && num >= 8;
    case '6+': return hasRating && num >= 6;
    case 'unrated': return !hasRating;
    default: return true;
  }
}

function matchesRuntimeFilter(runtimeMinutes, runtimeFilter) {
  if (!runtimeFilter || runtimeFilter === 'all') return true;
  const mins = Number(runtimeMinutes);
  if (!Number.isFinite(mins) || mins <= 0) return false;
  switch (runtimeFilter) {
    case 'short': return mins < 90;
    case 'medium': return mins >= 90 && mins <= 120;
    case 'long': return mins > 120;
    default: return true;
  }
}

/**
 * Filter gabungan untuk halaman Lists/Watchlist.
 * @param {Array} items
 * @param {Object} filters - { type, status, search, decade, personalRating, runtime }
 * @param {Object} resolvers - { getPersonalRating?: (item) => number|'', getRuntime?: (item) => number|null }
 */
function filterWatchlistItems(items, filters = {}, resolvers = {}) {
  if (!Array.isArray(items)) return [];
  const {
    type = 'all',
    status = 'all',
    search = '',
    decade = 'all',
    personalRating = 'all',
    runtime = 'all',
  } = filters;
  const query = String(search || '').trim().toLowerCase();
  const getRating = typeof resolvers.getPersonalRating === 'function' ? resolvers.getPersonalRating : () => '';
  const getRuntime = typeof resolvers.getRuntime === 'function' ? resolvers.getRuntime : () => null;

  return items.filter((item) => {
    if (type !== 'all' && item.type !== type) return false;
    if (status === 'watched' && !item.watched) return false;
    if (status === 'unwatched' && item.watched) return false;
    if (query && !(item.title || '').toLowerCase().includes(query)) return false;
    if (!matchesDecadeFilter(item.year, decade)) return false;
    if (!matchesPersonalRatingFilter(getRating(item), personalRating)) return false;
    if (!matchesRuntimeFilter(getRuntime(item), runtime)) return false;
    return true;
  });
}

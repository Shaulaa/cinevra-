/* =========================================================
   CINEVRA - js/csv-import.js
   Import koleksi dari file CSV Letterboxd & IMDb:
   - Parser RFC4180 (quoted fields, escaped "", CRLF/LF, UTF-8 BOM)
   - Auto-detect format Letterboxd & IMDb + batas maksimal 2000 baris
   - Matching judul ke TMDB dengan concurrency terbatas & cancel
   - Merge aman ke Watchlist / Custom List / Personal Diary
   ========================================================= */

const CSV_IMPORT_MAX_ROWS = 2000;
const CSV_MATCH_CONCURRENCY = 4;

/**
 * Parser CSV sesuai RFC4180.
 * Menangani UTF-8 BOM, CRLF/LF/CR, quoted fields, tanda kutip ganda (""),
 * koma dan newline di dalam tanda kutip.
 * @param {string} text
 * @returns {string[][]} array baris, tiap baris berupa array string kolom
 */
function parseCsvRows(text) {
  if (typeof text !== 'string' || !text) return [];
  // buang UTF-8 BOM di awal file kalau ada
  const input = text.charCodeAt(0) === 0xFEFF ? text.slice(1) : text;

  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];

    if (inQuotes) {
      if (ch === '"') {
        // "" di dalam quoted field berarti satu karakter " literal
        if (input[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"' && field === '') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && input[i + 1] === '\n') i++;
      row.push(field);
      // lewati baris yang benar-benar kosong
      if (row.some(cell => cell.trim() !== '')) rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  // flush baris terakhir kalau tidak diakhiri newline
  row.push(field);
  if (row.some(cell => cell.trim() !== '')) rows.push(row);

  return rows;
}

/**
 * Normalisasi header CSV buat pencocokan kolom tanpa peduli kapitalisasi/spasi.
 */
function normalizeCsvHeader(header) {
  return String(header || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

/**
 * Normalisasi string tanggal ke format 'YYYY-MM-DD' yang valid,
 * atau '' kalau tanggal kosong/tidak valid.
 */
function normalizeCsvDate(raw) {
  const value = String(raw || '').trim();
  if (!value) return '';

  let iso = '';
  const ymd = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/.exec(value);
  if (ymd) {
    iso = `${ymd[1]}-${ymd[2].padStart(2, '0')}-${ymd[3].padStart(2, '0')}`;
  } else {
    const mdy = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(value);
    if (mdy) {
      iso = `${mdy[3]}-${mdy[1].padStart(2, '0')}-${mdy[2].padStart(2, '0')}`;
    }
  }

  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return '';
  const date = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === iso ? iso : '';
}

/**
 * Konversi rating bintang Letterboxd (0.5 - 5) ke skala Cinevra (1 - 10).
 * @returns {number|''}
 */
function convertLetterboxdRating(raw) {
  const value = String(raw || '').trim();
  if (!value) return '';
  const stars = Number(value);
  if (!Number.isFinite(stars) || stars <= 0 || stars > 5) return '';
  return Math.max(1, Math.min(10, Math.round(stars * 2)));
}

/**
 * Validasi rating IMDb (1 - 10).
 * @returns {number|''}
 */
function parseImdbRating(raw) {
  const value = String(raw || '').trim();
  if (!value) return '';
  const num = Number(value);
  if (!Number.isFinite(num) || num < 1 || num > 10) return '';
  return Math.max(1, Math.min(10, Math.round(num)));
}

/**
 * Deteksi format CSV dari daftar header.
 * @param {string[]} headers
 * @param {string} [fileName]
 * @returns {{ format: 'letterboxd'|'imdb'|'unknown', subType: string }}
 */
function detectCsvFormat(headers, fileName = '') {
  const set = new Set(headers.map(normalizeCsvHeader));
  const lowerName = String(fileName || '').toLowerCase();

  // IMDb selalu punya kolom Const atau kombinasi khas Your Rating / Title Type / Date Rated
  if (
    set.has('const') ||
    (set.has('title') && (set.has('your rating') || set.has('date rated') || set.has('title type')))
  ) {
    let subType = 'list';
    if (set.has('your rating') || /ratings/.test(lowerName)) subType = 'ratings';
    else if (/watchlist/.test(lowerName)) subType = 'watchlist';
    return { format: 'imdb', subType };
  }

  // Letterboxd (export Name/Watched Date maupun format import Title/WatchedDate/tmdbID)
  if (
    set.has('letterboxd uri') ||
    set.has('tmdbid') ||
    ((set.has('name') || set.has('title')) && (set.has('year') || set.has('watched date') || set.has('watcheddate') || set.has('rating') || set.has('review')))
  ) {
    let subType = 'watched';
    if (set.has('watched date') || set.has('watcheddate') || /diary/.test(lowerName)) subType = 'diary';
    else if (set.has('review') || /reviews/.test(lowerName)) subType = 'reviews';
    else if (set.has('rating') || /ratings/.test(lowerName)) subType = 'ratings';
    else if (/watchlist/.test(lowerName)) subType = 'watchlist';
    return { format: 'letterboxd', subType };
  }

  return { format: 'unknown', subType: '' };
}

/**
 * Parse teks CSV dan ubah menjadi daftar entri siap dicocokkan ke TMDB.
 * Membatasi maksimal CSV_IMPORT_MAX_ROWS (2000) baris data.
 * @param {string} text
 * @param {{ fileName?: string, maxRows?: number }} [options]
 */
function parseImportCsv(text, { fileName = '', maxRows = CSV_IMPORT_MAX_ROWS } = {}) {
  const rawRows = parseCsvRows(text);
  if (rawRows.length === 0) {
    return {
      format: 'unknown',
      subType: '',
      entries: [],
      totalRows: 0,
      truncated: false,
      maxRows,
      error: 'This CSV file is empty.',
    };
  }

  const headers = rawRows[0];
  const headerIndex = new Map();
  headers.forEach((header, idx) => {
    const key = normalizeCsvHeader(header);
    if (key && !headerIndex.has(key)) headerIndex.set(key, idx);
  });

  const { format, subType } = detectCsvFormat(headers, fileName);
  if (format === 'unknown') {
    return {
      format: 'unknown',
      subType: '',
      entries: [],
      totalRows: Math.max(0, rawRows.length - 1),
      truncated: false,
      maxRows,
      error: 'Unsupported CSV format. Export a CSV file from Letterboxd (watched, ratings, diary, watchlist) or IMDb (ratings, watchlist).',
    };
  }

  const dataRows = rawRows.slice(1);
  const totalRows = dataRows.length;
  const truncated = totalRows > maxRows;
  const limitedRows = truncated ? dataRows.slice(0, maxRows) : dataRows;

  const getCell = (row, ...names) => {
    for (const name of names) {
      const idx = headerIndex.get(name);
      if (idx !== undefined && row[idx] !== undefined) {
        const val = String(row[idx]).trim();
        if (val !== '') return val;
      }
    }
    return '';
  };

  const entries = [];
  limitedRows.forEach((row, index) => {
    if (format === 'letterboxd') {
      const title = getCell(row, 'name', 'title');
      const yearRaw = getCell(row, 'year');
      const year = /^\d{4}$/.test(yearRaw) ? yearRaw : '';
      if (!title) return;

      const rating = convertLetterboxdRating(getCell(row, 'rating'));
      const watchedDate = normalizeCsvDate(getCell(row, 'watched date', 'watcheddate'));
      const loggedDate = normalizeCsvDate(getCell(row, 'date'));
      const note = getCell(row, 'review').slice(0, 1000);
      const isWatchlist = subType === 'watchlist';
      const watchedOn = isWatchlist ? '' : (watchedDate || loggedDate);
      const watched = !isWatchlist && Boolean(watchedOn || rating || note || subType === 'watched' || subType === 'diary' || subType === 'ratings' || subType === 'reviews');

      entries.push({
        index,
        source: 'letterboxd',
        title,
        year,
        imdbId: '',
        titleType: 'movie',
        rating,
        watchedOn,
        note,
        watched,
      });
    } else if (format === 'imdb') {
      const imdbIdRaw = getCell(row, 'const');
      const imdbId = /^tt\d+$/i.test(imdbIdRaw) ? imdbIdRaw.toLowerCase() : '';
      const title = getCell(row, 'title', 'original title');
      if (!imdbId && !title) return;

      const yearRaw = getCell(row, 'year');
      const year = /^\d{4}$/.test(yearRaw) ? yearRaw : '';
      const titleType = getCell(row, 'title type');
      const rating = parseImdbRating(getCell(row, 'your rating'));
      const watchedOn = normalizeCsvDate(getCell(row, 'date rated'));
      const note = getCell(row, 'comment', 'note').slice(0, 1000);
      const watched = Boolean(rating || watchedOn || subType === 'ratings');

      entries.push({
        index,
        source: 'imdb',
        title: title || imdbId,
        year,
        imdbId,
        titleType,
        rating,
        watchedOn,
        note,
        watched,
      });
    }
  });

  if (entries.length === 0) {
    return {
      format,
      subType,
      entries: [],
      totalRows,
      truncated,
      maxRows,
      error: 'No importable rows were found in this CSV file.',
    };
  }

  return {
    format,
    subType,
    entries,
    totalRows,
    truncated,
    maxRows,
    error: null,
  };
}

/**
 * Normalisasi judul buat perbandingan fuzzy ringan saat mencocokkan Letterboxd ke TMDB.
 */
function normalizeTitleForMatch(title) {
  return String(title || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/**
 * Pilih kandidat film TMDB terbaik berdasarkan kecocokan tahun rilis dan judul ternormalisasi.
 * @param {Array} results - hasil dari searchMovies
 * @param {string} targetTitle
 * @param {string} targetYear - 4 digit tahun atau ''
 * @returns {Object|null}
 */
function pickBestMovieMatch(results, targetTitle, targetYear = '') {
  if (!Array.isArray(results) || results.length === 0) return null;

  const normTarget = normalizeTitleForMatch(targetTitle);
  const yearNum = /^\d{4}$/.test(targetYear) ? Number(targetYear) : null;

  let best = null;
  let bestScore = -1;

  results.forEach((candidate, rank) => {
    if (!candidate || !candidate.id) return;
    const normTitle = normalizeTitleForMatch(candidate.title);
    const normOrig = normalizeTitleForMatch(candidate.original_title);
    const candYearStr = String(candidate.release_date || '').slice(0, 4);
    const candYear = /^\d{4}$/.test(candYearStr) ? Number(candYearStr) : null;

    let score = 0;
    const exactTitle = normTarget && (normTitle === normTarget || normOrig === normTarget);
    const closeTitle = !exactTitle && normTarget && (
      normTitle.includes(normTarget) || normTarget.includes(normTitle) ||
      (normOrig && (normOrig.includes(normTarget) || normTarget.includes(normOrig)))
    );

    if (exactTitle) score += 100;
    else if (closeTitle) score += 45;

    if (yearNum !== null && candYear !== null) {
      const diff = Math.abs(candYear - yearNum);
      if (diff === 0) score += 60;
      else if (diff === 1) score += 30;
      else if (diff <= 2) score += 10;
      else if (!exactTitle) score -= 25;
    }

    // tie-breaker ringan: urutan TMDB & popularitas
    score += Math.max(0, 10 - rank) * 0.5;
    if (typeof candidate.popularity === 'number') {
      score += Math.min(5, candidate.popularity / 50);
    }

    if (score > bestScore) {
      bestScore = score;
      best = candidate;
    }
  });

  // kalau skor terlalu rendah dan judul+tahun sama sekali gak cocok, anggap tidak ketemu
  if (!best || bestScore < 40) return null;
  return best;
}

/**
 * Ubah hasil TMDB mentah menjadi item standar Cinevra (dipakai watchlist & custom list).
 */
function toCinevraListItem(tmdbItem, type) {
  const isMovie = type === 'movie';
  return {
    id: Number(tmdbItem.id),
    type,
    title: isMovie ? (tmdbItem.title || '') : (tmdbItem.name || ''),
    posterPath: tmdbItem.poster_path || null,
    rating: typeof tmdbItem.vote_average === 'number' ? tmdbItem.vote_average : 0,
    year: String((isMovie ? tmdbItem.release_date : tmdbItem.first_air_date) || '').slice(0, 4),
  };
}

/**
 * Cocokkan satu entri CSV ke TMDB.
 */
async function matchSingleCsvEntry(entry, { signal, tmdbFetchFn, searchMoviesFn, searchTVFn }) {
  if (signal?.aborted) {
    const err = new Error('Import cancelled');
    err.name = 'AbortError';
    throw err;
  }

  if (entry.source === 'imdb' && entry.imdbId) {
    const data = await tmdbFetchFn(
      `/find/${encodeURIComponent(entry.imdbId)}`,
      { external_source: 'imdb_id' },
      signal
    );
    const movies = Array.isArray(data?.movie_results) ? data.movie_results : [];
    const shows = Array.isArray(data?.tv_results) ? data.tv_results : [];
    const preferTv = /tv|series|mini|episode/i.test(entry.titleType || '');

    if (preferTv && shows[0]) return toCinevraListItem(shows[0], 'tv');
    if (movies[0]) return toCinevraListItem(movies[0], 'movie');
    if (shows[0]) return toCinevraListItem(shows[0], 'tv');
    return null;
  }

  // Letterboxd (atau IMDb tanpa Const): cari lewat searchMovies (atau searchTV kalau TV)
  const isTvHint = entry.source === 'imdb' && /tv|series|mini|episode/i.test(entry.titleType || '');
  if (isTvHint && typeof searchTVFn === 'function') {
    const data = await searchTVFn(entry.title, 1);
    if (signal?.aborted) {
      const err = new Error('Import cancelled');
      err.name = 'AbortError';
      throw err;
    }
    const results = (data?.results || []).map(r => ({
      ...r,
      title: r.name,
      original_title: r.original_name,
      release_date: r.first_air_date,
    }));
    const best = pickBestMovieMatch(results, entry.title, entry.year);
    return best ? toCinevraListItem(best, 'tv') : null;
  }

  const data = await searchMoviesFn(entry.title, 1);
  if (signal?.aborted) {
    const err = new Error('Import cancelled');
    err.name = 'AbortError';
    throw err;
  }
  const best = pickBestMovieMatch(data?.results || [], entry.title, entry.year);
  return best ? toCinevraListItem(best, 'movie') : null;
}

/**
 * Cocokkan daftar entri CSV ke TMDB dengan concurrency terbatas (default 4),
 * callback progress, dan dukungan AbortSignal.
 * @param {Array} entries
 * @param {Object} [options]
 */
async function matchCsvEntries(entries, options = {}) {
  const {
    concurrency = CSV_MATCH_CONCURRENCY,
    onProgress = null,
    signal = null,
    tmdbFetchFn = typeof tmdbFetch === 'function' ? tmdbFetch : null,
    searchMoviesFn = typeof searchMovies === 'function' ? searchMovies : null,
    searchTVFn = typeof searchTV === 'function' ? searchTV : null,
  } = options;

  const total = entries.length;
  const results = new Array(total);
  let nextIndex = 0;
  let completed = 0;
  let matchedCount = 0;
  let unmatchedCount = 0;
  let aborted = false;

  const workerCount = Math.max(1, Math.min(concurrency, total || 1));

  async function worker() {
    while (true) {
      if (signal?.aborted) {
        aborted = true;
        return;
      }
      const idx = nextIndex++;
      if (idx >= total) return;

      const entry = entries[idx];
      try {
        const item = await matchSingleCsvEntry(entry, {
          signal,
          tmdbFetchFn,
          searchMoviesFn,
          searchTVFn,
        });
        if (signal?.aborted) {
          aborted = true;
          return;
        }
        if (item) {
          results[idx] = { entry, item, matched: true };
          matchedCount++;
        } else {
          results[idx] = { entry, item: null, matched: false };
          unmatchedCount++;
        }
      } catch (error) {
        if (error?.name === 'AbortError' || signal?.aborted) {
          aborted = true;
          return;
        }
        results[idx] = { entry, item: null, matched: false, error: error?.message || 'Lookup failed' };
        unmatchedCount++;
      }

      completed++;
      if (typeof onProgress === 'function') {
        onProgress({
          completed,
          total,
          matched: matchedCount,
          unmatched: unmatchedCount,
          currentTitle: entry.title,
        });
      }
    }
  }

  await Promise.all(Array.from({ length: workerCount }, () => worker()));

  const settled = results.filter(Boolean);
  return {
    matched: settled.filter(r => r.matched),
    unmatched: settled.filter(r => !r.matched),
    total,
    completed,
    aborted,
  };
}

/**
 * Terapkan hasil matching ke Watchlist atau Custom List baru,
 * dan opsional merge data personal (watched, rating, watchedOn, note)
 * tanpa pernah menimpa field personal yang sudah terisi sebelumnya.
 * @param {Array} matchedRows - hasil `matched` dari matchCsvEntries
 * @param {Object} options
 */
async function applyCsvImport(matchedRows, options = {}) {
  const {
    destination = 'watchlist',
    listName = 'Imported List',
    importPersonal = true,
  } = options;

  // deduplikasi berdasarkan type:id, simpan data personal terlengkap dari CSV
  const byKey = new Map();
  matchedRows.forEach(row => {
    if (!row || !row.item) return;
    const key = `${row.item.type}:${row.item.id}`;
    const prev = byKey.get(key);
    if (!prev) {
      byKey.set(key, {
        item: row.item,
        entry: { ...row.entry },
      });
    } else {
      // kalau film sama muncul berkali-kali (misal rewatch di diary.csv),
      // ambil tanggal terbaru dan lengkapi rating/note yang kosong
      const prevEntry = prev.entry;
      const nextEntry = row.entry;
      prev.entry = {
        ...prevEntry,
        watched: prevEntry.watched || nextEntry.watched,
        rating: nextEntry.rating || prevEntry.rating,
        watchedOn: nextEntry.watchedOn && (!prevEntry.watchedOn || nextEntry.watchedOn > prevEntry.watchedOn)
          ? nextEntry.watchedOn
          : prevEntry.watchedOn,
        note: prevEntry.note.trim() ? prevEntry.note : nextEntry.note,
      };
    }
  });

  const uniqueRows = [...byKey.values()];
  if (uniqueRows.length === 0) {
    return { error: 'There are no matched titles to import.' };
  }

  let createdList = null;
  let addedCount = 0;

  if (destination === 'list') {
    const items = uniqueRows.map(r => r.item);
    const result = await createCustomList(listName, items);
    if (result?.error) return { error: result.error };
    createdList = result.list;
    addedCount = items.length;
  } else {
    // Watchlist: tambah satu per satu lewat helper bawaan supaya cloud sync otomatis jalan
    for (const row of uniqueRows) {
      const existed = typeof isInWatchlist === 'function' && isInWatchlist(row.item.id, row.item.type);
      if (!existed) {
        await addToWatchlist(row.item);
        addedCount++;
      }
      if (importPersonal && row.entry.watched && typeof setWatchedStatus === 'function') {
        const alreadyWatched = typeof isWatched === 'function' && isWatched(row.item.id, row.item.type);
        if (!alreadyWatched) {
          await setWatchedStatus(row.item.id, row.item.type, true);
        }
      }
    }
  }

  let personalUpdated = 0;
  if (importPersonal && typeof getPersonalRecord === 'function' && typeof savePersonalRecord === 'function') {
    for (const row of uniqueRows) {
      const { item, entry } = row;
      // kalau tujuan custom list tapi item sudah ada di watchlist, tetap tandai watched
      if (destination === 'list' && entry.watched && typeof isInWatchlist === 'function' && isInWatchlist(item.id, item.type)) {
        if (typeof setWatchedStatus === 'function' && !(typeof isWatched === 'function' && isWatched(item.id, item.type))) {
          await setWatchedStatus(item.id, item.type, true);
        }
      }

      const existing = getPersonalRecord(item.type, item.id);
      const patch = {};

      // merge aman: jangan pernah timpa field personal yang sudah ada isinya
      if (!existing.rating && entry.rating) patch.rating = entry.rating;
      if (!existing.watchedOn && entry.watchedOn) patch.watchedOn = entry.watchedOn;
      if (!existing.note.trim() && entry.note.trim()) patch.note = entry.note.trim();

      if (Object.keys(patch).length > 0) {
        if (!existing.item && typeof normalizeDiaryItem === 'function') {
          patch.item = normalizeDiaryItem({
            title: item.title,
            posterPath: item.posterPath,
            year: item.year,
          });
        }
        await savePersonalRecord(item.type, item.id, patch);
        personalUpdated++;
      }
    }
  }

  return {
    error: null,
    destination,
    list: createdList,
    totalUnique: uniqueRows.length,
    addedCount,
    personalUpdated,
  };
}

/* =========================================================
   CSV EXPORT (Letterboxd-compatible, RFC4180)
   Biar data user 100% portabel dan bisa di-import balik ke
   Letterboxd maupun Cinevra kapan aja.
   ========================================================= */

/**
 * Escape satu sel CSV sesuai RFC4180 (bungkus kutip bila ada koma,
 * kutip ganda, atau newline).
 */
function escapeCsvCell(value) {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Konversi rating 1–10 Cinevra ke skala 0.5–5 bintang Letterboxd.
 */
function formatLetterboxdRating(rating10) {
  const num = Number(rating10);
  if (!Number.isFinite(num) || num <= 0) return '';
  const stars = Math.max(0.5, Math.min(5, Math.round(num) / 2));
  return Number.isInteger(stars) ? String(stars) : stars.toFixed(1);
}

/**
 * Bangun file CSV Watchlist (kompatibel import Letterboxd: tmdbID, Title, Year).
 * @param {Array} items
 * @returns {string}
 */
function buildWatchlistCsv(items) {
  const rows = [['tmdbID', 'Title', 'Year', 'Type', 'Watched']];
  for (const item of Array.isArray(items) ? items : []) {
    if (!item || !item.title) continue;
    rows.push([
      item.id ?? '',
      item.title,
      item.year || '',
      item.type === 'tv' ? 'tv' : 'movie',
      item.watched ? 'Yes' : 'No',
    ]);
  }
  return rows.map((cols) => cols.map(escapeCsvCell).join(',')).join('\r\n') + '\r\n';
}

/**
 * Bangun file CSV Watching Diary (kompatibel import Letterboxd:
 * tmdbID, Title, Year, WatchedDate, Rating [0.5-5], Review).
 * @param {Array} entries - hasil getDiaryEntries()
 * @returns {string}
 */
function buildDiaryCsv(entries) {
  const rows = [['tmdbID', 'Title', 'Year', 'WatchedDate', 'Rating', 'Review']];
  for (const entry of Array.isArray(entries) ? entries : []) {
    if (!entry) continue;
    const title = entry.item?.title || `${entry.type === 'tv' ? 'TV show' : 'Movie'} #${entry.id}`;
    rows.push([
      entry.id ?? '',
      title,
      entry.item?.year || '',
      entry.watchedOn || '',
      formatLetterboxdRating(entry.rating),
      entry.note || '',
    ]);
  }
  return rows.map((cols) => cols.map(escapeCsvCell).join(',')).join('\r\n') + '\r\n';
}

/**
 * Trigger download file CSV UTF-8 di browser.
 */
function downloadCsvFile(csvText, filename) {
  const blob = new Blob(['\uFEFF', csvText], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

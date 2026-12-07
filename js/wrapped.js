/* =========================================================
   CINEVRA - js/wrapped.js
   Cinevra Wrapped / Year in Review: agregasi statistik
   tahunan dari catatan diary + export kartu PNG 1080x1350.
   ========================================================= */

const WRAPPED_MONTH_LABELS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

const WRAPPED_MONTH_SHORT = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

const WRAPPED_DEFAULT_MOVIE_MINUTES = 110;
const WRAPPED_DEFAULT_TV_MINUTES = 45;

/**
 * Validasi tanggal YYYY-MM-DD (termasuk tahun kabisat).
 */
function isValidWrappedDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

/**
 * Baca map catatan personal dari CinevraCloud atau localStorage.
 */
function readWrappedPersonalMap() {
  try {
    const raw = typeof CinevraCloud !== 'undefined'
      ? CinevraCloud.read('cinevra_personal')
      : (typeof localStorage !== 'undefined' ? localStorage.getItem('cinevra_personal') : null);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

/**
 * Normalisasi personalMap menjadi daftar entri yang rapi.
 */
function normalizeWrappedEntries(personalMap, watchlist) {
  if (!personalMap || typeof personalMap !== 'object' || Array.isArray(personalMap)) {
    return [];
  }

  // Indeks watchlist untuk fallback judul/runtime jika item diary belum lengkap
  const watchlistIndex = new Map();
  if (Array.isArray(watchlist)) {
    watchlist.forEach(item => {
      if (!item || (item.type !== 'movie' && item.type !== 'tv')) return;
      const id = Number(item.id);
      if (Number.isSafeInteger(id) && id > 0) {
        watchlistIndex.set(`${item.type}:${id}`, item);
      }
    });
  }

  const entries = [];
  Object.entries(personalMap).forEach(([key, value]) => {
    const match = /^(movie|tv):([1-9]\d*)$/.exec(key);
    if (!match || !value || typeof value !== 'object') return;
    const type = match[1];
    const id = Number(match[2]);
    if (!Number.isSafeInteger(id)) return;

    const watchedOn = isValidWrappedDate(value.watchedOn) ? value.watchedOn : '';
    const ratingNum = Number(value.rating);
    const rating = Number.isInteger(ratingNum) && ratingNum >= 1 && ratingNum <= 10 ? ratingNum : null;

    const recordItem = value.item && typeof value.item === 'object' ? value.item : null;
    const fallbackItem = watchlistIndex.get(key) || null;

    const rawTitle = (recordItem && typeof recordItem.title === 'string' && recordItem.title.trim())
      || (fallbackItem && typeof fallbackItem.title === 'string' && fallbackItem.title.trim())
      || (fallbackItem && typeof fallbackItem.name === 'string' && fallbackItem.name.trim())
      || `Untitled ${type === 'tv' ? 'Show' : 'Movie'}`;

    const rawYear = (recordItem && /^\d{4}$/.test(String(recordItem.year || '')) ? String(recordItem.year) : '')
      || (fallbackItem && /^\d{4}$/.test(String(fallbackItem.year || '')) ? String(fallbackItem.year) : '')
      || (fallbackItem && typeof fallbackItem.releaseDate === 'string' ? fallbackItem.releaseDate.slice(0, 4) : '');

    const rawRuntime = recordItem && Number.isFinite(Number(recordItem.runtime)) && Number(recordItem.runtime) > 0
      ? Number(recordItem.runtime)
      : (Number.isFinite(Number(value.runtime)) && Number(value.runtime) > 0
        ? Number(value.runtime)
        : (fallbackItem && Number.isFinite(Number(fallbackItem.runtime)) && Number(fallbackItem.runtime) > 0
          ? Number(fallbackItem.runtime)
          : null));

    const posterPath = (recordItem && typeof recordItem.posterPath === 'string' ? recordItem.posterPath : null)
      || (fallbackItem && typeof fallbackItem.posterPath === 'string' ? fallbackItem.posterPath : null);

    entries.push({
      key,
      type,
      id,
      title: rawTitle.slice(0, 300),
      year: /^\d{4}$/.test(rawYear) ? rawYear : '',
      watchedOn,
      rating,
      runtime: rawRuntime,
      posterPath,
    });
  });

  return entries;
}

/**
 * Kumpulkan daftar tahun 4-digit unik dari personalRecord.watchedOn
 * (ditambah tahun berjalan), urut menurun (terbaru di atas).
 */
function getAvailableWrappedYears(personalMap, watchlist) {
  const years = new Set([String(new Date().getFullYear())]);
  const entries = normalizeWrappedEntries(personalMap, watchlist);
  entries.forEach(entry => {
    if (entry.watchedOn) {
      years.add(entry.watchedOn.slice(0, 4));
    }
  });
  return Array.from(years).sort((a, b) => Number(b) - Number(a));
}

/**
 * Hitung ringkasan Year in Review untuk tahun terpilih.
 */
function computeYearInReview(year, { personalMap, watchlist, genreLookup } = {}) {
  const yearStr = String(year || new Date().getFullYear());
  const prefix = `${yearStr}-`;
  const entries = normalizeWrappedEntries(personalMap, watchlist)
    .filter(entry => entry.watchedOn && entry.watchedOn.startsWith(prefix));

  let moviesCount = 0;
  let tvCount = 0;
  let estimatedMinutes = 0;
  let ratingSum = 0;
  let ratedCount = 0;
  const monthlyCounts = Array(12).fill(0);

  entries.forEach(entry => {
    if (entry.type === 'movie') {
      moviesCount += 1;
    } else {
      tvCount += 1;
    }

    const minutes = entry.runtime !== null
      ? entry.runtime
      : (entry.type === 'movie' ? WRAPPED_DEFAULT_MOVIE_MINUTES : WRAPPED_DEFAULT_TV_MINUTES);
    estimatedMinutes += minutes;

    if (entry.rating !== null) {
      ratingSum += entry.rating;
      ratedCount += 1;
    }

    const monthIndex = Number(entry.watchedOn.slice(5, 7)) - 1;
    if (monthIndex >= 0 && monthIndex < 12) {
      monthlyCounts[monthIndex] += 1;
    }
  });

  const totalWatched = entries.length;
  const averageRating = ratedCount > 0 ? Math.round((ratingSum / ratedCount) * 10) / 10 : null;

  // Cari bulan paling aktif (kalau seri, ambil bulan pertama yang mencapai puncak)
  let mostActiveMonth = null;
  if (totalWatched > 0) {
    let bestIndex = 0;
    for (let i = 1; i < 12; i++) {
      if (monthlyCounts[i] > monthlyCounts[bestIndex]) {
        bestIndex = i;
      }
    }
    if (monthlyCounts[bestIndex] > 0) {
      mostActiveMonth = {
        monthIndex: bestIndex,
        label: WRAPPED_MONTH_LABELS[bestIndex],
        count: monthlyCounts[bestIndex],
      };
    }
  }

  // Top 3 favorit berdasarkan rating tertinggi, lalu tanggal tonton terbaru
  const topRated = entries
    .filter(entry => entry.rating !== null)
    .sort((a, b) => {
      if (b.rating !== a.rating) return b.rating - a.rating;
      if (b.watchedOn !== a.watchedOn) return b.watchedOn.localeCompare(a.watchedOn);
      return a.title.localeCompare(b.title);
    })
    .slice(0, 3)
    .map(entry => ({
      key: entry.key,
      type: entry.type,
      id: entry.id,
      title: entry.title,
      year: entry.year,
      rating: entry.rating,
      watchedOn: entry.watchedOn,
      posterPath: entry.posterPath,
    }));

  // Simpan genreLookup jika suatu saat dipakai pemanggil
  void genreLookup;

  return {
    year: yearStr,
    totalWatched,
    moviesCount,
    tvCount,
    estimatedMinutes: Math.round(estimatedMinutes),
    averageRating,
    topRated,
    mostActiveMonth,
    monthlyCounts,
  };
}

/**
 * Format estimasi menit jadi teks jam yang enak dibaca.
 */
function formatWrappedHours(minutes) {
  const mins = Math.max(0, Number(minutes) || 0);
  const hours = mins / 60;
  if (hours === 0) return '0h';
  if (hours < 10) return `${Math.round(hours * 10) / 10}h`;
  return `${Math.round(hours)}h`;
}

/**
 * Helper kotak bersudut tumpul supaya aman di canvas lama maupun mock test.
 */
function drawWrappedRoundedRect(ctx, x, y, width, height, radius) {
  const r = Math.max(0, Math.min(radius, width / 2, height / 2));
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(x, y, width, height, r);
  } else {
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + width - r, y);
    ctx.quadraticCurveTo(x + width, y, x + width, y + r);
    ctx.lineTo(x + width, y + height - r);
    ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
    ctx.lineTo(x + r, y + height);
    ctx.quadraticCurveTo(x, y + height, x, y + height - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }
}

/**
 * Potong teks satu baris dengan elipsis jika melebihi lebar maksimal.
 */
function truncateCanvasText(ctx, text, maxWidth) {
  const raw = String(text || '').replace(/\s+/g, ' ').trim();
  if (!raw) return '';
  if (ctx.measureText(raw).width <= maxWidth) return raw;
  const chars = Array.from(raw);
  while (chars.length > 1 && ctx.measureText(chars.join('') + '\u2026').width > maxWidth) {
    chars.pop();
  }
  return chars.join('').trimEnd() + '\u2026';
}

/**
 * Gambar kartu Cinevra Wrapped 1080x1350 di <canvas> (tanpa fetch poster CORS
 * agar tidak pernah gagal karena tainted canvas). Mengembalikan Promise<Blob>.
 */
async function generateWrappedImage(summary) {
  if (!summary || typeof summary !== 'object') {
    throw new Error('Missing Year in Review summary');
  }

  let displayFont = "'Fraunces', serif";
  let bodyFont = "'Inter', sans-serif";
  let goldColor = '#e3b341';
  let goldSoft = '#f2cf7a';
  let textPrimary = '#f2f1ee';
  let textSecondary = '#a8a6a3';

  if (typeof getComputedStyle === 'function' && typeof document !== 'undefined' && document.documentElement) {
    const styles = getComputedStyle(document.documentElement);
    const readToken = name => (styles && typeof styles.getPropertyValue === 'function' ? styles.getPropertyValue(name).trim() : '');
    displayFont = readToken('--font-display') || displayFont;
    bodyFont = readToken('--font-body') || bodyFont;
    goldColor = readToken('--accent-gold') || goldColor;
    goldSoft = readToken('--accent-gold-soft') || goldSoft;
    textPrimary = readToken('--text-primary') || textPrimary;
    textSecondary = readToken('--text-secondary') || textSecondary;
  }

  if (typeof document !== 'undefined' && document.fonts && typeof document.fonts.load === 'function') {
    try {
      await Promise.all([
        document.fonts.load(`600 54px ${displayFont}`),
        document.fonts.load(`600 24px ${bodyFont}`),
      ]);
    } catch {
      // Lanjut pakai fallback font jika font eksternal belum siap
    }
  }

  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 1350;
  const ctx = canvas.getContext('2d');

  // 1. Latar belakang dark cinematic gradient + subtle gold glow
  const bgGrad = ctx.createLinearGradient(0, 0, 0, canvas.height);
  bgGrad.addColorStop(0, '#0b0b0e');
  bgGrad.addColorStop(0.45, '#131319');
  bgGrad.addColorStop(1, '#09090c');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  if (typeof ctx.createRadialGradient === 'function') {
    const glow = ctx.createRadialGradient(540, 120, 20, 540, 120, 620);
    glow.addColorStop(0, 'rgba(227, 179, 65, 0.16)');
    glow.addColorStop(0.55, 'rgba(227, 179, 65, 0.04)');
    glow.addColorStop(1, 'rgba(227, 179, 65, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, canvas.width, 740);
  }

  // Bingkai tipis bernuansa emas
  ctx.strokeStyle = 'rgba(227, 179, 65, 0.24)';
  ctx.lineWidth = 2;
  drawWrappedRoundedRect(ctx, 36, 36, canvas.width - 72, canvas.height - 72, 28);
  ctx.stroke();

  // 2. Header
  const padX = 76;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';

  ctx.fillStyle = goldColor;
  ctx.font = `700 22px ${bodyFont}`;
  ctx.fillText(`CINEVRA WRAPPED \u00b7 ${summary.year}`, padX, 118);

  ctx.fillStyle = textPrimary;
  ctx.font = `600 62px ${displayFont}`;
  ctx.fillText('Year in Review', padX, 192);

  ctx.fillStyle = textSecondary;
  ctx.font = `500 22px ${bodyFont}`;
  const moviesLabel = `${summary.moviesCount} ${summary.moviesCount === 1 ? 'Movie' : 'Movies'}`;
  const tvLabel = `${summary.tvCount} ${summary.tvCount === 1 ? 'TV Show' : 'TV Shows'}`;
  ctx.fillText(`${moviesLabel} \u00b7 ${tvLabel}`, padX, 236);

  // 3. Stat tiles (grid 2x2)
  const tileGap = 24;
  const tileWidth = (canvas.width - padX * 2 - tileGap) / 2;
  const tileHeight = 164;
  const tilesStartY = 278;

  const statTiles = [
    {
      label: 'TITLES WATCHED',
      value: String(summary.totalWatched || 0),
      sub: `${moviesLabel} \u00b7 ${tvLabel}`,
    },
    {
      label: 'ESTIMATED TIME',
      value: formatWrappedHours(summary.estimatedMinutes),
      sub: `${(summary.estimatedMinutes || 0).toLocaleString()} minutes`,
    },
    {
      label: 'AVERAGE RATING',
      value: summary.averageRating !== null && summary.averageRating !== undefined
        ? `${summary.averageRating.toFixed(1)} / 10`
        : '\u2014',
      sub: summary.averageRating !== null && summary.averageRating !== undefined
        ? 'Personal diary average'
        : 'No ratings logged yet',
    },
    {
      label: 'PEAK MONTH',
      value: summary.mostActiveMonth ? summary.mostActiveMonth.label : '\u2014',
      sub: summary.mostActiveMonth
        ? `${summary.mostActiveMonth.count} ${summary.mostActiveMonth.count === 1 ? 'title' : 'titles'} watched`
        : 'No activity logged',
    },
  ];

  statTiles.forEach((tile, index) => {
    const col = index % 2;
    const row = Math.floor(index / 2);
    const x = padX + col * (tileWidth + tileGap);
    const y = tilesStartY + row * (tileHeight + tileGap);

    drawWrappedRoundedRect(ctx, x, y, tileWidth, tileHeight, 18);
    ctx.fillStyle = 'rgba(24, 24, 29, 0.94)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(227, 179, 65, 0.22)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = goldSoft;
    ctx.font = `600 16px ${bodyFont}`;
    ctx.fillText(tile.label, x + 28, y + 42);

    ctx.fillStyle = textPrimary;
    ctx.font = `600 46px ${displayFont}`;
    ctx.fillText(truncateCanvasText(ctx, tile.value, tileWidth - 56), x + 28, y + 104);

    ctx.fillStyle = textSecondary;
    ctx.font = `400 18px ${bodyFont}`;
    ctx.fillText(truncateCanvasText(ctx, tile.sub, tileWidth - 56), x + 28, y + 138);
  });

  // 4. Mini 12-month bar chart
  const chartBoxY = tilesStartY + tileHeight * 2 + tileGap + 30;
  const chartBoxW = canvas.width - padX * 2;
  const chartBoxH = 228;

  drawWrappedRoundedRect(ctx, padX, chartBoxY, chartBoxW, chartBoxH, 18);
  ctx.fillStyle = 'rgba(24, 24, 29, 0.85)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = goldSoft;
  ctx.font = `600 16px ${bodyFont}`;
  ctx.fillText('MONTHLY ACTIVITY', padX + 28, chartBoxY + 38);

  const counts = Array.isArray(summary.monthlyCounts) && summary.monthlyCounts.length === 12
    ? summary.monthlyCounts
    : Array(12).fill(0);
  const maxMonthCount = Math.max(1, ...counts);
  const peakIndex = summary.mostActiveMonth ? summary.mostActiveMonth.monthIndex : -1;

  const chartInnerX = padX + 32;
  const chartInnerW = chartBoxW - 64;
  const barGap = 14;
  const barW = (chartInnerW - barGap * 11) / 12;
  const barMaxH = 104;
  const barBaseY = chartBoxY + 178;

  counts.forEach((count, index) => {
    const bx = chartInnerX + index * (barW + barGap);
    const barH = count > 0 ? Math.max(10, Math.round((count / maxMonthCount) * barMaxH)) : 6;
    const by = barBaseY - barH;

    drawWrappedRoundedRect(ctx, bx, by, barW, barH, 6);
    if (count === 0) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
    } else if (index === peakIndex) {
      ctx.fillStyle = goldColor;
    } else {
      ctx.fillStyle = 'rgba(227, 179, 65, 0.48)';
    }
    ctx.fill();

    if (count > 0) {
      ctx.fillStyle = index === peakIndex ? goldSoft : textSecondary;
      ctx.font = `600 15px ${bodyFont}`;
      ctx.textAlign = 'center';
      ctx.fillText(String(count), bx + barW / 2, by - 8);
    }

    ctx.fillStyle = index === peakIndex ? textPrimary : textSecondary;
    ctx.font = `500 15px ${bodyFont}`;
    ctx.textAlign = 'center';
    ctx.fillText(WRAPPED_MONTH_SHORT[index], bx + barW / 2, chartBoxY + 206);
  });
  ctx.textAlign = 'left';

  // 5. Top Favorites list
  const topY = chartBoxY + chartBoxH + 34;
  ctx.fillStyle = goldSoft;
  ctx.font = `600 17px ${bodyFont}`;
  ctx.fillText('TOP FAVORITES', padX, topY + 14);

  const topItems = Array.isArray(summary.topRated) ? summary.topRated.slice(0, 3) : [];
  if (topItems.length === 0) {
    drawWrappedRoundedRect(ctx, padX, topY + 32, chartBoxW, 96, 16);
    ctx.fillStyle = 'rgba(24, 24, 29, 0.72)';
    ctx.fill();
    ctx.fillStyle = textSecondary;
    ctx.font = `400 20px ${bodyFont}`;
    ctx.fillText('Rate titles in your Diary to highlight your top favorites.', padX + 28, topY + 88);
  } else {
    topItems.forEach((item, idx) => {
      const rowY = topY + 32 + idx * 84;
      drawWrappedRoundedRect(ctx, padX, rowY, chartBoxW, 70, 14);
      ctx.fillStyle = 'rgba(24, 24, 29, 0.9)';
      ctx.fill();
      ctx.strokeStyle = idx === 0 ? 'rgba(227, 179, 65, 0.35)' : 'rgba(255, 255, 255, 0.06)';
      ctx.lineWidth = 1.2;
      ctx.stroke();

      // Rank pill
      ctx.fillStyle = idx === 0 ? goldColor : textSecondary;
      ctx.font = `700 22px ${displayFont}`;
      ctx.fillText(`#${idx + 1}`, padX + 24, rowY + 43);

      // Judul
      ctx.fillStyle = textPrimary;
      ctx.font = `600 23px ${bodyFont}`;
      const titleText = truncateCanvasText(ctx, item.title, chartBoxW - 250);
      ctx.fillText(titleText, padX + 78, rowY + 42);

      // Rating bintang di kanan
      ctx.textAlign = 'right';
      ctx.fillStyle = goldColor;
      ctx.font = `700 22px ${bodyFont}`;
      ctx.fillText(`\u2605 ${item.rating}/10`, padX + chartBoxW - 24, rowY + 42);
      ctx.textAlign = 'left';
    });
  }

  // 6. Footer halus
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(padX, canvas.height - 102);
  ctx.lineTo(canvas.width - padX, canvas.height - 102);
  ctx.stroke();

  ctx.fillStyle = goldColor;
  ctx.font = `600 24px ${displayFont}`;
  ctx.fillText('cinevra', padX, canvas.height - 58);

  ctx.textAlign = 'right';
  ctx.fillStyle = textSecondary;
  ctx.font = `400 18px ${bodyFont}`;
  ctx.fillText(`Personal Watching Diary \u00b7 ${summary.year}`, canvas.width - padX, canvas.height - 58);
  ctx.textAlign = 'left';

  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => {
      if (blob) resolve(blob);
      else reject(new Error('Could not generate Wrapped image'));
    }, 'image/png');
  });
}

/**
 * Generate dan unduh gambar Cinevra Wrapped PNG, lalu tampilkan toast.
 */
async function downloadWrappedPng(summary) {
  const blob = await generateWrappedImage(summary);
  const filename = `cinevra-wrapped-${summary.year}.png`;

  if (typeof downloadImage === 'function') {
    downloadImage(blob, filename);
  } else {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  if (typeof showToast === 'function') {
    showToast(`Cinevra Wrapped ${summary.year} downloaded!`);
  }
  return blob;
}

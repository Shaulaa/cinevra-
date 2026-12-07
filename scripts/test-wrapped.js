const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const canvases = [];
const drawnTexts = [];

const palette = {
  '--bg': '#0a0a0d',
  '--bg-elevated': '#131317',
  '--surface': '#18181d',
  '--border': '#2a2a31',
  '--text-primary': '#f2f1ee',
  '--text-secondary': '#a8a6a3',
  '--accent-gold': '#e3b341',
  '--accent-gold-soft': '#f2cf7a',
  '--font-display': "'Fraunces', serif",
  '--font-body': "'Inter', sans-serif",
};

function createMockContext() {
  const base = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    font: '',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    measureText: text => ({ width: Array.from(String(text)).length * 10 }),
    fillText: text => { drawnTexts.push(String(text)); },
    createLinearGradient: () => ({ addColorStop() {} }),
    createRadialGradient: () => ({ addColorStop() {} }),
    fillRect() {},
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    quadraticCurveTo() {},
    roundRect() {},
    fill() {},
    stroke() {},
  };
  return new Proxy(base, {
    get(target, key) {
      return key in target ? target[key] : () => {};
    },
  });
}

let failNextBlob = false;

const context = vm.createContext({
  console,
  Date,
  Math,
  Number,
  String,
  Array,
  Object,
  Set,
  Map,
  Promise,
  Error,
  getComputedStyle: () => ({ getPropertyValue: key => palette[key] || '' }),
  document: {
    documentElement: {},
    fonts: { load: async () => {} },
    createElement: tag => {
      assert.equal(tag, 'canvas');
      const ctx = createMockContext();
      const canvas = {
        width: 0,
        height: 0,
        getContext: kind => {
          assert.equal(kind, '2d');
          return ctx;
        },
        toBlob: (cb, type) => {
          if (failNextBlob) {
            failNextBlob = false;
            cb(null);
            return;
          }
          cb({ type: type || 'image/png', size: 2048 });
        },
      };
      canvases.push(canvas);
      return canvas;
    },
  },
});

vm.runInContext(fs.readFileSync('js/wrapped.js', 'utf8'), context);

const currentYear = String(new Date().getFullYear());
const plain = value => JSON.parse(JSON.stringify(value));

const samplePersonalMap = {
  'movie:101': {
    rating: 10,
    watchedOn: '2026-10-14',
    item: { title: 'Dune: Part Two', year: '2024', runtime: 166 },
  },
  'movie:102': {
    rating: 9,
    watchedOn: '2026-10-02',
    item: { title: 'Past Lives', year: '2023' }, // runtime hilang -> fallback 110
  },
  'tv:201': {
    rating: 9,
    watchedOn: '2026-10-20',
    item: { title: 'Severance', year: '2022', runtime: 50 },
  },
  'tv:202': {
    rating: 7,
    watchedOn: '2026-03-11',
    item: { title: 'Shogun', year: '2024' }, // runtime hilang -> fallback 45
  },
  'movie:103': {
    rating: '',
    watchedOn: '2026-03-22',
    item: { title: 'No Rating Film', year: '2020', runtime: 100 },
  },
  'movie:104': {
    rating: 8,
    watchedOn: '2026-06-05',
    // tidak punya item -> fallback ke watchlist
  },
  // Tahun berbeda (2024)
  'movie:301': {
    rating: 10,
    watchedOn: '2024-02-29',
    item: { title: 'Arrival', year: '2016', runtime: 116 },
  },
  // Tanggal tidak valid & tanpa tanggal (harus diabaikan)
  'movie:401': { rating: 8, watchedOn: '2025-02-29', item: { title: 'Bad Leap Day' } },
  'movie:402': { rating: 8, watchedOn: 'not-a-date', item: { title: 'Bad Date' } },
  'movie:403': { rating: 8, watchedOn: '', item: { title: 'Undated' } },
  'person:501': { rating: 10, watchedOn: '2023-05-01' },
  'movie:0': { rating: 9, watchedOn: '2022-05-01' },
};

const sampleWatchlist = [
  { id: 104, type: 'movie', title: 'Watchlist Fallback Movie', year: '2021', runtime: 120 },
];

(async () => {
  // 1. Test getAvailableWrappedYears
  const years = context.getAvailableWrappedYears(samplePersonalMap, sampleWatchlist);
  assert.ok(years.includes(currentYear), 'Current year must always be included');
  assert.ok(years.includes('2026'), '2026 should be included');
  assert.ok(years.includes('2024'), '2024 should be included');
  assert.ok(!years.includes('2025'), 'Invalid date 2025-02-29 must be ignored');
  assert.ok(!years.includes('2023'), 'Invalid key person:501 must be ignored');
  assert.ok(!years.includes('2022'), 'Invalid key movie:0 must be ignored');
  // Pastikan urut menurun
  for (let i = 1; i < years.length; i++) {
    assert.ok(Number(years[i - 1]) > Number(years[i]), 'Years must be sorted descending');
  }

  // 2. Test computeYearInReview untuk 2026
  const summary2026 = context.computeYearInReview('2026', {
    personalMap: samplePersonalMap,
    watchlist: sampleWatchlist,
  });

  assert.equal(summary2026.year, '2026');
  assert.equal(summary2026.totalWatched, 6);
  assert.equal(summary2026.moviesCount, 4);
  assert.equal(summary2026.tvCount, 2);
  // Runtime: 166 + 110 (fallback movie) + 50 + 45 (fallback tv) + 100 + 120 (watchlist fallback) = 591
  assert.equal(summary2026.estimatedMinutes, 591);
  // Average rating dari [10, 9, 9, 7, 8] = 43 / 5 = 8.6
  assert.equal(summary2026.averageRating, 8.6);

  // Monthly counts: Maret (index 2) = 2, Juni (index 5) = 1, Oktober (index 9) = 3
  assert.equal(summary2026.monthlyCounts.length, 12);
  assert.deepEqual(plain(summary2026.monthlyCounts), [0, 0, 2, 0, 0, 1, 0, 0, 0, 3, 0, 0]);
  assert.deepEqual(plain(summary2026.mostActiveMonth), {
    monthIndex: 9,
    label: 'October',
    count: 3,
  });

  // Top 3 sorting: rating desc, lalu watchedOn desc
  // 1: Dune: Part Two (10, 2026-10-14)
  // 2: Severance (9, 2026-10-20) — lebih baru dari Past Lives (9, 2026-10-02)
  // 3: Past Lives (9, 2026-10-02)
  assert.equal(summary2026.topRated.length, 3);
  assert.deepEqual(
    plain(summary2026.topRated.map(item => item.title)),
    ['Dune: Part Two', 'Severance', 'Past Lives']
  );

  // 3. Test tahun tanpa rating (averageRating === null, topRated === [])
  const unratedSummary = context.computeYearInReview('2026', {
    personalMap: {
      'movie:1': { rating: '', watchedOn: '2026-01-15', item: { title: 'Silent Film' } },
    },
  });
  assert.equal(unratedSummary.totalWatched, 1);
  assert.equal(unratedSummary.estimatedMinutes, 110);
  assert.equal(unratedSummary.averageRating, null);
  assert.deepEqual(plain(unratedSummary.topRated), []);

  // 4. Test tahun kosong
  const emptySummary = context.computeYearInReview('2019', {
    personalMap: samplePersonalMap,
    watchlist: sampleWatchlist,
  });
  assert.equal(emptySummary.year, '2019');
  assert.equal(emptySummary.totalWatched, 0);
  assert.equal(emptySummary.moviesCount, 0);
  assert.equal(emptySummary.tvCount, 0);
  assert.equal(emptySummary.estimatedMinutes, 0);
  assert.equal(emptySummary.averageRating, null);
  assert.equal(emptySummary.mostActiveMonth, null);
  assert.deepEqual(plain(emptySummary.topRated), []);
  assert.deepEqual(plain(emptySummary.monthlyCounts), Array(12).fill(0));

  // 5. Test generateWrappedImage dengan mocked 2D canvas
  drawnTexts.length = 0;
  const blob = await context.generateWrappedImage(summary2026);
  assert.equal(blob.type, 'image/png');
  const canvas = canvases.at(-1);
  assert.equal(canvas.width, 1080);
  assert.equal(canvas.height, 1350);
  assert.ok(drawnTexts.includes('CINEVRA WRAPPED \u00b7 2026'), 'Header must include CINEVRA WRAPPED · 2026');
  assert.ok(drawnTexts.includes('cinevra'), 'Footer must include cinevra');
  assert.ok(drawnTexts.includes('October'), 'Peak month should be drawn');
  assert.ok(drawnTexts.includes('8.6 / 10'), 'Average rating should be drawn');
  assert.ok(drawnTexts.includes('Dune: Part Two'), 'Top favorite title should be drawn');
  assert.ok(drawnTexts.includes('\u2605 10/10'), 'Top favorite star rating should be drawn');

  // 6. Test generateWrappedImage saat belum ada rating
  drawnTexts.length = 0;
  const unratedBlob = await context.generateWrappedImage(unratedSummary);
  assert.equal(unratedBlob.type, 'image/png');
  assert.ok(drawnTexts.some(t => t.includes('Rate titles in your Diary')), 'Should render unrated placeholder');

  // 7. Test kegagalan canvas.toBlob
  failNextBlob = true;
  await assert.rejects(context.generateWrappedImage(summary2026), /Could not generate Wrapped image/);

  console.log('Wrapped unit tests passed (years, stats, runtime fallbacks, top 3 sorting, empty year, and 1080x1350 canvas export)');
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});

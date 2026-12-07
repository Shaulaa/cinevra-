/* =========================================================
   Test script untuk js/compare.js (Compare Titles & Watch Together)
   Run dengan: node scripts/test-compare.js
   ========================================================= */

const assert = require('assert');
const {
  parseCompareToken,
  formatCompareToken,
  getRatingWinner,
  formatCompareLength,
  resolveWatchProviders,
  normalizeCompareTitle,
  buildComparisonRows,
  extractSharedHashFromInput,
  computeWatchTogether,
  pickWatchTogetherChoice,
} = require('../js/compare.js');

let passed = 0;

function test(name, fn) {
  fn();
  passed += 1;
  console.log(`✓ ${name}`);
}

console.log('Testing js/compare.js helpers...\n');

// 1. parseCompareToken & formatCompareToken
test('parseCompareToken parses valid movie & tv tokens', () => {
  assert.deepStrictEqual(parseCompareToken('movie:550'), { type: 'movie', id: 550 });
  assert.deepStrictEqual(parseCompareToken('  TV:1399  '), { type: 'tv', id: 1399 });
  assert.strictEqual(formatCompareToken({ type: 'movie', id: 603 }), 'movie:603');
});

test('parseCompareToken rejects invalid tokens', () => {
  assert.strictEqual(parseCompareToken(''), null);
  assert.strictEqual(parseCompareToken(null), null);
  assert.strictEqual(parseCompareToken('person:12'), null);
  assert.strictEqual(parseCompareToken('movie:0'), null);
  assert.strictEqual(parseCompareToken('movie:-5'), null);
  assert.strictEqual(parseCompareToken('movie:abc'), null);
  assert.strictEqual(parseCompareToken('550'), null);
});

// 2. getRatingWinner & buildComparisonRows
test('getRatingWinner identifies higher rating and ties', () => {
  assert.strictEqual(getRatingWinner(8.4, 7.9), 'a');
  assert.strictEqual(getRatingWinner(7.1, 8.8), 'b');
  assert.strictEqual(getRatingWinner(8.04, 8.01), null); // sama di 8.0
  assert.strictEqual(getRatingWinner(8.4, null), null);
  assert.strictEqual(getRatingWinner(0, 7.5), null);
});

test('buildComparisonRows formats movie vs tv, top 5 cast, and rating winner', () => {
  const movieA = normalizeCompareTitle(
    'movie',
    {
      id: 550,
      title: 'Fight Club',
      release_date: '1999-10-15',
      vote_average: 8.43,
      runtime: 139,
      genres: [{ name: 'Drama' }, { name: 'Thriller' }],
    },
    {
      cast: [
        { id: 1, name: 'Edward Norton' },
        { id: 2, name: 'Brad Pitt' },
        { id: 3, name: 'Helena Bonham Carter' },
        { id: 4, name: 'Meat Loaf' },
        { id: 5, name: 'Jared Leto' },
        { id: 6, name: 'Zach Grenier' },
      ],
    },
    {
      results: {
        US: {
          flatrate: [{ provider_id: 8, provider_name: 'Netflix', logo_path: '/nf.png' }],
          rent: [
            { provider_id: 8, provider_name: 'Netflix', logo_path: '/nf.png' },
            { provider_id: 2, provider_name: 'Apple TV', logo_path: '/atv.png' },
          ],
        },
      },
    },
    'US'
  );

  const tvB = normalizeCompareTitle(
    'tv',
    {
      id: 1396,
      name: 'Breaking Bad',
      first_air_date: '2008-01-20',
      vote_average: 8.91,
      number_of_seasons: 5,
      number_of_episodes: 62,
      genres: [{ name: 'Drama' }, { name: 'Crime' }],
    },
    { cast: [{ id: 10, name: 'Bryan Cranston' }] },
    {
      results: {
        ID: {
          flatrate: [{ provider_id: 8, provider_name: 'Netflix', logo_path: '/nf.png' }],
        },
      },
    },
    'JP' // tidak ada JP -> fallback ke ID
  );

  const rows = buildComparisonRows(movieA, tvB);
  assert.strictEqual(rows.rating.winner, 'b');
  assert.strictEqual(rows.rating.textA, '8.4 / 10');
  assert.strictEqual(rows.rating.textB, '8.9 / 10');
  assert.strictEqual(rows.year.valueA, '1999');
  assert.strictEqual(rows.year.valueB, '2008');
  assert.strictEqual(rows.length.valueA, '2h 19m');
  assert.strictEqual(rows.length.valueB, '5 seasons · 62 episodes');
  assert.strictEqual(rows.cast.valueA.length, 5);
  assert.strictEqual(rows.providers.valueA.region, 'US');
  assert.strictEqual(rows.providers.valueA.providers.length, 2); // Netflix deduplicated
  assert.strictEqual(rows.providers.valueB.region, 'ID');
});

test('formatCompareLength handles singular and missing values', () => {
  assert.strictEqual(formatCompareLength({ type: 'tv', numberOfSeasons: 1, numberOfEpisodes: 1 }), '1 season · 1 episode');
  assert.strictEqual(formatCompareLength({ type: 'movie', runtime: 45 }), '45m');
  assert.strictEqual(formatCompareLength({ type: 'movie', runtime: 0 }), '-');
});

test('resolveWatchProviders handles empty data safely', () => {
  assert.deepStrictEqual(resolveWatchProviders(null, 'US'), { region: null, providers: [] });
  assert.deepStrictEqual(resolveWatchProviders({ results: {} }, 'US'), { region: null, providers: [] });
});

// 3. extractSharedHashFromInput
test('extractSharedHashFromInput extracts hash from full URL, relative URL, and raw hash', () => {
  assert.strictEqual(
    extractSharedHashFromInput('https://cinevra.app/shared.html#v=1&n=Weekend&i=550:m,603:m'),
    'v=1&n=Weekend&i=550:m,603:m'
  );
  assert.strictEqual(
    extractSharedHashFromInput('shared.html#v=1&n=Test&i=1396:t'),
    'v=1&n=Test&i=1396:t'
  );
  assert.strictEqual(
    extractSharedHashFromInput('#v=1&n=Test&i=1396:t'),
    'v=1&n=Test&i=1396:t'
  );
  assert.strictEqual(
    extractSharedHashFromInput('v=1&n=Test&i=1396:t'),
    'v=1&n=Test&i=1396:t'
  );
  assert.strictEqual(extractSharedHashFromInput('https://example.com/no-hash'), null);
  assert.strictEqual(extractSharedHashFromInput('shared.html#n=NoVersion'), null);
  assert.strictEqual(extractSharedHashFromInput('   '), null);
});

// 4. computeWatchTogether
test('computeWatchTogether finds overlap, deduplicates union, and merges metadata', () => {
  const listA = [
    { id: 550, type: 'movie', title: 'Fight Club', posterPath: '/fc.jpg', rating: 8.4, year: '1999' },
    { id: 603, type: 'movie', title: 'The Matrix', posterPath: '/mx.jpg', rating: 8.2, year: '1999' },
    { id: 550, type: 'movie', title: 'Fight Club Duplicate' }, // duplikat dalam list A
  ];
  const listB = [
    { id: 550, type: 'movie' }, // dari shared URL (tanpa title/poster)
    { id: 1396, type: 'tv', title: 'Breaking Bad', posterPath: '/bb.jpg', rating: 8.9, year: '2008' },
    { id: 550, type: 'tv', title: 'Different Media Type Same ID' },
  ];

  const { shared, combined } = computeWatchTogether(listA, listB);
  assert.strictEqual(shared.length, 1);
  assert.strictEqual(shared[0].id, 550);
  assert.strictEqual(shared[0].type, 'movie');
  assert.strictEqual(shared[0].title, 'Fight Club'); // metadata tetap lengkap dari listA

  assert.strictEqual(combined.length, 4); // movie:550, movie:603, tv:1396, tv:550
  const keys = combined.map((i) => `${i.type}:${i.id}`);
  assert.deepStrictEqual(keys, ['movie:550', 'movie:603', 'tv:1396', 'tv:550']);
});

test('computeWatchTogether handles empty overlap and empty lists', () => {
  const { shared, combined } = computeWatchTogether(
    [{ id: 1, type: 'movie', title: 'A' }],
    [{ id: 2, type: 'movie', title: 'B' }]
  );
  assert.strictEqual(shared.length, 0);
  assert.strictEqual(combined.length, 2);

  const bothEmpty = computeWatchTogether([], []);
  assert.deepStrictEqual(bothEmpty, { shared: [], combined: [] });
});

// 5. pickWatchTogetherChoice
test('pickWatchTogetherChoice prefers shared picks when non-empty', () => {
  const shared = [{ id: 550, type: 'movie', title: 'Fight Club' }];
  const combined = [
    { id: 550, type: 'movie', title: 'Fight Club' },
    { id: 603, type: 'movie', title: 'The Matrix' },
  ];
  const pick = pickWatchTogetherChoice(shared, combined, () => 0.9);
  assert.deepStrictEqual(pick, { item: shared[0], source: 'shared' });
});

test('pickWatchTogetherChoice falls back to combined pool when shared is empty', () => {
  const combined = [
    { id: 1, type: 'movie', title: 'Alpha' },
    { id: 2, type: 'movie', title: 'Beta' },
  ];
  const pick = pickWatchTogetherChoice([], combined, () => 0.75);
  assert.deepStrictEqual(pick, { item: combined[1], source: 'combined' });
});

test('pickWatchTogetherChoice returns null when both pools are empty', () => {
  assert.strictEqual(pickWatchTogetherChoice([], [], () => 0.5), null);
});

console.log(`\nAll ${passed} compare tests passed!`);

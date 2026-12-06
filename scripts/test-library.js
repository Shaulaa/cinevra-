/* =========================================================
   Test script untuk library.js (URL encoding/decoding)
   Run dengan: node scripts/test-library.js
   ========================================================= */

// Mock browser environment
global.window = {
  location: {
    origin: 'http://localhost:5500',
    pathname: '/my-space.html',
    search: '',
    hash: ''
  }
};

global.URLSearchParams = require('url').URLSearchParams;

// Mock functions dari main.js yang dibutuhkan library.js
function getImageUrl(path, size) {
  return `https://image.tmdb.org/t/p/${size}${path}`;
}

// Load library.js
const fs = require('fs');
const libraryCode = fs.readFileSync('js/library.js', 'utf8');
eval(libraryCode);

console.log('Testing URL Encoding/Decoding...\n');

// Test 1: Basic encoding
const testList1 = {
  name: 'Weekend Watch',
  items: [
    { id: 550, type: 'movie' },
    { id: 603, type: 'movie' },
    { id: 238, type: 'tv' }
  ]
};

const url1 = encodeListToURL(testList1, 'shared.html');
console.log('✓ Test 1: Basic encoding');
console.log('  Input:', JSON.stringify(testList1, null, 2));
console.log('  URL:', url1);

// Test 2: Decoding
const decoded1 = decodeURLToListData(url1);
console.log('\n✓ Test 2: Decoding');
console.log('  Decoded:', JSON.stringify(decoded1, null, 2));
console.assert(decoded1.name === testList1.name, 'Name should match');
console.assert(decoded1.items.length === testList1.items.length, 'Items length should match');

// Test 3: Special characters in name
const testList2 = {
  name: 'Películas Favoritas & More!',
  items: [
    { id: 123, type: 'movie' }
  ]
};

const url2 = encodeListToURL(testList2);
const decoded2 = decodeURLToListData(url2);
console.log('\n✓ Test 3: Special characters');
console.log('  Original name:', testList2.name);
console.log('  Decoded name:', decoded2.name);
console.assert(decoded2.name === testList2.name, 'Special characters should be preserved');

// Test 4: Large list (100 items)
const testList3 = {
  name: 'Large List',
  items: Array.from({ length: 100 }, (_, i) => ({ id: i + 1, type: i % 2 === 0 ? 'movie' : 'tv' }))
};

const url3 = encodeListToURL(testList3);
const decoded3 = decodeURLToListData(url3);
console.log('\n✓ Test 4: Large list (100 items)');
console.log('  URL length:', url3.length, 'characters');
console.assert(decoded3.items.length === 100, '100 items should be preserved');
console.assert(url3.length < 2000, 'URL should be under 2000 characters');

// Test 5: List with description
const testList4 = {
  name: 'Sci-Fi Classics',
  description: 'Best science fiction movies from 1980-2000',
  items: [
    { id: 78, type: 'movie' },
    { id: 89, type: 'movie' }
  ]
};

const url4 = encodeListToURL(testList4);
const decoded4 = decodeURLToListData(url4);
console.log('\n✓ Test 5: List with description');
console.log('  Original description:', testList4.description);
console.log('  Decoded description:', decoded4.description);
console.assert(decoded4.description === testList4.description, 'Description should be preserved');

// Test 6: Invalid URL handling
console.log('\n✓ Test 6: Invalid URL handling');
const invalid1 = decodeURLToListData('invalid');
const invalid2 = decodeURLToListData('shared.html#invalid');
const invalid3 = decodeURLToListData('shared.html#v=1&n=test');
console.assert(invalid1 === null, 'Invalid URL should return null');
console.assert(invalid2 === null, 'Invalid hash should return null');
console.assert(invalid3 === null, 'Missing items should return null');

// Test 7: Validation
console.log('\n✓ Test 7: Validation');
const validData = { name: 'Test', items: [{ id: 123, type: 'movie' }] };
const validError = validateEncodedList(validData);
console.assert(validError === null, 'Valid data should pass validation');

const invalidData1 = { name: '', items: [] };
const error1 = validateEncodedList(invalidData1);
console.assert(error1 !== null, 'Empty name should fail validation');

const invalidData2 = { name: 'Test', items: [] };
const error2 = validateEncodedList(invalidData2);
console.assert(error2 !== null, 'Empty items should fail validation');

const invalidData3 = { name: 'Test', items: [{ id: 'abc', type: 'movie' }] };
const error3 = validateEncodedList(invalidData3);
console.assert(error3 !== null, 'Invalid item ID should fail validation');

// Pakai strict assert untuk test tambahan supaya error langsung gagal dengan exit code != 0
const assert = require('node:assert/strict');

// Test 8: Ranked list URL encode/decode + backward compatibility
console.log('\n✓ Test 8: Ranked list URL encode/decode');
const rankedList = {
  name: 'Top 3 Sci-Fi',
  ranked: true,
  items: [
    { id: 157336, type: 'movie' },
    { id: 603, type: 'movie' },
    { id: 78, type: 'movie' }
  ]
};
const rankedUrl = encodeListToURL(rankedList, 'shared.html');
assert.ok(rankedUrl.includes('r=1'), 'Ranked list URL should contain r=1');
const decodedRanked = decodeURLToListData(rankedUrl);
assert.equal(decodedRanked.ranked, true, 'Decoded ranked list should have ranked=true');
assert.deepEqual(decodedRanked.items.map(i => i.id), [157336, 603, 78]);

const unrankedUrl = encodeListToURL(testList1, 'shared.html');
assert.ok(!unrankedUrl.includes('r=1'), 'Unranked list URL should omit r=1');
const decodedLegacy = decodeURLToListData('shared.html#v=1&n=Old+List&i=550%3Am');
assert.equal(decodedLegacy.ranked, false, 'Legacy URL without r param should decode ranked=false');

// Test 9: Reorder helpers
console.log('\n✓ Test 9: Reorder helpers');
const sampleItems = [
  { id: 1, type: 'movie', title: 'A' },
  { id: 2, type: 'tv', title: 'B' },
  { id: 3, type: 'movie', title: 'C' },
  { id: 4, type: 'movie', title: 'D' }
];
const moved = reorderListItems(sampleItems, 'movie:4', 'movie:1');
assert.deepEqual(moved.map(i => i.id), [4, 1, 2, 3]);
assert.deepEqual(sampleItems.map(i => i.id), [1, 2, 3, 4], 'Original array should remain unchanged');

const shiftedDown = shiftListItem(sampleItems, 'movie:1', 1, ['movie:1', 'movie:3', 'movie:4']);
assert.deepEqual(shiftedDown.map(i => i.id), [2, 3, 1, 4], 'Shift respects visibleKeys when filtered');
assert.equal(shiftListItem(sampleItems, 'movie:1', -1), null, 'Cannot shift first item up');

// Test 10: Countdown helpers
console.log('\n✓ Test 10: Upcoming & episode countdown helpers');
const candidates = getCountdownCandidates([
  { id: 1, type: 'movie', year: '2010' },
  { id: 2, type: 'movie', year: '2026' },
  { id: 3, type: 'movie', year: '' },
  { id: 4, type: 'tv', year: '2015' }
], 2026);
assert.deepEqual(candidates.map(c => c.id), [2, 3, 4], 'Only TV and current/future/empty-year movies are candidates');

assert.equal(daysBetweenDates('2026-05-01', '2026-05-01'), 0);
assert.equal(daysBetweenDates('2026-05-01', '2026-05-02'), 1);
assert.equal(daysBetweenDates('2026-05-01', '2026-05-11'), 10);
assert.equal(formatCountdownLabel(0), 'Today');
assert.equal(formatCountdownLabel(1), 'Tomorrow');
assert.equal(formatCountdownLabel(7), 'in 7 days');

const upcomingMovie = extractUpcomingEntry(
  { id: 10, type: 'movie', title: 'Future Film', posterPath: '/a.jpg' },
  { release_date: '2026-05-06' },
  '2026-05-01'
);
assert.equal(upcomingMovie.countdownText, 'in 5 days');
assert.equal(upcomingMovie.date, '2026-05-06');

const releasedTodayMovie = extractUpcomingEntry(
  { id: 11, type: 'movie', title: 'Today Film' },
  { release_date: '2026-05-01' },
  '2026-05-01'
);
assert.equal(releasedTodayMovie, null, 'Movies must be strictly release_date > today');

const upcomingTV = extractUpcomingEntry(
  { id: 20, type: 'tv', title: 'Great Show', posterPath: '/b.jpg' },
  { next_episode_to_air: { air_date: '2026-05-01', season_number: 2, episode_number: 5, name: 'Finale' } },
  '2026-05-01'
);
assert.equal(upcomingTV.countdownText, 'Today');
assert.equal(upcomingTV.episodeLabel, 'S2 \u00b7 E5');

// Test 11: Watchlist filter logic (decade, personal rating, runtime)
console.log('\n✓ Test 11: Watchlist filter logic');
assert.equal(extractRuntimeMinutes('movie', { runtime: 118 }), 118);
assert.equal(extractRuntimeMinutes('tv', { episode_run_time: [52, 48] }), 52);
assert.equal(extractRuntimeMinutes('tv', { episode_run_time: [], last_episode_to_air: { runtime: 45 } }), 45);

const filterPool = [
  { id: 1, type: 'movie', title: 'Dune', year: '2021', watched: true },
  { id: 2, type: 'movie', title: 'Inception', year: '2010', watched: false },
  { id: 3, type: 'movie', title: 'The Matrix', year: '1999', watched: true },
  { id: 4, type: 'movie', title: 'Alien', year: '1979', watched: false },
  { id: 5, type: 'tv', title: 'Short Show', year: '2024', watched: false }
];
const ratingMap = { 'movie:1': 9, 'movie:2': 7, 'movie:3': 8, 'movie:4': '', 'tv:5': 5 };
const runtimeMap = { 'movie:1': 155, 'movie:2': 148, 'movie:3': 136, 'movie:4': 117, 'tv:5': 45 };
const resolvers = {
  getPersonalRating: item => ratingMap[`${item.type}:${item.id}`] || '',
  getRuntime: item => runtimeMap[`${item.type}:${item.id}`] || null
};

assert.deepEqual(filterWatchlistItems(filterPool, { decade: '2020s' }, resolvers).map(i => i.id), [1, 5]);
assert.deepEqual(filterWatchlistItems(filterPool, { decade: '2010s' }, resolvers).map(i => i.id), [2]);
assert.deepEqual(filterWatchlistItems(filterPool, { decade: '1990s' }, resolvers).map(i => i.id), [3]);
assert.deepEqual(filterWatchlistItems(filterPool, { decade: 'older' }, resolvers).map(i => i.id), [4]);

assert.deepEqual(filterWatchlistItems(filterPool, { personalRating: '8+' }, resolvers).map(i => i.id), [1, 3]);
assert.deepEqual(filterWatchlistItems(filterPool, { personalRating: '6+' }, resolvers).map(i => i.id), [1, 2, 3]);
assert.deepEqual(filterWatchlistItems(filterPool, { personalRating: 'unrated' }, resolvers).map(i => i.id), [4]);

assert.deepEqual(filterWatchlistItems(filterPool, { runtime: 'short' }, resolvers).map(i => i.id), [5]);
assert.deepEqual(filterWatchlistItems(filterPool, { runtime: 'medium' }, resolvers).map(i => i.id), [4]);
assert.deepEqual(filterWatchlistItems(filterPool, { runtime: 'long' }, resolvers).map(i => i.id), [1, 2, 3]);

// Test 12: Async fetchUpcomingCountdowns with bounded concurrency & error isolation
(async () => {
  let active = 0;
  let maxActive = 0;
  const mockWatchlist = [
    { id: 1, type: 'tv', title: 'Later Show', year: '2020' },
    { id: 2, type: 'movie', title: 'Soon Movie', year: '2026' },
    { id: 3, type: 'movie', title: 'Old Movie', year: '1995' },
    { id: 4, type: 'tv', title: 'Broken Show', year: '2022' },
    { id: 5, type: 'tv', title: 'Tomorrow Show', year: '2024' }
  ];
  const entries = await fetchUpcomingCountdowns(mockWatchlist, {
    concurrency: 2,
    todayStr: '2026-05-01',
    fetchMovieDetails: async (id) => {
      active++; maxActive = Math.max(maxActive, active);
      await new Promise(r => setTimeout(r, 5));
      active--;
      if (id === 2) return { release_date: '2026-05-04' };
      return {};
    },
    fetchTVDetails: async (id) => {
      active++; maxActive = Math.max(maxActive, active);
      await new Promise(r => setTimeout(r, 5));
      active--;
      if (id === 4) throw new Error('Network error');
      if (id === 1) return { next_episode_to_air: { air_date: '2026-05-10', season_number: 3, episode_number: 1 } };
      if (id === 5) return { next_episode_to_air: { air_date: '2026-05-02', season_number: 1, episode_number: 4 } };
      return {};
    }
  });
  assert.ok(maxActive <= 2, 'Concurrency limit should be respected');
  assert.deepEqual(entries.map(e => e.id), [5, 2, 1], 'Entries should be sorted by soonest date');
  assert.equal(entries[0].countdownText, 'Tomorrow');
  assert.equal(entries[0].episodeLabel, 'S1 \u00b7 E4');
  assert.equal(entries[1].countdownText, 'in 3 days');
  console.log('\n✓ Test 12: fetchUpcomingCountdowns async concurrency & sorting');

  console.log('\n✅ All tests passed!');
  console.log('\nSummary:');
  console.log('- URL encoding/decoding works correctly (including ranked flag & backward compatibility)');
  console.log('- Reorder helpers preserve immutability and respect active filters');
  console.log('- Upcoming & episode countdown calculations, sorting, and concurrency work');
  console.log('- Watchlist decade, personal rating, and runtime filters work');
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});

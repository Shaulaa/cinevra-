/* =========================================================
   Test script untuk fitur roulette di js/watchlist.js
   Run dengan: node scripts/test-watchlist-roulette.js
   ========================================================= */

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

// Mock global minimal browser agar js/watchlist.js bisa dimuat langsung di Node
global.CinevraCloud = { boot() {} };
global.sessionStorage = {
  getItem() { return null; },
  setItem() {},
};
global.window = {
  location: { href: 'http://localhost:5500/watchlist.html', search: '' },
  addEventListener() {},
};

const watchlistPath = path.join(__dirname, '..', 'js', 'watchlist.js');
const watchlistCode = fs.readFileSync(watchlistPath, 'utf8');
vm.runInThisContext(watchlistCode, { filename: 'js/watchlist.js' });

assert.equal(typeof getRoulettePool, 'function', 'getRoulettePool should be defined');
assert.equal(typeof pickRouletteItem, 'function', 'pickRouletteItem should be defined');

// ---------------------------------------------------------
// Test 1: getRoulettePool - utamakan unwatched di Watchlist utama
// ---------------------------------------------------------
const mixedItems = [
  { id: 1, type: 'movie', title: 'Dune', watched: true },
  { id: 2, type: 'movie', title: 'Arrival', watched: false },
  { id: 3, type: 'tv', title: 'Severance', watched: false },
  { id: 4, type: 'movie', title: 'Blade Runner', watched: true },
];

const mainMixed = getRoulettePool(mixedItems, { isMainWatchlist: true });
assert.equal(mainMixed.unwatchedOnly, true, 'Should narrow down to unwatched on main Watchlist');
assert.deepEqual(
  mainMixed.pool.map((i) => `${i.type}:${i.id}`),
  ['movie:2', 'tv:3'],
  'Pool should contain only unwatched titles'
);
assert.equal(mixedItems.length, 4, 'Original visibleItems array must not be mutated');
console.log('✓ Test 1: getRoulettePool prefers unwatched on main Watchlist');

// ---------------------------------------------------------
// Test 2: getRoulettePool - fallback ke semua item kalau semua sudah watched
// ---------------------------------------------------------
const allWatchedItems = [
  { id: 10, type: 'movie', title: 'Interstellar', watched: true },
  { id: 11, type: 'tv', title: 'Dark', watched: true },
];

const mainAllWatched = getRoulettePool(allWatchedItems, { isMainWatchlist: true });
assert.equal(mainAllWatched.unwatchedOnly, false, 'Should fall back when all titles are watched');
assert.deepEqual(
  mainAllWatched.pool.map((i) => `${i.type}:${i.id}`),
  ['movie:10', 'tv:11'],
  'Fallback pool should include all visible titles'
);
console.log('✓ Test 2: getRoulettePool falls back when all titles are watched');

// ---------------------------------------------------------
// Test 3: getRoulettePool - custom list selalu pakai semua item terlihat
// ---------------------------------------------------------
const customResult = getRoulettePool(mixedItems, { isMainWatchlist: false });
assert.equal(customResult.unwatchedOnly, false, 'Custom list should not filter by watched status');
assert.deepEqual(
  customResult.pool.map((i) => `${i.type}:${i.id}`),
  ['movie:1', 'movie:2', 'tv:3', 'movie:4'],
  'Custom list pool should include all visible titles'
);
assert.notEqual(customResult.pool, mixedItems, 'Pool should be a shallow copy');
console.log('✓ Test 3: getRoulettePool uses all visible items for custom lists');

// ---------------------------------------------------------
// Test 4: getRoulettePool - list kosong
// ---------------------------------------------------------
const emptyPoolRes = getRoulettePool([], { isMainWatchlist: true });
assert.deepEqual(emptyPoolRes, { pool: [], unwatchedOnly: false });
console.log('✓ Test 4: getRoulettePool handles empty list');

// ---------------------------------------------------------
// Test 5: pickRouletteItem - tidak mengulang sampai seluruh pool habis,
// lalu reset dan menghindari pick persis sebelumnya
// ---------------------------------------------------------
const threePool = [
  { id: 1, type: 'movie', title: 'Alpha' },
  { id: 2, type: 'movie', title: 'Beta' },
  { id: 3, type: 'tv', title: 'Gamma' },
];
const seen = new Set();

const firstCycle = [
  pickRouletteItem(threePool, seen, () => 0),
  pickRouletteItem(threePool, seen, () => 0),
  pickRouletteItem(threePool, seen, () => 0),
];
assert.deepEqual(
  firstCycle.map((i) => `${i.type}:${i.id}`),
  ['movie:1', 'movie:2', 'tv:3'],
  'First cycle should visit every title without repeats'
);
assert.equal(seen.size, 3, 'All 3 keys should be recorded in seenKeys');

// Putaran ke-2: walau randomFn mengarah ke index terakhir (0.999),
// pick terakhir ('tv:3') harus dihindari setelah reset
const afterReset = pickRouletteItem(threePool, seen, () => 0.999);
assert.notEqual(`${afterReset.type}:${afterReset.id}`, 'tv:3', 'Must avoid immediately previous pick after reset');
assert.equal(`${afterReset.type}:${afterReset.id}`, 'movie:2', 'With tv:3 excluded and r=0.999, should pick movie:2');
assert.equal(seen.size, 1, 'seenKeys should reset and hold only the new pick');

// Sisa putaran ke-2 tetap tanpa pengulangan
const secondOfCycle2 = pickRouletteItem(threePool, seen, () => 0);
const thirdOfCycle2 = pickRouletteItem(threePool, seen, () => 0);
const cycle2Keys = new Set([afterReset, secondOfCycle2, thirdOfCycle2].map((i) => `${i.type}:${i.id}`));
assert.equal(cycle2Keys.size, 3, 'Second cycle should also visit all 3 distinct titles');
console.log('✓ Test 5: pickRouletteItem avoids repeats until exhausted and skips previous pick on reset');

// ---------------------------------------------------------
// Test 6: pickRouletteItem - pool berisi 2 item selalu bergantian setelah reset
// ---------------------------------------------------------
const twoPool = [
  { id: 42, type: 'movie', title: 'Same ID Movie' },
  { id: 42, type: 'tv', title: 'Same ID TV Show' },
];
const seenTwo = new Set();
const seq = [];
for (let i = 0; i < 6; i += 1) {
  const picked = pickRouletteItem(twoPool, seenTwo, () => 0);
  seq.push(`${picked.type}:${picked.id}`);
}
for (let i = 1; i < seq.length; i += 1) {
  assert.notEqual(seq[i], seq[i - 1], `Back-to-back duplicate at step ${i}: ${seq.join(', ')}`);
}
console.log('✓ Test 6: pickRouletteItem distinguishes movie/tv with same ID and alternates cleanly');

// ---------------------------------------------------------
// Test 7: pickRouletteItem - pool berisi 1 item
// ---------------------------------------------------------
const singlePool = [{ id: 99, type: 'movie', title: 'Solo Pick' }];
const seenSingle = new Set();
const s1 = pickRouletteItem(singlePool, seenSingle, () => 0.5);
const s2 = pickRouletteItem(singlePool, seenSingle, () => 0.5);
assert.equal(s1.id, 99);
assert.equal(s2.id, 99);
assert.equal(seenSingle.size, 1);
console.log('✓ Test 7: pickRouletteItem handles pool of 1');

// ---------------------------------------------------------
// Test 8: pickRouletteItem - pool kosong / null
// ---------------------------------------------------------
assert.equal(pickRouletteItem([], new Set()), null, 'Empty array should return null');
assert.equal(pickRouletteItem(null, new Set()), null, 'Null pool should return null');
console.log('✓ Test 8: pickRouletteItem handles empty pool');

console.log('\n✅ All watchlist roulette tests passed!');

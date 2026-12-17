const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const storage = new Map();
const context = vm.createContext({
  localStorage: {
    getItem: (key) => (storage.has(key) ? storage.get(key) : null),
    setItem: (key, val) => storage.set(key, String(val)),
  },
  document: { addEventListener() {} },
  console,
  Date,
  Intl,
  Set,
  Map,
  Array,
  Object,
  String,
  Number,
  Boolean,
  JSON,
});

vm.runInContext(fs.readFileSync('js/personal.js', 'utf8'), context);
vm.runInContext(fs.readFileSync('js/diary.js', 'utf8'), context);

const run = (code) => JSON.parse(JSON.stringify(vm.runInContext(code, context)));

// 1. normalizeRewatchDates validates dates, caps, and sorts newest first
assert.deepEqual(
  run("normalizeRewatchDates(['2026-01-10', 'bad-date', '2026-02-29', '2026-05-01', '2026-03-15'])"),
  ['2026-05-01', '2026-03-15', '2026-01-10']
);

// 2. addRewatchDate & removeRewatchDate persist into record.rewatches AND item.rewatches (cloud-sync ready)
vm.runInContext(`
  savePersonalRecord('movie', 101, {
    rating: 9,
    watchedOn: '2026-01-15',
    note: 'Masterpiece',
    item: { title: 'Interstellar', posterPath: '/int.jpg', year: '2014', runtime: 169 }
  });
  addRewatchDate('movie', 101, '2026-03-20');
  addRewatchDate('movie', 101, '2026-06-10');
`, context);

let rec = run("getPersonalRecord('movie', 101)");
assert.deepEqual(rec.rewatches, ['2026-06-10', '2026-03-20']);
assert.deepEqual(rec.item.rewatches, ['2026-06-10', '2026-03-20']);

// Simulate cloud hydrate where only item.rewatches exists (top-level rewatches absent)
const rawStore = JSON.parse(storage.get('cinevra_personal'));
delete rawStore['movie:101'].rewatches;
storage.set('cinevra_personal', JSON.stringify(rawStore));
rec = run("getPersonalRecord('movie', 101)");
assert.deepEqual(rec.rewatches, ['2026-06-10', '2026-03-20']);

// Remove one rewatch date
vm.runInContext("removeRewatchDate('movie', 101, 0)", context);
rec = run("getPersonalRecord('movie', 101)");
assert.deepEqual(rec.rewatches, ['2026-03-20']);
assert.deepEqual(rec.item.rewatches, ['2026-03-20']);

// Rewatch-only entry still counts as a diary entry
vm.runInContext("addRewatchDate('movie', 202, '2026-03-20', { title: 'Dune', posterPath: null, year: '2021' })", context);
const entries = run('getDiaryEntries()');
assert.equal(entries.length, 2);
assert.equal(entries.find((e) => e.key === 'movie:202').rewatches[0], '2026-03-20');

// 3. filterDiaryEntries supports rewatchOnly, watchDate, and year across rewatch dates
vm.runInContext(`
  savePersonalRecord('movie', 303, {
    rating: 8,
    watchedOn: '2025-11-10',
    note: 'First watch',
    item: { title: 'Arrival', posterPath: null, year: '2016' }
  });
  addRewatchDate('movie', 303, '2026-03-21');
`, context);

const allEntries = run('getDiaryEntries()');
context.__all = allEntries;
assert.deepEqual(
  run("filterDiaryEntries(__all, { rewatchOnly: true }).map(e => e.key)").sort(),
  ['movie:101', 'movie:202', 'movie:303']
);
assert.deepEqual(
  run("filterDiaryEntries(__all, { watchDate: '2026-03-20' }).map(e => e.key)").sort(),
  ['movie:101', 'movie:202']
);
// Movie 303 watched in 2025 but rewatched in 2026 -> matches BOTH 2025 and 2026 year filters
assert.ok(run("filterDiaryEntries(__all, { year: '2025' }).map(e => e.key)").includes('movie:303'));
assert.ok(run("filterDiaryEntries(__all, { year: '2026' }).map(e => e.key)").includes('movie:303'));

// 4. buildDiaryHeatmapData aggregates watches + rewatches, activeDays, longestStreak, intensity levels, and leap year
const heatmap2026 = run("buildDiaryHeatmapData(__all, '2026')");
assert.equal(heatmap2026.year, '2026');
assert.deepEqual(heatmap2026.availableYears, ['2026', '2025']);
// 2026 dates: 2026-01-15 (1), 2026-03-20 (2), 2026-03-21 (1) -> total 4 watches, 3 active days, 2-day streak!
assert.equal(heatmap2026.totalWatches, 4);
assert.equal(heatmap2026.activeDays, 3);
assert.equal(heatmap2026.longestStreak, 2);
const day20 = heatmap2026.cells.find((c) => c.date === '2026-03-20');
assert.equal(day20.count, 2);
assert.equal(day20.level, 2);
assert.equal(day20.titles.length, 2);

// Leap year check (2024 has 366 real date cells)
const heatmap2024 = run("buildDiaryHeatmapData([], '2024')");
assert.equal(heatmap2024.cells.filter((c) => c.date).length, 366);

console.log('Diary rewatch tracking and activity heatmap tests passed');

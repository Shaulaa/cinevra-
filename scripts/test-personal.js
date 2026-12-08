const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const values = new Map();
const context = vm.createContext({
  localStorage: { getItem: key => values.get(key) || null, setItem: (key, value) => values.set(key, value) },
  document: { addEventListener() {} }, console,
});
vm.runInContext(fs.readFileSync('js/personal.js', 'utf8'), context);
vm.runInContext(`
  savePersonalRecord('movie', 10, { rating: 8, watchedOn: '2026-10-08', note: '<img onerror=alert(1)>' });
  savePersonalRecord('tv', 10, { episodes: ['1:1', '1:2'] });
`, context);
assert.equal(vm.runInContext("getPersonalRecord('movie', 10).rating", context), 8);
assert.equal(vm.runInContext("getPersonalRecord('movie', 10).note", context), '<img onerror=alert(1)>');
assert.equal(vm.runInContext("getPersonalRecord('tv', 10).episodes.length", context), 2);
vm.runInContext("savePersonalRecord('tv', 10, { note: 'Good' })", context);
assert.equal(vm.runInContext("getPersonalRecord('tv', 10).episodes.length", context), 2);
values.set('cinevra_personal', '{broken');
assert.equal(vm.runInContext("getPersonalRecord('tv', 10).episodes.length", context), 0);
context.localStorage.setItem = () => { throw new Error('Quota'); };
assert.throws(() => vm.runInContext("savePersonalRecord('tv', 10, { rating: 7 })", context));

// Uji helper episode tracker: getSeasonEpisodeKeys, computeSeasonProgress, toggleSeasonEpisodes.
const run = code => JSON.parse(JSON.stringify(vm.runInContext(code, context)));

assert.deepEqual(
  run("getSeasonEpisodeKeys(1, [{ episode_number: 1 }, { episode_number: 2 }, { episode_number: 2 }, { episode_number: 0 }, { episode_number: -1 }, { episode_number: 'bad' }, { episode_number: true }, null])"),
  ['1:1', '1:2']
);
assert.deepEqual(run("getSeasonEpisodeKeys('2', [{ episode_number: 3 }])"), ['2:3']);
assert.deepEqual(run("getSeasonEpisodeKeys('invalid', [{ episode_number: 1 }])"), []);

context.__seasonEps = [
  { episode_number: 1, name: 'Pilot' },
  { episode_number: 2, name: 'Cat in the Bag' },
  { episode_number: 10, name: 'Finale' },
];

// Belum ada yang ditonton -> Up Next episode pertama
assert.deepEqual(
  run("computeSeasonProgress(1, __seasonEps, new Set())"),
  { watchedCount: 0, totalCount: 3, allWatched: false, upNext: { episode_number: 1, name: 'Pilot' } }
);
// Episode 1 sudah ditonton -> Up Next episode 2
assert.deepEqual(
  run("computeSeasonProgress(1, __seasonEps, new Set(['1:1']))"),
  { watchedCount: 1, totalCount: 3, allWatched: false, upNext: { episode_number: 2, name: 'Cat in the Bag' } }
);
// Episode 2 ditonton duluan -> Up Next tetap episode pertama yang belum ditonton (episode 1)
assert.deepEqual(
  run("computeSeasonProgress(1, __seasonEps, new Set(['1:2', '2:1']))"),
  { watchedCount: 1, totalCount: 3, allWatched: false, upNext: { episode_number: 1, name: 'Pilot' } }
);
// Semua episode di season 1 sudah ditonton -> allWatched true, upNext null
assert.deepEqual(
  run("computeSeasonProgress(1, __seasonEps, new Set(['1:1', '1:2', '1:10']))"),
  { watchedCount: 3, totalCount: 3, allWatched: true, upNext: null }
);
// Season kosong -> tidak dianggap allWatched
assert.deepEqual(
  run("computeSeasonProgress(1, [], new Set(['1:1']))"),
  { watchedCount: 0, totalCount: 0, allWatched: false, upNext: null }
);

// Tandai seluruh season 1 sekaligus (deduplikasi + urut alami + tidak ubah input)
context.__existing = ['2:1', '1:10', '2:1', 'bad'];
assert.deepEqual(
  run("toggleSeasonEpisodes(__existing, 1, __seasonEps, true)"),
  ['1:1', '1:2', '1:10', '2:1']
);
assert.deepEqual(context.__existing, ['2:1', '1:10', '2:1', 'bad']);

// Kosongkan seluruh season 1 tanpa menyentuh season 2 dan 3
assert.deepEqual(
  run("toggleSeasonEpisodes(['1:1', '1:2', '1:10', '2:1', '3:4'], 1, __seasonEps, false)"),
  ['2:1', '3:4']
);

console.log('Personal storage tests passed');

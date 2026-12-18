const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const storage = new Map();
const context = vm.createContext({
  localStorage: {
    getItem: (k) => (storage.has(k) ? storage.get(k) : null),
    setItem: (k, v) => storage.set(k, String(v)),
  },
  document: { addEventListener() {} },
  console,
  Math,
  Set,
  Map,
  Array,
  Object,
  String,
  Number,
  Boolean,
  JSON,
});

vm.runInContext(fs.readFileSync('js/guess.js', 'utf8'), context);
const run = (code) => JSON.parse(JSON.stringify(vm.runInContext(code, context)));

// 1. Stats persistence & sanitization
assert.deepEqual(run('loadGuessStats()'), { bestScore: 0, bestStreak: 0, gamesPlayed: 0 });
vm.runInContext("saveGuessStats({ bestScore: 420, bestStreak: 5, gamesPlayed: 2 })", context);
assert.deepEqual(run('loadGuessStats()'), { bestScore: 420, bestStreak: 5, gamesPlayed: 2 });

storage.set('cinevra_guess_stats', '{broken');
assert.deepEqual(run('loadGuessStats()'), { bestScore: 0, bestStreak: 0, gamesPlayed: 0 });

// 2. Round scoring with hint penalties & capped streak bonus
assert.equal(run('calculateRoundPoints({ streak: 0, hintsUsed: 0 })'), 100);
assert.equal(run('calculateRoundPoints({ streak: 0, hintsUsed: 2 })'), 60);
assert.equal(run('calculateRoundPoints({ streak: 2, hintsUsed: 1 })'), 110); // 80 + 30
assert.equal(run('calculateRoundPoints({ streak: 10, hintsUsed: 3 })'), 115); // 40 + capped 75

// 3. Title masking in overview clues (case-insensitive & colon subtitle prefix)
assert.equal(
  run("maskMovieTitleInText('Dune: Part Two follows Paul Atreides across Dune.', 'Dune: Part Two')"),
  '████ follows Paul Atreides across ████.'
);
assert.equal(
  run("maskMovieTitleInText('Inception enters dreams.', 'Inception')"),
  '████ enters dreams.'
);

// 4. pickQuizQuestion picks 4 distinct options containing the answer and avoids repeating answers until reset
const pool = [
  { id: 1, type: 'movie', title: 'Interstellar', backdropPath: '/1.jpg' },
  { id: 2, type: 'movie', title: 'Arrival', backdropPath: '/2.jpg' },
  { id: 3, type: 'movie', title: 'Inception', backdropPath: '/3.jpg' },
  { id: 4, type: 'movie', title: 'Gravity', backdropPath: '/4.jpg' },
];
context.__pool = pool;
context.__used = new context.Set();

const seenAnswers = new Set();
for (let i = 0; i < 4; i += 1) {
  const q = vm.runInContext('pickQuizQuestion(__pool, __used)', context);
  assert.ok(q, `Round ${i + 1} should return a valid question`);
  assert.equal(q.options.length, 4);
  const optionKeys = new Set(q.options.map((o) => `${o.type}:${o.id}`));
  assert.equal(optionKeys.size, 4, 'All 4 answer options must be unique');
  assert.ok(optionKeys.has(`${q.answer.type}:${q.answer.id}`), 'Options must contain answer');
  seenAnswers.add(`${q.answer.type}:${q.answer.id}`);
}
assert.equal(seenAnswers.size, 4, '4 rounds on 4-item pool must cover every title without repeat');

// 5th round cycles cleanly after pool exhaustion
const q5 = vm.runInContext('pickQuizQuestion(__pool, __used)', context);
assert.ok(q5 && q5.options.length === 4);

// Too few items (< 4) returns null safely
assert.equal(run("pickQuizQuestion(__pool.slice(0, 3), new Set())"), null);

console.log('Guess the Movie quiz engine tests passed');

const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function createMockElement(tagName) {
  const classes = new Set();
  const attributes = {};
  const children = [];
  const el = {
    tagName: tagName.toUpperCase(),
    parentNode: null,
    children,
    style: {},
    href: '',
    src: '',
    alt: '',
    loading: '',
    decoding: '',
    _textContent: '',
    _innerHTML: '',
    get textContent() { return this._textContent; },
    set textContent(val) {
      this._textContent = String(val);
      children.forEach((child) => { child.parentNode = null; });
      children.length = 0;
    },
    get innerHTML() { return this._innerHTML; },
    set innerHTML(val) {
      this._innerHTML = String(val);
      if (this._innerHTML === '') {
        children.forEach((child) => { child.parentNode = null; });
        children.length = 0;
        this._textContent = '';
      }
    },
    get className() { return [...classes].join(' '); },
    set className(val) {
      classes.clear();
      String(val || '').split(/\s+/).filter(Boolean).forEach((c) => classes.add(c));
    },
    classList: {
      contains: (name) => classes.has(name),
      add: (name) => classes.add(name),
      remove: (name) => classes.delete(name),
      toggle: (name, force) => {
        const shouldAdd = force === undefined ? !classes.has(name) : Boolean(force);
        if (shouldAdd) classes.add(name);
        else classes.delete(name);
        return shouldAdd;
      },
    },
    setAttribute(name, value) { attributes[name] = String(value); },
    getAttribute(name) { return Object.prototype.hasOwnProperty.call(attributes, name) ? attributes[name] : null; },
    appendChild(child) {
      child.parentNode = el;
      children.push(child);
      return child;
    },
    append(...nodes) {
      nodes.forEach((node) => el.appendChild(node));
    },
    querySelector(selector) {
      return el.querySelectorAll(selector)[0] || null;
    },
    querySelectorAll(selector) {
      const matches = [];
      const walk = (nodes) => {
        for (const node of nodes) {
          if (!node || !node.tagName) continue;
          if (selector.startsWith('.') && node.classList.contains(selector.slice(1))) {
            matches.push(node);
          } else if (node.tagName === selector.toUpperCase()) {
            matches.push(node);
          }
          if (node.children) walk(node.children);
        }
      };
      walk(children);
      return matches;
    },
  };
  return el;
}

function createHomeContext({ personalData = null, watchlistData = [], fetchTVDetailsImpl } = {}) {
  const section = createMockElement('section');
  section.style.display = 'none';
  const row = createMockElement('div');

  const elements = {
    continueTVSection: section,
    continueTVRow: row,
  };

  let rawPersonal = personalData ? JSON.stringify(personalData) : null;
  let currentWatchlist = watchlistData;

  const contextObj = {
    console,
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    Promise,
    window: {
      matchMedia: () => ({ matches: false }),
      addEventListener() {},
    },
    document: {
      hidden: false,
      getElementById: (id) => elements[id] || null,
      createElement: (tag) => createMockElement(tag),
      querySelectorAll: () => [],
      addEventListener() {},
    },
    localStorage: {
      getItem: (key) => (key === 'cinevra_personal' ? rawPersonal : null),
      setItem: (key, val) => { if (key === 'cinevra_personal') rawPersonal = val; },
    },
    CinevraCloud: {
      boot() {},
      read: (key) => (key === 'cinevra_personal' ? rawPersonal : null),
    },
    fetchTrendingMovies: () => Promise.resolve({ results: [] }),
    fetchTVDetails: fetchTVDetailsImpl || (() => Promise.resolve({})),
    getWatchlist: () => currentWatchlist,
    getImageUrl: (path, size) => (path ? `https://image.tmdb.org/t/p/${size}${path}` : null),
    attachImageFallback() {},
  };

  const context = vm.createContext(contextObj);
  vm.runInContext(fs.readFileSync('js/home.js', 'utf8'), context);

  return {
    context,
    section,
    row,
    setPersonal(data) { rawPersonal = data ? JSON.stringify(data) : null; },
    setWatchlist(list) { currentWatchlist = list; },
    run: (code) => JSON.parse(JSON.stringify(vm.runInContext(code, context))),
  };
}

async function runTests() {
  const env = createHomeContext();
  const { context, run } = env;

  // 1. Uji parseEpisodeKey
  assert.deepEqual(run("parseEpisodeKey('2:5')"), { season: 2, episode: 5 });
  assert.deepEqual(run("parseEpisodeKey('1:10')"), { season: 1, episode: 10 });
  assert.deepEqual(run("parseEpisodeKey('12:100')"), { season: 12, episode: 100 });
  for (const invalid of ['0:1', '1:0', '0:0', '-1:2', '1:-2', 'abc', '', '1:2:3', '1: 2', null, undefined, 12, {}]) {
    context.__key = invalid;
    assert.equal(vm.runInContext('parseEpisodeKey(__key)', context), null, `Expected null for ${String(invalid)}`);
  }

  // 2. Uji computeContinueTVEntries: empty & invalid inputs
  assert.deepEqual(run('computeContinueTVEntries(null)'), []);
  assert.deepEqual(run('computeContinueTVEntries({})'), []);
  assert.deepEqual(run('computeContinueTVEntries([])'), []);

  // 3. Uji TV-only filtering, numeric S:E comparison (1:10 > 1:2), dedupe, & watchlist fallback
  context.__personal = {
    'movie:100': {
      watchedOn: '2026-12-08',
      episodes: ['1:1'],
      item: { title: 'Movie Should Be Ignored', posterPath: '/m.jpg', year: '2026' },
    },
    'tv:0': { episodes: ['1:1'] },
    'tv:bad': { episodes: ['1:1'] },
    'tv:555': { watchedOn: '2026-12-08', episodes: [] },
    'tv:556': { watchedOn: '2026-12-08', episodes: ['bad', '0:1', '1:0'] },
    'tv:1396': {
      watchedOn: '2026-12-05',
      episodes: ['1:2', '1:10', '1:9', '1:2', 'invalid'],
      item: { title: 'Breaking Bad', posterPath: '/bb.jpg', year: '2008' },
    },
    'tv:1399': {
      watchedOn: '2026-12-07',
      episodes: ['1:12', '2:1'],
      item: null, // harus fallback ke watchlist
    },
    'tv:2000': {
      watchedOn: '',
      episodes: ['3:4', '3:5', '3:6'],
      item: { title: 'Partial Meta', posterPath: null, year: '' }, // posterPath & year fallback ke watchlist
    },
  };
  context.__watchlist = [
    { id: 1399, type: 'movie', title: 'Wrong Type Movie', posterPath: '/wrong.jpg', year: '1999' },
    { id: 1399, type: 'tv', title: 'Game of Thrones', posterPath: '/got.jpg', year: '2011' },
    { id: 2000, type: 'tv', title: 'Watchlist Title', posterPath: '/wl2000.jpg', year: '2022' },
  ];

  const entries = run('computeContinueTVEntries(__personal, __watchlist)');
  assert.equal(entries.length, 3);

  // Urutan: tv:1399 (2026-12-07) -> tv:1396 (2026-12-05) -> tv:2000 (tanpa watchedOn)
  assert.deepEqual(entries.map((e) => e.id), [1399, 1396, 2000]);

  // tv:1399: 2:1 > 1:12, metadata dari watchlist TV (bukan movie dengan id sama)
  assert.equal(entries[0].title, 'Game of Thrones');
  assert.equal(entries[0].posterPath, '/got.jpg');
  assert.equal(entries[0].year, '2011');
  assert.equal(entries[0].watchedCount, 2);
  assert.equal(entries[0].lastLabel, 'S2 \u00b7 E1');
  assert.equal(entries[0].upNextLabel, 'Up next: S2 \u00b7 E2');

  // tv:1396: 1:10 > 1:2 secara numerik, duplikat '1:2' & 'invalid' tidak dihitung
  assert.equal(entries[1].title, 'Breaking Bad');
  assert.equal(entries[1].watchedCount, 3);
  assert.equal(entries[1].lastSeason, 1);
  assert.equal(entries[1].lastEpisode, 10);
  assert.equal(entries[1].lastLabel, 'S1 \u00b7 E10');
  assert.equal(entries[1].upNextLabel, 'Up next: S1 \u00b7 E11');

  // tv:2000: title tetap dari record.item, posterPath & year fallback ke watchlist
  assert.equal(entries[2].title, 'Partial Meta');
  assert.equal(entries[2].posterPath, '/wl2000.jpg');
  assert.equal(entries[2].year, '2022');
  assert.equal(entries[2].lastLabel, 'S3 \u00b7 E6');
  assert.equal(entries[2].upNextLabel, 'Up next: S3 \u00b7 E7');

  // 4. Uji tie-breaking sorting (watchedCount desc saat watchedOn sama) & cap 12 show
  const manyShows = {};
  for (let i = 1; i <= 15; i += 1) {
    manyShows[`tv:${i}`] = {
      watchedOn: i <= 2 ? '2026-12-01' : '',
      episodes: Array.from({ length: i }, (_, idx) => `1:${idx + 1}`),
      item: { title: `Show ${i}`, posterPath: `/s${i}.jpg`, year: '2024' },
    };
  }
  context.__manyShows = manyShows;
  const capped = run('computeContinueTVEntries(__manyShows)');
  assert.equal(capped.length, 12, 'Harus dibatasi maksimal 12 serial');
  // 2 serial dengan watchedOn '2026-12-01' ada di paling atas, dengan watchedCount desc (tv:2 lalu tv:1)
  assert.equal(capped[0].id, 2);
  assert.equal(capped[1].id, 1);
  // Sisanya urut watchedCount desc (15, 14, ..., 6)
  assert.deepEqual(capped.slice(2).map((e) => e.id), [15, 14, 13, 12, 11, 10, 9, 8, 7, 6]);

  // 5. Uji resolveContinueTVUpNext untuk batas season & Caught up
  context.__detailsNextSeason = {
    seasons: [
      { season_number: 0, episode_count: 3 },
      { season_number: 1, episode_count: 10 },
      { season_number: 2, episode_count: 8 },
    ],
    last_episode_to_air: { season_number: 2, episode_number: 4 },
  };
  assert.deepEqual(
    run('resolveContinueTVUpNext(1, 5, __detailsNextSeason)'),
    { label: 'Up next: S1 \u00b7 E6', caughtUp: false }
  );
  assert.deepEqual(
    run('resolveContinueTVUpNext(1, 10, __detailsNextSeason)'),
    { label: 'Up next: S2 \u00b7 E1', caughtUp: false }
  );
  assert.deepEqual(
    run('resolveContinueTVUpNext(2, 4, __detailsNextSeason)'),
    { label: 'Caught up', caughtUp: true }
  );

  context.__detailsEnded = {
    seasons: [{ season_number: 1, episode_count: 6 }],
  };
  assert.deepEqual(
    run('resolveContinueTVUpNext(1, 6, __detailsEnded)'),
    { label: 'Caught up', caughtUp: true }
  );

  // 6. Uji render DOM kosong vs terisi + lazy fetch dengan bounded concurrency (max 4) & error handling
  let activeFetches = 0;
  let maxConcurrentFetches = 0;
  const fetchedIds = [];

  const domEnv = createHomeContext({
    personalData: {},
    watchlistData: [],
    fetchTVDetailsImpl: async (id) => {
      fetchedIds.push(id);
      activeFetches += 1;
      maxConcurrentFetches = Math.max(maxConcurrentFetches, activeFetches);
      await new Promise((resolve) => setTimeout(resolve, 15));
      activeFetches -= 1;

      if (id === 302) {
        throw new Error('Network failure');
      }
      if (id === 301) {
        return {
          name: 'Hydrated <script>Show</script>',
          poster_path: '/h301.jpg',
          seasons: [
            { season_number: 1, episode_count: 8 },
            { season_number: 2, episode_count: 8 },
          ],
          last_episode_to_air: { season_number: 2, episode_number: 2 },
        };
      }
      if (id === 303) {
        return {
          name: 'Caught Up Show',
          poster_path: '/h303.jpg',
          seasons: [{ season_number: 1, episode_count: 5 }],
          last_episode_to_air: { season_number: 1, episode_number: 5 },
        };
      }
      return {
        name: `Show ${id}`,
        poster_path: `/h${id}.jpg`,
        seasons: [{ season_number: 1, episode_count: 10 }],
      };
    },
  });

  // Kondisi kosong -> section tetap hidden
  vm.runInContext('loadContinueTVRow()', domEnv.context);
  assert.equal(domEnv.section.style.display, 'none');
  assert.equal(domEnv.row.children.length, 0);

  // Kondisi terisi: 1 show sudah lengkap metadata (tidak boleh di-fetch), 6 show butuh hidrasi
  domEnv.setPersonal({
    'tv:300': {
      watchedOn: '2026-12-08',
      episodes: ['1:1'],
      item: { title: 'Ready Show', posterPath: '/ready.jpg', year: '2025' },
    },
    'tv:301': { watchedOn: '2026-12-07', episodes: ['1:8'] }, // selesai S1 -> naik ke S2 · E1
    'tv:302': { watchedOn: '2026-12-06', episodes: ['1:2'] }, // fetch gagal -> harus tetap aman
    'tv:303': { watchedOn: '2026-12-05', episodes: ['1:5'] }, // episode terakhir tayang -> Caught up
    'tv:304': { watchedOn: '2026-12-04', episodes: ['1:1'] },
    'tv:305': { watchedOn: '2026-12-03', episodes: ['1:1'] },
    'tv:306': { watchedOn: '2026-12-02', episodes: ['1:1'] },
  });

  vm.runInContext('loadContinueTVRow()', domEnv.context);

  // Render awal sinkron tanpa menunggu fetch
  assert.equal(domEnv.section.style.display, 'block');
  assert.equal(domEnv.section.classList.contains('is-visible'), true);
  assert.equal(domEnv.row.children.length, 7);

  const firstCard = domEnv.row.children[0];
  assert.equal(firstCard.href, 'detail.html?id=300&type=tv#episodeSection');
  assert.equal(firstCard.querySelector('.continue-tv-card__title').textContent, 'Ready Show');
  assert.equal(firstCard.querySelector('.continue-tv-card__pill').textContent, 'Up next: S1 \u00b7 E2');
  assert.equal(firstCard.querySelector('.continue-tv-card__meta').textContent, '1 episode watched');

  // Tunggu hidrasi selesai
  await new Promise((resolve) => setTimeout(resolve, 120));

  assert.equal(fetchedIds.includes(300), false, 'Show dengan title & poster lengkap tidak perlu di-fetch');
  assert.equal(fetchedIds.length, 6);
  assert.ok(maxConcurrentFetches <= 4, `Concurrency melebihi batas 4: ${maxConcurrentFetches}`);
  assert.ok(maxConcurrentFetches >= 2, 'Harus jalan paralel hingga batas concurrency');

  // Card tv:301 terhidrasi dengan aman (textContent, bukan innerHTML) dan naik ke S2 · E1
  const card301 = domEnv.row.children[1];
  assert.equal(card301.querySelector('.continue-tv-card__title').textContent, 'Hydrated <script>Show</script>');
  assert.equal(card301.querySelector('.continue-tv-card__pill').textContent, 'Up next: S2 \u00b7 E1');
  const img301 = card301.querySelector('img');
  assert.ok(img301, 'Poster img harus ditambahkan setelah hidrasi');
  assert.equal(img301.src, 'https://image.tmdb.org/t/p/posterTiny/h301.jpg');

  // Card tv:302 tetap aman saat fetch gagal
  const card302 = domEnv.row.children[2];
  assert.equal(card302.querySelector('.continue-tv-card__title').textContent, 'TV Show');
  assert.equal(card302.querySelector('.continue-tv-card__pill').textContent, 'Up next: S1 \u00b7 E3');

  // Card tv:303 berubah jadi Caught up
  const card303 = domEnv.row.children[3];
  assert.equal(card303.querySelector('.continue-tv-card__title').textContent, 'Caught Up Show');
  const pill303 = card303.querySelector('.continue-tv-card__pill');
  assert.equal(pill303.textContent, 'Caught up');
  assert.equal(pill303.classList.contains('continue-tv-card__pill--caught-up'), true);

  console.log('Continue Watching TV tests passed');
}

runTests().catch((error) => {
  console.error(error);
  process.exit(1);
});

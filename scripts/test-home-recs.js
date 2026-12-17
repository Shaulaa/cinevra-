const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function createMockElement(tagName) {
  const classes = new Set();
  const listeners = {};
  const children = [];
  return {
    tagName: tagName.toUpperCase(),
    id: '',
    href: '',
    hidden: false,
    children,
    _textContent: '',
    _innerHTML: '',
    get textContent() { return this._textContent; },
    set textContent(v) { this._textContent = String(v ?? ''); },
    get innerHTML() { return this._innerHTML; },
    set innerHTML(v) {
      this._innerHTML = String(v ?? '');
      if (this._innerHTML === '') children.length = 0;
    },
    get className() { return [...classes].join(' '); },
    set className(v) {
      classes.clear();
      String(v || '').split(/\s+/).filter(Boolean).forEach((c) => classes.add(c));
    },
    classList: {
      contains: (c) => classes.has(c),
      add: (c) => classes.add(c),
      remove: (c) => classes.delete(c),
    },
    appendChild(child) { children.push(child); return child; },
    append(...nodes) { nodes.forEach((n) => children.push(n)); },
    addEventListener(name, fn) {
      if (!listeners[name]) listeners[name] = [];
      listeners[name].push(fn);
    },
    click() {
      for (const fn of listeners.click || []) fn({});
    },
    querySelectorAll(selector) {
      const out = [];
      const walk = (list) => {
        for (const el of list) {
          if (!el || !el.tagName) continue;
          if (selector.startsWith('.') && el.classList.contains(selector.slice(1))) out.push(el);
          else if (el.tagName === selector.toUpperCase()) out.push(el);
          if (el.children) walk(el.children);
        }
      };
      walk(children);
      return out;
    },
    querySelector(selector) {
      return this.querySelectorAll(selector)[0] || null;
    },
  };
}

function createHomeHarness({ personalMap = {}, watchlist = [], recentlyViewed = [], recsByKey = {}, similarByKey = {} } = {}) {
  const container = createMockElement('div');
  container.id = 'personalRecsContainer';
  container.hidden = true;

  const context = vm.createContext({
    document: {
      getElementById: (id) => (id === 'personalRecsContainer' ? container : null),
      createElement: (tag) => createMockElement(tag),
      addEventListener() {},
      querySelectorAll: () => [],
    },
    window: {
      matchMedia: () => ({ matches: false }),
      addEventListener() {},
      dispatchEvent() {},
    },
    CinevraCloud: {
      boot() {},
      read: (key) => (key === 'cinevra_personal' ? JSON.stringify(personalMap) : null),
    },
    localStorage: {
      getItem: (key) => (key === 'cinevra_personal' ? JSON.stringify(personalMap) : null),
    },
    fetchTrendingMovies: () => Promise.resolve({ results: [] }),
    fetchRecommendedMovies: async (id) => ({ results: recsByKey[`movie:${id}`] || [] }),
    fetchRecommendedTV: async (id) => ({ results: recsByKey[`tv:${id}`] || [] }),
    fetchSimilarMovies: async (id) => ({ results: similarByKey[`movie:${id}`] || [] }),
    fetchSimilarTV: async (id) => ({ results: similarByKey[`tv:${id}`] || [] }),
    getWatchlist: () => watchlist,
    getRecentlyViewed: () => recentlyViewed,
    formatYear: (d) => (d ? String(d).slice(0, 4) : '-'),
    createMovieCard: (item) => {
      const card = createMockElement('article');
      card.className = 'movie-card';
      card.dataset = { id: String(item.id), type: item.type, title: item.title };
      return card;
    },
    deferRowPosters() {},
    console,
    Set,
    Map,
    Array,
    Object,
    String,
    Number,
    Boolean,
    JSON,
    Promise,
  });

  vm.runInContext(fs.readFileSync('js/home.js', 'utf8'), context);
  return { context, container };
}

(async () => {
  // 1. Seed priority: liked (rating >= 7) > watched > watchlist > recentlyViewed
  {
    const { context } = createHomeHarness();
    const { seeds, totalCandidates } = context.selectRecommendationSeeds(
      {
        'movie:10': { rating: 9, watchedOn: '2026-01-10', item: { title: 'Interstellar' } },
        'tv:20': { rating: 8, watchedOn: '2026-02-01', item: { title: 'Andor' } },
        'movie:30': { rating: 5, watchedOn: '2026-03-01', item: { title: 'Watched Only' } },
      },
      [
        { id: 40, type: 'movie', title: 'Saved Watchlist', watched: false },
        { id: 10, type: 'movie', title: 'Interstellar', watched: true },
      ],
      [
        { id: 50, type: 'movie', title: 'Recently Opened' },
      ],
      3,
      0
    );

    assert.equal(totalCandidates, 5);
    assert.equal(seeds.length, 3);
    assert.equal(seeds[0].title, 'Interstellar');
    assert.equal(seeds[0].reason, 'liked');
    assert.equal(seeds[1].title, 'Andor');
    assert.equal(seeds[1].reason, 'liked');
    assert.equal(seeds[2].title, 'Watched Only');
    assert.equal(seeds[2].reason, 'watched');

    // Rotation offset cycles cleanly to watchlist & recently viewed
    const rotated = context.selectRecommendationSeeds(
      {
        'movie:10': { rating: 9, watchedOn: '2026-01-10', item: { title: 'Interstellar' } },
      },
      [{ id: 40, type: 'movie', title: 'Saved Watchlist', watched: false }],
      [{ id: 50, type: 'movie', title: 'Recently Opened' }],
      2,
      1
    );
    assert.equal(rotated.seeds[0].title, 'Saved Watchlist');
    assert.equal(rotated.seeds[0].reason, 'watchlist');
    assert.equal(rotated.seeds[1].title, 'Recently Opened');
    assert.equal(rotated.seeds[1].reason, 'viewed');
  }

  // 2. filterRecommendedItems excludes seed/watchlist/already-watched and deduplicates
  {
    const { context } = createHomeHarness();
    const excluded = new Set(['movie:10', 'movie:100']);
    const filtered = context.filterRecommendedItems(
      [
        { id: 10, title: 'Seed Movie', release_date: '2014-11-05', vote_average: 8.6 },
        { id: 100, title: 'Already In Watchlist', release_date: '2020-01-01', vote_average: 7.5 },
        { id: 200, title: 'Arrival', release_date: '2016-11-10', vote_average: 7.9, poster_path: '/arr.jpg' },
        { id: 200, title: 'Arrival Duplicate', release_date: '2016-11-10', vote_average: 7.9 },
        { id: 201, title: 'Contact', release_date: '1997-07-11', vote_average: 7.4, poster_path: '/con.jpg' },
      ],
      'movie',
      excluded,
      10
    );
    assert.equal(filtered.length, 2);
    assert.equal(filtered[0].title, 'Arrival');
    assert.equal(filtered[0].year, '2016');
    assert.equal(filtered[1].title, 'Contact');
  }

  // 3. loadPersonalRecommendations renders sections, falls back to similar, deduplicates across rows, and shuffles
  {
    const h = createHomeHarness({
      personalMap: {
        'movie:10': { rating: 9, watchedOn: '2026-05-01', item: { title: 'Interstellar' } },
        'tv:20': { rating: 8, watchedOn: '2026-05-04', item: { title: 'Andor' } },
        'movie:30': { rating: 8, watchedOn: '2026-05-02', item: { title: 'Dune' } },
      },
      watchlist: [{ id: 999, type: 'movie', title: 'Already Saved' }],
      recsByKey: {
        'movie:10': [
          { id: 999, title: 'Already Saved', release_date: '2021-01-01', vote_average: 7.0 },
          { id: 101, title: 'Arrival', release_date: '2016-11-10', vote_average: 7.9 },
        ],
        'tv:20': [], // empty -> should fallback to similarByKey
        'movie:30': [
          { id: 301, title: 'Blade Runner 2049', release_date: '2017-10-04', vote_average: 8.0 },
        ],
      },
      similarByKey: {
        'tv:20': [
          { id: 201, name: 'The Mandalorian', first_air_date: '2019-11-12', vote_average: 8.4 },
        ],
      },
    });

    await h.context.loadPersonalRecommendations();
    assert.equal(h.container.hidden, false);
    const sections = h.container.querySelectorAll('.home-recs-section');
    assert.equal(sections.length, 2);
    assert.equal(sections[0].querySelector('.section__title').textContent, 'Because you liked Interstellar');
    assert.equal(sections[0].querySelectorAll('.movie-card').length, 1);
    assert.equal(sections[0].querySelectorAll('.movie-card')[0].dataset.title, 'Arrival');
    assert.equal(sections[1].querySelector('.section__title').textContent, 'Because you liked Andor');
    assert.equal(sections[1].querySelectorAll('.movie-card')[0].dataset.title, 'The Mandalorian');

    // Shuffle picks button appears when totalCandidates > 2 and rotates to Dune
    const shuffleBtn = sections[0].querySelector('.home-recs__shuffle');
    assert.ok(shuffleBtn, 'Shuffle picks button should be present');
    shuffleBtn.click();
    await new Promise((resolve) => setImmediate(resolve));
    const afterShuffle = h.container.querySelectorAll('.home-recs-section');
    assert.equal(afterShuffle[0].querySelector('.section__title').textContent, 'Because you liked Dune');
  }

  // 4. Empty user history keeps section hidden
  {
    const h = createHomeHarness();
    await h.context.loadPersonalRecommendations();
    assert.equal(h.container.hidden, true);
    assert.equal(h.container.children.length, 0);
  }

  console.log('Home personal recommendations tests passed');
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

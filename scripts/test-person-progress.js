const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function createMockElement(tagName) {
  const classes = new Set();
  const attributes = {};
  const listeners = new Map();
  const children = [];
  const el = {
    tagName: tagName.toUpperCase(),
    parentNode: null,
    children,
    dataset: {},
    style: {},
    hidden: false,
    title: '',
    textContent: '',
    _innerHTML: '',
    get innerHTML() { return this._innerHTML; },
    set innerHTML(val) {
      this._innerHTML = String(val);
      if (this._innerHTML === '') {
        children.forEach((child) => { child.parentNode = null; });
        children.length = 0;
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
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    click() {
      (listeners.get('click') || []).forEach((fn) => fn({ target: el }));
    },
    appendChild(child) {
      child.parentNode = el;
      children.push(child);
      return child;
    },
    removeChild(child) {
      const idx = children.indexOf(child);
      if (idx !== -1) {
        children.splice(idx, 1);
        child.parentNode = null;
      }
      return child;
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

function createPersonTestContext({ withWatchlist = true, withPersonal = true } = {}) {
  const watchedSet = new Set();
  const personalRecords = new Map();
  const windowListeners = new Map();

  const elements = {
    filmographyProgress: createMockElement('div'),
    filmographyProgressText: createMockElement('span'),
    filmographyProgressBar: createMockElement('div'),
    filmographyProgressFill: createMockElement('div'),
    filmographyGrid: createMockElement('div'),
    filmographyEmpty: createMockElement('div'),
    filmographyEmptyText: createMockElement('p'),
    unwatchedOnlyBtn: createMockElement('button'),
  };
  elements.filmographyProgress.hidden = true;
  elements.unwatchedOnlyBtn.setAttribute('aria-pressed', 'false');

  const tabAll = createMockElement('button');
  tabAll.className = 'filmography-tab is-active';
  tabAll.dataset.filter = 'all';
  const tabMovie = createMockElement('button');
  tabMovie.className = 'filmography-tab';
  tabMovie.dataset.filter = 'movie';
  const tabTv = createMockElement('button');
  tabTv.className = 'filmography-tab';
  tabTv.dataset.filter = 'tv';
  const tabs = [tabAll, tabMovie, tabTv];

  const contextObj = {
    window: {
      location: { search: '' },
      addEventListener(type, fn) {
        if (!windowListeners.has(type)) windowListeners.set(type, []);
        windowListeners.get(type).push(fn);
      },
      dispatchEvent(event) {
        (windowListeners.get(event.type) || []).forEach((fn) => fn(event));
      },
    },
    URLSearchParams,
    document: {
      getElementById: (id) => elements[id] || null,
      createElement: (tag) => createMockElement(tag),
      createElementNS: (_ns, tag) => createMockElement(tag),
      querySelectorAll: (selector) => (selector === '.filmography-tab' ? tabs : []),
    },
    console,
    Set,
    Map,
    Array,
    Object,
    String,
    Number,
    Boolean,
    Math,
    formatYear: (d) => (d ? String(d).slice(0, 4) : '-'),
    observeReveal: () => {},
    createMovieCard: (item) => {
      const card = createMockElement('article');
      card.className = 'movie-card';
      const posterWrap = createMockElement('div');
      posterWrap.className = 'movie-card__poster-wrap';
      card.appendChild(posterWrap);
      card._item = item;
      return card;
    },
  };

  if (withWatchlist) {
    contextObj.isWatched = (id, type) => watchedSet.has(`${type}:${id}`);
  }
  if (withPersonal) {
    contextObj.getPersonalRecord = (type, id) =>
      personalRecords.get(`${type}:${id}`) || { rating: '', watchedOn: '', note: '', episodes: [], item: null };
  }

  const context = vm.createContext(contextObj);
  vm.runInContext(fs.readFileSync('js/person.js', 'utf8'), context);

  return { context, watchedSet, personalRecords, elements, tabs };
}

// 1. Test isPersonCreditWatched
function testIsPersonCreditWatched() {
  const { context, watchedSet, personalRecords } = createPersonTestContext();

  watchedSet.add('movie:101');
  personalRecords.set('tv:202', { rating: '', watchedOn: '2025-02-14', note: '', episodes: [], item: null });
  personalRecords.set('movie:303', { rating: 8, watchedOn: '', note: 'Great', episodes: [], item: null });
  watchedSet.add('movie:404');
  personalRecords.set('movie:404', { rating: 9, watchedOn: '2025-03-01', note: '', episodes: [], item: null });

  // Watched lewat watchlist
  assert.equal(context.isPersonCreditWatched({ id: 101, type: 'movie' }), true);
  assert.equal(context.isPersonCreditWatched({ id: 101, media_type: 'movie' }), true);
  // ID sama tapi beda media type tidak ikut tertandai
  assert.equal(context.isPersonCreditWatched({ id: 101, type: 'tv' }), false);

  // Watched lewat personal record watchedOn
  assert.equal(context.isPersonCreditWatched({ id: 202, type: 'tv' }), true);
  assert.equal(context.isPersonCreditWatched({ id: 202, media_type: 'tv' }), true);

  // Ada rating/note tapi tanpa watchedOn & bukan watched di watchlist -> false (konsisten detail.js)
  assert.equal(context.isPersonCreditWatched({ id: 303, type: 'movie' }), false);

  // Keduanya true -> true
  assert.equal(context.isPersonCreditWatched({ id: 404, type: 'movie' }), true);

  // Belum ditonton
  assert.equal(context.isPersonCreditWatched({ id: 999, type: 'movie' }), false);

  // Input tidak valid aman mengembalikan false
  assert.equal(context.isPersonCreditWatched(null), false);
  assert.equal(context.isPersonCreditWatched(undefined), false);
  assert.equal(context.isPersonCreditWatched({ id: 101 }), false);
  assert.equal(context.isPersonCreditWatched({ type: 'movie' }), false);

  // Aman walau isWatched / getPersonalRecord tidak tersedia di global
  const minimal = createPersonTestContext({ withWatchlist: false, withPersonal: false });
  assert.equal(minimal.context.isPersonCreditWatched({ id: 101, type: 'movie' }), false);
}

// 2. Test computeFilmographyProgress (empty, 0%, partial%, 100%, deduplication)
function testComputeFilmographyProgress() {
  const { context, watchedSet, personalRecords } = createPersonTestContext();
  const progressOf = (credits) => ({ ...context.computeFilmographyProgress(credits) });

  // Kosong / non-array
  assert.deepEqual(progressOf([]), { watched: 0, total: 0, percent: 0 });
  assert.deepEqual(progressOf(null), { watched: 0, total: 0, percent: 0 });
  assert.deepEqual(progressOf(undefined), { watched: 0, total: 0, percent: 0 });

  // 0% watched
  const threeCredits = [
    { id: 1, type: 'movie' },
    { id: 2, type: 'movie' },
    { id: 3, type: 'tv' },
  ];
  assert.deepEqual(progressOf(threeCredits), { watched: 0, total: 3, percent: 0 });

  // Partial % (1 of 3 -> 33%, 2 of 3 -> 67%)
  watchedSet.add('movie:1');
  assert.deepEqual(progressOf(threeCredits), { watched: 1, total: 3, percent: 33 });

  personalRecords.set('tv:3', { rating: '', watchedOn: '2025-05-01', note: '', episodes: [], item: null });
  assert.deepEqual(progressOf(threeCredits), { watched: 2, total: 3, percent: 67 });

  // 100% watched
  watchedSet.add('movie:2');
  assert.deepEqual(progressOf(threeCredits), { watched: 3, total: 3, percent: 100 });

  // Deduplikasi berdasarkan `${type}:${id}` (termasuk campuran key type vs media_type & ID sama beda tipe)
  const withDupes = [
    { id: 1, type: 'movie' },
    { id: 1, media_type: 'movie' }, // duplikat
    { id: 1, type: 'tv' }, // beda tipe, harus dihitung terpisah (unwatched)
    { id: 3, media_type: 'tv' }, // watched via diary
    { id: 3, type: 'tv' }, // duplikat
    null,
    { id: 77 }, // tanpa type, diabaikan
    { type: 'movie' }, // tanpa id, diabaikan
  ];
  assert.deepEqual(progressOf(withDupes), { watched: 2, total: 3, percent: 67 });
}

// 3. Test filterFilmographyCredits (unwatchedOnly true/false)
function testFilterFilmographyCredits() {
  const { context, watchedSet, personalRecords } = createPersonTestContext();
  watchedSet.add('movie:10');
  personalRecords.set('tv:20', { rating: '', watchedOn: '2025-06-10', note: '', episodes: [], item: null });

  const credits = [
    { id: 10, type: 'movie', title: 'Watched Movie' },
    { id: 11, type: 'movie', title: 'Unwatched Movie' },
    { id: 20, media_type: 'tv', name: 'Watched Show' },
    { id: 21, media_type: 'tv', name: 'Unwatched Show' },
  ];

  // unwatchedOnly: false -> kembalikan semua tanpa memutasi input
  const all = context.filterFilmographyCredits(credits, { unwatchedOnly: false });
  assert.equal(all.length, 4);
  assert.notEqual(all, credits);

  // tanpa opsi -> default unwatchedOnly false
  assert.equal(context.filterFilmographyCredits(credits).length, 4);

  // unwatchedOnly: true -> buang yang sudah ditonton (baik dari watchlist maupun diary)
  const unwatched = context.filterFilmographyCredits(credits, { unwatchedOnly: true });
  assert.deepEqual(Array.from(unwatched, (c) => c.id), [11, 21]);

  // semua sudah ditonton -> array kosong
  watchedSet.add('movie:11');
  watchedSet.add('tv:21');
  assert.deepEqual([...context.filterFilmographyCredits(credits, { unwatchedOnly: true })], []);

  // non-array -> []
  assert.deepEqual([...context.filterFilmographyCredits(null, { unwatchedOnly: true })], []);
}

// 4. Test UI integration: progress bar, watched badges, unwatched toggle, watchlist:change refresh, script order
function testUiIntegration() {
  const { context, watchedSet, elements, tabs } = createPersonTestContext();
  context.bindFilmographyTabs();
  context.bindWatchlistRefresh();

  // Filmografi kosong -> progress bar tetap tersembunyi
  context.prepareFilmography({ cast: [] });
  context.renderFilmographyProgress();
  assert.equal(elements.filmographyProgress.hidden, true);

  // Isi filmografi dengan 1 duplikat dan 3 judul unik
  context.prepareFilmography({
    cast: [
      { id: 1, media_type: 'movie', title: 'Movie One', popularity: 90, release_date: '2022-01-01', vote_average: 8.1 },
      { id: 1, media_type: 'movie', title: 'Movie One (Cameo)', popularity: 10, release_date: '2022-01-01', vote_average: 8.1 },
      { id: 2, media_type: 'movie', title: 'Movie Two', popularity: 70, release_date: '2023-05-12', vote_average: 7.4 },
      { id: 3, media_type: 'tv', name: 'Show Three', popularity: 60, first_air_date: '2024-02-01', vote_average: 8.5 },
    ],
  });
  watchedSet.add('movie:1');

  context.renderFilmographyProgress();
  context.renderFilmography('all');

  assert.equal(elements.filmographyProgress.hidden, false);
  assert.equal(elements.filmographyProgressText.textContent, 'Watched 1 of 3 titles · 33%');
  assert.equal(elements.filmographyProgressBar.getAttribute('aria-valuenow'), '33');
  assert.equal(elements.filmographyProgressFill.style.width, '33%');

  // 3 kartu dirender, hanya kartu pertama yang punya badge centang watched
  assert.equal(elements.filmographyGrid.children.length, 3);
  assert.equal(elements.filmographyGrid.children[0].querySelectorAll('.filmography-card__watched').length, 1);
  assert.equal(elements.filmographyGrid.children[1].querySelectorAll('.filmography-card__watched').length, 0);
  assert.equal(elements.filmographyGrid.children[2].querySelectorAll('.filmography-card__watched').length, 0);

  // Event watchlist:change memperbarui progress bar & badge secara langsung
  watchedSet.add('movie:2');
  context.window.dispatchEvent({ type: 'watchlist:change' });
  assert.equal(elements.filmographyProgressText.textContent, 'Watched 2 of 3 titles · 67%');
  assert.equal(elements.filmographyProgressFill.style.width, '67%');
  assert.equal(elements.filmographyGrid.children[1].querySelectorAll('.filmography-card__watched').length, 1);

  // Klik tombol "Unwatched only" -> hanya tersisa 1 judul (Show Three)
  elements.unwatchedOnlyBtn.click();
  assert.equal(elements.unwatchedOnlyBtn.getAttribute('aria-pressed'), 'true');
  assert.equal(elements.filmographyGrid.children.length, 1);
  assert.equal(elements.filmographyGrid.children[0]._item.id, 3);

  // Tandai judul terakhir sebagai watched via watchlist:change -> muncul empty state ramah
  watchedSet.add('tv:3');
  context.window.dispatchEvent({ type: 'watchlist:change' });
  assert.equal(elements.filmographyProgressText.textContent, 'Watched 3 of 3 titles · 100%');
  assert.equal(elements.filmographyGrid.style.display, 'none');
  assert.equal(elements.filmographyEmpty.style.display, 'flex');
  assert.match(elements.filmographyEmptyText.textContent, /watched everything/i);

  // Pindah ke tab Movies saat unwatchedOnly aktif -> pesan ramah khusus movie
  tabs[1].click();
  assert.match(elements.filmographyEmptyText.textContent, /watched every movie/i);

  // Matikan unwatchedOnly -> semua movie tampil kembali dengan badge watched
  elements.unwatchedOnlyBtn.click();
  assert.equal(elements.unwatchedOnlyBtn.getAttribute('aria-pressed'), 'false');
  assert.equal(elements.filmographyGrid.style.display, 'grid');
  assert.equal(elements.filmographyGrid.children.length, 2);
  assert.equal(elements.filmographyGrid.children[0].querySelectorAll('.filmography-card__watched').length, 1);

  // Verifikasi person.html memuat js/personal.js tepat sebelum js/person.js
  const html = fs.readFileSync('person.html', 'utf8');
  const personalIdx = html.indexOf('<script src="js/personal.js"></script>');
  const personIdx = html.indexOf('<script src="js/person.js"></script>');
  assert.ok(personalIdx > 0, 'person.html harus memuat js/personal.js');
  assert.ok(personIdx > personalIdx, 'js/personal.js harus dimuat sebelum js/person.js');
}

testIsPersonCreditWatched();
testComputeFilmographyProgress();
testFilterFilmographyCredits();
testUiIntegration();
console.log('Person filmography progress tests passed');

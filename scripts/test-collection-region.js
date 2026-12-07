const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function createMockElement(tagName) {
  const classes = new Set();
  const attributes = {};
  const children = [];
  const el = {
    tagName: tagName.toUpperCase(),
    children,
    style: {},
    hidden: false,
    value: '',
    href: '',
    title: '',
    textContent: '',
    _innerHTML: '',
    get innerHTML() { return this._innerHTML; },
    set innerHTML(val) {
      this._innerHTML = String(val);
      if (this._innerHTML === '') children.length = 0;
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
    },
    setAttribute(name, value) { attributes[name] = String(value); },
    getAttribute(name) { return Object.prototype.hasOwnProperty.call(attributes, name) ? attributes[name] : null; },
    appendChild(child) {
      children.push(child);
      return child;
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

// 1. Test fetchCollectionDetails di js/api.js
async function testApiCollection() {
  const calls = [];
  const context = vm.createContext({
    window: { CINEVRA_CONFIG: { TMDB_API_KEY: 'test' } },
    URL,
    console,
    sessionStorage: { getItem() { return null; }, setItem() {} },
    fetch: async (url) => {
      calls.push(new URL(url));
      return { ok: true, json: async () => ({ id: 726871, name: 'Dune Collection', parts: [] }) };
    },
  });
  vm.runInContext(fs.readFileSync('js/api.js', 'utf8'), context);
  const res = await vm.runInContext('fetchCollectionDetails(726871)', context);
  assert.equal(calls.at(-1).pathname, '/3/collection/726871');
  assert.equal(res.name, 'Dune Collection');
}

// 2. Test getPreferredWatchRegion / setPreferredWatchRegion di js/storage.js
function testPreferredWatchRegion() {
  const store = new Map();
  const context = vm.createContext({
    window: { dispatchEvent() {} },
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k),
    },
    console,
  });
  vm.runInContext(fs.readFileSync('js/storage.js', 'utf8'), context);

  // Default kosong
  assert.equal(context.getPreferredWatchRegion(), '');

  // Normalisasi lowercase & spasi
  assert.equal(context.setPreferredWatchRegion(' id '), 'ID');
  assert.equal(store.get('cinevra_watch_region'), 'ID');
  assert.equal(context.getPreferredWatchRegion(), 'ID');

  // Input invalid ditolak dan tidak menimpa nilai valid sebelumnya
  for (const invalid of ['USA', 'I', '12', 'I1', 'id-ID', 123, {}]) {
    assert.equal(context.setPreferredWatchRegion(invalid), '');
    assert.equal(context.getPreferredWatchRegion(), 'ID');
  }

  // Clear dengan string kosong / whitespace / null / undefined
  assert.equal(context.setPreferredWatchRegion(''), '');
  assert.equal(store.has('cinevra_watch_region'), false);
  assert.equal(context.getPreferredWatchRegion(), '');

  context.setPreferredWatchRegion('jp');
  assert.equal(context.getPreferredWatchRegion(), 'JP');
  assert.equal(context.setPreferredWatchRegion('   '), '');
  assert.equal(context.getPreferredWatchRegion(), '');

  context.setPreferredWatchRegion('gb');
  assert.equal(context.setPreferredWatchRegion(null), '');
  assert.equal(context.getPreferredWatchRegion(), '');

  context.setPreferredWatchRegion('us');
  assert.equal(context.setPreferredWatchRegion(undefined), '');
  assert.equal(context.getPreferredWatchRegion(), '');

  // Nilai corrupt di localStorage ditolak oleh getter
  store.set('cinevra_watch_region', 'INVALID_CODE');
  assert.equal(context.getPreferredWatchRegion(), '');

  // localStorage error (misal private mode) tetap aman tanpa throw
  const brokenContext = vm.createContext({
    window: { dispatchEvent() {} },
    localStorage: {
      getItem() { throw new Error('SecurityError'); },
      setItem() { throw new Error('QuotaExceededError'); },
      removeItem() { throw new Error('SecurityError'); },
    },
    console,
  });
  vm.runInContext(fs.readFileSync('js/storage.js', 'utf8'), brokenContext);
  assert.equal(brokenContext.getPreferredWatchRegion(), '');
  assert.equal(brokenContext.setPreferredWatchRegion('ID'), '');
  assert.equal(brokenContext.setPreferredWatchRegion(''), '');
}

// 3. Test Where to Watch region preference + Collection logic di js/detail.js
async function testDetailRegionAndCollection() {
  const store = new Map();
  const toasts = [];
  const personalRecords = new Map();

  const elements = {
    whereToWatchSection: createMockElement('div'),
    watchProvidersCountrySelect: createMockElement('select'),
    watchProvidersGroups: createMockElement('div'),
    collectionSection: createMockElement('section'),
    collectionTitle: createMockElement('h2'),
    collectionProgressBadge: createMockElement('span'),
    collectionProgressBar: createMockElement('div'),
    collectionProgressFill: createMockElement('div'),
    collectionList: createMockElement('div'),
  };
  elements.collectionSection.hidden = true;

  let mockCollectionResponse = null;
  let shouldRejectCollection = false;

  const context = vm.createContext({
    window: {
      location: { search: '' },
      dispatchEvent() {},
      addEventListener() {},
    },
    URLSearchParams,
    document: {
      getElementById: (id) => elements[id] || null,
      createElement: (tag) => createMockElement(tag),
      createElementNS: (_ns, tag) => createMockElement(tag),
      createTextNode: (text) => ({ nodeType: 3, textContent: String(text) }),
      querySelectorAll: () => [],
      addEventListener() {},
    },
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k),
    },
    CinevraCloud: {
      boot() {},
      state: () => ({ phase: 'ready', user: null }),
      read: (k) => (store.has(k) ? store.get(k) : null),
      write: async (k, v) => store.set(k, String(v)),
    },
    console: { log() {}, warn() {}, error() {} },
    Date,
    Set,
    Map,
    Array,
    Object,
    String,
    Number,
    Boolean,
    JSON,
    showToast: (msg) => toasts.push(msg),
    getCountryDisplayName: (code) => ({ ID: 'Indonesia', US: 'United States', JP: 'Japan', GB: 'United Kingdom' }[code] || code),
    buildProviderWatchUrl: () => 'https://example.com',
    getImageUrl: (path, size) => (path ? `https://img.test/${size}${path}` : null),
    attachImageFallback: () => {},
    formatYear: (date) => (date ? String(date).slice(0, 4) : '-'),
    formatRating: (val) => Number(val).toFixed(1),
    getPersonalRecord: (type, id) => personalRecords.get(`${type}:${id}`) || { rating: '', watchedOn: '', note: '', episodes: [], item: null },
    fetchCollectionDetails: async () => {
      if (shouldRejectCollection) throw new Error('Network error');
      return mockCollectionResponse;
    },
  });

  vm.runInContext(fs.readFileSync('js/storage.js', 'utf8'), context);
  vm.runInContext(fs.readFileSync('js/detail.js', 'utf8'), context);

  // 3a. resolveDefaultWatchRegion fallback order
  assert.equal(context.resolveDefaultWatchRegion(['US', 'ID', 'JP'], 'JP'), 'JP');
  assert.equal(context.resolveDefaultWatchRegion(['US', 'ID', 'JP'], 'DE'), 'ID');
  assert.equal(context.resolveDefaultWatchRegion(['US', 'JP'], 'DE'), 'US');
  assert.equal(context.resolveDefaultWatchRegion(['JP', 'GB'], 'DE'), 'GB');
  assert.equal(context.resolveDefaultWatchRegion([], 'ID'), '');

  // 3b. renderWhereToWatch prefers saved region & saves on change
  context.setPreferredWatchRegion('JP');
  context.renderWhereToWatch({
    ID: { flatrate: [{ provider_name: 'Netflix', logo_path: '/n.png', display_priority: 1 }] },
    JP: { flatrate: [{ provider_name: 'U-NEXT', logo_path: '/u.png', display_priority: 1 }] },
    US: { flatrate: [{ provider_name: 'Max', logo_path: '/m.png', display_priority: 1 }] },
  });
  assert.equal(elements.watchProvidersCountrySelect.value, 'JP');

  // Simulasi user mengganti dropdown ke US
  elements.watchProvidersCountrySelect.value = 'US';
  elements.watchProvidersCountrySelect.onchange();
  assert.equal(context.getPreferredWatchRegion(), 'US');
  assert.equal(toasts.at(-1), 'Default streaming region saved');

  // 3c. sortCollectionParts: kronologis ascending + tanggal kosong di akhir
  const unsorted = [
    { id: 3, title: 'Dune: Messiah', release_date: '' },
    { id: 2, title: 'Dune: Part Two', release_date: '2024-02-27' },
    { id: 4, title: 'Dune: Untitled', release_date: null },
    { id: 1, title: 'Dune', release_date: '2021-09-15' },
  ];
  const sorted = context.sortCollectionParts(unsorted);
  assert.deepEqual(sorted.map((p) => p.id), [1, 2, 3, 4]);
  // Tidak memutasi array asli
  assert.deepEqual(unsorted.map((p) => p.id), [3, 2, 4, 1]);

  // 3d. formatCollectionHeading
  assert.equal(context.formatCollectionHeading('Dune Collection'), 'Part of the Dune Collection');
  assert.equal(context.formatCollectionHeading('The Lord of the Rings Collection'), 'Part of The Lord of the Rings Collection');
  assert.equal(context.formatCollectionHeading(''), 'Movie Collection');

  // 3e. computeCollectionProgress (gabungan watchlist watched + personal diary watchedOn, tanpa double count)
  store.set('cinevra_watchlist', JSON.stringify([
    { id: 1, type: 'movie', title: 'Dune', watched: true },
    { id: 2, type: 'movie', title: 'Dune: Part Two', watched: false },
  ]));
  personalRecords.set('movie:1', { rating: 9, watchedOn: '2024-03-01', note: '', episodes: [], item: null });
  personalRecords.set('movie:2', { rating: 10, watchedOn: '2024-03-05', note: '', episodes: [], item: null });

  const progress = context.computeCollectionProgress([
    { id: 1, title: 'Dune' },
    { id: 2, title: 'Dune: Part Two' },
    { id: 3, title: 'Dune: Messiah' },
  ]);
  assert.equal(progress.watchedCount, 2);
  assert.equal(progress.total, 3);
  assert.equal(progress.percent, 67);
  assert.equal(progress.watchedIds.has(1), true);
  assert.equal(progress.watchedIds.has(2), true);
  assert.equal(progress.watchedIds.has(3), false);

  // 3f. loadCollection hides when < 2 parts
  mockCollectionResponse = { id: 99, name: 'Solo Film', parts: [{ id: 1, title: 'Solo', release_date: '2021-01-01' }] };
  await context.loadCollection(99, 1);
  assert.equal(elements.collectionSection.hidden, true);

  // 3g. loadCollection renders cleanly for >= 2 parts (XSS-safe textContent)
  mockCollectionResponse = {
    id: 726871,
    name: 'Dune <script>Collection</script>',
    parts: [
      { id: 3, title: 'Dune: Messiah', release_date: '', poster_path: null, vote_average: 0 },
      { id: 2, title: 'Dune: Part Two', release_date: '2024-02-27', poster_path: '/d2.jpg', vote_average: 8.3 },
      { id: 1, title: 'Dune', release_date: '2021-09-15', poster_path: '/d1.jpg', vote_average: 7.8 },
    ],
  };
  await context.loadCollection(726871, 2);
  assert.equal(elements.collectionSection.hidden, false);
  assert.equal(elements.collectionTitle.textContent, 'Part of the Dune <script>Collection</script>');
  assert.equal(elements.collectionProgressBadge.textContent, '2 of 3 watched');
  assert.equal(elements.collectionProgressBar.getAttribute('aria-valuenow'), '67');
  assert.equal(elements.collectionProgressFill.style.width, '67%');

  const cards = elements.collectionList.children;
  assert.equal(cards.length, 3);
  assert.equal(cards[0].href, 'detail.html?id=1&type=movie');
  assert.equal(cards[1].href, 'detail.html?id=2&type=movie');
  assert.equal(cards[1].classList.contains('is-current'), true);
  assert.equal(cards[1].getAttribute('aria-current'), 'page');
  assert.equal(cards[1].querySelectorAll('.collection-card__pill').length, 1);
  assert.equal(cards[1].querySelectorAll('.collection-card__watched').length, 1);
  assert.equal(cards[2].querySelectorAll('.collection-card__watched').length, 0);

  // 3h. loadCollection hides silently on fetch error
  shouldRejectCollection = true;
  await context.loadCollection(726871, 2);
  assert.equal(elements.collectionSection.hidden, true);
}

(async () => {
  await testApiCollection();
  testPreferredWatchRegion();
  await testDetailRegionAndCollection();
  console.log('Collection and watch region tests passed');
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

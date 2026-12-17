const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function createStorageMock() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(String(k), String(v)),
    removeItem: (k) => map.delete(String(k)),
  };
}

function createMockElement(tagName) {
  const classes = new Set();
  const attributes = {};
  const listeners = {};
  const children = [];
  const el = {
    tagName: tagName.toUpperCase(),
    value: '',
    type: '',
    title: '',
    placeholder: '',
    rows: 0,
    maxLength: 0,
    disabled: false,
    hidden: false,
    open: false,
    children,
    parentNode: null,
    textContent: '',
    innerHTML: '',
    get className() { return [...classes].join(' '); },
    set className(v) { classes.clear(); String(v || '').split(/\s+/).filter(Boolean).forEach((c) => classes.add(c)); },
    classList: {
      contains: (c) => classes.has(c),
      add: (c) => classes.add(c),
      remove: (c) => classes.delete(c),
      toggle(c, force) { const next = force ?? !classes.has(c); if (next) classes.add(c); else classes.delete(c); return next; },
    },
    setAttribute(k, v) { attributes[k] = String(v); },
    getAttribute(k) { return Object.prototype.hasOwnProperty.call(attributes, k) ? attributes[k] : null; },
    appendChild(child) { if (child) { child.parentNode = el; children.push(child); } return child; },
    remove() { if (el.parentNode) { const idx = el.parentNode.children.indexOf(el); if (idx >= 0) el.parentNode.children.splice(idx, 1); } },
    addEventListener(n, fn) { if (!listeners[n]) listeners[n] = []; listeners[n].push(fn); },
    async dispatch(n, ev = {}) {
      const event = { target: el, preventDefault() {}, stopPropagation() {}, ...ev };
      for (const fn of listeners[n] || []) await fn(event);
    },
    focus() {},
    select() {},
    showModal() { el.open = true; },
    close() { el.open = false; for (const fn of listeners.close || []) fn({}); },
    querySelectorAll(sel) {
      const out = [];
      const walk = (list) => {
        for (const node of list) {
          if (!node || !node.tagName) continue;
          if (sel.startsWith('.') && node.classList.contains(sel.slice(1))) out.push(node);
          else if (node.tagName === sel.toUpperCase()) out.push(node);
          if (node.children) walk(node.children);
        }
      };
      walk(children);
      return out;
    },
    querySelector(sel) { return el.querySelectorAll(sel)[0] || null; },
  };
  return el;
}

(async () => {
  const local = createStorageMock();
  const body = createMockElement('body');
  const context = vm.createContext({
    localStorage: local,
    window: {
      location: { origin: 'https://cinevra.test', pathname: '/watchlist.html' },
      dispatchEvent() {},
    },
    document: {
      body,
      createElement: (tag) => createMockElement(tag),
      createTextNode: (t) => ({ nodeType: 3, textContent: String(t) }),
    },
    CustomEvent: function CustomEvent(type, init) { return { type, detail: init?.detail }; },
    URL,
    URLSearchParams,
    getImageUrl: (path, size) => (path ? `https://img.test/${size}${path}` : null),
    console,
    Set,
    Map,
    Array,
    Object,
    String,
    Number,
    Boolean,
    JSON,
  });

  vm.runInContext(fs.readFileSync('js/storage.js', 'utf8'), context);
  vm.runInContext(fs.readFileSync('js/dialog.js', 'utf8'), context);
  vm.runInContext(fs.readFileSync('js/library.js', 'utf8'), context);
  vm.runInContext(fs.readFileSync('js/cloud-store.js', 'utf8'), context);

  // 1. createCustomList & updateCustomList handle description & coverPath validation
  const created = await context.createCustomList(
    'Sci-Fi Night',
    [{ id: 157336, type: 'movie', title: 'Interstellar', posterPath: '/interstellar.jpg' }],
    { description: '  Mind-bending space journeys  ', coverPath: '/interstellar.jpg' }
  );
  assert.equal(created.list.description, 'Mind-bending space journeys');
  assert.equal(created.list.coverPath, '/interstellar.jpg');

  // Invalid cover URL is stripped safely
  const updated = await context.updateCustomList(created.list.id, {
    name: 'Space Epics',
    description: 'Updated description',
    coverPath: 'https://evil.invalid/xss.jpg',
  });
  assert.equal(updated.list.name, 'Space Epics');
  assert.equal(updated.list.description, 'Updated description');
  assert.equal(updated.list.coverPath, undefined);

  // Valid coverPath saves cleanly
  const withCover = await context.updateCustomList(created.list.id, { coverPath: '/dune_2024.webp' });
  assert.equal(withCover.list.coverPath, '/dune_2024.webp');

  // 2. encodeListToURL & decodeURLToListData round-trip description + coverPath
  const encoded = context.encodeListToURL({
    name: 'Space Epics',
    description: 'Updated description',
    coverPath: '/dune_2024.webp',
    ranked: true,
    items: [{ id: 157336, type: 'movie' }, { id: 693134, type: 'movie' }],
  });
  const decoded = context.decodeURLToListData(encoded);
  assert.equal(decoded.name, 'Space Epics');
  assert.equal(decoded.description, 'Updated description');
  assert.equal(decoded.coverPath, '/dune_2024.webp');
  assert.equal(decoded.ranked, true);

  // Invalid cover parameter in URL is ignored
  const badCoverDecoded = context.decodeURLToListData('shared.html#v=1&n=Test&c=javascript:alert(1)&i=10:m');
  assert.equal(badCoverDecoded.coverPath, undefined);

  // 3. importSharedList preserves description & coverPath
  const imported = await context.importSharedList({
    name: 'Imported List',
    description: 'Shared note',
    coverPath: '/shared_cover.jpg',
    items: [{ id: 10, type: 'movie', title: 'Arrival', posterPath: '/shared_cover.jpg' }],
  });
  assert.equal(imported.list.description, 'Shared note');
  assert.equal(imported.list.coverPath, '/shared_cover.jpg');

  // 4. cloud-store changes() & hydrate() sync description and cover_path
  const { changes, createStore } = context.window.CinevraStoreFactory;
  const before = { cinevra_watchlist: [], cinevra_lists: [{ id: 'l1', name: 'My List', items: [] }], cinevra_personal: {} };
  const after = { cinevra_watchlist: [], cinevra_lists: [{ id: 'l1', name: 'My List', description: 'Top picks', coverPath: '/poster.jpg', items: [] }], cinevra_personal: {} };
  const diff = changes(before, after);
  assert.equal(diff.length, 1);
  assert.equal(diff[0].row.description, 'Top picks');
  assert.equal(diff[0].row.cover_path, '/poster.jpg');

  const cloudRows = {
    watchlist_items: [],
    custom_lists: [{ id: 'l2', name: 'Synced', ranked: false, description: 'From cloud', cover_path: '/cloud.jpg' }],
    custom_list_items: [],
    personal_reviews: [],
    watched_episodes: [],
  };
  const mockClient = {
    from(table) {
      return {
        select() { return this; },
        eq() { return this; },
        order() { return this; },
        async range() { return { data: cloudRows[table], error: null }; },
      };
    },
    async rpc() { return { error: null }; },
  };
  const cloudStore = createStore({ storage: createStorageMock(), client: mockClient });
  await cloudStore.setUser({ id: 'u1' });
  const hydrated = JSON.parse(cloudStore.read('cinevra_lists'));
  assert.equal(hydrated[0].description, 'From cloud');
  assert.equal(hydrated[0].coverPath, '/cloud.jpg');

  // 5. openNameDialog with showMeta renders description textarea, cover picker, and X close button
  let submitted = null;
  context.openNameDialog({
    title: 'Edit list',
    initial: 'Space Epics',
    initialDescription: 'Old note',
    initialCoverPath: '/a.jpg',
    coverCandidates: [
      { id: 1, type: 'movie', title: 'Movie A', posterPath: '/a.jpg' },
      { id: 2, type: 'movie', title: 'Movie B', posterPath: '/b.jpg' },
    ],
    showMeta: true,
    onSubmit: async (name, meta) => {
      submitted = { name, ...meta };
      return null;
    },
  });

  const dialog = body.querySelector('.dialog--list-edit');
  assert.ok(dialog && dialog.open);
  assert.ok(dialog.querySelector('.dialog__close'), 'Edit list dialog must have X close button');
  const textarea = dialog.querySelector('textarea');
  assert.equal(textarea.value, 'Old note');
  textarea.value = 'New note';

  const coverBtns = dialog.querySelectorAll('.cover-picker__option');
  assert.equal(coverBtns.length, 3); // None + Movie A + Movie B
  assert.equal(coverBtns[1].classList.contains('is-selected'), true);
  await coverBtns[2].dispatch('click');
  assert.equal(coverBtns[2].classList.contains('is-selected'), true);

  await dialog.querySelector('form').dispatch('submit');
  assert.deepEqual(submitted, { name: 'Space Epics', description: 'New note', coverPath: '/b.jpg' });
  assert.equal(dialog.open, false);

  console.log('Custom list description, cover banner, share URL, cloud sync, and dialog tests passed');
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

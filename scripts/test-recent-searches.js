const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function createStorageMock(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    _map: map,
    getItem(key) {
      return map.has(key) ? map.get(key) : null;
    },
    setItem(key, val) {
      map.set(String(key), String(val));
    },
    removeItem(key) {
      map.delete(String(key));
    },
  };
}

function createMockElement(tagName) {
  const classes = new Set();
  const attributes = {};
  const listeners = {};
  const children = [];
  let innerHtmlValue = '';

  const el = {
    tagName: tagName.toUpperCase(),
    children,
    parentNode: null,
    type: '',
    value: '',
    href: '',
    textContent: '',
    get innerHTML() {
      if (children.length > 0) return children.map((c) => c.textContent || c.tagName).join('');
      return innerHtmlValue;
    },
    set innerHTML(val) {
      innerHtmlValue = String(val || '');
      children.length = 0;
    },
    get className() {
      return [...classes].join(' ');
    },
    set className(val) {
      classes.clear();
      String(val || '').split(/\s+/).filter(Boolean).forEach((c) => classes.add(c));
    },
    classList: {
      contains: (name) => classes.has(name),
      add: (name) => classes.add(name),
      remove: (name) => classes.delete(name),
      toggle(name, force) {
        const next = force ?? !classes.has(name);
        if (next) classes.add(name);
        else classes.delete(name);
        return next;
      },
    },
    setAttribute(name, value) {
      attributes[name] = String(value);
    },
    getAttribute(name) {
      return Object.prototype.hasOwnProperty.call(attributes, name) ? attributes[name] : null;
    },
    appendChild(child) {
      if (child && typeof child === 'object') {
        child.parentNode = el;
        children.push(child);
      }
      return child;
    },
    contains(target) {
      if (target === el) return true;
      return children.some((child) => child.contains && child.contains(target));
    },
    addEventListener(name, fn) {
      if (!listeners[name]) listeners[name] = [];
      listeners[name].push(fn);
    },
    dispatch(name, event = {}) {
      const payload = {
        target: el,
        defaultPrevented: false,
        propagationStopped: false,
        preventDefault() {
          this.defaultPrevented = true;
        },
        stopPropagation() {
          this.propagationStopped = true;
        },
        ...event,
      };
      for (const fn of listeners[name] || []) fn(payload);
      return payload;
    },
    querySelector(selector) {
      return el.querySelectorAll(selector)[0] || null;
    },
    querySelectorAll(selector) {
      const matches = [];
      const match = (node) => {
        if (!node || !node.tagName) return false;
        if (selector.startsWith('.')) return node.classList.contains(selector.slice(1));
        return node.tagName === selector.toUpperCase();
      };
      const walk = (nodes) => {
        for (const node of nodes) {
          if (match(node)) matches.push(node);
          if (node && node.children) walk(node.children);
        }
      };
      walk(children);
      return matches;
    },
    blur() {},
  };
  return el;
}

function toArray(value) {
  assert.ok(value && typeof value.length === 'number', 'Expected array-like return value');
  return Array.from(value);
}

// 1. Test helper storage di js/storage.js
function testRecentSearchesStorage() {
  const local = createStorageMock();
  const context = vm.createContext({
    window: { dispatchEvent() {} },
    localStorage: local,
    console,
  });
  vm.runInContext(fs.readFileSync('js/storage.js', 'utf8'), context);

  assert.equal(vm.runInContext('RECENT_SEARCHES_KEY', context), 'cinevra_recent_searches');
  assert.equal(vm.runInContext('RECENT_SEARCHES_MAX', context), 8);
  assert.deepEqual(toArray(context.getRecentSearches()), []);

  // Abaikan input < 2 karakter, > 80 karakter, atau bukan string
  assert.deepEqual(toArray(context.addRecentSearch('')), []);
  assert.deepEqual(toArray(context.addRecentSearch('   ')), []);
  assert.deepEqual(toArray(context.addRecentSearch('a')), []);
  assert.deepEqual(toArray(context.addRecentSearch(' x ')), []);
  assert.deepEqual(toArray(context.addRecentSearch('a'.repeat(81))), []);
  assert.deepEqual(toArray(context.addRecentSearch(null)), []);
  assert.deepEqual(toArray(context.addRecentSearch(undefined)), []);
  assert.deepEqual(toArray(context.addRecentSearch(12345)), []);
  assert.equal(local.getItem('cinevra_recent_searches'), null);

  // Panjang tepat 80 karakter diterima, spasi di pinggir dipangkas
  const exact80 = 'b'.repeat(80);
  assert.deepEqual(toArray(context.addRecentSearch(`  ${exact80}  `)), [exact80]);
  context.clearRecentSearches();
  assert.deepEqual(toArray(context.getRecentSearches()), []);

  // Tambah & trim
  assert.deepEqual(toArray(context.addRecentSearch('  Dune  ')), ['Dune']);
  assert.deepEqual(toArray(context.addRecentSearch('Interstellar')), ['Interstellar', 'Dune']);

  // Deduplikasi case-insensitive & pindah ke depan
  assert.deepEqual(toArray(context.addRecentSearch('dune')), ['dune', 'Interstellar']);
  assert.deepEqual(toArray(context.getRecentSearches()), ['dune', 'Interstellar']);

  // Batas maksimal 8 item (item ke-9 menggeser yang paling lama)
  const queries = ['One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'];
  context.clearRecentSearches();
  queries.forEach((q) => context.addRecentSearch(q));
  const capped = toArray(context.getRecentSearches());
  assert.equal(capped.length, 8);
  assert.deepEqual(capped, ['Nine', 'Eight', 'Seven', 'Six', 'Five', 'Four', 'Three', 'Two']);

  // removeRecentSearch (case-insensitive)
  const afterRemove = toArray(context.removeRecentSearch('six'));
  assert.deepEqual(afterRemove, ['Nine', 'Eight', 'Seven', 'Five', 'Four', 'Three', 'Two']);
  assert.deepEqual(toArray(context.getRecentSearches()), afterRemove);

  // removeRecentSearch dengan query tak ada / kosong / non-string tetap aman
  assert.deepEqual(toArray(context.removeRecentSearch('NotPresent')), afterRemove);
  assert.deepEqual(toArray(context.removeRecentSearch('')), afterRemove);
  assert.deepEqual(toArray(context.removeRecentSearch(null)), afterRemove);

  // clearRecentSearches menghapus key di localStorage
  context.clearRecentSearches();
  assert.equal(local.getItem('cinevra_recent_searches'), null);
  assert.deepEqual(toArray(context.getRecentSearches()), []);

  // Corrupt JSON & non-array JSON fallback ke []
  local.setItem('cinevra_recent_searches', '{not valid json');
  assert.deepEqual(toArray(context.getRecentSearches()), []);

  local.setItem('cinevra_recent_searches', '{"query":"Dune"}');
  assert.deepEqual(toArray(context.getRecentSearches()), []);

  local.setItem('cinevra_recent_searches', JSON.stringify(['  Arrival  ', '', '   ', 42, 'Blade Runner']));
  assert.deepEqual(toArray(context.getRecentSearches()), ['Arrival', 'Blade Runner']);

  // Error localStorage (private mode / quota exceeded) tetap aman tanpa throw
  const brokenContext = vm.createContext({
    window: { dispatchEvent() {} },
    localStorage: {
      getItem() {
        throw new Error('SecurityError');
      },
      setItem() {
        throw new Error('QuotaExceededError');
      },
      removeItem() {
        throw new Error('SecurityError');
      },
    },
    console,
  });
  vm.runInContext(fs.readFileSync('js/storage.js', 'utf8'), brokenContext);
  assert.deepEqual(toArray(brokenContext.getRecentSearches()), []);
  assert.deepEqual(toArray(brokenContext.addRecentSearch('Dune')), []);
  assert.deepEqual(toArray(brokenContext.removeRecentSearch('Dune')), []);
  assert.doesNotThrow(() => brokenContext.clearRecentSearches());
}

// 2. Test UI recent searches di dropdown navbar (js/main.js)
function testNavbarRecentSearchesUI() {
  const local = createStorageMock();
  const form = createMockElement('form');
  form.className = 'navbar__search';
  const input = createMockElement('input');
  const resultsBox = createMockElement('div');
  resultsBox.className = 'navbar__search-results';
  form.appendChild(input);
  form.appendChild(resultsBox);

  const locationObj = { href: '' };
  const doc = {
    activeElement: null,
    addEventListener() {},
    createElement: (tag) => createMockElement(tag),
    querySelector: (selector) => (selector === '.navbar__search' ? form : null),
    querySelectorAll: () => [],
  };

  const context = vm.createContext({
    document: doc,
    window: { location: locationObj, dispatchEvent() {} },
    localStorage: local,
    setTimeout,
    clearTimeout,
    getImageUrl: () => '',
    console,
  });

  vm.runInContext(fs.readFileSync('js/storage.js', 'utf8'), context);
  vm.runInContext(fs.readFileSync('js/main.js', 'utf8'), context);

  context.initNavbarSearch();

  // Fokus saat history kosong -> dropdown tidak terbuka
  input.value = '';
  input.dispatch('focus');
  assert.equal(resultsBox.classList.contains('is-open'), false);

  // Submit form -> simpan ke recent searches
  input.value = '  Oppenheimer  ';
  form.dispatch('submit');
  assert.deepEqual(toArray(context.getRecentSearches()), ['Oppenheimer']);
  assert.equal(locationObj.href, 'search.html?q=Oppenheimer');

  // Tambah satu query dengan karakter HTML (uji XSS-safe)
  const xssQuery = '<img src=x onerror=alert(1)>';
  context.addRecentSearch(xssQuery);

  // Fokus input kosong -> tampilkan Recent searches dengan header, tombol Clear, tombol X close, dan chip
  input.value = '';
  input.dispatch('focus');
  assert.equal(resultsBox.classList.contains('is-open'), true);

  const titleEl = resultsBox.querySelector('.search-history__title');
  assert.equal(titleEl.textContent, 'Recent searches');

  const closeBtn = resultsBox.querySelector('.search-history__close');
  assert.ok(closeBtn, 'Must render X close button in recent searches dropdown');
  assert.equal(closeBtn.getAttribute('aria-label'), 'Close recent searches');

  // Klik tombol X close menutup dropdown
  const closeEvent = closeBtn.dispatch('click');
  assert.equal(closeEvent.propagationStopped, true);
  assert.equal(resultsBox.classList.contains('is-open'), false);

  // Buka lagi dan cek chip + tombol hapus per-chip
  input.dispatch('focus');
  assert.equal(resultsBox.classList.contains('is-open'), true);
  const chipLinks = resultsBox.querySelectorAll('.search-history__chip-link');
  assert.equal(chipLinks.length, 2);
  assert.equal(chipLinks[0].textContent, xssQuery);
  assert.equal(chipLinks[0].href, `search.html?q=${encodeURIComponent(xssQuery)}`);
  assert.equal(chipLinks[1].textContent, 'Oppenheimer');

  const removeBtns = resultsBox.querySelectorAll('.search-history__chip-remove');
  assert.equal(removeBtns.length, 2);
  assert.equal(removeBtns[0].getAttribute('aria-label'), `Remove ${xssQuery}`);
  assert.equal(removeBtns[1].getAttribute('aria-label'), 'Remove Oppenheimer');

  // Klik tombol X di chip pertama -> hapus item & re-render sisanya
  const removeEvent = removeBtns[0].dispatch('click');
  assert.equal(removeEvent.propagationStopped, true);
  assert.deepEqual(toArray(context.getRecentSearches()), ['Oppenheimer']);
  assert.equal(resultsBox.classList.contains('is-open'), true);
  assert.equal(resultsBox.querySelectorAll('.search-history__chip-link').length, 1);

  // Klik tombol X di chip terakhir -> tutup dropdown
  resultsBox.querySelector('.search-history__chip-remove').dispatch('click');
  assert.deepEqual(toArray(context.getRecentSearches()), []);
  assert.equal(resultsBox.classList.contains('is-open'), false);

  // Uji tombol Clear & tombol "See all results"
  context.renderSearchDropdown(resultsBox, [{ id: 1, media_type: 'movie', title: 'Dune', release_date: '2021-10-22' }], 'Dune');
  const seeAll = resultsBox.querySelector('.navbar__search-seeall');
  assert.ok(seeAll);
  seeAll.dispatch('click');
  assert.deepEqual(toArray(context.getRecentSearches()), ['Dune']);

  input.value = '';
  input.dispatch('focus');
  assert.equal(resultsBox.classList.contains('is-open'), true);
  const clearBtn = resultsBox.querySelector('.search-history__clear');
  assert.equal(clearBtn.textContent, 'Clear');
  const clearEvent = clearBtn.dispatch('click');
  assert.equal(clearEvent.propagationStopped, true);
  assert.deepEqual(toArray(context.getRecentSearches()), []);
  assert.equal(resultsBox.classList.contains('is-open'), false);
}

testRecentSearchesStorage();
testNavbarRecentSearchesUI();
console.log('Recent searches storage and navbar dropdown tests passed');

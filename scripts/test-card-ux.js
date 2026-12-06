const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function createMockElement(tagName) {
  const classes = new Set();
  const attributes = {};
  const listeners = {};
  const children = [];
  const el = {
    tagName: tagName.toUpperCase(),
    children,
    parentNode: null,
    value: '',
    disabled: false,
    focused: false,
    selected: false,
    textContent: '',
    _innerHTML: '',
    get innerHTML() { return this._innerHTML; },
    set innerHTML(val) { this._innerHTML = String(val); },
    get className() { return [...classes].join(' '); },
    set className(val) {
      classes.clear();
      String(val || '').split(/\s+/).filter(Boolean).forEach(c => classes.add(c));
    },
    classList: {
      contains: name => classes.has(name),
      add: name => classes.add(name),
      remove: name => classes.delete(name),
      toggle(name, force) {
        const next = force ?? !classes.has(name);
        if (next) classes.add(name);
        else classes.delete(name);
        return next;
      },
    },
    setAttribute(name, value) { attributes[name] = String(value); },
    getAttribute(name) { return Object.prototype.hasOwnProperty.call(attributes, name) ? attributes[name] : null; },
    appendChild(child) {
      if (child && typeof child === 'object') {
        child.parentNode = el;
        children.push(child);
      }
      return child;
    },
    insertBefore(child, ref) {
      if (child && typeof child === 'object') {
        child.parentNode = el;
        const idx = children.indexOf(ref);
        if (idx >= 0) children.splice(idx, 0, child);
        else children.push(child);
      }
      return child;
    },
    removeChild(child) {
      const idx = children.indexOf(child);
      if (idx >= 0) {
        children.splice(idx, 1);
        child.parentNode = null;
      }
      return child;
    },
    contains(target) {
      if (target === el) return true;
      return children.some(c => c && typeof c.contains === 'function' && c.contains(target));
    },
    addEventListener(name, fn) {
      if (!listeners[name]) listeners[name] = [];
      listeners[name].push(fn);
    },
    async dispatch(name, event = {}) {
      const ev = {
        target: el,
        stopped: false,
        defaultPrevented: false,
        stopPropagation() { this.stopped = true; },
        preventDefault() { this.defaultPrevented = true; },
        ...event,
      };
      for (const fn of listeners[name] || []) {
        await fn(ev);
      }
      return ev;
    },
    focus() { el.focused = true; },
    select() { el.selected = true; },
    querySelector(selector) {
      return el.querySelectorAll(selector)[0] || null;
    },
    querySelectorAll(selector) {
      const matches = [];
      const match = node => {
        if (!node || !node.tagName) return false;
        if (selector.startsWith('.')) return node.classList.contains(selector.slice(1));
        return node.tagName === selector.toUpperCase();
      };
      const walk = list => {
        for (const child of list) {
          if (match(child)) matches.push(child);
          if (child && child.children) walk(child.children);
        }
      };
      walk(children);
      return matches;
    },
  };
  return el;
}

function createHarness({ cloudPhase = 'ready', mobileDisplay = 'none' } = {}) {
  const storage = new Map();
  const docListeners = {};
  const toasts = [];
  const personalRecords = new Map();
  let openDialog = null;
  let listPickerCalls = [];

  const navbar = createMockElement('header');
  navbar.className = 'navbar navbar--hidden';
  const navLinks = createMockElement('nav');
  navLinks.className = 'navbar__links is-open';
  const navToggle = createMockElement('button');
  navToggle.className = 'navbar__toggle is-open';
  const navBackdrop = createMockElement('div');
  navBackdrop.className = 'navbar__backdrop';

  const searchForm = createMockElement('form');
  searchForm.className = 'navbar__search';
  const searchInput = createMockElement('input');
  const searchCloseBtn = createMockElement('button');
  searchCloseBtn.className = 'navbar__search-close';
  searchForm.appendChild(searchInput);
  searchForm.appendChild(searchCloseBtn);

  const mobileSearchBtn = createMockElement('button');
  mobileSearchBtn.className = 'navbar__mobile-search-btn';

  const document = {
    activeElement: null,
    createElement: tag => createMockElement(tag),
    createTextNode: text => ({ nodeType: 3, textContent: String(text) }),
    addEventListener(name, fn) {
      if (!docListeners[name]) docListeners[name] = [];
      docListeners[name].push(fn);
    },
    async dispatch(name, event = {}) {
      const ev = {
        defaultPrevented: false,
        preventDefault() { this.defaultPrevented = true; },
        stopPropagation() {},
        ...event,
      };
      for (const fn of docListeners[name] || []) {
        await fn(ev);
      }
      return ev;
    },
    getElementById(id) {
      return { navToggle, navBackdrop, mobileSearchBtn }[id] || null;
    },
    querySelector(selector) {
      if (selector === '.navbar__search') return searchForm;
      if (selector === '.navbar__mobile-search-btn') return mobileSearchBtn;
      if (selector === '.navbar__links') return navLinks;
      if (selector === '.navbar') return navbar;
      if (selector === 'dialog[open]') return openDialog;
      return null;
    },
  };

  const context = vm.createContext({
    document,
    window: { innerWidth: 1280, dispatchEvent() {} },
    CustomEvent: function CustomEvent(type, init) { return { type, detail: init?.detail }; },
    console,
    Date,
    Set,
    Map,
    Array,
    Object,
    String,
    Number,
    Boolean,
    JSON,
    getComputedStyle: el => ({ display: el === mobileSearchBtn ? mobileDisplay : 'block' }),
    localStorage: {
      getItem: key => (storage.has(key) ? storage.get(key) : null),
      setItem: (key, val) => storage.set(key, String(val)),
    },
    CinevraCloud: {
      state: () => ({ phase: cloudPhase, user: null }),
      read: key => (storage.has(key) ? storage.get(key) : null),
      write: async (key, val) => { storage.set(key, String(val)); },
    },
    getImageUrl: () => null,
    getPersonalRecord: (type, id) => personalRecords.get(`${type}:${id}`) || { rating: '', watchedOn: '', note: '', episodes: [], item: null },
    savePersonalRecord: async (type, id, patch) => {
      const prev = personalRecords.get(`${type}:${id}`) || { rating: '', watchedOn: '', note: '', episodes: [], item: null };
      personalRecords.set(`${type}:${id}`, { ...prev, ...patch });
    },
  });

  for (const file of ['js/dialog.js', 'js/storage.js', 'js/main.js']) {
    vm.runInContext(fs.readFileSync(file, 'utf8'), context);
  }

  // Override showToast & openListPicker inside VM for deterministic assertions
  context.showToast = msg => toasts.push(msg);
  context.openListPicker = (item, onClose) => { listPickerCalls.push({ item, onClose }); };

  return {
    context,
    document,
    navbar,
    navLinks,
    navBackdrop,
    searchForm,
    searchInput,
    mobileSearchBtn,
    toasts,
    personalRecords,
    listPickerCalls,
    setOpenDialog: d => { openDialog = d; },
  };
}

(async () => {
  // 1. Card menu respects CinevraCloud loading state
  {
    const h = createHarness({ cloudPhase: 'loading' });
    const card = h.context.createMovieCard({ id: 1, type: 'movie', title: 'Dune', year: '2021', rating: 8.2 });
    const moreBtn = card.querySelector('.movie-card__more-btn');
    const watchBtn = card.querySelector('.movie-card__watch-btn');
    assert.ok(moreBtn, 'more button should exist');
    assert.equal(moreBtn.disabled, true);
    assert.equal(watchBtn.disabled, true);
    assert.equal(moreBtn.getAttribute('aria-haspopup'), 'menu');
    assert.equal(moreBtn.getAttribute('aria-expanded'), 'false');
    assert.equal(moreBtn.getAttribute('aria-label'), 'More actions for Dune');
  }

  // 2. Card quick actions: open, single-open rule, X close, Escape, outside click, Save to list, Mark as watched/unwatched
  {
    const h = createHarness({ cloudPhase: 'ready' });
    const card1 = h.context.createMovieCard({ id: 101, type: 'movie', title: 'Dune', year: '2021', rating: 8.2, metaText: '2021' });
    const card2 = h.context.createMovieCard({ id: 202, type: 'tv', title: 'Andor', year: '2022', rating: 8.5 });

    const more1 = card1.querySelector('.movie-card__more-btn');
    const watch1 = card1.querySelector('.movie-card__watch-btn');
    const more2 = card2.querySelector('.movie-card__more-btn');

    // Open card1 menu & verify stopPropagation
    const clickEv = await more1.dispatch('click');
    assert.equal(clickEv.stopped, true);
    assert.equal(more1.getAttribute('aria-expanded'), 'true');
    assert.equal(card1.classList.contains('is-menu-open'), true);
    const menu1 = card1.querySelector('.movie-card__menu');
    assert.ok(menu1, 'menu should be attached to card1');
    const closeBtn1 = menu1.querySelector('.movie-card__menu-close');
    assert.ok(closeBtn1, 'X close button must exist');
    assert.equal(closeBtn1.getAttribute('aria-label'), 'Close menu');

    // Opening card2 closes card1 (only one open at a time)
    await more2.dispatch('click');
    assert.equal(card1.querySelector('.movie-card__menu'), null);
    assert.equal(more1.getAttribute('aria-expanded'), 'false');
    assert.ok(card2.querySelector('.movie-card__menu'));
    assert.equal(more2.getAttribute('aria-expanded'), 'true');

    // Close via X button restores focus to trigger
    more2.focused = false;
    await card2.querySelector('.movie-card__menu-close').dispatch('click');
    assert.equal(card2.querySelector('.movie-card__menu'), null);
    assert.equal(more2.getAttribute('aria-expanded'), 'false');
    assert.equal(more2.focused, true);

    // Open again and close via Escape restores focus
    await more1.dispatch('click');
    more1.focused = false;
    const escEv = await h.document.dispatch('keydown', { key: 'Escape' });
    assert.equal(escEv.defaultPrevented, true);
    assert.equal(card1.querySelector('.movie-card__menu'), null);
    assert.equal(more1.focused, true);

    // Open again and close via outside click
    await more1.dispatch('click');
    await h.document.dispatch('click', { target: createMockElement('div') });
    assert.equal(card1.querySelector('.movie-card__menu'), null);
    assert.equal(more1.getAttribute('aria-expanded'), 'false');

    // Save to list... opens list picker and syncs watchBtn on close
    await more1.dispatch('click');
    const [listBtn] = card1.querySelectorAll('.movie-card__menu-item');
    await listBtn.dispatch('click');
    assert.equal(card1.querySelector('.movie-card__menu'), null);
    assert.equal(h.listPickerCalls.length, 1);
    assert.equal(h.listPickerCalls[0].item.id, 101);
    assert.equal(h.listPickerCalls[0].item.metaText, undefined);
    // Simulate user adding to watchlist in list picker, then closing it
    await h.context.addToWatchlist(h.listPickerCalls[0].item);
    h.listPickerCalls[0].onClose();
    assert.equal(watch1.classList.contains('is-active'), true);
    assert.equal(watch1.getAttribute('aria-pressed'), 'true');

    // Mark as watched on card2 (not in watchlist yet -> adds to watchlist + sets watched + sets watchedOn)
    await more2.dispatch('click');
    const [, watchedBtn2] = card2.querySelectorAll('.movie-card__menu-item');
    assert.match(watchedBtn2.innerHTML, /Mark as watched/);
    await watchedBtn2.dispatch('click');
    assert.equal(h.context.isInWatchlist(202, 'tv'), true);
    assert.equal(h.context.isWatched(202, 'tv'), true);
    assert.equal(card2.querySelector('.movie-card__watch-btn').classList.contains('is-active'), true);
    assert.equal(h.toasts.at(-1), 'Marked as watched');
    const today = new Date().toISOString().slice(0, 10);
    assert.equal(h.personalRecords.get('tv:202').watchedOn, today);

    // Re-open menu on card2 -> shows "Mark as unwatched", clicking unmarks it
    await more2.dispatch('click');
    const [, unwatchedBtn2] = card2.querySelectorAll('.movie-card__menu-item');
    assert.match(unwatchedBtn2.innerHTML, /Mark as unwatched/);
    await unwatchedBtn2.dispatch('click');
    assert.equal(h.context.isWatched(202, 'tv'), false);
    assert.equal(h.toasts.at(-1), 'Marked as unwatched');

    // Existing watchedOn must NOT be overwritten when marking watched again
    h.personalRecords.set('tv:202', { rating: 9, watchedOn: '2024-01-15', note: 'Great', episodes: [], item: { title: 'Andor', posterPath: null, year: '2022' } });
    await more2.dispatch('click');
    const [, reWatchBtn2] = card2.querySelectorAll('.movie-card__menu-item');
    await reWatchBtn2.dispatch('click');
    assert.equal(h.personalRecords.get('tv:202').watchedOn, '2024-01-15');
  }

  // 3. Global Search Shortcut (desktop)
  {
    const h = createHarness({ mobileDisplay: 'none' });
    h.context.initSearchShortcut();

    assert.equal(h.searchInput.getAttribute('aria-keyshortcuts'), '/ Control+K');
    const kbd = h.searchForm.querySelector('.navbar__search-kbd');
    assert.ok(kbd, 'kbd hint should be injected');
    assert.equal(kbd.textContent, '/');
    assert.equal(kbd.getAttribute('aria-hidden'), 'true');

    // Pressing '/' focuses search input and prevents default
    let ev = await h.document.dispatch('keydown', { key: '/', target: createMockElement('body') });
    assert.equal(ev.defaultPrevented, true);
    assert.equal(h.searchInput.focused, true);

    // Pressing Ctrl+K and Cmd+K focuses search input
    h.searchInput.focused = false;
    ev = await h.document.dispatch('keydown', { key: 'k', ctrlKey: true, target: createMockElement('body') });
    assert.equal(ev.defaultPrevented, true);
    assert.equal(h.searchInput.focused, true);

    h.searchInput.focused = false;
    ev = await h.document.dispatch('keydown', { key: 'K', metaKey: true, target: createMockElement('body') });
    assert.equal(ev.defaultPrevented, true);
    assert.equal(h.searchInput.focused, true);

    // Modifier mismatch for '/' is ignored
    h.searchInput.focused = false;
    ev = await h.document.dispatch('keydown', { key: '/', ctrlKey: true, target: createMockElement('body') });
    assert.equal(ev.defaultPrevented, false);
    assert.equal(h.searchInput.focused, false);

    // Ignored when focused inside input, textarea, select, or contenteditable
    for (const tag of ['input', 'textarea', 'select']) {
      h.searchInput.focused = false;
      const el = createMockElement(tag);
      ev = await h.document.dispatch('keydown', { key: '/', target: el });
      assert.equal(ev.defaultPrevented, false, `should ignore ${tag}`);
      assert.equal(h.searchInput.focused, false);
    }
    const editable = createMockElement('div');
    editable.setAttribute('contenteditable', 'true');
    h.searchInput.focused = false;
    ev = await h.document.dispatch('keydown', { key: '/', target: editable });
    assert.equal(ev.defaultPrevented, false, 'should ignore contenteditable');
    assert.equal(h.searchInput.focused, false);

    // Ignored when dialog[open] exists
    h.setOpenDialog(createMockElement('dialog'));
    h.searchInput.focused = false;
    ev = await h.document.dispatch('keydown', { key: '/', target: createMockElement('body') });
    assert.equal(ev.defaultPrevented, false, 'should ignore when dialog[open]');
    assert.equal(h.searchInput.focused, false);
    h.setOpenDialog(null);

    // Typing toggles has-value class
    h.searchInput.value = 'Matrix';
    await h.searchInput.dispatch('input');
    assert.equal(h.searchForm.classList.contains('has-value'), true);
    h.searchInput.value = '';
    await h.searchInput.dispatch('input');
    assert.equal(h.searchForm.classList.contains('has-value'), false);
  }

  // 4. Global Search Shortcut (mobile)
  {
    const h = createHarness({ mobileDisplay: 'flex' });
    h.context.initSearchShortcut();

    const ev = await h.document.dispatch('keydown', { key: '/', target: createMockElement('body') });
    assert.equal(ev.defaultPrevented, true);
    assert.equal(h.searchForm.classList.contains('is-mobile-open'), true);
    assert.equal(h.navLinks.classList.contains('is-open'), false);
    assert.equal(h.navBackdrop.classList.contains('is-open'), true);
    assert.equal(h.navbar.classList.contains('navbar--hidden'), false);
    assert.equal(h.searchInput.focused, true);
  }

  console.log('Movie card quick actions and global search shortcut tests passed');
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});

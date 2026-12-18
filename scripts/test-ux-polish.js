const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function createStorageMock(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    _map: map,
    get length() { return map.size; },
    key(index) { return [...map.keys()][index] ?? null; },
    getItem(key) { return map.has(key) ? map.get(key) : null; },
    setItem(key, val) { map.set(String(key), String(val)); },
    removeItem(key) { map.delete(String(key)); },
  };
}

function createMockElement(tagName) {
  const classes = new Set();
  const attributes = {};
  const listeners = {};
  const children = [];
  const el = {
    tagName: tagName.toUpperCase(),
    id: '',
    type: '',
    title: '',
    href: '',
    src: '',
    alt: '',
    checked: false,
    disabled: false,
    hidden: false,
    open: false,
    focused: false,
    parentNode: null,
    children,
    childNodes: children,
    _textContent: '',
    _innerHTML: '',
    get textContent() { return this._textContent; },
    set textContent(val) { this._textContent = String(val ?? ''); },
    get innerHTML() { return this._innerHTML; },
    set innerHTML(val) {
      this._innerHTML = String(val ?? '');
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
      toggle(name, force) {
        const next = force ?? !classes.has(name);
        if (next) classes.add(name);
        else classes.delete(name);
        return next;
      },
    },
    setAttribute(name, value) {
      attributes[name] = String(value);
      if (name === 'id') el.id = String(value);
    },
    getAttribute(name) {
      return Object.prototype.hasOwnProperty.call(attributes, name) ? attributes[name] : null;
    },
    removeAttribute(name) {
      delete attributes[name];
    },
    appendChild(child) {
      if (child && typeof child === 'object') {
        child.parentNode = el;
        children.push(child);
      }
      return child;
    },
    append(...nodes) {
      for (const n of nodes) el.appendChild(n);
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
    remove() {
      if (el.parentNode) el.parentNode.removeChild(el);
    },
    contains(target) {
      if (target === el) return true;
      return children.some((c) => c && typeof c.contains === 'function' && c.contains(target));
    },
    closest(selector) {
      const parts = selector.split(',').map((s) => s.trim()).filter(Boolean);
      let cur = el;
      while (cur) {
        for (const part of parts) {
          if (part.startsWith('.') && cur.classList && cur.classList.contains(part.slice(1))) return cur;
          if (part.startsWith('#') && cur.id === part.slice(1)) return cur;
        }
        cur = cur.parentNode;
      }
      return null;
    },
    addEventListener(name, fn) {
      if (!listeners[name]) listeners[name] = [];
      listeners[name].push(fn);
    },
    async dispatch(name, event = {}) {
      const ev = {
        target: el,
        defaultPrevented: false,
        stopped: false,
        preventDefault() { this.defaultPrevented = true; },
        stopPropagation() { this.stopped = true; },
        ...event,
      };
      for (const fn of listeners[name] || []) {
        await fn(ev);
      }
      return ev;
    },
    focus() { el.focused = true; },
    showModal() {
      el.open = true;
      attributes.open = '';
    },
    close() {
      el.open = false;
      delete attributes.open;
      el.remove();
      for (const fn of listeners.close || []) fn({ target: el });
    },
    querySelector(selector) {
      return el.querySelectorAll(selector)[0] || null;
    },
    querySelectorAll(selector) {
      const parts = selector.trim().split(/\s+/);
      if (parts.length > 1) {
        let roots = [el];
        for (const part of parts) {
          const next = [];
          for (const r of roots) next.push(...r.querySelectorAll(part));
          roots = next;
        }
        return roots;
      }
      const matches = [];
      const match = (node) => {
        if (!node || !node.tagName) return false;
        if (selector === 'dialog[open]') return node.tagName === 'DIALOG' && node.open;
        if (selector.startsWith('.')) return node.classList.contains(selector.slice(1));
        if (selector.startsWith('#')) return node.id === selector.slice(1);
        if (selector.startsWith('[') && selector.endsWith(']')) {
          const attr = selector.slice(1, -1);
          return node.getAttribute(attr) !== null;
        }
        return node.tagName === selector.toUpperCase();
      };
      const walk = (list) => {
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

function createHarness() {
  const local = createStorageMock();
  const session = createStorageMock({ 'cinevra_cache:/movie/popular?language=en-US': '{}' });
  const docListeners = {};
  let reloadCount = 0;

  const htmlEl = createMockElement('html');
  const bodyEl = createMockElement('body');
  const metaTheme = createMockElement('meta');
  metaTheme.setAttribute('name', 'theme-color');
  metaTheme.setAttribute('content', '#0b0b0e');

  const navbar = createMockElement('header');
  navbar.className = 'navbar';
  const navLinks = createMockElement('nav');
  navLinks.className = 'navbar__links';
  const mobileActions = createMockElement('div');
  mobileActions.className = 'navbar__mobile-actions';
  const accountSlot = createMockElement('div');
  accountSlot.className = 'navbar__account';
  accountSlot.setAttribute('id', 'accountSlot');
  const accountPrefs = createMockElement('div');
  accountPrefs.className = 'navbar__account-prefs';
  accountPrefs.setAttribute('data-account-prefs', '');
  accountSlot.appendChild(accountPrefs);
  navbar.appendChild(navLinks);
  navbar.appendChild(mobileActions);
  navbar.appendChild(accountSlot);

  const footerLinks = createMockElement('nav');
  footerLinks.className = 'site-footer__links';

  bodyEl.appendChild(navbar);
  bodyEl.appendChild(footerLinks);

  const document = {
    documentElement: htmlEl,
    body: bodyEl,
    getElementById: (id) => bodyEl.querySelector(`#${id}`),
    createElement: (tag) => createMockElement(tag),
    createTextNode: (text) => ({ nodeType: 3, nodeValue: String(text), textContent: String(text) }),
    addEventListener(name, fn) {
      if (!docListeners[name]) docListeners[name] = [];
      docListeners[name].push(fn);
    },
    async dispatch(name, event = {}) {
      const ev = {
        defaultPrevented: false,
        stopped: false,
        preventDefault() { this.defaultPrevented = true; },
        stopPropagation() { this.stopped = true; },
        ...event,
      };
      for (const fn of docListeners[name] || []) {
        await fn(ev);
      }
      return ev;
    },
    querySelector(selector) {
      if (selector === 'meta[name="theme-color"]') return metaTheme;
      if (selector === '.navbar') return navbar;
      if (selector === '.site-footer__links') return footerLinks;
      return bodyEl.querySelector(selector);
    },
    querySelectorAll(selector) {
      return bodyEl.querySelectorAll(selector);
    },
  };

  const context = vm.createContext({
    document,
    window: {
      innerWidth: 1280,
      location: { reload() { reloadCount += 1; } },
      dispatchEvent() {},
    },
    CustomEvent: function CustomEvent(type, init) { return { type, detail: init?.detail }; },
    localStorage: local,
    sessionStorage: session,
    setTimeout: (fn) => { return 1; },
    clearTimeout() {},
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
    encodeURIComponent,
    getImageUrl: (path, size) => (path ? `https://img.test/${size}${path}` : null),
    fetchMovieDetails: async (id) => ({
      id,
      title: 'Dune: Part Two',
      tagline: 'Long live the fighters.',
      overview: 'Paul Atreides unites with Chani and the Fremen.',
      release_date: '2024-02-28',
      runtime: 166,
      vote_average: 8.4,
      backdrop_path: '/dune-bg.jpg',
      genres: [{ id: 1, name: 'Sci-Fi' }, { id: 2, name: 'Adventure' }],
    }),
    fetchMovieVideos: async () => ({
      results: [
        { site: 'YouTube', type: 'Teaser', official: false, key: 'teaser123' },
        { site: 'YouTube', type: 'Trailer', official: true, key: 'officialTrailer99' },
      ],
    }),
    fetchTVDetails: async (id) => ({
      id,
      name: 'Andor',
      overview: 'Rebel intelligence officer Cassian Andor.',
      first_air_date: '2022-09-21',
      number_of_seasons: 2,
      vote_average: 8.5,
      backdrop_path: '/andor-bg.jpg',
      genres: [{ id: 10, name: 'Drama' }],
    }),
    fetchTVVideos: async () => ({ results: [] }),
  });

  for (const file of ['js/dialog.js', 'js/storage.js', 'js/main.js']) {
    vm.runInContext(fs.readFileSync(file, 'utf8'), context);
  }

  return {
    context,
    document,
    htmlEl,
    bodyEl,
    metaTheme,
    navbar,
    footerLinks,
    local,
    session,
    getReloadCount: () => reloadCount,
  };
}

(async () => {
  // 1. Theme & Spoiler-Free storage + early apply
  {
    const h = createHarness();
    assert.equal(h.context.getPreferredTheme(), 'dark');
    assert.equal(h.htmlEl.getAttribute('data-theme'), 'dark');
    assert.equal(h.context.isSpoilerFreeEnabled(), false);
    assert.equal(h.htmlEl.getAttribute('data-spoiler-free'), null);

    // Invalid themes rejected
    assert.equal(h.context.setPreferredTheme('neon'), null);
    assert.equal(h.context.getPreferredTheme(), 'dark');

    // Switch to OLED & Light updates html attribute and theme-color meta
    assert.equal(h.context.setPreferredTheme('oled'), 'oled');
    assert.equal(h.htmlEl.getAttribute('data-theme'), 'oled');
    assert.equal(h.metaTheme.getAttribute('content'), '#000000');

    assert.equal(h.context.setPreferredTheme('light'), 'light');
    assert.equal(h.htmlEl.getAttribute('data-theme'), 'light');
    assert.equal(h.metaTheme.getAttribute('content'), '#f6f4ef');

    // Spoiler-Free toggle + click-to-reveal
    h.context.initSpoilerFreeReveal();
    assert.equal(h.context.setSpoilerFreeEnabled(true), true);
    assert.equal(h.htmlEl.getAttribute('data-spoiler-free'), 'true');

    const overview = createMockElement('p');
    overview.className = 'detail-info__overview';
    await h.document.dispatch('click', { target: overview });
    assert.equal(overview.getAttribute('data-spoiler-revealed'), 'true');

    const ratingBadge = createMockElement('span');
    ratingBadge.className = 'movie-card__rating';
    const ratingClick = await h.document.dispatch('click', { target: ratingBadge });
    assert.equal(ratingBadge.getAttribute('data-spoiler-revealed'), 'true');
    assert.equal(ratingClick.defaultPrevented, true);
    assert.equal(ratingClick.stopped, true);
  }

  // 2. Preferences tucked inside Account dropdown & mobile menu (no extra standalone navbar button)
  {
    const h = createHarness();
    h.context.initLanguageToggle();
    h.context.initNavbarPreferences();
    // Idempotent
    h.context.initNavbarPreferences();
    const accountPrefs = h.navbar.querySelector('.navbar__account-prefs');
    const mobilePrefs = h.navbar.querySelector('.navbar__prefs-mobile');
    assert.equal(h.navbar.querySelectorAll('.navbar__prefs-btn').length, 0, 'Must not inject standalone settings button into main navbar');
    assert.equal(accountPrefs.querySelectorAll('.prefs-block').length, 1);
    assert.equal(h.navbar.querySelectorAll('.navbar__prefs-mobile').length, 1);

    // Switch theme inside account dropdown syncs both desktop dropdown and mobile drawer
    const themeBtns = accountPrefs.querySelectorAll('.prefs-segmented__btn');
    const mobileThemeBtns = mobilePrefs.querySelectorAll('.prefs-segmented__btn');
    assert.equal(themeBtns.length, 5); // 3 theme + 2 grid density
    await themeBtns[1].dispatch('click'); // OLED
    assert.equal(h.context.getPreferredTheme(), 'oled');
    assert.equal(themeBtns[1].getAttribute('aria-pressed'), 'true');
    assert.equal(themeBtns[0].getAttribute('aria-pressed'), 'false');
    assert.equal(mobileThemeBtns[1].getAttribute('aria-pressed'), 'true');

    // Switch Grid Density (Comfortable -> Compact) updates attribute and syncs mobile controls
    assert.equal(h.context.getPreferredGridDensity(), 'comfortable');
    assert.equal(h.htmlEl.getAttribute('data-grid-density'), 'comfortable');
    assert.equal(h.context.setPreferredGridDensity('huge'), null);
    const densityBtns = accountPrefs.querySelectorAll('[data-density-choice]');
    const mobileDensityBtns = mobilePrefs.querySelectorAll('[data-density-choice]');
    assert.equal(densityBtns.length, 2);
    await densityBtns[1].dispatch('click');
    assert.equal(h.context.getPreferredGridDensity(), 'compact');
    assert.equal(h.htmlEl.getAttribute('data-grid-density'), 'compact');
    assert.equal(densityBtns[1].getAttribute('aria-pressed'), 'true');
    assert.equal(mobileDensityBtns[1].getAttribute('aria-pressed'), 'true');

    // Keyboard shortcuts modal opens via '?' key & button inside preferences, and has X close button
    h.context.initShortcutsModal();
    const qEv = await h.document.dispatch('keydown', { key: '?', target: createMockElement('body') });
    assert.equal(qEv.defaultPrevented, true);
    const shortcutsDialog = h.bodyEl.querySelector('.dialog--shortcuts');
    assert.ok(shortcutsDialog && shortcutsDialog.open);
    assert.ok(shortcutsDialog.querySelector('.dialog__close'), 'Shortcuts dialog must have X close button');
    assert.ok(shortcutsDialog.querySelectorAll('.shortcuts-row').length >= 4);
    // Ignored when a dialog is already open
    const qWhileOpen = await h.document.dispatch('keydown', { key: '?', target: createMockElement('body') });
    assert.equal(qWhileOpen.defaultPrevented, false);
    await shortcutsDialog.querySelector('.dialog__close').dispatch('click');
    assert.equal(shortcutsDialog.open, false);

    // Ignored when typing inside an input
    const inputEl = createMockElement('input');
    const qInInput = await h.document.dispatch('keydown', { key: '?', target: inputEl });
    assert.equal(qInInput.defaultPrevented, false);
    assert.equal(h.bodyEl.querySelector('.dialog--shortcuts'), null);

    // Clicking Keyboard shortcuts button in account dropdown opens dialog too
    const shortcutsTriggerBtn = accountPrefs.querySelector('.navbar__prefs-shortcut-btn');
    assert.ok(shortcutsTriggerBtn);
    await shortcutsTriggerBtn.dispatch('click');
    assert.ok(h.bodyEl.querySelector('.dialog--shortcuts').open);
    await h.bodyEl.querySelector('.dialog--shortcuts .dialog__close').dispatch('click');

    // Toggle spoiler-free inside account dropdown clears revealed markers & syncs mobile switch
    const revealedEl = createMockElement('p');
    revealedEl.className = 'hero__overview';
    revealedEl.setAttribute('data-spoiler-revealed', 'true');
    h.bodyEl.appendChild(revealedEl);

    const spoilerCheckbox = accountPrefs.querySelector('.prefs-spoiler-input');
    const mobileSpoilerCheckbox = mobilePrefs.querySelector('.prefs-spoiler-input');
    spoilerCheckbox.checked = true;
    await spoilerCheckbox.dispatch('change');
    assert.equal(h.context.isSpoilerFreeEnabled(), true);
    assert.equal(mobileSpoilerCheckbox.checked, true);
    assert.equal(revealedEl.getAttribute('data-spoiler-revealed'), null);

    // Switch EN -> ID from account dropdown syncs footer toggle & reloads
    const accountLangBtns = accountPrefs.querySelectorAll('.lang-toggle__btn');
    const footerLangBtns = h.footerLinks.querySelectorAll('.lang-toggle__btn');
    await accountLangBtns[1].dispatch('click');
    assert.equal(h.context.getPreferredLanguage(), 'id-ID');
    assert.equal(footerLangBtns[1].classList.contains('is-active'), true);
    assert.equal(h.getReloadCount(), 1);
  }

  // 3. Dynamic Indonesian UI translations & translated toasts
  {
    const h = createHarness();
    assert.equal(h.context.translateUiText('Watched 3 of 12 titles', 'id-ID'), 'Ditonton 3 dari 12 judul');
    assert.equal(h.context.translateUiText('Watched 4 of 10', 'id-ID'), 'Ditonton 4 dari 10');
    assert.equal(h.context.translateUiText('in 5 days', 'id-ID'), 'dalam 5 hari');
    assert.equal(h.context.translateUiText('Up next: S2 · E4', 'id-ID'), 'Berikutnya: S2 · E4');
    assert.equal(h.context.translateUiText('3 seasons', 'id-ID'), '3 musim');
    assert.equal(h.context.translateUiText('No results for "Dune"', 'id-ID'), 'Tidak ada hasil untuk "Dune"');
    assert.equal(h.context.translateUiText('Added to Watchlist', 'id-ID'), 'Ditambahkan ke Watchlist');
    assert.equal(h.context.translateUiText('Display & Language', 'id-ID'), 'Tampilan & Bahasa');
    assert.equal(h.context.translateUiText('2h 46m', 'id-ID'), '2j 46m');
    assert.equal(h.context.translateUiText('95m', 'id-ID'), '95 mnt');
    assert.equal(h.context.translateUiText('In 2 Lists', 'id-ID'), 'Di 2 Daftar');
    assert.equal(h.context.translateUiText('Science Fiction', 'id-ID'), 'Fiksi Ilmiah');
    assert.equal(h.context.translateUiText('Matches your pick: Drama, Sci-Fi', 'id-ID'), 'Cocok dengan pilihanmu: Drama, Sci-Fi');
    assert.equal(h.context.translateUiText('Stream in Indonesia', 'id-ID'), 'Streaming di Indonesia');
    assert.equal(h.context.translateUiText('View Full Details', 'id-ID'), 'Lihat Detail Lengkap');
    assert.equal(h.context.translateUiText('Change filters', 'id-ID'), 'Ubah filter');
    assert.equal(h.context.translateUiText('Director', 'id-ID'), 'Sutradara');
    assert.equal(h.context.translateUiText('Guess the Movie', 'id-ID'), 'Tebak Filmnya');
    assert.equal(h.context.translateUiText('Round 3', 'id-ID'), 'Ronde 3');
    assert.equal(h.context.translateUiText('Grid set to Compact', 'id-ID'), 'Kerapatan grid diatur ke Rapat');
    assert.equal(h.context.translateUiText('Keyboard shortcuts', 'id-ID'), 'Pintasan keyboard');
    assert.equal(h.context.translateUiText('Interstellar', 'id-ID'), 'Interstellar');
    // EN remains untouched
    assert.equal(h.context.translateUiText('Watched 3 of 12 titles', 'en-US'), 'Watched 3 of 12 titles');

    // Real showToast translates automatically when language is id-ID
    h.context.setPreferredLanguage('id-ID');
    h.context.showToast('Added to Watchlist', { actionLabel: 'Undo', onAction: () => {} });
    const toastText = h.bodyEl.querySelector('.toast__text');
    const toastAction = h.bodyEl.querySelector('.toast__action');
    assert.equal(toastText.textContent, 'Ditambahkan ke Watchlist');
    assert.equal(toastAction.textContent, 'Urungkan');
  }

  // 4. Card Quick Preview button, 3-dot Quick preview item, and Quick Preview modal
  {
    const h = createHarness();
    const card = h.context.createMovieCard({
      id: 693134,
      type: 'movie',
      title: 'Dune: Part Two',
      posterPath: '/dune.jpg',
      rating: 8.4,
      year: '2024',
    });

    const previewBtn = card.querySelector('.movie-card__preview-btn');
    const watchBtn = card.querySelector('.movie-card__watch-btn');
    const moreBtn = card.querySelector('.movie-card__more-btn');
    assert.ok(previewBtn, 'card should have quick preview button');

    // Check 3rd menu item is Quick preview (keeping index 0 & 1 intact)
    await moreBtn.dispatch('click');
    const menuItems = card.querySelectorAll('.movie-card__menu-item');
    assert.equal(menuItems.length, 3);
    assert.match(menuItems[2].innerHTML, /Quick preview/);

    // Open Quick Preview via menu item
    await menuItems[2].dispatch('click');
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    const dialog = h.bodyEl.querySelector('.dialog--quick-preview');
    assert.ok(dialog, 'quick preview dialog should open');
    assert.equal(dialog.open, true);
    assert.ok(dialog.querySelector('.dialog__close'), 'quick preview modal must have X close button');

    assert.equal(dialog.querySelector('.quick-preview__title').textContent, 'Dune: Part Two');
    assert.equal(dialog.querySelector('.quick-preview__tagline').textContent, 'Long live the fighters.');
    assert.equal(dialog.querySelector('.quick-preview__runtime').textContent, '2h 46m');
    assert.equal(dialog.querySelector('.quick-preview__overview').textContent, 'Paul Atreides unites with Chani and the Fremen.');
    assert.equal(dialog.querySelectorAll('.quick-preview__genre').length, 2);

    // Inline trailer button toggles iframe & resets on close
    const trailerBtn = dialog.querySelectorAll('.btn--outline')[0];
    assert.equal(trailerBtn.hidden, false);
    assert.equal(trailerBtn.textContent, 'Watch Trailer');
    await trailerBtn.dispatch('click');
    const trailerSlot = dialog.querySelector('.quick-preview__trailer');
    assert.equal(trailerSlot.hidden, false);
    assert.match(trailerSlot.querySelector('iframe').src, /youtube-nocookie\.com\/embed\/officialTrailer99/);
    assert.equal(trailerBtn.textContent, 'Hide Trailer');

    // Toggle watchlist inside preview syncs card watchBtn
    const previewWatchBtn = dialog.querySelectorAll('.btn--ghost')[0];
    await previewWatchBtn.dispatch('click');
    assert.equal(h.context.isInWatchlist(693134, 'movie'), true);
    assert.equal(watchBtn.classList.contains('is-active'), true);
    assert.equal(previewWatchBtn.textContent, 'In Watchlist');

    // Close dialog via X clears trailer iframe
    await dialog.querySelector('.dialog__close').dispatch('click');
    assert.equal(dialog.open, false);
    assert.equal(trailerSlot.hidden, true);
  }

  console.log('Theme, Spoiler-Free, Navbar Prefs, Dynamic i18n, and Quick Preview tests passed');
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

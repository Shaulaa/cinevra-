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
    children,
    parentNode: null,
    type: '',
    title: '',
    textContent: '',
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
    setAttribute(name, value) { attributes[name] = String(value); },
    getAttribute(name) { return Object.prototype.hasOwnProperty.call(attributes, name) ? attributes[name] : null; },
    appendChild(child) {
      if (child && typeof child === 'object') {
        child.parentNode = el;
        children.push(child);
      }
      return child;
    },
    addEventListener(name, fn) {
      if (!listeners[name]) listeners[name] = [];
      listeners[name].push(fn);
    },
    click() {
      for (const fn of listeners.click || []) fn({ target: el });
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
  };
  return el;
}

// 1. Test getPreferredLanguage / setPreferredLanguage di js/storage.js
function testLanguageStorage() {
  const local = createStorageMock();
  const session = createStorageMock({
    'cinevra_cache:/movie/popular?language=en-US&page=1': '{"results":[]}',
    'unrelated_key': 'keep-me',
    'cinevra_cache:/tv/10?language=en-US': '{"id":10}',
    'another_session_flag': 'still-here',
    'cinevra_cache:/genre/movie/list?language=en-US': '{"genres":[]}',
  });

  const context = vm.createContext({
    window: { dispatchEvent() {} },
    localStorage: local,
    sessionStorage: session,
    console,
  });
  vm.runInContext(fs.readFileSync('js/storage.js', 'utf8'), context);

  // Default en-US
  assert.equal(context.getPreferredLanguage(), 'en-US');

  // Input invalid ditolak dan tidak menghapus cache atau menimpa storage
  for (const invalid of ['fr-FR', 'id', 'en', '', '  ', null, undefined, 123, {}]) {
    assert.equal(context.setPreferredLanguage(invalid), null);
    assert.equal(context.getPreferredLanguage(), 'en-US');
  }
  assert.equal(session._map.size, 5, 'Invalid language must not clear sessionStorage cache');

  // Switch ke id-ID -> tersimpan & bersihkan semua cinevra_cache:* tapi sisakan key lain
  assert.equal(context.setPreferredLanguage('id-ID'), 'id-ID');
  assert.equal(local.getItem('cinevra_content_language'), 'id-ID');
  assert.equal(context.getPreferredLanguage(), 'id-ID');
  assert.equal(session.getItem('unrelated_key'), 'keep-me');
  assert.equal(session.getItem('another_session_flag'), 'still-here');
  assert.equal(session._map.size, 2, 'Only non-cache sessionStorage keys should remain');

  // Switch balik ke en-US
  session.setItem('cinevra_cache:/movie/1?language=id-ID', '{"id":1}');
  assert.equal(context.setPreferredLanguage('en-US'), 'en-US');
  assert.equal(context.getPreferredLanguage(), 'en-US');
  assert.equal(session.getItem('cinevra_cache:/movie/1?language=id-ID'), null);
  assert.equal(session.getItem('unrelated_key'), 'keep-me');

  // Nilai corrupt di localStorage fallback ke en-US
  local.setItem('cinevra_content_language', 'ja-JP');
  assert.equal(context.getPreferredLanguage(), 'en-US');

  // Error localStorage (private mode) tetap aman tanpa throw
  const brokenContext = vm.createContext({
    window: { dispatchEvent() {} },
    localStorage: {
      getItem() { throw new Error('SecurityError'); },
      setItem() { throw new Error('QuotaExceededError'); },
    },
    console,
  });
  vm.runInContext(fs.readFileSync('js/storage.js', 'utf8'), brokenContext);
  assert.equal(brokenContext.getPreferredLanguage(), 'en-US');
  assert.equal(brokenContext.setPreferredLanguage('id-ID'), null);
}

// 2. Test tmdbFetch + English fallback di fetchMovieDetails & fetchTVDetails
async function testLocalizedApiAndFallback() {
  const local = createStorageMock();
  const session = createStorageMock();
  const calls = [];
  let responder = async () => ({ ok: true, json: async () => ({}) });

  const context = vm.createContext({
    window: { CINEVRA_CONFIG: { TMDB_API_KEY: 'test-key' }, dispatchEvent() {} },
    localStorage: local,
    sessionStorage: session,
    URL,
    console,
    fetch: async (url) => {
      const parsed = new URL(url);
      calls.push(parsed);
      return responder(parsed);
    },
  });

  vm.runInContext(fs.readFileSync('js/storage.js', 'utf8'), context);
  vm.runInContext(fs.readFileSync('js/api.js', 'utf8'), context);

  // 2a. tmdbFetch mengirim language=id-ID saat preferred language id-ID
  context.setPreferredLanguage('id-ID');
  responder = async () => ({ ok: true, json: async () => ({ results: [{ id: 1 }] }) });
  await vm.runInContext('fetchPopularMovies(1)', context);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].searchParams.get('language'), 'id-ID');
  assert.ok(session._map.has('cinevra_cache:/movie/popular?language=id-ID&page=1'));

  // 2b. fetchMovieDetails fallback ke en-US ketika overview id-ID kosong
  calls.length = 0;
  responder = async (parsed) => {
    const lang = parsed.searchParams.get('language');
    if (lang === 'id-ID') {
      return { ok: true, json: async () => ({ id: 550, title: 'Fight Club', overview: '   ', tagline: '' }) };
    }
    return { ok: true, json: async () => ({ id: 550, title: 'Fight Club', overview: 'An insomniac office worker...', tagline: 'Mischief. Mayhem. Soap.' }) };
  };
  const movieFallback = await vm.runInContext('fetchMovieDetails(550)', context);
  assert.equal(calls.length, 2);
  assert.equal(calls[0].pathname, '/3/movie/550');
  assert.equal(calls[0].searchParams.get('language'), 'id-ID');
  assert.equal(calls[1].pathname, '/3/movie/550');
  assert.equal(calls[1].searchParams.get('language'), 'en-US');
  assert.equal(movieFallback.overview, 'An insomniac office worker...');
  assert.equal(movieFallback.tagline, 'Mischief. Mayhem. Soap.');

  // 2c. fetchMovieDetails mempertahankan tagline id-ID jika sudah ada, hanya mengisi overview kosong
  calls.length = 0;
  responder = async (parsed) => {
    const lang = parsed.searchParams.get('language');
    if (lang === 'id-ID') {
      return { ok: true, json: async () => ({ id: 551, title: 'Judul ID', overview: '', tagline: 'Tagline Indonesia' }) };
    }
    return { ok: true, json: async () => ({ id: 551, title: 'Title EN', overview: 'English synopsis', tagline: 'English tagline' }) };
  };
  const movieKeepTagline = await vm.runInContext('fetchMovieDetails(551)', context);
  assert.equal(calls.length, 2);
  assert.equal(movieKeepTagline.title, 'Judul ID');
  assert.equal(movieKeepTagline.overview, 'English synopsis');
  assert.equal(movieKeepTagline.tagline, 'Tagline Indonesia');

  // 2d. fetchMovieDetails TIDAK memanggil fallback jika overview id-ID sudah ada
  calls.length = 0;
  responder = async () => ({
    ok: true,
    json: async () => ({ id: 552, title: 'Dune', overview: 'Kisah Paul Atreides di Arrakis.', tagline: '' }),
  });
  const movieAlreadyLocalized = await vm.runInContext('fetchMovieDetails(552)', context);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].searchParams.get('language'), 'id-ID');
  assert.equal(movieAlreadyLocalized.overview, 'Kisah Paul Atreides di Arrakis.');

  // 2e. fetchTVDetails fallback ke en-US ketika overview id-ID kosong
  calls.length = 0;
  responder = async (parsed) => {
    const lang = parsed.searchParams.get('language');
    if (lang === 'id-ID') {
      return { ok: true, json: async () => ({ id: 1396, name: 'Breaking Bad', overview: '', tagline: '' }) };
    }
    return { ok: true, json: async () => ({ id: 1396, name: 'Breaking Bad', overview: 'A chemistry teacher...', tagline: 'All Hail the King.' }) };
  };
  const tvFallback = await vm.runInContext('fetchTVDetails(1396)', context);
  assert.equal(calls.length, 2);
  assert.equal(calls[0].pathname, '/3/tv/1396');
  assert.equal(calls[0].searchParams.get('language'), 'id-ID');
  assert.equal(calls[1].pathname, '/3/tv/1396');
  assert.equal(calls[1].searchParams.get('language'), 'en-US');
  assert.equal(tvFallback.overview, 'A chemistry teacher...');
  assert.equal(tvFallback.tagline, 'All Hail the King.');

  // 2f. fetchTVDetails TIDAK memanggil fallback jika overview id-ID sudah terisi
  calls.length = 0;
  responder = async () => ({
    ok: true,
    json: async () => ({ id: 1399, name: 'Game of Thrones', overview: 'Perebutan takhta di Westeros.', tagline: '' }),
  });
  const tvAlreadyLocalized = await vm.runInContext('fetchTVDetails(1399)', context);
  assert.equal(calls.length, 1);
  assert.equal(tvAlreadyLocalized.overview, 'Perebutan takhta di Westeros.');

  // 2g. Jika request fallback en-US error, tetap mengembalikan data utama tanpa throw
  calls.length = 0;
  responder = async (parsed) => {
    const lang = parsed.searchParams.get('language');
    if (lang === 'id-ID') {
      return { ok: true, json: async () => ({ id: 700, title: 'Fallback Error Movie', overview: '', tagline: '' }) };
    }
    return { ok: false, status: 503, json: async () => ({}) };
  };
  const movieFallbackErr = await vm.runInContext('fetchMovieDetails(700)', context);
  assert.equal(calls.length, 2);
  assert.equal(movieFallbackErr.id, 700);
  assert.equal(movieFallbackErr.overview, '');

  // 2h. Jika bahasa aktif en-US, TIDAK memanggil request kedua walau overview kosong
  context.setPreferredLanguage('en-US');
  calls.length = 0;
  responder = async () => ({
    ok: true,
    json: async () => ({ id: 800, title: 'No Overview Movie', overview: '', tagline: '' }),
  });
  const movieEnEmpty = await vm.runInContext('fetchMovieDetails(800)', context);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].searchParams.get('language'), 'en-US');
  assert.equal(movieEnEmpty.overview, '');

  calls.length = 0;
  responder = async () => ({
    ok: true,
    json: async () => ({ id: 801, name: 'No Overview TV', overview: '', tagline: '' }),
  });
  const tvEnEmpty = await vm.runInContext('fetchTVDetails(801)', context);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].searchParams.get('language'), 'en-US');
  assert.equal(tvEnEmpty.overview, '');
}

// 3. Test initLanguageToggle di js/main.js
function testFooterLanguageToggle() {
  const local = createStorageMock();
  const session = createStorageMock({
    'cinevra_cache:/movie/popular?language=en-US&page=1': '{}',
    'keep_me': '1',
  });
  const footerLinks = createMockElement('nav');
  footerLinks.className = 'site-footer__links';
  const toasts = [];
  let reloadCount = 0;

  const context = vm.createContext({
    document: {
      addEventListener() {},
      createElement: (tag) => createMockElement(tag),
      querySelector: (selector) => (selector === '.site-footer__links' ? footerLinks : null),
    },
    window: {
      location: { reload() { reloadCount += 1; } },
      dispatchEvent() {},
    },
    localStorage: local,
    sessionStorage: session,
    console,
  });

  vm.runInContext(fs.readFileSync('js/storage.js', 'utf8'), context);
  vm.runInContext(fs.readFileSync('js/main.js', 'utf8'), context);
  context.showToast = (msg) => toasts.push(msg);

  context.initLanguageToggle();
  // Memanggil ulang tidak boleh membuat duplikat
  context.initLanguageToggle();
  assert.equal(footerLinks.querySelectorAll('.lang-toggle').length, 1);

  const group = footerLinks.querySelector('.lang-toggle');
  assert.equal(group.getAttribute('role'), 'group');
  assert.equal(group.getAttribute('aria-label'), 'Content language');

  const buttons = group.querySelectorAll('.lang-toggle__btn');
  assert.equal(buttons.length, 2);
  const [enBtn, idBtn] = buttons;
  assert.equal(enBtn.textContent, 'EN');
  assert.equal(enBtn.classList.contains('is-active'), true);
  assert.equal(enBtn.getAttribute('aria-pressed'), 'true');
  assert.equal(idBtn.textContent, 'ID');
  assert.equal(idBtn.classList.contains('is-active'), false);
  assert.equal(idBtn.getAttribute('aria-pressed'), 'false');

  // Klik tombol yang sudah aktif (EN) tidak melakukan reload
  enBtn.click();
  assert.equal(reloadCount, 0);
  assert.equal(toasts.length, 0);

  // Klik ID -> simpan id-ID, bersihkan cache, tampilkan toast, reload
  idBtn.click();
  assert.equal(context.getPreferredLanguage(), 'id-ID');
  assert.equal(session.getItem('cinevra_cache:/movie/popular?language=en-US&page=1'), null);
  assert.equal(session.getItem('keep_me'), '1');
  assert.equal(idBtn.classList.contains('is-active'), true);
  assert.equal(idBtn.getAttribute('aria-pressed'), 'true');
  assert.equal(enBtn.classList.contains('is-active'), false);
  assert.equal(enBtn.getAttribute('aria-pressed'), 'false');
  assert.equal(toasts.at(-1), 'Content language set to Indonesian');
  assert.equal(reloadCount, 1);

  // Klik EN -> balik ke en-US, toast English, reload lagi
  enBtn.click();
  assert.equal(context.getPreferredLanguage(), 'en-US');
  assert.equal(toasts.at(-1), 'Content language set to English');
  assert.equal(reloadCount, 2);

  // 4. Test UI translation engine (EN tidak mengubah teks, ID menerjemahkan UI & placeholder tanpa mengubah judul film)
  assert.equal(context.translateUiText('Home', 'en-US'), 'Home');
  assert.equal(context.translateUiText('Home', 'id-ID'), 'Beranda');
  assert.equal(context.translateUiText('Trending Movies', 'id-ID'), 'Film Sedang Tren');
  assert.equal(context.translateUiText(' Add to List', 'id-ID'), ' Tambah ke Daftar');
  assert.equal(context.translateUiText('\n          Watch Trailer\n        ', 'id-ID'), '\n          Tonton Trailer\n        ');
  assert.equal(context.translateUiText('Interstellar', 'id-ID'), 'Interstellar');

  const bodyRoot = {
    nodeType: 1,
    tagName: 'BODY',
    childNodes: [
      { nodeType: 1, tagName: 'A', childNodes: [{ nodeType: 3, nodeValue: 'Movies' }] },
      { nodeType: 1, tagName: 'INPUT', placeholder: 'Search movies, actors, genres...', childNodes: [] },
      { nodeType: 1, tagName: 'H3', childNodes: [{ nodeType: 3, nodeValue: 'Inception' }] },
    ],
  };
  context.translateSubtreeToId(bodyRoot);
  assert.equal(bodyRoot.childNodes[0].childNodes[0].nodeValue, 'Film');
  assert.equal(bodyRoot.childNodes[1].placeholder, 'Cari film, aktor, genre...');
  assert.equal(bodyRoot.childNodes[2].childNodes[0].nodeValue, 'Inception');
}

(async () => {
  testLanguageStorage();
  await testLocalizedApiAndFallback();
  testFooterLanguageToggle();
  console.log('Language preference, localized TMDB fallback, and footer toggle tests passed');
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

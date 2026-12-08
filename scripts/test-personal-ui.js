const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

// DOM kecil untuk menguji alur interaksi tanpa dependency tambahan.
class Element {
  constructor(tag = '') { this.tag = tag; this.children = []; this.handlers = {}; this.value = ''; this.textContent = ''; this.disabled = false; this.hidden = false; this.className = ''; this.attributes = {}; }
  add(option) { this.children.push(option); if (!this.value) this.value = option.value; }
  append(...nodes) { this.children.push(...nodes); }
  replaceChildren(...nodes) { this.children = nodes; }
  addEventListener(name, handler) { this.handlers[name] = handler; }
  setAttribute(name, value) { this.attributes[name] = value; }
  querySelectorAll(selector) {
    if (selector.startsWith('.')) {
      const cls = selector.slice(1);
      return this.children.flatMap(node => [
        ...(node.className.split(' ').includes(cls) ? [node] : []),
        ...node.querySelectorAll(selector),
      ]);
    }
    return this.children.flatMap(node => [ ...(node.tag === selector ? [node] : []), ...node.querySelectorAll(selector) ]);
  }
  querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
  async trigger(name) { return this.handlers[name]?.({ preventDefault() {} }); }
}
const nodes = new Map();
const storage = new Map();
const toasts = [];
let failStorage = false;
const element = id => { if (!nodes.has(id)) nodes.set(id, new Element()); return nodes.get(id); };
const context = vm.createContext({
  document: { getElementById: element, createElement: tag => new Element(tag) },
  Option: function(text, value) { const node = new Element('option'); node.textContent = text; node.value = String(value); return node; },
  localStorage: { getItem: key => storage.get(key) || null, setItem: (key, value) => { if (failStorage) throw Error('quota'); storage.set(key, value); } },
  fetchTVSeason: async (id, season) => ({ episodes: [1, 2].map(number => ({ episode_number: number, name: `<b>Season ${season} episode ${number}</b>` })) }),
  showToast: message => toasts.push(message),
});
vm.runInContext(fs.readFileSync('js/personal.js', 'utf8'), context);
const flush = () => new Promise(resolve => setImmediate(resolve));
(async () => {
  vm.runInContext("initPersonalDetails({id: 10, type: 'tv'}, {seasons: [{season_number: 0, episode_count: 3}, {season_number: 1, episode_count: 2}, {season_number: 2, episode_count: 2}]})", context);
  await flush();
  assert.equal(element('episodeSeason').children.length, 2);

  // Verifikasi bar Up Next & aksi cepat season muncul tepat saat episode selesai dimuat
  const seasonBar = element('episodeSection').querySelector('.episode-tracker__season-bar');
  assert.ok(seasonBar);
  assert.equal(seasonBar.hidden, false);
  assert.equal(
    seasonBar.querySelector('.episode-tracker__upnext-text').textContent,
    'Up next: S1 · E1 — <b>Season 1 episode 1</b>'
  );
  assert.equal(seasonBar.querySelector('.episode-tracker__upnext-btn').hidden, false);
  assert.equal(seasonBar.querySelector('.episode-tracker__season-toggle').textContent, 'Mark entire season watched');

  // Klik tombol cepat "Mark watched" pada Up Next untuk menandai E1 dalam satu simpanan
  await seasonBar.querySelector('.episode-tracker__upnext-btn').trigger('click');
  assert.equal(element('episodeProgress').value, 1);
  assert.equal(element('episodeProgress').max, 4);
  assert.equal(element('episodeList').querySelectorAll('input')[0].checked, true);
  assert.equal(element('episodeList').querySelectorAll('input')[1].checked, false);
  assert.equal(
    seasonBar.querySelector('.episode-tracker__upnext-text').textContent,
    'Up next: S1 · E2 — <b>Season 1 episode 2</b>'
  );

  // Uncheck lalu check lagi lewat checkbox episode agar alur checkbox biasa juga teruji
  const first = element('episodeList').querySelectorAll('input')[0];
  first.checked = false;
  await first.trigger('change');
  assert.equal(element('episodeProgress').value, 0);
  first.checked = true;
  await first.trigger('change');
  assert.equal(element('episodeProgress').value, 1);

  element('personalRating').value = '9';
  element('personalNote').value = '<script>alert(1)</script>';
  element('personalDate').value = '2026-10-08';
  await element('personalForm').trigger('submit');
  assert.equal(JSON.parse(storage.get('cinevra_personal'))['tv:10'].episodes.length, 1);

  await element('episodeSeasonToggle').trigger('click');
  assert.equal(element('episodeProgress').value, 2);
  assert.equal(seasonBar.querySelector('.episode-tracker__upnext-text').textContent, 'Season 1 complete');
  assert.equal(seasonBar.querySelector('.episode-tracker__upnext-btn').hidden, true);
  assert.equal(seasonBar.querySelector('.episode-tracker__season-toggle').textContent, 'Clear season');

  element('episodeSeason').value = '2';
  await element('episodeSeason').trigger('change');
  assert.equal(
    seasonBar.querySelector('.episode-tracker__upnext-text').textContent,
    'Up next: S2 · E1 — <b>Season 2 episode 1</b>'
  );
  // Klik tombol "Mark entire season watched" di dalam season bar (1 atomic save)
  await seasonBar.querySelector('.episode-tracker__season-toggle').trigger('click');
  assert.equal(element('episodeProgress').value, 4);
  assert.equal(seasonBar.querySelector('.episode-tracker__upnext-text').textContent, 'Season 2 complete');
  assert.equal(seasonBar.querySelector('.episode-tracker__season-toggle').textContent, 'Clear season');

  // Klik "Clear season" di dalam season bar -> cuma hapus Season 2, Season 1 tetap aman
  await seasonBar.querySelector('.episode-tracker__season-toggle').trigger('click');
  assert.equal(element('episodeProgress').value, 2);
  assert.deepEqual(JSON.parse(storage.get('cinevra_personal'))['tv:10'].episodes, ['1:1', '1:2']);
  assert.equal(seasonBar.querySelector('.episode-tracker__season-toggle').textContent, 'Mark entire season watched');

  await element('personalClear').trigger('click');
  assert.equal(element('personalNote').value, '');
  assert.equal(element('episodeProgress').value, 2);

  failStorage = true;
  toasts.length = 0;
  await element('episodeSeasonToggle').trigger('click');
  assert.equal(element('episodeProgress').value, 2);
  assert.match(element('episodeStatus').textContent, /Could not save/);
  assert.equal(toasts.length, 1);
  assert.match(toasts[0], /Could not save/);
  failStorage = false;

  nodes.clear();
  vm.runInContext("initPersonalDetails({id: 10, type: 'tv'}, {seasons: [{season_number: 1, episode_count: 2}, {season_number: 2, episode_count: 2}]})", context);
  await flush();
  assert.equal(element('episodeProgress').value, 2);
  assert.ok(element('episodeList').querySelectorAll('input').every(input => input.checked));

  // Uji penanganan error CinevraCloud (offline, busy, loading) + atomic write count
  let cloudStateObj = { user: { id: 'u1' }, phase: 'ready', busy: false, offline: true };
  let cloudWriteCount = 0;
  let cloudPersonal = JSON.stringify({ 'tv:10': { episodes: ['1:1', '1:2'] } });
  context.CinevraCloud = {
    state: () => cloudStateObj,
    read: key => (key === 'cinevra_personal' ? cloudPersonal : null),
    write: async (key, value) => {
      cloudWriteCount += 1;
      cloudPersonal = value;
    },
  };
  const bar2 = element('episodeSection').querySelector('.episode-tracker__season-bar');
  toasts.length = 0;
  // Offline -> gagal dengan toast, tidak menulis, UI tetap sinkron
  await bar2.querySelector('.episode-tracker__season-toggle').trigger('click');
  assert.equal(cloudWriteCount, 0);
  assert.match(element('episodeStatus').textContent, /offline/i);
  assert.match(toasts[toasts.length - 1], /offline/i);
  assert.ok(element('episodeList').querySelectorAll('input').every(input => input.checked));

  // Busy -> gagal dengan toast, tidak menulis
  cloudStateObj = { user: { id: 'u1' }, phase: 'ready', busy: true, offline: false };
  await bar2.querySelector('.episode-tracker__season-toggle').trigger('click');
  assert.equal(cloudWriteCount, 0);
  assert.match(toasts[toasts.length - 1], /being saved/i);

  // Loading -> gagal dengan toast, tidak menulis
  cloudStateObj = { user: { id: 'u1' }, phase: 'loading', busy: false, offline: false };
  await bar2.querySelector('.episode-tracker__season-toggle').trigger('click');
  assert.equal(cloudWriteCount, 0);
  assert.match(toasts[toasts.length - 1], /loading/i);

  // Ready -> Clear season lalu Mark entire season watched masing-masing tepat 1 atomic write
  cloudStateObj = { user: { id: 'u1' }, phase: 'ready', busy: false, offline: false };
  await bar2.querySelector('.episode-tracker__season-toggle').trigger('click');
  assert.equal(cloudWriteCount, 1);
  assert.deepEqual(JSON.parse(cloudPersonal)['tv:10'].episodes, []);
  await bar2.querySelector('.episode-tracker__season-toggle').trigger('click');
  assert.equal(cloudWriteCount, 2);
  assert.deepEqual(JSON.parse(cloudPersonal)['tv:10'].episodes, ['1:1', '1:2']);

  // Cloud write gagal -> tampilkan toast error, UI tetap sinkron dengan data tersimpan
  context.CinevraCloud.write = async () => {
    const err = new Error('Could not save to your account.');
    err.cinevra = true;
    throw err;
  };
  await bar2.querySelector('.episode-tracker__season-toggle').trigger('click');
  assert.match(element('episodeStatus').textContent, /Could not save to your account/);
  assert.match(toasts[toasts.length - 1], /Could not save to your account/);
  assert.ok(element('episodeList').querySelectorAll('input').every(input => input.checked));
  delete context.CinevraCloud;

  context.fetchTVSeason = async () => { throw Error('network'); };
  await element('episodeRetry').trigger('click');
  assert.match(element('episodeStatus').textContent, /Could not load/);
  assert.equal(element('episodeSeasonToggle').disabled, true);
  assert.equal(bar2.hidden, true);
  console.log('Personal UI interaction tests passed');
})().catch(error => { console.error(error); process.exitCode = 1; });

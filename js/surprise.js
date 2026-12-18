/* =========================================================
   CINEVRA - js/surprise.js
   Fitur Surprise Me: preset mood, genre/keyword picker, dan dialog hasil.
   Di-load sebelum js/main.js.
   ========================================================= */

const SURPRISE_PREFS_KEY = 'cinevra_surprise_prefs';

/* =========================================================
   SURPRISE ME
   Tombol di navbar, ada di semua halaman. Kalau diklik, muncul dialog
   buat milih selera (film/TV, genre, durasi maksimal, rating minimum,
   dan apakah judul yang sudah ditonton dikecualikan). Hasilnya dipilih
   acak dari TMDB Discover sesuai pilihan itu. Pilihan terakhir disimpan
   di localStorage supaya gak perlu diisi ulang tiap kali.
   ========================================================= */

const SURPRISE_MAX_PAGE = 15; // acak dari 15 halaman teratas, sekitar 300 judul paling populer yang cocok
const SURPRISE_MAX_ATTEMPTS = 3;

const SURPRISE_TYPES = [
  { value: 'both', label: 'Both' },
  { value: 'movie', label: 'Movies' },
  { value: 'tv', label: 'TV Shows' },
];

// value-nya durasi maksimal dalam menit, kosong artinya bebas
const SURPRISE_DURATIONS = [
  { value: '', label: 'Any length' },
  { value: '90', label: 'Up to 90 min' },
  { value: '120', label: 'Up to 2 hours' },
  { value: '150', label: 'Up to 2.5 hours' },
];

const SURPRISE_RATINGS = [
  { value: '', label: 'Any rating' },
  { value: '6', label: '6 and up' },
  { value: '7', label: '7 and up' },
  { value: '8', label: '8 and up' },
];

// genre TV di TMDB sebagian digabung (misal "Action & Adventure"), jadi nama
// genre film dipetakan dulu. Genre tanpa padanan (Horror, Romance, dst) memang
// gak ada di TV, jadi dilewati.
const SURPRISE_TV_GENRE_ALIASES = {
  Action: 'Action & Adventure',
  Adventure: 'Action & Adventure',
  'Science Fiction': 'Sci-Fi & Fantasy',
  Fantasy: 'Sci-Fi & Fantasy',
  War: 'War & Politics',
};

// genre khusus TV yang gak ditampilkan karena jarang dicari buat "mau nonton apa"
const SURPRISE_TV_GENRE_SKIP = ['News', 'Talk'];

// Genre TMDB cuma belasan, jadi ditambah subgenre dari keyword TMDB. ID-nya sudah
// dicek ke /search/keyword dan semuanya punya cukup banyak judul populer
// (vote_count >= 200) di film maupun TV.
const SURPRISE_KEYWORD_GROUPS = [
  {
    label: 'Action & thrills',
    items: [
      { id: 9715, name: 'Superhero' },
      { id: 779, name: 'Martial Arts' },
      { id: 10051, name: 'Heist' },
      { id: 470, name: 'Spy' },
      { id: 9748, name: 'Revenge' },
      { id: 10714, name: 'Serial Killer' },
      { id: 12565, name: 'Psychological Thriller' },
      { id: 10410, name: 'Conspiracy' },
      { id: 703, name: 'Detective' },
      { id: 3149, name: 'Gangster' },
    ],
  },
  {
    label: 'Sci-fi & fantasy',
    items: [
      { id: 4379, name: 'Time Travel' },
      { id: 9882, name: 'Space' },
      { id: 9951, name: 'Alien' },
      { id: 4565, name: 'Dystopia' },
      { id: 4458, name: 'Post-Apocalyptic' },
      { id: 12190, name: 'Cyberpunk' },
      { id: 310, name: 'Artificial Intelligence' },
      { id: 14544, name: 'Robot' },
      { id: 2343, name: 'Magic' },
      { id: 12554, name: 'Dragon' },
    ],
  },
  {
    label: 'Spooky',
    items: [
      { id: 12377, name: 'Zombie' },
      { id: 3133, name: 'Vampire' },
      { id: 162846, name: 'Ghost' },
      { id: 6152, name: 'Supernatural' },
      { id: 12339, name: 'Slasher' },
      { id: 163053, name: 'Found Footage' },
      { id: 3358, name: 'Haunted House' },
      { id: 1299, name: 'Monster' },
      { id: 616, name: 'Witch' },
    ],
  },
  {
    label: 'Story & mood',
    items: [
      { id: 210024, name: 'Anime' },
      { id: 9672, name: 'Based on a True Story' },
      { id: 9717, name: 'Based on a Comic' },
      { id: 818, name: 'Based on a Book' },
      { id: 5565, name: 'Biography' },
      { id: 10683, name: 'Coming of Age' },
      { id: 6270, name: 'High School' },
      { id: 6054, name: 'Friendship' },
      { id: 10123, name: 'Dark Comedy' },
      { id: 8201, name: 'Satire' },
      { id: 4344, name: 'Musical' },
      { id: 7312, name: 'Road Trip' },
      { id: 10349, name: 'Survival' },
      { id: 207317, name: 'Christmas' },
    ],
  },
];

// kata lain yang sering dipakai orang buat cari genre, ikut dicocokkan di kotak cari
const SURPRISE_GENRE_SYNONYMS = {
  Action: 'fight explosive',
  Animation: 'cartoon animated',
  Comedy: 'funny humor humour romcom laugh',
  Crime: 'gangster mafia heist',
  Documentary: 'doc docs real',
  Family: 'kids children',
  Fantasy: 'magic',
  History: 'historical period',
  Horror: 'scary spooky creepy',
  Kids: 'children cartoon',
  Music: 'concert band',
  Mystery: 'whodunit detective',
  Reality: 'reality tv',
  Romance: 'romantic love romcom',
  'Science Fiction': 'sci fi scifi',
  Soap: 'soap opera telenovela',
  Thriller: 'suspense',
  War: 'military',
  Western: 'cowboy',
  Superhero: 'marvel dc comic heroes',
  'Martial Arts': 'kung fu fighting',
  Heist: 'robbery',
  Spy: 'espionage secret agent',
  'Serial Killer': 'murder',
  'Psychological Thriller': 'mind twist',
  Gangster: 'mafia mob',
  'Time Travel': 'time loop',
  Space: 'astronaut',
  Alien: 'ufo',
  'Post-Apocalyptic': 'apocalypse end of the world',
  'Artificial Intelligence': 'ai',
  Zombie: 'undead',
  Ghost: 'haunted',
  Supernatural: 'paranormal',
  Monster: 'creature',
  Anime: 'japanese manga',
  'Based on a True Story': 'real biopic',
  'Based on a Comic': 'superhero manga',
  'Based on a Book': 'novel adaptation',
  Biography: 'biopic',
  'Coming of Age': 'teen growing up',
  'High School': 'teen school',
  'Dark Comedy': 'black comedy',
  Musical: 'songs singing',
  Christmas: 'holiday xmas',
};

const SURPRISE_KEYWORD_IDS = new Set(SURPRISE_KEYWORD_GROUPS.flatMap((g) => g.items.map((k) => k.id)));

const SURPRISE_DEFAULT_PREFS = {
  type: 'both',
  genres: [],
  keywords: [],
  maxRuntime: '',
  minRating: '',
  skipWatched: true,
};

// preset suasana sekali klik. Tiap preset cuma mengisi filter yang sudah ada,
// jadi user tetap bisa lihat dan ubah hasilnya lewat "Change filters".
const SURPRISE_MOODS = [
  {
    label: 'Date night',
    description: 'Romance or comedy movies, under 2.5 hours',
    prefs: { type: 'movie', genres: ['Romance', 'Comedy'], keywords: [], maxRuntime: '150', minRating: '6' },
  },
  {
    label: 'Something short',
    description: 'Movies up to 90 minutes',
    prefs: { type: 'movie', genres: [], keywords: [], maxRuntime: '90', minRating: '6' },
  },
  {
    label: 'Family night',
    description: 'Family and animation picks for all ages',
    prefs: { type: 'both', genres: ['Family', 'Animation'], keywords: [], maxRuntime: '', minRating: '6' },
  },
  {
    label: 'Mind-bending',
    description: 'Mysteries, time travel and psychological thrillers',
    prefs: { type: 'both', genres: ['Mystery'], keywords: [4379, 12565, 10410], maxRuntime: '', minRating: '7' },
  },
  {
    label: 'Scary night',
    description: 'Horror, zombies, ghosts and the supernatural',
    prefs: { type: 'both', genres: ['Horror'], keywords: [12377, 162846, 6152], maxRuntime: '', minRating: '6' },
  },
  {
    label: 'Binge-worthy',
    description: 'TV shows rated 8 and up',
    prefs: { type: 'tv', genres: [], keywords: [], maxRuntime: '', minRating: '8' },
  },
];

function loadSurprisePrefs() {
  try {
    const saved = JSON.parse(localStorage.getItem(SURPRISE_PREFS_KEY));
    if (!saved || typeof saved !== 'object') return { ...SURPRISE_DEFAULT_PREFS };
    const isOption = (list, value) => list.some((o) => o.value === value);
    return {
      type: isOption(SURPRISE_TYPES, saved.type) ? saved.type : 'both',
      genres: Array.isArray(saved.genres) ? saved.genres.filter((g) => typeof g === 'string') : [],
      keywords: Array.isArray(saved.keywords) ? saved.keywords.filter((id) => SURPRISE_KEYWORD_IDS.has(id)) : [],
      maxRuntime: isOption(SURPRISE_DURATIONS, saved.maxRuntime) ? saved.maxRuntime : '',
      minRating: isOption(SURPRISE_RATINGS, saved.minRating) ? saved.minRating : '',
      skipWatched: saved.skipWatched !== false,
    };
  } catch (error) {
    return { ...SURPRISE_DEFAULT_PREFS };
  }
}

function saveSurprisePrefs(prefs) {
  try {
    localStorage.setItem(SURPRISE_PREFS_KEY, JSON.stringify(prefs));
  } catch (error) {
    // storage penuh atau diblokir, pilihan gak tersimpan tapi fitur tetap jalan
  }
}

/**
 * Ubah nama genre yang dipilih user jadi id genre TMDB buat satu tipe.
 */
function resolveSurpriseGenreIds(type, names, genreList) {
  const ids = new Set();
  names.forEach((name) => {
    const target = type === 'tv' ? SURPRISE_TV_GENRE_ALIASES[name] || name : name;
    const genre = genreList.find((g) => g.name === target);
    if (genre) ids.add(genre.id);
  });
  return [...ids];
}

function randomInt(max) {
  return Math.floor(Math.random() * max);
}

/**
 * Pilih satu judul acak dari satu tipe (movie atau tv) sesuai filter.
 * Return null kalau gak ada yang cocok.
 */
async function pickSurpriseFromType(type, match, prefs, skipKeys) {
  const filters = { ...match, maxRuntime: prefs.maxRuntime, minRating: prefs.minRating };
  const triedPages = new Set();
  let page = randomInt(SURPRISE_MAX_PAGE) + 1;

  for (let attempt = 0; attempt < SURPRISE_MAX_ATTEMPTS; attempt += 1) {
    triedPages.add(page);
    const data = await fetchDiscoverForSurprise(type, { ...filters, page });
    if (!data.total_results) return null; // filter-nya terlalu ketat, gak ada yang cocok sama sekali

    const candidates = (data.results || []).filter((r) => r.poster_path && !skipKeys.has(`${type}:${r.id}`));
    if (candidates.length > 0) {
      const r = candidates[randomInt(candidates.length)];
      return {
        id: r.id,
        type,
        title: type === 'movie' ? r.title : r.name,
        posterPath: r.poster_path,
        backdropPath: r.backdrop_path || '',
        genreIds: Array.isArray(r.genre_ids) ? r.genre_ids : [],
        rating: r.vote_average,
        year: formatYear(type === 'movie' ? r.release_date : r.first_air_date),
        overview: r.overview || '',
      };
    }

    // halaman ini kosong (atau semuanya sudah pernah muncul), coba halaman lain yang belum dicoba
    const totalPages = Math.min(data.total_pages || 0, SURPRISE_MAX_PAGE);
    const untried = [];
    for (let p = 1; p <= totalPages; p += 1) if (!triedPages.has(p)) untried.push(p);
    if (untried.length === 0) return null;
    page = untried[randomInt(untried.length)];
  }
  return null;
}

/**
 * Pilih judul acak sesuai selera. Kalau tipenya "Both", urutan film/TV
 * diacak, dan kalau satu tipe kosong, tipe satunya dicoba.
 */
async function pickSurprise(prefs, genreData, seenKeys) {
  const skipKeys = new Set(seenKeys);
  if (prefs.skipWatched) {
    getWatchlist().forEach((item) => {
      if (item.watched) skipKeys.add(`${item.type}:${item.id}`);
    });
  }

  const types = prefs.type === 'both' ? (Math.random() < 0.5 ? ['movie', 'tv'] : ['tv', 'movie']) : [prefs.type];

  for (const type of types) {
    // TMDB menggabungkan with_genres dan with_keywords pakai AND, padahal di sini
    // cukup cocok salah satu pilihan. Jadi genre dan subgenre dicoba terpisah,
    // urutannya diacak sebanding jumlah pilihan masing-masing.
    const matches = [];
    if (prefs.genres.length > 0) {
      const genreIds = resolveSurpriseGenreIds(type, prefs.genres, genreData[type]);
      if (genreIds.length > 0) matches.push({ genreIds, weight: prefs.genres.length });
    }
    if (prefs.keywords.length > 0) {
      matches.push({ keywordIds: prefs.keywords, weight: prefs.keywords.length });
    }

    const hasSelection = prefs.genres.length > 0 || prefs.keywords.length > 0;
    if (hasSelection && matches.length === 0) continue; // pilihan genre gak ada di tipe ini
    if (!hasSelection) matches.push({ weight: 1 });

    if (matches.length === 2) {
      const total = matches[0].weight + matches[1].weight;
      if (Math.random() * total >= matches[0].weight) matches.reverse();
    }

    for (const { weight, ...match } of matches) {
      const pick = await pickSurpriseFromType(type, match, prefs, skipKeys);
      if (pick) return pick;
    }
  }
  return null;
}

function initSurpriseMeButton() {
  const btn = document.getElementById('surpriseMeBtn');
  if (!btn) return;
  btn.addEventListener('click', () => openSurpriseDialog());
}

function buildSurpriseSelect(options, value, label, onChange) {
  const select = document.createElement('select');
  select.className = 'dialog__input';
  select.setAttribute('aria-label', label);
  options.forEach((opt) => {
    const option = document.createElement('option');
    option.value = opt.value;
    option.textContent = opt.label;
    select.appendChild(option);
  });
  select.value = value;
  select.addEventListener('change', () => onChange(select.value));
  return select;
}

function buildSurpriseField(labelText, control, hintText) {
  const field = document.createElement('div');
  field.className = 'dialog__field';
  const label = document.createElement('span');
  label.className = 'dialog__label';
  label.textContent = labelText;
  field.appendChild(label);
  field.appendChild(control);
  if (hintText) {
    const hint = document.createElement('p');
    hint.className = 'dialog__hint';
    hint.textContent = hintText;
    field.appendChild(hint);
  }
  return field;
}

/**
 * Pemilih genre bentuk dropdown: tombol ringkasan, tag pilihan yang bisa
 * dihapus satu-satu, dan panel berisi kotak cari + daftar genre per kelompok.
 * Panelnya membuka di dalam alur form (bukan melayang) supaya gak kepotong
 * scroll dialog dan tetap enak di layar HP.
 *
 * Pilihan disimpan langsung ke prefs.genres (nama genre TMDB) dan
 * prefs.keywords (id keyword TMDB).
 */
function buildSurpriseGenrePicker(prefs) {
  const root = document.createElement('div');
  root.className = 'genre-picker';

  const trigger = document.createElement('button');
  trigger.type = 'button';
  trigger.className = 'genre-picker__trigger';
  trigger.id = 'surpriseGenreTrigger';
  trigger.setAttribute('aria-expanded', 'false');
  trigger.setAttribute('aria-controls', 'surpriseGenrePanel');
  const summary = document.createElement('span');
  summary.className = 'genre-picker__summary';
  trigger.appendChild(summary);
  trigger.insertAdjacentHTML(
    'beforeend',
    '<svg class="genre-picker__chevron" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"></polyline></svg>'
  );

  const tags = document.createElement('ul');
  tags.className = 'genre-picker__tags';
  tags.setAttribute('aria-label', 'Selected genres');

  const panel = document.createElement('div');
  panel.className = 'genre-picker__panel';
  panel.id = 'surpriseGenrePanel';
  panel.hidden = true;

  const search = document.createElement('input');
  search.type = 'search';
  search.className = 'dialog__input genre-picker__search';
  search.placeholder = 'Search, e.g. anime, heist';
  search.setAttribute('aria-label', 'Search genres');
  search.autocomplete = 'off';

  const list = document.createElement('div');
  list.className = 'genre-picker__list';
  list.textContent = 'Loading genres...';

  const empty = document.createElement('p');
  empty.className = 'genre-picker__empty';
  empty.hidden = true;

  const actions = document.createElement('div');
  actions.className = 'genre-picker__actions';
  const clearBtn = document.createElement('button');
  clearBtn.type = 'button';
  clearBtn.className = 'dialog__link-btn';
  clearBtn.textContent = 'Clear all';
  const doneBtn = document.createElement('button');
  doneBtn.type = 'button';
  doneBtn.className = 'btn btn--primary genre-picker__done';
  doneBtn.textContent = 'Done';
  actions.append(clearBtn, doneBtn);

  panel.append(search, list, empty, actions);
  root.append(trigger, tags, panel);

  // key -> { input, label (nama tampilan), option (elemen baris) }
  // key-nya "g:Comedy" buat genre TMDB, "k:210024" buat keyword
  const options = new Map();
  let genreData = { movie: [], tv: [] };

  const isSelected = (key) =>
    key.startsWith('g:') ? prefs.genres.includes(key.slice(2)) : prefs.keywords.includes(Number(key.slice(2)));

  function setSelected(key, selected) {
    if (key.startsWith('g:')) {
      const name = key.slice(2);
      prefs.genres = prefs.genres.filter((g) => g !== name);
      if (selected) prefs.genres.push(name);
    } else {
      const id = Number(key.slice(2));
      prefs.keywords = prefs.keywords.filter((k) => k !== id);
      if (selected) prefs.keywords.push(id);
    }
  }

  function selectedKeys() {
    return [...prefs.genres.map((g) => `g:${g}`), ...prefs.keywords.map((k) => `k:${k}`)].filter((key) =>
      options.has(key)
    );
  }

  function renderSelection() {
    const keys = selectedKeys();
    const labels = keys.map((key) => options.get(key).label);

    summary.textContent = '';
    if (labels.length === 0) {
      summary.textContent = 'Any genre';
      summary.classList.add('is-placeholder');
    } else {
      summary.classList.remove('is-placeholder');
      const text = document.createElement('span');
      text.className = 'genre-picker__summary-text';
      text.textContent = labels.join(', ');
      const count = document.createElement('span');
      count.className = 'genre-picker__count';
      count.textContent = labels.length;
      summary.append(text, count);
    }
    trigger.setAttribute(
      'aria-label',
      labels.length > 0 ? `Genre: ${labels.join(', ')}. Change genres` : 'Genre: any genre. Choose genres'
    );

    tags.textContent = '';
    keys.forEach((key) => {
      const li = document.createElement('li');
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'genre-picker__tag';
      remove.setAttribute('aria-label', `Remove ${options.get(key).label}`);
      remove.textContent = options.get(key).label;
      remove.insertAdjacentHTML(
        'beforeend',
        '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>'
      );
      remove.addEventListener('click', () => {
        setSelected(key, false);
        options.get(key).input.checked = false;
        renderSelection();
        trigger.focus();
      });
      li.appendChild(remove);
      tags.appendChild(li);
    });
    tags.hidden = keys.length === 0;
    clearBtn.hidden = keys.length === 0;
  }

  // sembunyikan baris yang gak cocok sama pencarian atau gak tersedia di tipe terpilih
  function applyFilter() {
    const query = search.value.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    let visibleCount = 0;
    list.querySelectorAll('.genre-picker__group').forEach((group) => {
      let groupVisible = 0;
      group.querySelectorAll('.genre-option').forEach((option) => {
        // cocok kalau ada kata (di nama genre atau nama kelompoknya) yang diawali teks pencarian
        const show = !option.dataset.unavailable && (!query || ` ${option.dataset.search}`.includes(` ${query}`));
        option.hidden = !show;
        if (show) groupVisible += 1;
      });
      group.hidden = groupVisible === 0;
      visibleCount += groupVisible;
    });
    empty.hidden = visibleCount > 0 || options.size === 0;
    empty.textContent = `No genre matches "${search.value.trim()}".`;
  }

  function buildGroup(title, items) {
    const group = document.createElement('fieldset');
    group.className = 'genre-picker__group';
    const legend = document.createElement('legend');
    legend.textContent = title;
    const grid = document.createElement('div');
    grid.className = 'genre-picker__grid';
    items.forEach(({ key, label }) => {
      const option = document.createElement('label');
      option.className = 'genre-option';
      option.dataset.search = `${label} ${title} ${SURPRISE_GENRE_SYNONYMS[label] || ''}`
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, ' ');
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.checked = isSelected(key);
      input.addEventListener('change', () => {
        setSelected(key, input.checked);
        renderSelection();
      });
      const text = document.createElement('span');
      text.textContent = label;
      option.append(input, text);
      grid.appendChild(option);
      options.set(key, { input, label, option });
    });
    group.append(legend, grid);
    return group;
  }

  function open() {
    panel.hidden = false;
    trigger.setAttribute('aria-expanded', 'true');
    root.classList.add('is-open');
    search.focus();
  }

  function close({ focusTrigger = true } = {}) {
    if (panel.hidden) return;
    panel.hidden = true;
    trigger.setAttribute('aria-expanded', 'false');
    root.classList.remove('is-open');
    search.value = '';
    applyFilter();
    if (focusTrigger) trigger.focus();
  }

  trigger.addEventListener('click', () => (panel.hidden ? open() : close()));
  doneBtn.addEventListener('click', () => close());
  search.addEventListener('input', applyFilter);
  // Enter di kotak cari jangan sampai submit form
  search.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') event.preventDefault();
  });
  // Escape nutup panel dulu, bukan langsung nutup dialog
  root.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !panel.hidden) {
      event.preventDefault();
      event.stopPropagation();
      close();
    }
  });
  clearBtn.addEventListener('click', () => {
    prefs.genres = [];
    prefs.keywords = [];
    options.forEach(({ input }) => {
      input.checked = false;
    });
    renderSelection();
  });

  renderSelection();

  return {
    element: root,
    close,

    setGenreData(data) {
      genreData = data;
      // gabungan genre film + genre yang cuma ada di TV (Reality, Kids, dst).
      // Genre TV gabungan ("Action & Adventure") sudah terwakili nama genre film-nya.
      const aliasTargets = new Set(Object.values(SURPRISE_TV_GENRE_ALIASES));
      const movieNames = data.movie.map((g) => g.name).filter((name) => name !== 'TV Movie');
      const tvOnlyNames = data.tv
        .map((g) => g.name)
        .filter((name) => !aliasTargets.has(name) && !movieNames.includes(name) && !SURPRISE_TV_GENRE_SKIP.includes(name));
      const names = [...movieNames, ...tvOnlyNames].sort((a, b) => a.localeCompare(b));

      list.textContent = '';
      if (names.length > 0) {
        prefs.genres = prefs.genres.filter((name) => names.includes(name));
        list.appendChild(buildGroup('Main genres', names.map((name) => ({ key: `g:${name}`, label: name }))));
      } else {
        prefs.genres = [];
      }
      SURPRISE_KEYWORD_GROUPS.forEach((group) => {
        list.appendChild(buildGroup(group.label, group.items.map((k) => ({ key: `k:${k.id}`, label: k.name }))));
      });
      this.refresh();
    },

    // dipanggil saat tipe (Both / Movies / TV Shows) berubah
    refresh() {
      options.forEach(({ input, option }, key) => {
        if (!key.startsWith('g:')) return;
        const name = key.slice(2);
        const available =
          prefs.type === 'both' || resolveSurpriseGenreIds(prefs.type, [name], genreData[prefs.type]).length > 0;
        if (available) delete option.dataset.unavailable;
        else option.dataset.unavailable = 'true';
        if (!available && input.checked) {
          input.checked = false;
          setSelected(key, false);
        }
      });
      applyFilter();
      renderSelection();
    },

    reset() {
      options.forEach(({ input }) => {
        input.checked = false;
      });
      close({ focusTrigger: false });
      this.refresh();
    },

    // centang ulang semua opsi sesuai prefs (dipakai preset suasana)
    syncFromPrefs() {
      options.forEach(({ input }, key) => {
        input.checked = isSelected(key);
      });
      close({ focusTrigger: false });
      this.refresh();
    },
  };
}

function openSurpriseDialog() {
  if (document.querySelector('.dialog--surprise')) return; // cegah dialog dobel

  const prefs = loadSurprisePrefs();
  const seenKeys = new Set(); // judul yang sudah muncul, biar "Try another" gak ngulang
  let genreData = { movie: [], tv: [] };

  const dialog = createDialog('dialog--surprise');

  // ---------- tampilan 1, form selera ----------
  const form = document.createElement('form');
  form.className = 'dialog__body';
  form.noValidate = true;
  form.appendChild(buildDialogHeader('Surprise Me', 'Tell us what you are in the mood for and we will pick something.'));

  // preset suasana: sekali klik langsung isi filter lalu memilih judul
  const moods = document.createElement('div');
  moods.className = 'surprise-moods';
  SURPRISE_MOODS.forEach((mood) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'surprise-mood';
    btn.textContent = mood.label;
    btn.title = mood.description;
    btn.setAttribute('aria-label', `${mood.label}: ${mood.description}`);
    btn.addEventListener('click', () => applyMood(mood));
    moods.appendChild(btn);
  });
  form.appendChild(buildSurpriseField('Quick moods', moods));

  const orDivider = document.createElement('p');
  orDivider.className = 'surprise-divider';
  orDivider.textContent = 'or set your own';
  form.appendChild(orDivider);

  // tipe, radio yang disembunyikan dan dibungkus label (gaya .segmented)
  const segmented = document.createElement('div');
  segmented.className = 'segmented';
  segmented.setAttribute('role', 'radiogroup');
  segmented.setAttribute('aria-label', 'Movies or TV shows');
  SURPRISE_TYPES.forEach((opt) => {
    const label = document.createElement('label');
    label.className = 'segmented__option';
    const radio = document.createElement('input');
    radio.type = 'radio';
    radio.name = 'surpriseType';
    radio.value = opt.value;
    radio.checked = prefs.type === opt.value;
    radio.addEventListener('change', () => {
      prefs.type = opt.value;
      genrePicker.refresh();
    });
    label.appendChild(radio);
    label.appendChild(document.createTextNode(opt.label));
    segmented.appendChild(label);
  });
  form.appendChild(buildSurpriseField('Type', segmented));

  const genrePicker = buildSurpriseGenrePicker(prefs);
  form.appendChild(
    buildSurpriseField('Genre', genrePicker.element, 'Pick as many as you like, a title only needs to match one.')
  );

  const durationSelect = buildSurpriseSelect(SURPRISE_DURATIONS, prefs.maxRuntime, 'Duration', (v) => {
    prefs.maxRuntime = v;
  });
  const ratingSelect = buildSurpriseSelect(SURPRISE_RATINGS, prefs.minRating, 'Minimum rating', (v) => {
    prefs.minRating = v;
  });
  const row = document.createElement('div');
  row.className = 'dialog__row';
  row.appendChild(buildSurpriseField('Duration', durationSelect));
  row.appendChild(buildSurpriseField('Minimum rating', ratingSelect));
  form.appendChild(row);
  const durationHint = document.createElement('p');
  durationHint.className = 'dialog__hint';
  durationHint.textContent = 'For TV shows the duration is the length of one episode.';
  form.appendChild(durationHint);

  const skipLabel = document.createElement('label');
  skipLabel.className = 'check';
  const skipInput = document.createElement('input');
  skipInput.type = 'checkbox';
  skipInput.checked = prefs.skipWatched;
  skipInput.addEventListener('change', () => {
    prefs.skipWatched = skipInput.checked;
  });
  skipLabel.appendChild(skipInput);
  skipLabel.appendChild(document.createTextNode('Skip titles I already marked as watched'));
  form.appendChild(skipLabel);

  const messageEl = document.createElement('p');
  messageEl.className = 'dialog__error';
  messageEl.setAttribute('role', 'alert');
  messageEl.hidden = true;
  form.appendChild(messageEl);

  const footer = document.createElement('div');
  footer.className = 'dialog__footer';

  const resetBtn = document.createElement('button');
  resetBtn.type = 'button';
  resetBtn.className = 'btn btn--ghost';
  resetBtn.textContent = 'Reset';

  const submitBtn = document.createElement('button');
  submitBtn.type = 'submit';
  submitBtn.className = 'btn btn--primary';
  submitBtn.textContent = 'Surprise me';

  footer.appendChild(resetBtn);
  footer.appendChild(submitBtn);
  form.appendChild(footer);

  const quizBanner = document.createElement('a');
  quizBanner.className = 'surprise-quiz-link';
  quizBanner.href = 'guess.html';
  quizBanner.textContent = 'Or test your memory: Guess the Movie →';
  form.appendChild(quizBanner);

  // ---------- tampilan 2, hasil ----------
  const resultView = document.createElement('div');
  resultView.className = 'dialog__body surprise-result';
  resultView.hidden = true;

  dialog.appendChild(form);
  dialog.appendChild(resultView);
  dialog.appendChild(buildDialogCloseButton(dialog)); // ditaruh terakhir supaya fokus awal tetap di form
  dialog.showModal();

  // ---------- genre ----------
  // disimpan supaya pemilihan (misal dari preset) menunggu daftar genre siap
  const genresReady = Promise.allSettled([fetchMovieGenres(), fetchTVGenres()]).then(([movieRes, tvRes]) => {
    genreData = {
      movie: movieRes.status === 'fulfilled' ? movieRes.value.genres || [] : [],
      tv: tvRes.status === 'fulfilled' ? tvRes.value.genres || [] : [],
    };
    genrePicker.setGenreData(genreData);
  });

  resetBtn.addEventListener('click', () => {
    Object.assign(prefs, SURPRISE_DEFAULT_PREFS, { genres: [], keywords: [] });
    segmented.querySelectorAll('input').forEach((radio) => {
      radio.checked = radio.value === prefs.type;
    });
    genrePicker.reset();
    durationSelect.value = prefs.maxRuntime;
    ratingSelect.value = prefs.minRating;
    skipInput.checked = prefs.skipWatched;
    showMessage('');
  });

  function applyMood(mood) {
    Object.assign(prefs, mood.prefs, {
      genres: [...mood.prefs.genres],
      keywords: [...mood.prefs.keywords],
    });
    segmented.querySelectorAll('input').forEach((radio) => {
      radio.checked = radio.value === prefs.type;
    });
    durationSelect.value = prefs.maxRuntime;
    ratingSelect.value = prefs.minRating;
    genrePicker.syncFromPrefs();
    form.requestSubmit();
  }

  // ---------- aksi ----------
  function showMessage(text) {
    messageEl.textContent = text;
    messageEl.hidden = !text;
  }

  // return judul yang terpilih, atau null kalau gagal (pesannya sudah ditampilkan)
  let picking = false;

  async function runPick() {
    if (picking) return null;
    picking = true;
    showMessage('');
    submitBtn.disabled = true;
    submitBtn.classList.add('is-loading');
    submitBtn.textContent = 'Picking...';
    saveSurprisePrefs(prefs);

    try {
      await genresReady;
      const pick = await pickSurprise(prefs, genreData, seenKeys);
      if (!pick) {
        showMessage(
          seenKeys.size > 0
            ? 'No more new matches for these filters. Try loosening them a bit.'
            : 'Nothing matched these filters. Try loosening them a bit.'
        );
        return null;
      }
      seenKeys.add(`${pick.type}:${pick.id}`);
      // simpan pilihan user saat judul ini dipilih, buat baris "Matches your pick"
      pick.wanted = {
        genreIds: resolveSurpriseGenreIds(pick.type, prefs.genres, genreData[pick.type]),
        keywordIds: [...prefs.keywords],
      };
      return pick;
    } catch (error) {
      console.error('Gagal memilih judul acak:', error);
      showMessage('Could not reach TMDB, please try again.');
      return null;
    } finally {
      picking = false;
      submitBtn.disabled = false;
      submitBtn.classList.remove('is-loading');
      submitBtn.textContent = 'Surprise me';
    }
  }

  function showForm() {
    resultView.hidden = true;
    form.hidden = false;
  }

  // ---------- riwayat hasil (buat tombol Previous / Next) ----------
  const history = [];
  let historyIndex = -1;

  function addToHistory(pick) {
    history.push(pick);
    historyIndex = history.length - 1;
    renderResult(pick);
  }

  function showHistory(index) {
    if (index < 0 || index >= history.length) return;
    historyIndex = index;
    renderResult(history[index]);
  }

  // setelah kartu diganti, fokus balik ke tombol navigasi yang sama,
  // atau ke tombol satunya kalau yang tadi sudah mentok (disabled)
  function focusHistoryNav(index) {
    const buttons = resultView.querySelectorAll('.surprise-card__nav-btn');
    const target = buttons[index] && !buttons[index].disabled ? buttons[index] : buttons[1 - index];
    target?.focus();
  }

  // trailer, provider, dan keyword diambil sekali per judul lalu disimpan di objeknya
  function loadExtras(pick) {
    if (!pick.extrasPromise) {
      pick.extrasPromise = fetchSurpriseExtras(pick.type, pick.id).catch((error) => {
        console.error('Gagal memuat info tambahan Surprise Me:', error);
        pick.extrasPromise = null; // boleh dicoba lagi kalau judul ini dibuka ulang
        return null;
      });
    }
    return pick.extrasPromise;
  }

  function buildIconButton(className, iconSvg, text) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = className;
    btn.insertAdjacentHTML('afterbegin', iconSvg);
    const label = document.createElement('span');
    label.textContent = text;
    btn.appendChild(label);
    return { btn, label };
  }

  const ICON_BOOKMARK =
    '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"></path></svg>';
  const ICON_PLAY =
    '<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z"></path></svg>';
  const ICON_CHEVRON_LEFT =
    '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="15 18 9 12 15 6"></polyline></svg>';
  const ICON_CHEVRON_RIGHT =
    '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="9 18 15 12 9 6"></polyline></svg>';

  // provider yang ditampilkan: negara ID dulu, kalau gak ada pakai US.
  // Streaming/gratis diutamakan, sewa/beli cuma kalau gak ada yang streaming.
  function pickProviders(results) {
    const country = ['ID', 'US'].find((code) =>
      ['flatrate', 'free', 'ads', 'rent', 'buy'].some((key) => (results[code]?.[key] || []).length > 0)
    );
    if (!country) return null;
    const data = results[country];
    const collect = (keys) => {
      const seen = new Set();
      const all = keys
        .flatMap((key) => data[key] || [])
        .filter((p) => (seen.has(p.provider_id) ? false : seen.add(p.provider_id)))
        .sort((a, b) => (a.display_priority ?? 99) - (b.display_priority ?? 99));
      // versi "... Amazon Channel" / "... Apple TV Channel" cuma langganan yang sama
      // lewat toko lain, jadi disembunyikan kalau masih ada pilihan lain
      const direct = all.filter((p) => !/channel/i.test(p.provider_name || ''));
      return (direct.length > 0 ? direct : all).slice(0, 6);
    };
    const streaming = collect(['flatrate', 'free', 'ads']);
    if (streaming.length > 0) return { country, label: 'Stream', providers: streaming, link: data.link };
    return { country, label: 'Rent or buy', providers: collect(['rent', 'buy']), link: data.link };
  }

  function renderResult(pick) {
    resultView.textContent = '';

    const detailUrl = `detail.html?id=${pick.id}&type=${pick.type}`;

    // backdrop judul diredupkan di belakang kartu, biar terasa "sinematik"
    const card = document.createElement('div');
    card.className = 'surprise-card';
    if (pick.backdropPath) {
      const backdrop = document.createElement('img');
      backdrop.className = 'surprise-card__backdrop';
      backdrop.src = getImageUrl(pick.backdropPath, 'backdropSmall');
      backdrop.alt = '';
      backdrop.addEventListener('error', () => backdrop.remove());
      card.appendChild(backdrop);
    }

    // baris atas: judul kecil + navigasi riwayat (kalau sudah lebih dari satu)
    const topBar = document.createElement('div');
    topBar.className = 'surprise-card__top';
    const eyebrow = document.createElement('p');
    eyebrow.className = 'surprise-card__eyebrow';
    eyebrow.textContent = 'Tonight, how about…';
    topBar.appendChild(eyebrow);

    if (history.length > 1) {
      const nav = document.createElement('div');
      nav.className = 'surprise-card__nav';
      const prevBtn = document.createElement('button');
      prevBtn.type = 'button';
      prevBtn.className = 'surprise-card__nav-btn';
      prevBtn.setAttribute('aria-label', 'Previous pick');
      prevBtn.innerHTML = ICON_CHEVRON_LEFT;
      prevBtn.disabled = historyIndex === 0;
      prevBtn.addEventListener('click', () => {
        showHistory(historyIndex - 1);
        focusHistoryNav(0);
      });
      const position = document.createElement('span');
      position.className = 'surprise-card__position';
      position.textContent = `${historyIndex + 1} / ${history.length}`;
      position.setAttribute('aria-label', `Pick ${historyIndex + 1} of ${history.length}`);
      const nextBtn = document.createElement('button');
      nextBtn.type = 'button';
      nextBtn.className = 'surprise-card__nav-btn';
      nextBtn.setAttribute('aria-label', 'Next pick');
      nextBtn.innerHTML = ICON_CHEVRON_RIGHT;
      nextBtn.disabled = historyIndex === history.length - 1;
      nextBtn.addEventListener('click', () => {
        showHistory(historyIndex + 1);
        focusHistoryNav(1);
      });
      nav.append(prevBtn, position, nextBtn);
      topBar.appendChild(nav);
    }
    card.appendChild(topBar);

    const posterLink = document.createElement('a');
    posterLink.className = 'surprise-result__poster';
    posterLink.href = detailUrl;
    posterLink.setAttribute('aria-label', `${pick.title}, view details`);
    const img = document.createElement('img');
    img.src = getImageUrl(pick.posterPath, 'posterSmall');
    img.alt = '';
    attachImageFallback(img);
    posterLink.appendChild(img);

    const info = document.createElement('div');
    info.className = 'surprise-result__info';

    const title = document.createElement('h3');
    title.className = 'surprise-result__title';
    title.textContent = pick.title;

    // baris info singkat: tipe, tahun, rating
    const meta = document.createElement('div');
    meta.className = 'surprise-result__meta';
    const typeTag = document.createElement('span');
    typeTag.className = 'surprise-result__type';
    typeTag.textContent = pick.type === 'movie' ? 'Movie' : 'TV Show';
    meta.appendChild(typeTag);
    if (pick.year && pick.year !== '-') {
      const year = document.createElement('span');
      year.textContent = pick.year;
      meta.appendChild(year);
    }
    if (pick.rating) {
      const rating = document.createElement('span');
      rating.className = 'surprise-result__rating';
      rating.setAttribute('aria-label', `Rated ${formatRating(pick.rating)} out of 10`);
      rating.innerHTML =
        '<svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"></path></svg>';
      rating.appendChild(document.createTextNode(formatRating(pick.rating)));
      meta.appendChild(rating);
    }

    info.appendChild(title);
    info.appendChild(meta);

    // genre judul ini (maksimal 3), yang cocok sama pilihan user ditandai
    const wanted = pick.wanted || { genreIds: [], keywordIds: [] };
    const genreLookup = new Map(genreData[pick.type].map((g) => [g.id, g.name]));
    const chosenIds = new Set(wanted.genreIds);
    const pickGenres = pick.genreIds.filter((id) => genreLookup.has(id)).slice(0, 3);
    if (pickGenres.length > 0) {
      const tags = document.createElement('ul');
      tags.className = 'surprise-result__genres';
      tags.setAttribute('aria-label', 'Genres');
      pickGenres.forEach((id) => {
        const tag = document.createElement('li');
        tag.textContent = genreLookup.get(id);
        if (chosenIds.has(id)) tag.classList.add('is-match');
        tags.appendChild(tag);
      });
      info.appendChild(tags);
    }

    // "Matches your pick": genre langsung ketahuan, subgenre (keyword) setelah info tambahan dimuat
    const matchLine = document.createElement('p');
    matchLine.className = 'surprise-result__match';
    matchLine.hidden = true;
    info.appendChild(matchLine);
    const genreMatches = pick.genreIds.filter((id) => chosenIds.has(id)).map((id) => genreLookup.get(id));
    function renderMatches(keywordMatches = []) {
      const names = [...new Set([...genreMatches, ...keywordMatches])];
      matchLine.hidden = names.length === 0;
      matchLine.textContent = '';
      if (names.length === 0) return;
      matchLine.insertAdjacentHTML(
        'afterbegin',
        '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"></polyline></svg>'
      );
      matchLine.appendChild(document.createTextNode(`Matches your pick: ${names.join(', ')}`));
    }
    renderMatches();

    const overview = document.createElement('p');
    overview.className = 'surprise-result__overview';
    overview.textContent = pick.overview || 'No description available yet.';
    info.appendChild(overview);

    const resultRow = document.createElement('div');
    resultRow.className = 'surprise-result__row';
    resultRow.appendChild(posterLink);
    resultRow.appendChild(info);
    card.appendChild(resultRow);

    // ---------- aksi cepat: watchlist + trailer ----------
    const quick = document.createElement('div');
    quick.className = 'surprise-result__quick';

    const watchlistItem = {
      id: pick.id,
      type: pick.type,
      title: pick.title,
      posterPath: pick.posterPath,
      rating: pick.rating,
      year: pick.year,
    };
    const { btn: watchBtn, label: watchLabel } = buildIconButton('surprise-action', ICON_BOOKMARK, '');
    function syncWatchBtn() {
      const saved = isInWatchlist(pick.id, pick.type);
      watchBtn.classList.toggle('is-active', saved);
      watchBtn.setAttribute('aria-pressed', String(saved));
      watchLabel.textContent = saved ? 'In Watchlist' : 'Add to Watchlist';
    }
    syncWatchBtn();
    watchBtn.addEventListener('click', async () => {
      watchBtn.disabled = true;
      try {
        await toggleWatchlist(watchlistItem);
      } catch (error) {
        console.error('Gagal mengubah watchlist:', error);
        showToast('Could not update your Watchlist, please try again');
      } finally {
        watchBtn.disabled = false;
        syncWatchBtn();
      }
    });

    const { btn: trailerBtn, label: trailerLabel } = buildIconButton('surprise-action', ICON_PLAY, 'Trailer');
    trailerBtn.disabled = true;
    trailerBtn.setAttribute('aria-expanded', 'false');
    quick.append(watchBtn, trailerBtn);
    card.appendChild(quick);

    const trailerWrap = document.createElement('div');
    trailerWrap.className = 'surprise-result__trailer';
    trailerWrap.hidden = true;
    card.appendChild(trailerWrap);

    // ---------- tempat nonton ----------
    const where = document.createElement('div');
    where.className = 'surprise-result__where';
    const whereLabel = document.createElement('p');
    whereLabel.className = 'surprise-result__where-label';
    whereLabel.textContent = 'Where to watch';
    const whereBody = document.createElement('div');
    whereBody.className = 'surprise-result__providers is-loading';
    whereBody.setAttribute('aria-busy', 'true');
    for (let i = 0; i < 3; i += 1) {
      const skeleton = document.createElement('span');
      skeleton.className = 'surprise-result__provider-skeleton';
      whereBody.appendChild(skeleton);
    }
    where.append(whereLabel, whereBody);
    card.appendChild(where);

    resultView.appendChild(card);

    loadExtras(pick).then((extras) => {
      if (!card.isConnected) return; // kartunya sudah diganti judul lain atau dialog ditutup

      // subgenre yang cocok
      const keywordList = extras?.keywords?.keywords || extras?.keywords?.results || [];
      const keywordNames = new Map(SURPRISE_KEYWORD_GROUPS.flatMap((g) => g.items).map((k) => [k.id, k.name]));
      const wantedKeywords = new Set(wanted.keywordIds);
      renderMatches(keywordList.filter((k) => wantedKeywords.has(k.id)).map((k) => keywordNames.get(k.id)));

      // trailer YouTube resmi, teaser kalau trailer gak ada
      const videos = extras?.videos?.results || [];
      const trailer =
        videos.find((v) => v.site === 'YouTube' && v.type === 'Trailer') ||
        videos.find((v) => v.site === 'YouTube' && v.type === 'Teaser');
      if (trailer) {
        trailerBtn.disabled = false;
        trailerBtn.addEventListener('click', () => {
          const opening = trailerWrap.hidden;
          trailerWrap.textContent = ''; // hentikan video saat ditutup
          if (opening) {
            const iframe = document.createElement('iframe');
            iframe.src = `https://www.youtube.com/embed/${encodeURIComponent(trailer.key)}?autoplay=1`;
            iframe.title = `${pick.title} trailer`;
            iframe.allow = 'autoplay; encrypted-media; picture-in-picture';
            iframe.allowFullscreen = true;
            trailerWrap.appendChild(iframe);
          }
          trailerWrap.hidden = !opening;
          trailerBtn.setAttribute('aria-expanded', String(opening));
          trailerLabel.textContent = opening ? 'Hide trailer' : 'Trailer';
        });
      } else {
        trailerLabel.textContent = extras ? 'No trailer' : 'Trailer';
      }

      // provider streaming
      whereBody.classList.remove('is-loading');
      whereBody.removeAttribute('aria-busy');
      whereBody.textContent = '';
      const providers = extras ? pickProviders(extras['watch/providers']?.results || {}) : null;
      if (!providers) {
        whereLabel.textContent = 'Where to watch';
        const none = document.createElement('p');
        none.className = 'surprise-result__where-empty';
        none.textContent = extras ? 'Not on streaming services we know of yet.' : 'Could not load streaming info.';
        whereBody.appendChild(none);
        return;
      }
      whereLabel.textContent = `${providers.label} in ${getCountryDisplayName(providers.country)}`;
      providers.providers.forEach((provider) => {
        const url = buildProviderWatchUrl(provider, pick.title, providers.link);
        const tile = document.createElement(url ? 'a' : 'span');
        tile.className = 'surprise-result__provider';
        tile.title = provider.provider_name;
        tile.setAttribute('aria-label', `${provider.provider_name}${url ? ', opens in a new tab' : ''}`);
        if (url) {
          tile.href = url;
          tile.target = '_blank';
          tile.rel = 'noopener noreferrer';
        }
        const logo = document.createElement('img');
        logo.src = getImageUrl(provider.logo_path, 'providerLogo');
        logo.alt = '';
        logo.loading = 'lazy';
        tile.appendChild(logo);
        whereBody.appendChild(tile);
      });
    });

    const resultFooter = document.createElement('div');
    resultFooter.className = 'dialog__footer surprise-result__footer';

    const backBtn = document.createElement('button');
    backBtn.type = 'button';
    backBtn.className = 'btn btn--ghost';
    backBtn.textContent = 'Change filters';
    backBtn.addEventListener('click', showForm);

    const againBtn = document.createElement('button');
    againBtn.type = 'button';
    againBtn.className = 'btn btn--outline';
    againBtn.textContent = 'Try another';
    againBtn.addEventListener('click', async () => {
      againBtn.disabled = true;
      againBtn.textContent = 'Picking...';
      const next = await runPick();
      if (next) addToHistory(next);
      else showForm(); // gagal atau habis, balik ke form supaya pesannya kelihatan
    });

    const openLink = document.createElement('a');
    openLink.className = 'btn btn--primary';
    openLink.href = detailUrl;
    openLink.textContent = 'View details';

    resultFooter.appendChild(backBtn);
    resultFooter.appendChild(againBtn);
    resultFooter.appendChild(openLink);
    resultView.appendChild(resultFooter);

    form.hidden = true;
    resultView.hidden = false;
    if (!resultView.contains(document.activeElement)) openLink.focus();
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    genrePicker.close({ focusTrigger: false });
    const pick = await runPick();
    if (pick) addToHistory(pick);
  });
}

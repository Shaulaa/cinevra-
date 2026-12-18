/* =========================================================
  CINEVRA - js/main.js
   Kode yang dipakai bersama di SEMUA halaman:
   - navbar (menu mobile + link aktif)
   - watchlist (simpan/hapus/cek via localStorage)
   - toast notifikasi kecil
   - fungsi format (tahun, runtime, rating)
   - navbar search -> redirect ke search.html?q=...

   File ini di-load DUA sebelum home.js/movies.js/dst,
   supaya fungsi-fungsi di bawah bisa langsung dipakai.
   ========================================================= */


const INFINITE_SCROLL_STORAGE_KEY = 'cinevra_infinite_scroll';

/* =========================================================
   NAVBAR
   ========================================================= */

/**
 * Membuka/menutup menu navbar versi mobile (hamburger).
 */
function initNavbarToggle() {
  const toggleBtn = document.getElementById('navToggle');
  const links = document.querySelector('.navbar__links');
  const backdrop = document.getElementById('navBackdrop');
  if (!toggleBtn || !links) return;

  toggleBtn.addEventListener('click', () => {
    const opening = !links.classList.contains('is-open');
    closeMobileSearch(); // biar cuma satu panel yang kebuka dalam satu waktu
    links.classList.toggle('is-open', opening);
    toggleBtn.classList.toggle('is-open', opening);
    toggleBtn.setAttribute('aria-expanded', String(opening));
    toggleBtn.setAttribute('aria-label', opening ? 'Close menu' : 'Open menu');
    updateNavBackdrop();
  });

  // tutup menu saat salah satu link diklik (khusus tampilan mobile)
  links.querySelectorAll('a').forEach((link) => {
    link.addEventListener('click', () => closeMobileMenu());
  });

  if (backdrop) {
    backdrop.addEventListener('click', () => {
      closeMobileMenu();
      closeMobileSearch();
    });
  }
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && links.classList.contains('is-open')) {
      closeMobileMenu();
      toggleBtn.focus();
    }
  });
}

function closeMobileMenu() {
  const toggleBtn = document.getElementById('navToggle');
  const links = document.querySelector('.navbar__links');
  if (!toggleBtn || !links) return;
  links.classList.remove('is-open');
  toggleBtn.classList.remove('is-open');
  toggleBtn.setAttribute('aria-expanded', 'false');
  toggleBtn.setAttribute('aria-label', 'Open menu');
  updateNavBackdrop();
}

function closeMobileSearch() {
  const form = document.querySelector('.navbar__search');
  if (!form) return;
  form.classList.remove('is-mobile-open');
  updateNavBackdrop();
}

/**
 * Backdrop gelap cuma nyala kalau salah satu dari menu hamburger
 * atau search mobile lagi kebuka.
 */
function updateNavBackdrop() {
  const backdrop = document.getElementById('navBackdrop');
  if (!backdrop) return;
  const links = document.querySelector('.navbar__links');
  const search = document.querySelector('.navbar__search');
  const anyOpen =
    (links && links.classList.contains('is-open')) ||
    (search && search.classList.contains('is-mobile-open'));
  backdrop.classList.toggle('is-open', Boolean(anyOpen));
}

/**
 * Tombol search khusus tampilan mobile: buka/tutup search bar
 * yang melayang di bawah navbar (di desktop, search box selalu tampil
 * jadi tombol ini disembunyikan lewat CSS).
 */
function initMobileSearchToggle() {
  const btn = document.getElementById('mobileSearchBtn');
  const form = document.querySelector('.navbar__search');
  const closeBtn = document.getElementById('searchCloseBtn');
  if (!btn || !form) return;

  const input = form.querySelector('input');
  const resultsBox = form.querySelector('.navbar__search-results');

  btn.addEventListener('click', () => {
    const opening = !form.classList.contains('is-mobile-open');
    closeMobileMenu(); // biar cuma satu panel yang kebuka dalam satu waktu
    form.classList.toggle('is-mobile-open', opening);
    updateNavBackdrop();

    if (opening && input) {
      setTimeout(() => input.focus(), 60); // nunggu transisi buka kelar dulu
    }
  });

  if (closeBtn) {
    closeBtn.addEventListener('click', (event) => {
      event.stopPropagation();
      closeMobileSearch();
      form.classList.remove('has-value');
      if (input) {
        input.value = '';
        input.blur();
      }
      if (resultsBox) {
        resultsBox.classList.remove('is-open');
        resultsBox.innerHTML = '';
      }
    });
  }
}

/**
 * Shortcut pencarian global: tekan '/' atau Ctrl+K / Cmd+K dari halaman
 * mana aja buat langsung fokus ke kotak search di navbar.
 */
function initSearchShortcut() {
  const form = document.querySelector('.navbar__search');
  const input = form && form.querySelector('input');
  if (!form || !input) return;

  input.setAttribute('aria-keyshortcuts', '/ Control+K');

  // pasang petunjuk <kbd>/</kbd> halus di sisi kanan kotak search desktop
  if (!form.querySelector('.navbar__search-kbd')) {
    const kbd = document.createElement('kbd');
    kbd.className = 'navbar__search-kbd';
    kbd.setAttribute('aria-hidden', 'true');
    kbd.textContent = '/';
    const closeBtn = form.querySelector('.navbar__search-close');
    if (closeBtn && closeBtn.parentNode === form) {
      form.insertBefore(kbd, closeBtn);
    } else {
      form.appendChild(kbd);
    }
  }

  const syncHasValue = () => {
    form.classList.toggle('has-value', Boolean(input.value));
  };
  syncHasValue();
  input.addEventListener('input', syncHasValue);

  document.addEventListener('keydown', (event) => {
    const isSlash = event.key === '/' && !event.ctrlKey && !event.metaKey && !event.altKey;
    const isCmdK =
      (event.ctrlKey || event.metaKey) &&
      !event.altKey &&
      typeof event.key === 'string' &&
      event.key.toLowerCase() === 'k';

    if (!isSlash && !isCmdK) return;
    if (isEditableElement(event.target) || isEditableElement(document.activeElement)) return;
    if (document.querySelector('dialog[open]')) return;

    event.preventDefault();

    if (typeof closeActiveCardMenu === 'function') {
      closeActiveCardMenu();
    }

    const navbar = document.querySelector('.navbar');
    if (navbar) navbar.classList.remove('navbar--hidden');

    const mobileBtn = document.querySelector('.navbar__mobile-search-btn') || document.getElementById('mobileSearchBtn');
    const isMobile = Boolean(
      mobileBtn &&
      typeof getComputedStyle === 'function' &&
      getComputedStyle(mobileBtn).display !== 'none'
    );

    if (isMobile) {
      if (!form.classList.contains('is-mobile-open')) {
        closeMobileMenu();
        form.classList.add('is-mobile-open');
        updateNavBackdrop();
      }
      input.focus();
      return;
    }

    input.focus();
    if (input.value && typeof input.select === 'function') {
      input.select();
    }
  });
}

function isEditableElement(el) {
  if (!el || typeof el !== 'object') return false;
  const tag = typeof el.tagName === 'string' ? el.tagName.toUpperCase() : '';
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (el.isContentEditable) return true;
  if (typeof el.getAttribute === 'function' && el.getAttribute('contenteditable') === 'true') return true;
  if (typeof el.closest === 'function' && el.closest('[contenteditable="true"]')) return true;
  return false;
}

const SUPPORTED_LANGUAGE_META = [
  { code: 'en-US', shortLabel: 'EN', fullName: 'English' },
  { code: 'id-ID', shortLabel: 'ID', fullName: 'Indonesian' },
];

function switchContentLanguage(code, fullName) {
  const currentLang = typeof getPreferredLanguage === 'function' ? getPreferredLanguage() : 'en-US';
  if (currentLang === code) return false;

  if (typeof setPreferredLanguage === 'function') {
    const saved = setPreferredLanguage(code);
    if (!saved) return false;
  }

  if (typeof document !== 'undefined' && typeof document.querySelectorAll === 'function') {
    document.querySelectorAll('.lang-toggle__btn').forEach((itemBtn) => {
      const selected = itemBtn.getAttribute('data-lang') === code;
      itemBtn.classList.toggle('is-active', selected);
      itemBtn.setAttribute('aria-pressed', String(selected));
    });
  }

  if (typeof showToast === 'function') {
    showToast(`Content language set to ${fullName}`);
  }

  if (typeof window !== 'undefined' && window.location && typeof window.location.reload === 'function') {
    window.location.reload();
  }
  return true;
}

function buildLanguageToggleGroup() {
  const activeLang = typeof getPreferredLanguage === 'function' ? getPreferredLanguage() : 'en-US';

  const group = document.createElement('div');
  group.className = 'lang-toggle';
  group.setAttribute('role', 'group');
  group.setAttribute('aria-label', 'Content language');

  SUPPORTED_LANGUAGE_META.forEach(({ code, shortLabel, fullName }) => {
    const btn = document.createElement('button');
    const isActive = activeLang === code;
    btn.type = 'button';
    btn.className = `lang-toggle__btn${isActive ? ' is-active' : ''}`;
    btn.textContent = shortLabel;
    btn.setAttribute('data-lang', code);
    btn.setAttribute('aria-pressed', String(isActive));
    btn.setAttribute('aria-label', `Content language: ${fullName}`);
    btn.title = `${fullName} content`;

    btn.addEventListener('click', () => {
      const switched = switchContentLanguage(code, fullName);
      if (switched) {
        // sinkronkan tombol dalam grup ini juga (berguna untuk mock DOM tanpa querySelectorAll global)
        group.querySelectorAll('.lang-toggle__btn').forEach((itemBtn) => {
          const selected = itemBtn === btn;
          itemBtn.classList.toggle('is-active', selected);
          itemBtn.setAttribute('aria-pressed', String(selected));
        });
      }
    });

    group.appendChild(btn);
  });

  return group;
}

/**
 * Pasang kontrol pilihan bahasa konten TMDB (EN / ID) di footer supaya
 * muncul rapi di semua halaman tanpa bikin navbar jadi sesak.
 */
function initLanguageToggle() {
  const footerLinks = document.querySelector('.site-footer__links');
  if (!footerLinks || footerLinks.querySelector('.lang-toggle')) return;

  footerLinks.appendChild(buildLanguageToggleGroup());
}

/**
 * Bangun blok kontrol preferensi (Language EN|ID, Theme Dark/OLED/Light,
 * dan Spoiler-Free Mode) yang dipasang di dalam dropdown Akun & drawer mobile,
 * sehingga navbar utama tetap bersih tanpa tombol setting terpisah.
 */
function buildPreferencesControls() {
  const block = document.createElement('div');
  block.className = 'prefs-block';

  // Baris 1: Bahasa EN | ID
  const langRow = document.createElement('div');
  langRow.className = 'navbar__prefs-row';
  const langLabel = document.createElement('span');
  langLabel.className = 'navbar__prefs-label';
  langLabel.textContent = 'Language';
  langRow.appendChild(langLabel);
  langRow.appendChild(buildLanguageToggleGroup());
  block.appendChild(langRow);

  // Baris 2: Tema (Dark / OLED / Light)
  const themeSection = document.createElement('div');
  themeSection.className = 'navbar__prefs-section';
  const themeLabel = document.createElement('span');
  themeLabel.className = 'navbar__prefs-label';
  themeLabel.textContent = 'Theme';

  const themeGroup = document.createElement('div');
  themeGroup.className = 'prefs-segmented';
  themeGroup.setAttribute('role', 'group');
  themeGroup.setAttribute('aria-label', 'Theme');

  const themes = [
    { id: 'dark', label: 'Dark' },
    { id: 'oled', label: 'OLED' },
    { id: 'light', label: 'Light' },
  ];
  const currentTheme = typeof getPreferredTheme === 'function' ? getPreferredTheme() : 'dark';

  themes.forEach(({ id, label }) => {
    const btn = document.createElement('button');
    const isActive = currentTheme === id;
    btn.type = 'button';
    btn.className = `prefs-segmented__btn${isActive ? ' is-active' : ''}`;
    btn.textContent = label;
    btn.setAttribute('data-theme-choice', id);
    btn.setAttribute('aria-pressed', String(isActive));

    btn.addEventListener('click', (event) => {
      event.stopPropagation();
      if (typeof setPreferredTheme === 'function') {
        const saved = setPreferredTheme(id);
        if (!saved) return;
      }
      if (typeof document !== 'undefined' && typeof document.querySelectorAll === 'function') {
        document.querySelectorAll('.prefs-segmented__btn').forEach((itemBtn) => {
          const selected = itemBtn.getAttribute('data-theme-choice') === id;
          itemBtn.classList.toggle('is-active', selected);
          itemBtn.setAttribute('aria-pressed', String(selected));
        });
      }
      themeGroup.querySelectorAll('.prefs-segmented__btn').forEach((itemBtn) => {
        const selected = itemBtn === btn;
        itemBtn.classList.toggle('is-active', selected);
        itemBtn.setAttribute('aria-pressed', String(selected));
      });
      if (typeof showToast === 'function') {
        showToast(`Theme set to ${label}`);
      }
    });

    themeGroup.appendChild(btn);
  });

  themeSection.appendChild(themeLabel);
  themeSection.appendChild(themeGroup);
  block.appendChild(themeSection);

  // Baris 3: Spoiler-Free Mode
  const spoilerLabel = document.createElement('label');
  spoilerLabel.className = 'navbar__prefs-toggle-row';

  const spoilerCopy = document.createElement('span');
  spoilerCopy.className = 'navbar__prefs-toggle-copy';
  const spoilerTitle = document.createElement('span');
  spoilerTitle.className = 'navbar__prefs-label';
  spoilerTitle.textContent = 'Spoiler-Free Mode';
  const spoilerDesc = document.createElement('span');
  spoilerDesc.className = 'navbar__prefs-desc';
  spoilerDesc.textContent = 'Blur synopses & hide ratings until clicked';
  spoilerCopy.appendChild(spoilerTitle);
  spoilerCopy.appendChild(spoilerDesc);

  const spoilerSwitch = document.createElement('span');
  spoilerSwitch.className = 'prefs-switch';
  const spoilerInput = document.createElement('input');
  spoilerInput.type = 'checkbox';
  spoilerInput.className = 'prefs-spoiler-input';
  spoilerInput.checked = typeof isSpoilerFreeEnabled === 'function' ? isSpoilerFreeEnabled() : false;
  const spoilerTrack = document.createElement('span');
  spoilerTrack.className = 'prefs-switch__track';
  spoilerTrack.setAttribute('aria-hidden', 'true');
  spoilerSwitch.appendChild(spoilerInput);
  spoilerSwitch.appendChild(spoilerTrack);

  spoilerInput.addEventListener('change', () => {
    const enabled = spoilerInput.checked;
    if (typeof setSpoilerFreeEnabled === 'function') {
      setSpoilerFreeEnabled(enabled);
    }
    if (typeof document !== 'undefined' && typeof document.querySelectorAll === 'function') {
      document.querySelectorAll('.prefs-spoiler-input').forEach((cb) => {
        cb.checked = enabled;
      });
      document.querySelectorAll('[data-spoiler-revealed]').forEach((el) => {
        el.removeAttribute('data-spoiler-revealed');
      });
    }
    if (typeof showToast === 'function') {
      showToast(enabled ? 'Spoiler-free mode enabled' : 'Spoiler-free mode disabled');
    }
  });

  spoilerLabel.appendChild(spoilerCopy);
  spoilerLabel.appendChild(spoilerSwitch);
  block.appendChild(spoilerLabel);

  // Baris 4: Kerapatan Grid Poster (Comfortable / Compact)
  const densitySection = document.createElement('div');
  densitySection.className = 'navbar__prefs-section';
  const densityLabel = document.createElement('span');
  densityLabel.className = 'navbar__prefs-label';
  densityLabel.textContent = 'Poster grid';

  const densityGroup = document.createElement('div');
  densityGroup.className = 'prefs-segmented prefs-segmented--two';
  densityGroup.setAttribute('role', 'group');
  densityGroup.setAttribute('aria-label', 'Poster grid');

  const densities = [
    { id: 'comfortable', label: 'Comfortable' },
    { id: 'compact', label: 'Compact' },
  ];
  const currentDensity = typeof getPreferredGridDensity === 'function' ? getPreferredGridDensity() : 'comfortable';

  densities.forEach(({ id, label }) => {
    const btn = document.createElement('button');
    const isActive = currentDensity === id;
    btn.type = 'button';
    btn.className = `prefs-segmented__btn${isActive ? ' is-active' : ''}`;
    btn.textContent = label;
    btn.setAttribute('data-density-choice', id);
    btn.setAttribute('aria-pressed', String(isActive));

    btn.addEventListener('click', (event) => {
      event.stopPropagation();
      if (typeof setPreferredGridDensity === 'function') {
        const saved = setPreferredGridDensity(id);
        if (!saved) return;
      }
      if (typeof document !== 'undefined' && typeof document.querySelectorAll === 'function') {
        document.querySelectorAll('[data-density-choice]').forEach((itemBtn) => {
          const selected = itemBtn.getAttribute('data-density-choice') === id;
          itemBtn.classList.toggle('is-active', selected);
          itemBtn.setAttribute('aria-pressed', String(selected));
        });
      }
      densityGroup.querySelectorAll('.prefs-segmented__btn').forEach((itemBtn) => {
        const selected = itemBtn === btn;
        itemBtn.classList.toggle('is-active', selected);
        itemBtn.setAttribute('aria-pressed', String(selected));
      });
      if (typeof showToast === 'function') {
        showToast(`Grid set to ${label}`);
      }
    });

    densityGroup.appendChild(btn);
  });

  densitySection.appendChild(densityLabel);
  densitySection.appendChild(densityGroup);
  block.appendChild(densitySection);

  // Baris 5: Tombol pintasan Keyboard Shortcuts (?)
  const shortcutsBtn = document.createElement('button');
  shortcutsBtn.type = 'button';
  shortcutsBtn.className = 'navbar__prefs-shortcut-btn';
  const shortcutsText = document.createElement('span');
  shortcutsText.textContent = 'Keyboard shortcuts';
  const shortcutsKbd = document.createElement('kbd');
  shortcutsKbd.className = 'shortcuts-kbd';
  shortcutsKbd.textContent = '?';
  shortcutsBtn.append(shortcutsText, shortcutsKbd);
  shortcutsBtn.addEventListener('click', (event) => {
    event.stopPropagation();
    if (typeof closeMobileMenu === 'function') closeMobileMenu();
    openShortcutsDialog();
  });
  block.appendChild(shortcutsBtn);

  return block;
}

const CINEVRA_SHORTCUTS = [
  { keys: ['/', 'Ctrl + K'], desc: 'Focus search from anywhere' },
  { keys: ['?'], desc: 'Show keyboard shortcuts' },
  { keys: ['Esc'], desc: 'Close modal, menu, or search dropdown' },
  { keys: ['←', '→'], desc: 'Browse gallery lightbox or tabs' },
  { keys: ['1–4'], desc: 'Pick answer option in Guess the Movie' },
];

/**
 * Dialog daftar shortcut keyboard (pintasan) dengan tombol tutup X.
 */
function openShortcutsDialog() {
  if (typeof document === 'undefined' || typeof createDialog !== 'function') return;
  if (document.querySelector('.dialog--shortcuts')) return;

  const dialog = createDialog('dialog--small dialog--shortcuts');
  const body = document.createElement('div');
  body.className = 'dialog__body';
  body.appendChild(buildDialogHeader('Keyboard shortcuts', 'Navigate Cinevra faster with your keyboard.'));

  const list = document.createElement('ul');
  list.className = 'shortcuts-list';
  CINEVRA_SHORTCUTS.forEach((entry) => {
    const row = document.createElement('li');
    row.className = 'shortcuts-row';

    const keysWrap = document.createElement('span');
    keysWrap.className = 'shortcuts-row__keys';
    entry.keys.forEach((keyLabel) => {
      const kbd = document.createElement('kbd');
      kbd.className = 'shortcuts-kbd';
      kbd.textContent = keyLabel;
      keysWrap.appendChild(kbd);
    });

    const desc = document.createElement('span');
    desc.className = 'shortcuts-row__desc';
    desc.textContent = entry.desc;

    row.append(keysWrap, desc);
    list.appendChild(row);
  });
  body.appendChild(list);

  const footer = document.createElement('div');
  footer.className = 'dialog__footer';
  const doneBtn = document.createElement('button');
  doneBtn.type = 'button';
  doneBtn.className = 'btn btn--primary';
  doneBtn.textContent = 'Done';
  doneBtn.addEventListener('click', () => dialog.close());
  footer.appendChild(doneBtn);
  body.appendChild(footer);

  dialog.appendChild(body);
  dialog.appendChild(buildDialogCloseButton(dialog));
  dialog.showModal();
  if (typeof getPreferredLanguage === 'function' && getPreferredLanguage() === 'id-ID') {
    translateSubtreeToId(dialog);
  }
}

function initShortcutsModal() {
  if (typeof document === 'undefined' || typeof document.addEventListener !== 'function') return;
  document.addEventListener('keydown', (event) => {
    const isQuestion = event.key === '?' && !event.ctrlKey && !event.metaKey && !event.altKey;
    if (!isQuestion) return;
    if (isEditableElement(event.target) || isEditableElement(document.activeElement)) return;
    if (document.querySelector('dialog[open]')) return;

    event.preventDefault();
    if (typeof closeActiveCardMenu === 'function') closeActiveCardMenu();
    openShortcutsDialog();
  });
}

if (typeof window !== 'undefined') {
  window.buildPreferencesControls = buildPreferencesControls;
}

/**
 * Pasang kontrol Display & Language di dalam dropdown Akun (desktop) dan
 * di bagian bawah drawer menu mobile, tanpa menambah tombol baru di navbar.
 */
function initNavbarPreferences() {
  if (typeof document === 'undefined') return;

  // Isi slot preferensi di dropdown Akun jika sudah di-mount oleh cloud-store.js
  const accountPrefs = document.querySelector('[data-account-prefs]');
  if (accountPrefs && !accountPrefs.querySelector('.prefs-block')) {
    accountPrefs.appendChild(buildPreferencesControls());
  }

  // Di layar mobile (#accountSlot disembunyikan), tampilkan rapi di bawah drawer menu
  const navLinks = document.querySelector('.navbar__links');
  if (navLinks && !navLinks.querySelector('.navbar__prefs-mobile')) {
    const mobileWrap = document.createElement('div');
    mobileWrap.className = 'navbar__prefs-mobile';

    const mobileTitle = document.createElement('span');
    mobileTitle.className = 'navbar__prefs-mobile-title';
    mobileTitle.textContent = 'Display & Language';

    mobileWrap.appendChild(mobileTitle);
    mobileWrap.appendChild(buildPreferencesControls());
    navLinks.appendChild(mobileWrap);
  }
}

const SPOILER_MASK_SELECTORS = [
  '.hero__overview',
  '.hero__rating',
  '.detail-info__overview',
  '.detail-info__tagline',
  '.detail-info__rating',
  '.quick-preview__overview',
  '.quick-preview__rating',
  '.surprise-result__overview',
  '.surprise-result__rating',
  '.episode-card__overview',
  '.review-card__content',
  '.movie-card__rating',
].join(', ');

/**
 * Saat Spoiler-Free Mode aktif, klik pada elemen sinopsis atau rating
 * yang sedang diburamkan akan membuka elemen tersebut saja.
 */
function initSpoilerFreeReveal() {
  if (typeof document === 'undefined' || typeof document.addEventListener !== 'function') return;

  document.addEventListener('click', (event) => {
    if (!document.documentElement || document.documentElement.getAttribute('data-spoiler-free') !== 'true') {
      return;
    }
    const target = event.target;
    if (!target || typeof target.closest !== 'function') return;
    const masked = target.closest(SPOILER_MASK_SELECTORS);
    if (!masked) return;
    if (masked.getAttribute('data-spoiler-revealed') === 'true') return;

    masked.setAttribute('data-spoiler-revealed', 'true');
    if (masked.classList && masked.classList.contains('movie-card__rating')) {
      event.preventDefault();
      event.stopPropagation();
    }
  });
}

// Kamus terjemahan UI Bahasa Inggris -> Bahasa Indonesia (exact match supaya
// judul film, nama aktor, dan catatan pribadi user tidak pernah ikut terubah).
const UI_TRANSLATIONS_ID = {
  // Navigasi & global
  'Skip to main content': 'Lompati ke konten utama',
  'Home': 'Beranda',
  'Movies': 'Film',
  'TV Shows': 'Serial TV',
  'Lists': 'Daftar',
  'My Space': 'Ruangku',
  'Community': 'Komunitas',
  'My account': 'Akun Saya',
  'Sign in': 'Masuk',
  'Sign out': 'Keluar',
  'Surprise Me': 'Kejutkan Aku',
  'Surprise me': 'Kejutkan aku',
  'Search movies, actors, genres...': 'Cari film, aktor, genre...',
  'Recent searches': 'Pencarian terakhir',
  'Clear history': 'Hapus riwayat',
  'Clear': 'Hapus',
  'Clear all': 'Hapus semua',
  'Back': 'Kembali',
  'Close': 'Tutup',
  'Cancel': 'Batal',
  'Save': 'Simpan',
  'Done': 'Selesai',
  'Reset': 'Atur Ulang',
  'Refresh': 'Muat Ulang',
  'Retry': 'Coba Lagi',
  'Try again': 'Coba lagi',
  'See all': 'Lihat semua',
  'Load More': 'Muat Lebih Banyak',
  'Load more entries': 'Muat entri lainnya',
  'Auto-load on scroll': 'Muat otomatis saat scroll',
  'Privacy Policy': 'Kebijakan Privasi',
  'Terms of Service': 'Ketentuan Layanan',
  'Movie data by TMDB': 'Data film oleh TMDB',
  'Install Cinevra for faster access & offline lists': 'Install Cinevra untuk akses lebih cepat & daftar offline',
  'Install': 'Install',

  // Beranda (Home)
  'Trending Now': 'Sedang Tren',
  'Loading trending movies...': 'Memuat film yang sedang tren...',
  'Fetching data from TMDB...': 'Mengambil data dari TMDB...',
  'Loading...': 'Memuat...',
  'Watch Trailer': 'Tonton Trailer',
  'Hide Trailer': 'Sembunyikan Trailer',
  'No Trailer': 'Tidak Ada Trailer',
  'Add to Watchlist': 'Tambah ke Watchlist',
  'In Watchlist': 'Di Watchlist',
  'Watchlist': 'Watchlist',
  'Continue Your Watchlist': 'Lanjutkan Watchlist Kamu',
  'Continue Watching TV': 'Lanjut Nonton Serial TV',
  'Coming Up from Your Watchlist': 'Segera Tayang dari Watchlist',
  'Recently Viewed': 'Baru Dilihat',
  'Recently Viewed cleared': 'Baru Dilihat dihapus',
  'Shuffle picks': 'Ganti rekomendasi',
  'Trending Movies': 'Film Sedang Tren',
  'Trending TV Shows': 'Serial TV Sedang Tren',
  'Popular Movies': 'Film Populer',
  'Popular TV Shows': 'Serial TV Populer',
  'Top Rated Movies': 'Film Rating Tertinggi',
  'Now Playing in Theaters': 'Sedang Tayang di Bioskop',
  'Upcoming Movies': 'Film Akan Datang',
  'Browse by Genre': 'Jelajahi berdasarkan Genre',

  // Katalog Movies & TV Shows
  'All Movies': 'Semua Film',
  'TV shows': 'Serial TV',
  'Explore thousands of movies from around the world, from current hits to timeless classics': 'Jelajahi ribuan film dari seluruh dunia, dari rilisan terbaru hingga klasik sepanjang masa',
  'Explore TV shows from around the world, from drama to animation': 'Jelajahi serial TV dari seluruh dunia, dari drama hingga animasi',
  'Movies everyone is watching this week': 'Film yang sedang ramai ditonton minggu ini',
  'Movies currently showing in theaters': 'Film yang sedang tayang di bioskop',
  'TV shows everyone is watching this week': 'Serial TV yang sedang ramai ditonton minggu ini',
  'All countries': 'Semua negara',
  'All platforms': 'Semua platform',
  'All Genres': 'Semua Genre',
  'Genres': 'Genre',
  'All Years': 'Semua Tahun',
  'All years': 'Semua tahun',
  'Most Popular': 'Paling Populer',
  'Highest Rated': 'Rating Tertinggi',
  'Newest': 'Terbaru',
  'Sort by: Popularity': 'Urutkan: Popularitas',
  'Sort by: Rating': 'Urutkan: Rating',
  'Sort by: Newest': 'Urutkan: Terbaru',
  'Sort by: Oldest': 'Urutkan: Terlama',
  'Sort: Custom / Recently added': 'Urutkan: Kustom / Baru ditambahkan',
  'Sort: Highest rated': 'Urutkan: Rating tertinggi',
  'Sort: Newest year': 'Urutkan: Tahun terbaru',
  'Sort: Title A-Z': 'Urutkan: Judul A-Z',
  'Sort: Title Z-A': 'Urutkan: Judul Z-A',
  'Status: All': 'Status: Semua',
  'Not watched yet': 'Belum ditonton',
  'No movies found': 'Film tidak ditemukan',
  'No TV shows found': 'Serial TV tidak ditemukan',
  'No results': 'Tidak ada hasil',
  'No lists yet': 'Belum ada daftar',
  'Your watchlist is empty': 'Watchlist kamu masih kosong',
  'Your diary starts with a film': 'Diary nontonmu dimulai dari satu film',
  'Data not found': 'Data tidak ditemukan',
  'About': 'Tentang',
  'Compare & Watch Together': 'Bandingkan & Nonton Bareng',
  'Pick two titles to compare': 'Pilih dua judul untuk dibandingkan',
  'Pick two lists to combine': 'Pilih dua daftar untuk digabungkan',
  'Choose one of your lists': 'Pilih salah satu daftarmu',
  'Title A': 'Judul A',
  'Title B': 'Judul B',
  'List A': 'Daftar A',
  'List B': 'Daftar B',
  'A good place for film people.': 'Tempat seru untuk pecinta film.',
  'Every conversation starts somewhere.': 'Setiap obrolan dimulai dari sini.',
  'Short review': 'Ulasan singkat',
  'Public list': 'Daftar publik',
  'No rating': 'Tanpa rating',
  'Search results': 'Hasil pencarian',
  'Search movies...': 'Cari film...',
  'Search TV shows...': 'Cari serial TV...',
  'Filter movies...': 'Filter film...',
  'Filter TV shows...': 'Filter serial TV...',

  // Halaman Detail & Person
  'Add to List': 'Tambah ke Daftar',
  'Share': 'Bagikan',
  'Overview': 'Sinopsis',
  'Cast & Crew': 'Pemeran & Kru',
  'Cast': 'Pemeran',
  'Gallery': 'Galeri',
  'Reviews': 'Ulasan',
  'Similar': 'Serupa',
  'Recommendations': 'Rekomendasi',
  'Where to Watch': 'Tempat Menonton',
  'Where to watch': 'Tempat menonton',
  'My rating and notes': 'Rating dan catatan saya',
  'Episode tracker': 'Pelacak episode',
  'Mark entire season watched': 'Tandai semua episode ditonton',
  'Clear season': 'Hapus tanda season',
  'Mark watched': 'Tandai ditonton',
  'Filmography': 'Filmografi',
  'Unwatched only': 'Belum ditonton saja',
  'Biography': 'Biografi',
  'Known For': 'Dikenal Lewat',
  'Current': 'Sedang dibuka',
  'Director': 'Sutradara',
  'Creator': 'Kreator',
  'Writers': 'Penulis',
  'Stars': 'Pemeran Utama',
  'Seasons': 'Musim',
  'Episodes': 'Episode',
  'Network': 'Jaringan',
  'Budget': 'Anggaran',
  'Revenue': 'Pendapatan',
  'Released': 'Dirilis',
  'Returning Series': 'Masih Berlanjut',
  'Ended': 'Tamat',
  'In Production': 'Dalam Produksi',
  'Post Production': 'Pasca Produksi',
  'Planned': 'Direncanakan',
  'Canceled': 'Dibatalkan',
  'No synopsis available.': 'Sinopsis tidak tersedia.',
  'No synopsis available for this title.': 'Sinopsis belum tersedia untuk judul ini.',
  'No description available yet.': 'Deskripsi belum tersedia.',
  'Cast data is not available.': 'Data pemeran tidak tersedia.',
  'No similar titles found.': 'Tidak ada judul serupa ditemukan.',
  'No recommendations for this title yet.': 'Belum ada rekomendasi untuk judul ini.',
  'Load More Reviews': 'Muat Ulasan Lainnya',
  'Read more': 'Baca selengkapnya',
  'Show less': 'Sembunyikan',
  'Free': 'Gratis',
  'Free (with ads)': 'Gratis (dengan iklan)',
  'Rent': 'Sewa',
  'Buy': 'Beli',
  'Link copied to clipboard': 'Tautan disalin ke clipboard',
  'Default streaming region saved': 'Wilayah streaming bawaan disimpan',

  // Genre TMDB (fallback kalau ada genre yang belum diterjemahkan TMDB)
  'Action': 'Aksi',
  'Adventure': 'Petualangan',
  'Animation': 'Animasi',
  'Comedy': 'Komedi',
  'Crime': 'Kejahatan',
  'Documentary': 'Dokumenter',
  'Family': 'Keluarga',
  'Fantasy': 'Fantasi',
  'History': 'Sejarah',
  'Horror': 'Horor',
  'Music': 'Musik',
  'Mystery': 'Misteri',
  'Romance': 'Romantis',
  'Science Fiction': 'Fiksi Ilmiah',
  'Sci-Fi': 'Fiksi Ilmiah',
  'TV Movie': 'Film TV',
  'War': 'Perang',
  'Action & Adventure': 'Aksi & Petualangan',
  'Sci-Fi & Fantasy': 'Fiksi Ilmiah & Fantasi',
  'War & Politics': 'Perang & Politik',

  // Kartu Film & Dialog (termasuk Surprise Me & Image Export)
  'Save to list': 'Simpan ke daftar',
  'Save to list...': 'Simpan ke daftar...',
  'Mark as watched': 'Tandai sudah ditonton',
  'Mark as unwatched': 'Tandai belum ditonton',
  'Create': 'Buat',
  'New list name': 'Nama daftar baru',
  'List name': 'Nama daftar',
  'Tell us what you are in the mood for and we will pick something.': 'Kasih tahu mood kamu, nanti kami pilihkan tontonannya.',
  'Quick moods': 'Mood cepat',
  'or set your own': 'atau atur sendiri',
  'Type': 'Tipe',
  'Genre': 'Genre',
  'Duration': 'Durasi',
  'Minimum rating': 'Rating minimum',
  'Skip titles I already marked as watched': 'Lewati judul yang sudah saya tandai ditonton',
  'Both': 'Keduanya',
  'Any length': 'Bebas durasi',
  'Up to 90 min': 'Maksimal 90 mnt',
  'Up to 2 hours': 'Maksimal 2 jam',
  'Up to 2.5 hours': 'Maksimal 2,5 jam',
  'Any rating': 'Semua rating',
  '6 and up': '6 ke atas',
  '7 and up': '7 ke atas',
  '8 and up': '8 ke atas',
  'Pick as many as you like, a title only needs to match one.': 'Pilih sebanyak yang kamu mau, cukup cocok salah satu.',
  'For TV shows the duration is the length of one episode.': 'Untuk serial TV, durasi adalah panjang satu episode.',
  'Date night': 'Malam romantis',
  'Something short': 'Tontonan singkat',
  'Family night': 'Nonton keluarga',
  'Mind-bending': 'Bikin mikir',
  'Scary night': 'Malam horor',
  'Binge-worthy': 'Wajib maraton',
  'Tonight, how about…': 'Malam ini, gimana kalau…',
  'Picking...': 'Memilih...',
  'Change filters': 'Ubah filter',
  'Try another': 'Coba lainnya',
  'Hide trailer': 'Sembunyikan trailer',
  'No trailer': 'Tidak ada trailer',
  'Not on streaming services we know of yet.': 'Belum tersedia di layanan streaming yang kami ketahui.',
  'Could not load streaming info.': 'Gagal memuat info streaming.',
  'Nothing matched these filters. Try loosening them a bit.': 'Tidak ada yang cocok dengan filter ini. Coba longgarkan sedikit.',
  'No more new matches for these filters. Try loosening them a bit.': 'Tidak ada lagi hasil baru untuk filter ini. Coba longgarkan sedikit.',
  'Could not reach TMDB, please try again.': 'Tidak dapat menghubungi TMDB, silakan coba lagi.',
  'Minimal': 'Minimalis',
  'Detailed': 'Detail',
  'Collage': 'Kolase',
  'Landscape': 'Lanskap',
  'Portrait': 'Potret',
  'Square': 'Persegi',
  'Poster showcase': 'Etalase poster',

  // Watchlist, Lists & Roulette
  'My Watchlist': 'Watchlist Saya',
  'My Lists': 'Daftar Saya',
  'Watching Diary': 'Diary Nonton',
  'Share My List': 'Bagikan Daftar',
  'Share your list': 'Bagikan daftar kamu',
  'Send a link or create an image to keep.': 'Kirim tautan atau buat gambar untuk disimpan.',
  'List link': 'Tautan daftar',
  'Copy link': 'Salin tautan',
  'Copied': 'Tersalin',
  'Share to': 'Bagikan ke',
  'Make it a picture': 'Jadikan gambar',
  'Create image': 'Buat gambar',
  'Create a list image': 'Buat gambar daftar',
  'Choose a layout': 'Pilih tata letak',
  'Back to sharing': 'Kembali ke berbagi',
  'Download PNG': 'Unduh PNG',
  'Create List': 'Buat Daftar',
  'New List': 'Daftar Baru',
  'New list': 'Daftar baru',
  'Edit list': 'Edit daftar',
  'Delete list': 'Hapus daftar',
  'Rename': 'Ganti Nama',
  'Delete': 'Hapus',
  'Description (optional)': 'Deskripsi (opsional)',
  'Short note about this collection...': 'Catatan singkat tentang koleksi ini...',
  'Cover banner': 'Banner sampul',
  'None': 'Tanpa sampul',
  'List updated': 'Daftar diperbarui',
  'Ranked: On': 'Berperingkat: Aktif',
  'Pick one for me': 'Pilihkan untukku',
  'Spin again': 'Acak lagi',
  'View details': 'Lihat detail',
  'Ranked list': 'Daftar berperingkat',
  'Coming Up': 'Segera Tayang',
  'Compare / Watch Together': 'Bandingkan / Nonton Bareng',
  'All': 'Semua',
  'All status': 'Semua status',
  'Unwatched': 'Belum ditonton',
  'Watched': 'Sudah ditonton',
  'All ratings': 'Semua rating',
  'Rated 8+': 'Rating 8+',
  'Rated 6+': 'Rating 6+',
  'Unrated': 'Belum dirating',
  'All runtimes': 'Semua durasi',
  'Under 90 min': 'Di bawah 90 mnt',
  '90–120 min': '90–120 mnt',
  'Over 120 min': 'Di atas 120 mnt',
  'Older': 'Lebih lama',
  'Clear All': 'Hapus Semua',
  'Search your list...': 'Cari di daftar kamu...',

  // My Space, Wrapped, Backup & Diary
  'Year in Review': 'Kilas Balik Tahunan',
  'A dark-gold snapshot of everything you watched and loved.': 'Ringkasan semua film & serial yang sudah kamu tonton dan sukai.',
  'Download Wrapped PNG': 'Unduh Wrapped PNG',
  'Titles Watched': 'Judul Ditonton',
  'Estimated Hours': 'Estimasi Jam',
  'Average Rating': 'Rata-rata Rating',
  'Most Active Month': 'Bulan Teraktif',
  'Monthly Activity': 'Aktivitas Bulanan',
  'Top Favorites': 'Favorit Teratas',
  'Open Watching Diary': 'Buka Diary Nonton',
  'Backup & Restore': 'Cadangkan & Pulihkan',
  'Export to CSV (Letterboxd-compatible)': 'Ekspor ke CSV (Kompatibel Letterboxd)',
  'Export Watchlist CSV': 'Ekspor Watchlist CSV',
  'Export Diary CSV': 'Ekspor Diary CSV',
  'Export CSV': 'Ekspor CSV',
  'Import from Letterboxd or IMDb CSV': 'Impor dari CSV Letterboxd atau IMDb',
  'Choose CSV file': 'Pilih file CSV',
  'Import titles': 'Impor judul',
  'Start over': 'Mulai ulang',
  'The films, the stories, and what stayed with you.': 'Film, cerita, dan kesan yang membekas untukmu.',
  'Find your next film': 'Cari film berikutnya',
  'Explore movies': 'Jelajahi film',
  'Search titles or notes...': 'Cari judul atau catatan...',
  'Movies and TV shows': 'Film dan serial TV',
  'Newest first': 'Terbaru dulu',
  'Oldest first': 'Terlama dulu',
  'Highest rated': 'Rating tertinggi',
  'Clear filters': 'Hapus filter',
  'Edit review': 'Edit ulasan',
  'Not rated': 'Belum dirating',
  'Activity Heatmap': 'Peta Aktivitas Nonton',
  'All watches': 'Semua tontonan',
  'Rewatches only': 'Tonton ulang saja',
  'Rewatches': 'Tonton Ulang',
  'Log rewatch': 'Catat tonton ulang',
  'Rewatch logged': 'Tonton ulang dicatat',
  'Rewatch removed': 'Tonton ulang dihapus',
  'Less': 'Sedikit',
  'More': 'Banyak',
  'No watch date': 'Tanpa tanggal tonton',
  'Undated': 'Tanpa tanggal',
  'View diary': 'Lihat diary',
  'Save review': 'Simpan ulasan',
  'Clear review': 'Hapus ulasan',

  // Compare & Watch Together
  'Compare Titles': 'Bandingkan Judul',
  'Watch Together': 'Nonton Bareng',
  'Swap': 'Tukar',
  'Copy comparison link': 'Salin tautan perbandingan',
  'Shared Picks': 'Pilihan Bersama',
  'Combined Pool': 'Gabungan Daftar',
  'Pick one for us': 'Pilihkan untuk kita',

  // Community
  'Share a take or list': 'Bagikan ulasan atau daftar',
  'Search titles, reviews, or people...': 'Cari judul, ulasan, atau orang...',
  'Most liked': 'Paling disukai',
  'Clear search': 'Hapus pencarian',
  'Back to Community feed': 'Kembali ke beranda Komunitas',
  'Curated lists': 'Daftar pilihan',
  'Short reviews': 'Ulasan singkat',
  'Public lists': 'Daftar publik',
  'Publish publicly': 'Publikasikan',
  'What\'s your take?': 'Apa pendapatmu?',

  // Search Page
  'Search Movies, TV Shows & People': 'Cari Film, Serial TV & Orang',
  'People': 'Orang',
  'Type a movie, TV show, or actor name...': 'Ketik judul film, serial TV, atau nama aktor...',
  'Searching...': 'Mencari...',
  'Actor / Crew': 'Aktor / Kru',

  // Guess the Movie Mini-Game, Grid Density & Keyboard Shortcuts
  'Guess the Movie': 'Tebak Filmnya',
  'CINEMA MINI-GAME': 'MINI-GAME SINEMA',
  'Identify the title from its blurred frame and progressive clues before your lives run out.': 'Tebak judulnya dari frame buram dan petunjuk bertahap sebelum nyawamu habis.',
  'Or test your memory: Guess the Movie →': 'Atau uji ingatan film kamu: Tebak Filmnya →',
  'Popular Titles': 'Judul Populer',
  'My Watchlist': 'Watchlist Saya',
  'Score': 'Skor',
  'Streak': 'Streak',
  'Lives': 'Nyawa',
  'Best Score': 'Skor Terbaik',
  'Best Streak': 'Streak Terbaik',
  'Reveal Clue (-20 pts)': 'Buka Petunjuk (-20 poin)',
  'Next round': 'Ronde berikutnya',
  'See final score': 'Lihat skor akhir',
  'Game Over': 'Permainan Selesai',
  'Play again': 'Main lagi',
  'Back to Home': 'Kembali ke Beranda',
  'Year & Type': 'Tahun & Tipe',
  'Rating & Genres': 'Rating & Genre',
  'Synopsis': 'Sinopsis',
  'Loading cinema quiz pool...': 'Memuat soal kuis sinema...',
  'Save at least 4 titles to your Watchlist to play with your own collection.': 'Simpan minimal 4 judul ke Watchlist untuk bermain dengan koleksimu sendiri.',
  'Need at least 4 titles in this pool to play.': 'Butuh minimal 4 judul di daftar ini untuk bermain.',
  'Poster grid': 'Kerapatan poster',
  'Comfortable': 'Lega',
  'Compact': 'Rapat',
  'Keyboard shortcuts': 'Pintasan keyboard',
  'Navigate Cinevra faster with your keyboard.': 'Jelajahi Cinevra lebih cepat pakai keyboard.',
  'Focus search from anywhere': 'Fokus ke pencarian dari mana saja',
  'Show keyboard shortcuts': 'Tampilkan pintasan keyboard',
  'Close modal, menu, or search dropdown': 'Tutup dialog, menu, atau pencarian',
  'Browse gallery lightbox or tabs': 'Geser galeri foto atau tab',
  'Pick answer option in Guess the Movie': 'Pilih jawaban di Tebak Filmnya',

  // Preferensi Tampilan, Tema, Spoiler-Free & Quick Preview
  'Account & Display': 'Akun & Tampilan',
  'Display & Language': 'Tampilan & Bahasa',
  'Language': 'Bahasa',
  'Theme': 'Tema',
  'Dark': 'Gelap',
  'OLED': 'OLED',
  'Light': 'Terang',
  'Spoiler-Free Mode': 'Mode Bebas Spoiler',
  'Blur synopses & hide ratings until clicked': 'Buramkan sinopsis & sembunyikan rating sampai diklik',
  'Spoiler-free mode enabled': 'Mode bebas spoiler aktif',
  'Spoiler-free mode disabled': 'Mode bebas spoiler nonaktif',
  'Quick actions': 'Aksi cepat',
  'Quick preview': 'Pratinjau cepat',
  'Quick Preview': 'Pratinjau Cepat',
  'Loading preview...': 'Memuat pratinjau...',
  'View Full Details': 'Lihat Detail Lengkap',
  'Could not load preview right now.': 'Pratinjau belum bisa dimuat sekarang.',
  'No synopsis available yet.': 'Sinopsis belum tersedia.',
  'Movie': 'Film',
  'TV Show': 'Serial TV',

  // Toast & Notifikasi
  'Added to Watchlist': 'Ditambahkan ke Watchlist',
  'Removed from Watchlist': 'Dihapus dari Watchlist',
  'Marked as watched': 'Ditandai sudah ditonton',
  'Marked as unwatched': 'Ditandai belum ditonton',
  'Link copied': 'Tautan disalin',
  'Link copied!': 'Tautan disalin!',
  'Undo': 'Urungkan',
  'Today': 'Hari ini',
  'Tomorrow': 'Besok',
  'Could not save. Please retry.': 'Gagal menyimpan. Coba lagi.',
  'Failed to load search results.': 'Gagal memuat hasil pencarian.',
  'Failed to load genres.': 'Gagal memuat daftar genre.',
};

// Pola terjemahan dinamis Bahasa Inggris -> Bahasa Indonesia (hanya pola UI resmi Cinevra)
const UI_DYNAMIC_TRANSLATIONS_ID = [
  [/^Watched (\d+) of (\d+) titles?$/i, 'Ditonton $1 dari $2 judul'],
  [/^Watched (\d+) of (\d+)$/i, 'Ditonton $1 dari $2'],
  [/^Watched (\d+)\s*\/\s*(\d+)$/i, 'Ditonton $1 / $2'],
  [/^(\d+) of (\d+) watched$/i, '$1 dari $2 ditonton'],
  [/^(\d+) watched$/i, '$1 ditonton'],
  [/^(\d+)% watched$/i, '$1% ditonton'],
  [/^(\d+) episodes?$/i, '$1 episode'],
  [/^(\d+) seasons?$/i, '$1 musim'],
  [/^Season (\d+)$/i, 'Musim $1'],
  [/^Up next:\s*(.+)$/i, 'Berikutnya: $1'],
  [/^in (\d+) days?$/, 'dalam $1 hari'],
  [/^In (\d+) days?$/, 'Dalam $1 hari'],
  [/^(\d+) days? left$/i, '$1 hari lagi'],
  [/^(\d+) titles?$/i, '$1 judul'],
  [/^(\d+) items?$/i, '$1 item'],
  [/^(\d+) results?$/i, '$1 hasil'],
  [/^(\d+) Genres?$/i, '$1 Genre'],
  [/^No results for "(.+)"$/, 'Tidak ada hasil untuk "$1"'],
  [/^See all results for "(.+)"$/, 'Lihat semua hasil untuk "$1"'],
  [/^Content language set to English$/, 'Bahasa konten diatur ke Inggris'],
  [/^Content language set to Indonesian$/, 'Bahasa konten diatur ke Indonesia'],
  [/^Content language set to (.+)$/, 'Bahasa konten diatur ke $1'],
  [/^Theme set to Dark$/, 'Tema diatur ke Gelap'],
  [/^Theme set to OLED$/, 'Tema diatur ke OLED'],
  [/^Theme set to Light$/, 'Tema diatur ke Terang'],
  [/^Theme set to (.+)$/, 'Tema diatur ke $1'],
  [/^Movie · (.+)$/, 'Film · $1'],
  [/^TV Show · (.+)$/, 'Serial TV · $1'],
  [/^Removed (\d+) titles?$/i, 'Menghapus $1 judul'],
  [/^Showing (\d+) of (\d+)$/i, 'Menampilkan $1 dari $2'],
  [/^Page (\d+) of (\d+)$/i, 'Halaman $1 dari $2'],
  [/^(\d+)h (\d+)m$/, '$1j $2m'],
  [/^(\d+)m$/, '$1 mnt'],
  [/^In (\d+) Lists?$/i, 'Di $1 Daftar'],
  [/^Matches your pick:\s*(.+)$/, 'Cocok dengan pilihanmu: $1'],
  [/^Stream in (.+)$/, 'Streaming di $1'],
  [/^Rent or buy in (.+)$/, 'Sewa atau beli di $1'],
  [/^Because you liked (.+)$/, 'Karena kamu menyukai $1'],
  [/^Because you watched (.+)$/, 'Karena kamu menonton $1'],
  [/^Inspired by (.+)$/, 'Terinspirasi dari $1'],
  [/^More like (.+)$/, 'Serupa dengan $1'],
  [/^Rewatch (\d+)×$/, 'Tonton ulang $1×'],
  [/^(\d+) watch(?:es)?$/i, '$1 tontonan'],
  [/^(\d+) active days?$/i, '$1 hari aktif'],
  [/^(\d+)-day streak$/i, 'Streak $1 hari'],
  [/^Showing entries on (.+)$/, 'Menampilkan entri pada $1'],
  [/^(\d+) of (\d+) entries$/i, '$1 dari $2 entri'],
  [/^Round (\d+)$/i, 'Ronde $1'],
  [/^(\d+) pts available$/i, '$1 poin tersedia'],
  [/^Grid set to Comfortable$/, 'Kerapatan grid diatur ke Lega'],
  [/^Grid set to Compact$/, 'Kerapatan grid diatur ke Rapat'],
  [/^Spot on! "(.+)" \(\+(\d+) pts\)$/, 'Tepat sekali! "$1" (+$2 poin)'],
  [/^Not quite — it was "(.+)" \((.+)\)$/, 'Kurang tepat — jawabannya "$1" ($2)'],
  [/^Final score: (\d+) pts · Best score: (\d+) pts · Best streak: (\d+)$/, 'Skor akhir: $1 poin · Skor terbaik: $2 poin · Streak terbaik: $3'],
];

function translateUiText(text, lang) {
  if (lang !== 'id-ID' || typeof text !== 'string') return text;
  const normalized = text.replace(/\s+/g, ' ').trim();
  if (!normalized) return text;
  let translated = UI_TRANSLATIONS_ID[normalized];
  if (!translated) {
    for (let i = 0; i < UI_DYNAMIC_TRANSLATIONS_ID.length; i += 1) {
      const [pattern, replacement] = UI_DYNAMIC_TRANSLATIONS_ID[i];
      if (pattern.test(normalized)) {
        translated = normalized.replace(pattern, replacement);
        break;
      }
    }
  }
  if (!translated) return text;
  const leading = /^\s*/.exec(text)[0];
  const trailing = /\s*$/.exec(text)[0];
  return `${leading}${translated}${trailing}`;
}

function translateSubtreeToId(rootNode) {
  if (!rootNode) return;
  const skipTags = new Set(['SCRIPT', 'STYLE', 'CODE', 'KBD', 'NOSCRIPT']);

  function walk(node) {
    if (!node) return;
    if (node.nodeType === 3) {
      const next = translateUiText(node.nodeValue, 'id-ID');
      if (next !== node.nodeValue) node.nodeValue = next;
      return;
    }
    if (node.nodeType !== 1) return;
    if (skipTags.has(node.tagName)) return;

    if (typeof node.placeholder === 'string' && node.placeholder) {
      const nextPlaceholder = translateUiText(node.placeholder, 'id-ID');
      if (nextPlaceholder !== node.placeholder) node.placeholder = nextPlaceholder;
    }

    if (typeof node.title === 'string' && node.title) {
      const nextTitle = translateUiText(node.title, 'id-ID');
      if (nextTitle !== node.title) node.title = nextTitle;
    }

    const children = node.childNodes || node.children || [];
    for (let i = 0; i < children.length; i += 1) {
      walk(children[i]);
    }
  }

  walk(rootNode);
}

let uiLangObserver = null;

/**
 * Terapkan bahasa UI (EN / ID) ke dokumen dan amati elemen dinamis
 * saat mode Bahasa Indonesia aktif. Di mode EN tidak melakukan apa-apa
 * karena teks bawaan HTML/JS sudah berbahasa Inggris.
 */
function initUiLanguage() {
  const lang = typeof getPreferredLanguage === 'function' ? getPreferredLanguage() : 'en-US';
  if (typeof document !== 'undefined' && document.documentElement) {
    document.documentElement.lang = lang === 'id-ID' ? 'id' : 'en';
  }
  if (lang !== 'id-ID' || typeof document === 'undefined' || !document.body) return;

  translateSubtreeToId(document.body);

  if (typeof MutationObserver === 'function' && !uiLangObserver) {
    let scheduled = false;
    const pendingRoots = new Set();
    uiLangObserver = new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        if (mutation.type === 'characterData' && mutation.target) {
          pendingRoots.add(mutation.target);
        } else if (mutation.type === 'childList') {
          mutation.addedNodes.forEach((node) => pendingRoots.add(node));
        }
      }
      if (!scheduled && pendingRoots.size > 0) {
        scheduled = true;
        const flush = () => {
          scheduled = false;
          const batch = [...pendingRoots];
          pendingRoots.clear();
          batch.forEach((node) => translateSubtreeToId(node));
        };
        if (typeof requestAnimationFrame === 'function') requestAnimationFrame(flush);
        else setTimeout(flush, 0);
      }
    });
    uiLangObserver.observe(document.body, { childList: true, subtree: true, characterData: true });
  }
}

/**
 * Menandai link navbar yang sesuai dengan halaman saat ini
 * dengan class "is-active" (dibaca dari nama file di URL).
 */
function highlightActiveNavLink() {
  const currentPage = window.location.pathname.split('/').pop() || 'index.html';
  document.querySelectorAll('.navbar__links a[data-page]').forEach((link) => {
    if (link.dataset.page === (currentPage === 'diary.html' ? 'my-space.html' : currentPage)) {
      link.classList.add('is-active');
    }
  });
}

// request controller untuk cancel request yang keburu usang (search autocomplete)
let currentSearchController = null;

/**
 * Menghubungkan kotak search di navbar:
 * - ketik 2+ huruf -> muncul dropdown hasil pencarian live (debounced)
 * - tekan Enter / klik "Lihat semua hasil" -> pindah ke search.html?q=...
 * - klik salah satu hasil -> langsung ke halaman detail/person yang sesuai
 */
function initNavbarSearch() {
  const form = document.querySelector('.navbar__search');
  if (!form) return;

  const input = form.querySelector('input');
  const resultsBox = form.querySelector('.navbar__search-results');
  if (!input || !resultsBox) return;

  // nyimpen AbortController request yang lagi jalan, supaya kalau user
  // ngetik lagi sebelum request sebelumnya selesai, request lama itu
  // dibatalin duluan (biar hasilnya gak balapan/numpuk dan kerasa lebih responsif)
  let activeController = null;

  const runSearch = debounce(async (query) => {
    if (activeController) activeController.abort();

    if (query.length < 2) {
      if (query.length === 0 && document.activeElement === input) {
        renderRecentSearchesDropdown(resultsBox);
        return;
      }
      resultsBox.classList.remove('is-open');
      resultsBox.innerHTML = '';
      return;
    }

    // kasih feedback instan duluan, sebelum data-nya beneran datang,
    // biar gak kerasa "diem" nunggu tanpa kejelasan
    showSearchLoading(resultsBox);

    activeController = new AbortController();

    try {
      const data = await searchMulti(query, 1, activeController.signal);
      renderSearchDropdown(resultsBox, data.results || [], query);
    } catch (error) {
      if (error.name === 'AbortError') return; // request ini emang sengaja dibatalin, bukan error beneran
      console.error('Gagal mencari:', error);
      resultsBox.innerHTML = `<p class="navbar__search-empty">Failed to load search results.</p>`;
      resultsBox.classList.add('is-open');
    }
  }, 250);

  // klik ikon search (saat masih bulat 40x40) langsung melebar & fokus ke input
  form.addEventListener('click', (event) => {
    if (event.target.closest && (event.target.closest('.navbar__search-close') || event.target.closest('.navbar__search-results'))) {
      return;
    }
    if (document.activeElement !== input) {
      input.focus();
    }
  });

  input.addEventListener('input', () => {
    const value = input.value.trim();
    form.classList.toggle('has-value', value.length > 0);
    if (value === '') {
      if (activeController) activeController.abort();
      renderRecentSearchesDropdown(resultsBox);
    }
    runSearch(value);
  });

  input.addEventListener('focus', () => {
    if (input.value.trim() === '') {
      renderRecentSearchesDropdown(resultsBox);
      return;
    }
    if (resultsBox.innerHTML.trim()) resultsBox.classList.add('is-open');
  });

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const query = input.value.trim();
    if (query) {
      if (typeof addRecentSearch === 'function') addRecentSearch(query);
      window.location.href = `search.html?q=${encodeURIComponent(query)}`;
    }
  });

  // tutup dropdown kalau klik di luar kotak search
  document.addEventListener('click', (event) => {
    if (!form.contains(event.target)) {
      resultsBox.classList.remove('is-open');
    }
  });

  // tutup dropdown dengan tombol Escape (dan search bar mobile kalau lagi kebuka)
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      resultsBox.classList.remove('is-open');
      closeMobileSearch();
      input.blur();
    }
  });
}

/**
 * Merender daftar riwayat pencarian terakhir (recent searches) di dalam
 * dropdown search navbar saat kotak input difokuskan dan masih kosong.
 * Semua teks dari riwayat dipasang lewat textContent supaya aman dari XSS.
 */
function renderRecentSearchesDropdown(resultsBox) {
  const history = typeof getRecentSearches === 'function' ? getRecentSearches() : [];
  resultsBox.innerHTML = '';

  if (history.length === 0) {
    resultsBox.classList.remove('is-open');
    return;
  }

  const wrap = document.createElement('div');
  wrap.className = 'search-history';

  const header = document.createElement('div');
  header.className = 'search-history__header';

  const title = document.createElement('span');
  title.className = 'search-history__title';
  title.textContent = 'Recent searches';

  const actions = document.createElement('div');
  actions.className = 'search-history__actions';

  const clearBtn = document.createElement('button');
  clearBtn.type = 'button';
  clearBtn.className = 'search-history__clear';
  clearBtn.textContent = 'Clear';
  clearBtn.addEventListener('click', (event) => {
    event.stopPropagation();
    if (typeof clearRecentSearches === 'function') clearRecentSearches();
    resultsBox.innerHTML = '';
    resultsBox.classList.remove('is-open');
  });

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'search-history__close';
  closeBtn.setAttribute('aria-label', 'Close recent searches');
  closeBtn.innerHTML =
    '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>';
  closeBtn.addEventListener('click', (event) => {
    event.stopPropagation();
    resultsBox.classList.remove('is-open');
  });

  actions.appendChild(clearBtn);
  actions.appendChild(closeBtn);
  header.appendChild(title);
  header.appendChild(actions);

  const chips = document.createElement('div');
  chips.className = 'search-history__chips';

  history.forEach((term) => {
    const chip = document.createElement('span');
    chip.className = 'search-history__chip';

    const link = document.createElement('a');
    link.className = 'search-history__chip-link';
    link.href = `search.html?q=${encodeURIComponent(term)}`;
    link.textContent = term;
    link.addEventListener('click', () => {
      if (typeof addRecentSearch === 'function') addRecentSearch(term);
    });

    const removeBtn = document.createElement('button');
    removeBtn.type = 'button';
    removeBtn.className = 'search-history__chip-remove';
    removeBtn.setAttribute('aria-label', `Remove ${term}`);
    removeBtn.innerHTML =
      '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>';
    removeBtn.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (typeof removeRecentSearch === 'function') removeRecentSearch(term);
      renderRecentSearchesDropdown(resultsBox);
    });

    chip.appendChild(link);
    chip.appendChild(removeBtn);
    chips.appendChild(chip);
  });

  wrap.appendChild(header);
  wrap.appendChild(chips);
  resultsBox.appendChild(wrap);
  resultsBox.classList.add('is-open');
}

/**
 * Nunjukkin indikator loading ringan di dropdown search, dipanggil
 * langsung begitu user berhenti ngetik (sebelum request API selesai),
 * biar keliatan sistemnya lagi kerja bukannya nge-hang.
 */
function showSearchLoading(resultsBox) {
  resultsBox.innerHTML = `<p class="navbar__search-empty">Searching...</p>`;
  resultsBox.classList.add('is-open');
}

/**
 * Merender hasil TMDB /search/multi (bisa berupa movie, tv, atau person)
 * jadi daftar dropdown di bawah kotak search navbar.
 * Dibangun lewat DOM API (bukan innerHTML) supaya judul/nama dari luar
 * gak bisa nyuntik HTML.
 */
function renderSearchDropdown(resultsBox, results, query) {
  resultsBox.innerHTML = ''; // kosongkan dulu, isi ulang dari nol

  // hanya ambil movie/tv/person yang punya judul & gambar, maksimal 6 item
  const items = results
    .filter((r) => r.media_type === 'movie' || r.media_type === 'tv' || r.media_type === 'person')
    .slice(0, 6);

  if (items.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'navbar__search-empty';
    empty.textContent = `No results for "${query}"`;
    resultsBox.appendChild(empty);
    resultsBox.classList.add('is-open');
    return;
  }

  items.forEach((item) => {
    resultsBox.appendChild(buildSearchResultRow(item));
  });

  const seeAll = document.createElement('a');
  seeAll.className = 'navbar__search-seeall';
  seeAll.href = `search.html?q=${encodeURIComponent(query)}`;
  seeAll.textContent = `See all results for "${query}"`;
  seeAll.addEventListener('click', () => {
    if (typeof addRecentSearch === 'function') addRecentSearch(query);
  });
  resultsBox.appendChild(seeAll);

  resultsBox.classList.add('is-open');
}

/**
 * Membuat satu baris hasil pencarian (movie/tv/person) buat dropdown search.
 */
function buildSearchResultRow(item) {
  const row = document.createElement('a');
  row.className = 'navbar__search-item';

  const thumb = document.createElement('span');
  thumb.className = 'navbar__search-item__thumb';

  const info = document.createElement('span');
  info.className = 'navbar__search-item__info';

  const titleEl = document.createElement('span');
  titleEl.className = 'navbar__search-item__title';

  const metaEl = document.createElement('span');
  metaEl.className = 'navbar__search-item__meta';

  if (item.media_type === 'person') {
    row.href = `person.html?id=${item.id}`;
    thumb.classList.add('navbar__search-item__thumb--round');

    const photo = getImageUrl(item.profile_path, 'profile');
    if (photo) {
      const img = document.createElement('img');
      img.src = photo;
      img.alt = item.name;
      attachImageFallback(img);
      thumb.appendChild(img);
    }

    titleEl.textContent = item.name;
    metaEl.textContent = 'Actor / Crew';
  } else {
    const title = item.media_type === 'movie' ? item.title : item.name;
    const date = item.media_type === 'movie' ? item.release_date : item.first_air_date;
    const poster = getImageUrl(item.poster_path, 'posterSmall');

    row.href = `detail.html?id=${item.id}&type=${item.media_type}`;

    if (poster) {
      const img = document.createElement('img');
      img.src = poster;
      img.alt = title;
      attachImageFallback(img);
      thumb.appendChild(img);
    }

    titleEl.textContent = title;
    metaEl.textContent = `${item.media_type === 'movie' ? 'Movie' : 'TV Show'} · ${formatYear(date)}`;
  }

  info.appendChild(titleEl);
  info.appendChild(metaEl);
  row.appendChild(thumb);
  row.appendChild(info);

  return row;
}


/* =========================================================
   PROVIDER STREAMING (dipakai halaman detail dan kartu Surprise Me)
   ========================================================= */

/**
 * Format nama negara dari kode ISO ('ID' -> 'Indonesia'). Pakai
 * Intl.DisplayNames kalau browsernya support, kalau tidak fallback
 * ke kode negaranya aja biar tetap jalan.
 */
function getCountryDisplayName(code) {
  try {
    return new Intl.DisplayNames(['en'], { type: 'region' }).of(code) || code;
  } catch (error) {
    return code;
  }
}

/**
 * TMDB cuma ngasih satu link per negara (halaman watch di TMDB sendiri,
 * yang isinya nge-list smua provider terus baru diarahkan lagi ke
 * JustWatch). Gak ada API resminya buat deep link langsung ke halaman
 * judul ini di tiap provider. Jadi biar klik logo gak muter dulu lewat
 * TMDB, tiap provider populer dipetakan ke URL pencarian di situs
 * aslinya masing-masing, provider yang belum ada di daftar fallback ke
 * pencarian Google (tetap lebih langsung dibanding lewat TMDB).
 */
const PROVIDER_SEARCH_URL_BUILDERS = {
  netflix: (q) => `https://www.netflix.com/search?q=${q}`,
  'disney plus': (q) => `https://www.disneyplus.com/search?q=${q}`,
  'amazon prime video': (q) => `https://www.primevideo.com/search/ref=atv_nb_sr?phrase=${q}`,
  'amazon video': (q) => `https://www.primevideo.com/search/ref=atv_nb_sr?phrase=${q}`,
  'apple tv': (q) => `https://tv.apple.com/search?term=${q}`,
  'apple tv plus': (q) => `https://tv.apple.com/search?term=${q}`,
  max: (q) => `https://play.max.com/search?q=${q}`,
  'hbo max': (q) => `https://play.max.com/search?q=${q}`,
  hulu: (q) => `https://www.hulu.com/search?q=${q}`,
  vidio: (q) => `https://www.vidio.com/search?q=${q}`,
  iqiyi: (q) => `https://www.iq.com/search?query=${q}`,
  wetv: (q) => `https://wetv.vip/en/search?q=${q}`,
  viu: (q) => `https://www.viu.com/ott/id/id/all/search?q=${q}`,
  'google play movies': (q) => `https://play.google.com/store/search?q=${q}&c=movies`,
  youtube: (q) => `https://www.youtube.com/results?search_query=${q}`,
  'youtube premium': (q) => `https://www.youtube.com/results?search_query=${q}`,
};

function buildProviderWatchUrl(provider, title, fallbackLink) {
  const name = (provider.provider_name || '').toLowerCase();
  const query = encodeURIComponent(title || provider.provider_name || '');

  const matchedKey = Object.keys(PROVIDER_SEARCH_URL_BUILDERS).find((key) => name.includes(key));
  if (matchedKey) return PROVIDER_SEARCH_URL_BUILDERS[matchedKey](query);

  if (title) {
    return `https://www.google.com/search?q=${encodeURIComponent(`${provider.provider_name} ${title}`)}`;
  }

  return fallbackLink || null;
}


/* =========================================================
   META TAGS (SEO / Open Graph)
   index.html, movies.html, dst sudah punya tag description & og
   statis di <head>. Fungsi ini dipakai detail.js & person.js buat
   nimpa isinya sesuai judul yang lagi dibuka, karena kontennya baru
   ketahuan setelah data TMDB selesai di-fetch.
   ========================================================= */

/**
 * @param {Object} options - { description, title, image }
 *   Semua opsional, cuma tag yang datanya dikasih yang ditimpa.
 */
function updateMetaTags({ description, title, image } = {}) {
  if (description) {
    const trimmed = description.length > 160 ? `${description.slice(0, 157).trim()}...` : description;
    setMetaContent('meta[name="description"]', trimmed);
    setMetaContent('meta[property="og:description"]', trimmed);
  }
  if (title) {
    setMetaContent('meta[property="og:title"]', title);
  }
  if (image) {
    setMetaContent('meta[property="og:image"]', image);
  }
}

function setMetaContent(selector, content) {
  const tag = document.querySelector(selector);
  if (tag) tag.setAttribute('content', content);
}

/* =========================================================
   TOAST
   ========================================================= */

let toastTimeout = null;

/**
 * Menampilkan toast notifikasi kecil di bawah layar.
 * @param {string} message
 * @param {Object} [options]
 *   actionLabel - teks tombol aksi opsional (misal "Undo")
 *   onAction    - dipanggil kalau tombol aksi diklik
 *   duration    - berapa lama toast tampil sebelum hilang sendiri (ms)
 */
function showToast(message, options = {}) {
  let toast = document.querySelector('.toast');

  // buat elemen toast sekali saja, lalu dipakai ulang
  if (!toast) {
    toast = document.createElement('div');
    toast.className = 'toast';
    toast.setAttribute('role', 'status');
    toast.setAttribute('aria-live', 'polite');
    document.body.appendChild(toast);
  }

  toast.innerHTML = ''; // kosongkan dulu, siapa tahu toast sebelumnya masih ada tombol aksi

  const activeLang = typeof getPreferredLanguage === 'function' ? getPreferredLanguage() : 'en-US';
  const text = document.createElement('span');
  text.className = 'toast__text';
  text.textContent = translateUiText(message, activeLang);
  toast.appendChild(text);

  if (options.actionLabel && typeof options.onAction === 'function') {
    const actionBtn = document.createElement('button');
    actionBtn.type = 'button';
    actionBtn.className = 'toast__action';
    actionBtn.textContent = translateUiText(options.actionLabel, activeLang);
    actionBtn.addEventListener('click', async () => {
      clearTimeout(toastTimeout);
      toast.classList.remove('is-visible');
      await options.onAction();
    });
    toast.appendChild(actionBtn);
  }

  toast.classList.add('is-visible');

  clearTimeout(toastTimeout);
  toastTimeout = setTimeout(() => {
    toast.classList.remove('is-visible');
  }, options.duration || 2200);
}

/* =========================================================
   FORMAT HELPERS
   ========================================================= */

function formatYear(dateString) {
  if (!dateString) return '-';
  return dateString.slice(0, 4);
}

function formatRating(voteAverage) {
  if (!voteAverage) return 'N/A';
  return voteAverage.toFixed(1);
}

function formatRuntime(minutes) {
  if (!minutes) return '-';
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

/**
 * Format angka dolar (budget, revenue) jadi ringkas, misal 165000000 jadi
 * "$165M". TMDB ngirim 0 kalau datanya memang belum ada, jadi 0 dianggap
 * kosong dan return string kosong, biar pemanggilnya tinggal cek falsy.
 */
function formatMoney(amount) {
  if (!amount) return '';
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    notation: 'compact',
    minimumFractionDigits: 0,
    maximumFractionDigits: 1,
  }).format(amount);
}

/**
 * Format tanggal rilis TMDB ("2026-10-03") jadi "3 Okt 2026". Tanggalnya
 * dipecah manual, bukan lewat new Date(string), supaya gak geser sehari
 * gara-gara beda zona waktu.
 */
function formatReleaseDate(dateString) {
  if (!dateString) return '';
  const [year, month, day] = dateString.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' });
}

function formatGenres(genres = []) {
  return genres.map((g) => g.name).join(', ');
}

/**
 * Format tanggal review TMDB ("2024-03-11T08:12:00.000Z") jadi
 * bentuk yang gampang dibaca ("11 Mar 2024"). Return string kosong
 * kalau tanggalnya tidak valid, biar pemanggilnya tinggal cek falsy.
 */
function formatReviewDate(dateString) {
  if (!dateString) return '';
  const date = new Date(dateString);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' });
}

/**
 * Menunda eksekusi fungsi sampai user berhenti mengetik sebentar.
 * Dipakai untuk search-as-you-type supaya tidak fetch di setiap huruf.
 */
function debounce(fn, delay = 400) {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), delay);
  };
}

/* =========================================================
   MOVIE CARD (komponen reusable)
   Dipakai di home.js, movies.js, tv-shows.js, watchlist.js, detail.js
   supaya tidak menulis ulang HTML card di setiap file.
   ========================================================= */

/* =========================================================
   FALLBACK GAMBAR RUSAK
   Kalau URL poster/backdrop dari TMDB gagal dimuat (link mati,
   koneksi putus, dll), tampilan bakal ganti ke ikon placeholder
   ini daripada nunjukkin ikon broken-image bawaan browser.
   ========================================================= */

const IMAGE_FALLBACK_SRC = buildImageFallbackSrc();

function buildImageFallbackSrc() {
  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 450">
      <rect width="300" height="450" fill="#18181d"/>
      <g fill="none" stroke="#3a3a42" stroke-width="8" stroke-linecap="round" stroke-linejoin="round">
        <rect x="70" y="150" width="160" height="120" rx="10"/>
        <circle cx="150" cy="210" r="20"/>
        <path d="M70 240 L118 195 L158 225 L198 185 L230 212"/>
      </g>
    </svg>`;
  return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
}

/**
 * Pasang fallback ke sebuah elemen <img>: kalau gambar aslinya gagal
 * dimuat, otomatis diganti ke placeholder lokal (bukan fetch ke server
 * lagi), jadi gak ada broken-image icon yang keliatan ke user.
 * @param {HTMLImageElement} img
 */
/**
 * Poster kartu pakai dua ukuran, browser yang milih sesuai lebar kartu
 * dan kerapatan layar. Layar biasa cukup 185px, layar HP dan retina
 * tetap dapet 342px biar gak buram. Dipasang sebelum src biar browser
 * gak sempat download ukuran yang salah.
 */
function applyPosterSrcset(img, posterPath) {
  img.sizes = '(max-width: 640px) 32vw, 180px';
  img.srcset = `${getImageUrl(posterPath, 'posterTiny')} 185w, ${getImageUrl(posterPath, 'posterSmall')} 342w`;
}

/**
 * Poster di .card-row yang di luar layar ditahan dulu. loading="lazy" doang
 * gak cukup, browser tetap ikut download poster di samping kanan yang belum
 * digeser. Kartunya tetap lengkap di DOM (judul, link, fokus keyboard aman),
 * cuma gambarnya yang nyusul begitu row digeser atau kena fokus.
 * Panggil setelah semua kartu row selesai di-append.
 */
const deferredRowListeners = new WeakMap();

function deferRowPosters(row) {
  deferredRowListeners.get(row)?.abort();
  const cards = [...row.querySelectorAll('.movie-card')];
  const gap = parseFloat(getComputedStyle(row).columnGap) || 0;
  const step = cards[0] ? cards[0].offsetWidth + gap : 0;
  // row yang lagi disembunyiin lebarnya nol, serahin ke lazy loading biasa
  if (!step) return;

  const keep = Math.ceil(row.clientWidth / step) + 1;
  const later = cards.slice(keep).map((card) => card.querySelector('img')).filter(Boolean);
  if (later.length === 0) return;

  later.forEach((img) => {
    img.dataset.deferSrc = img.getAttribute('src') || '';
    img.dataset.deferSrcset = img.getAttribute('srcset') || '';
    img.removeAttribute('srcset');
    img.removeAttribute('src');
  });

  const controller = new AbortController();
  deferredRowListeners.set(row, controller);
  const restore = () => {
    controller.abort();
    later.forEach((img) => {
      if (img.dataset.deferSrcset) img.srcset = img.dataset.deferSrcset;
      if (img.dataset.deferSrc) img.src = img.dataset.deferSrc;
      delete img.dataset.deferSrc;
      delete img.dataset.deferSrcset;
    });
  };
  row.addEventListener('scroll', restore, { passive: true, signal: controller.signal });
  row.addEventListener('focusin', restore, { signal: controller.signal });
}

function attachImageFallback(img) {
  img.addEventListener(
    'error',
    () => {
      img.onerror = null; // cegah infinite loop kalau placeholder-nya sendiri somehow gagal
      // srcset dibuang dulu, kalau enggak browser tetap pakai srcset dan src baru diabaikan
      img.removeAttribute('srcset');
      img.removeAttribute('sizes');
      img.src = IMAGE_FALLBACK_SRC;
      img.classList.add('img-fallback');
    },
    { once: true }
  );
}

/**
 * Membuat satu elemen kartu film/TV show.
 * Semua teks yang berasal dari luar (judul, dsb) di-set lewat
 * textContent / properti elemen (bukan innerHTML), supaya aman
 * dari XSS kalau ada karakter HTML nyelip di data TMDB/localStorage.
 * @param {Object} item - { id, type, title, posterPath, rating, year }
 *   Opsional metaText buat ganti teks di bawah judul (misal tanggal rilis
 *   lengkap di row Upcoming). Cuma buat tampilan, gak ikut disimpan ke watchlist.
 * @returns {HTMLElement}
 */
// state menu aksi cepat di kartu film (cuma boleh satu yang kebuka dalam satu waktu)
let activeCardMenu = null;
let cardMenuGlobalListenersBound = false;

function closeActiveCardMenu({ restoreFocus = false } = {}) {
  if (!activeCardMenu) return;
  const { card, trigger, menu } = activeCardMenu;
  activeCardMenu = null;

  if (menu && menu.parentNode) {
    menu.parentNode.removeChild(menu);
  }
  if (card) {
    card.classList.remove('is-menu-open');
  }
  if (trigger) {
    trigger.setAttribute('aria-expanded', 'false');
    if (restoreFocus && typeof trigger.focus === 'function') {
      trigger.focus();
    }
  }
}

function ensureCardMenuGlobalListeners() {
  if (cardMenuGlobalListenersBound) return;
  cardMenuGlobalListenersBound = true;

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && activeCardMenu) {
      event.preventDefault();
      closeActiveCardMenu({ restoreFocus: true });
    }
  });

  document.addEventListener('click', (event) => {
    if (!activeCardMenu) return;
    const { menu, trigger } = activeCardMenu;
    const target = event.target;
    const insideMenu = menu && typeof menu.contains === 'function' && menu.contains(target);
    const insideTrigger = trigger && typeof trigger.contains === 'function' && trigger.contains(target);
    if (!insideMenu && !insideTrigger) {
      closeActiveCardMenu({ restoreFocus: false });
    }
  });
}

/**
 * Toggle status watched dari menu cepat kartu film.
 * Kalau belum ada di watchlist pas ditandai watched, otomatis masukin dulu.
 * Kalau personal.js aktif, isi tanggal watchedOn hari ini kalau masih kosong.
 */
async function toggleWatchedFromCard(savedItem, watchBtn) {
  const currentlyWatched = isWatched(savedItem.id, savedItem.type);

  if (!currentlyWatched) {
    if (!isInWatchlist(savedItem.id, savedItem.type)) {
      await addToWatchlist(savedItem);
      if (watchBtn) {
        watchBtn.classList.add('is-active');
        watchBtn.setAttribute('aria-pressed', 'true');
      }
    }
    await setWatchedStatus(savedItem.id, savedItem.type, true);

    const today = new Date().toISOString().slice(0, 10);
    try {
      if (typeof getPersonalRecord === 'function' && typeof savePersonalRecord === 'function') {
        const existing = getPersonalRecord(savedItem.type, savedItem.id);
        if (!existing || !existing.watchedOn) {
          const patch = { watchedOn: today };
          if (!existing || !existing.item) {
            patch.item = typeof normalizeDiaryItem === 'function'
              ? normalizeDiaryItem({ title: savedItem.title, posterPath: savedItem.posterPath, year: savedItem.year })
              : { title: savedItem.title, posterPath: savedItem.posterPath || null, year: String(savedItem.year || '') };
          }
          await savePersonalRecord(savedItem.type, savedItem.id, patch);
        }
      } else if (typeof getPersonalEntry === 'function' && typeof savePersonalEntry === 'function') {
        const existing = getPersonalEntry(savedItem.type, savedItem.id);
        if (!existing || !existing.watchedOn) {
          await savePersonalEntry(savedItem.type, savedItem.id, { ...(existing || {}), watchedOn: today });
        }
      }
    } catch (error) {
      console.error('Gagal menyimpan tanggal tonton:', error);
    }

    showToast('Marked as watched');
    return true;
  }

  await setWatchedStatus(savedItem.id, savedItem.type, false);
  showToast('Marked as unwatched');
  return false;
}

/**
 * Membuka popover menu aksi cepat di atas kartu film (Save to list, Mark as watched).
 */
function openCardActionMenu(card, trigger, item, watchBtn) {
  ensureCardMenuGlobalListeners();

  // kalau tombol yang sama diklik lagi pas menunya udah kebuka, tutup aja
  if (activeCardMenu && activeCardMenu.trigger === trigger) {
    closeActiveCardMenu({ restoreFocus: false });
    return;
  }

  closeActiveCardMenu({ restoreFocus: false });

  const { metaText, ...savedItem } = item;
  const menu = document.createElement('div');
  menu.className = 'movie-card__menu';
  menu.setAttribute('role', 'menu');
  menu.setAttribute('aria-label', `Actions for ${item.title}`);

  // cek posisi horizontal biar menu di kolom paling kanan gak kepotong keluar layar
  if (typeof card.getBoundingClientRect === 'function' && typeof window !== 'undefined' && window.innerWidth) {
    const rect = card.getBoundingClientRect();
    if (rect.left + 190 > window.innerWidth - 12) {
      menu.classList.add('movie-card__menu--align-right');
    }
  }

  // klik di dalam popover jangan sampai tembus ke listener luar atau link kartu
  menu.addEventListener('click', (event) => {
    event.stopPropagation();
  });

  const header = document.createElement('div');
  header.className = 'movie-card__menu-header';

  const heading = document.createElement('span');
  heading.className = 'movie-card__menu-title';
  heading.textContent = 'Quick actions';

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'movie-card__menu-close';
  closeBtn.setAttribute('aria-label', 'Close menu');
  closeBtn.innerHTML =
    '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>';
  closeBtn.addEventListener('click', (event) => {
    event.stopPropagation();
    closeActiveCardMenu({ restoreFocus: true });
  });

  header.appendChild(heading);
  header.appendChild(closeBtn);
  menu.appendChild(header);

  const listBtn = document.createElement('button');
  listBtn.type = 'button';
  listBtn.className = 'movie-card__menu-item';
  listBtn.setAttribute('role', 'menuitem');
  listBtn.innerHTML =
    '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="8" y1="6" x2="21" y2="6"></line><line x1="8" y1="12" x2="21" y2="12"></line><line x1="8" y1="18" x2="21" y2="18"></line><line x1="3" y1="6" x2="3.01" y2="6"></line><line x1="3" y1="12" x2="3.01" y2="12"></line><line x1="3" y1="18" x2="3.01" y2="18"></line></svg><span>Save to list...</span>';
  listBtn.addEventListener('click', (event) => {
    event.stopPropagation();
    closeActiveCardMenu({ restoreFocus: false });
    openListPicker(savedItem, () => {
      if (!watchBtn) return;
      const nowSaved = isInWatchlist(item.id, item.type);
      watchBtn.classList.toggle('is-active', nowSaved);
      watchBtn.setAttribute('aria-pressed', String(nowSaved));
    });
  });

  const watchedNow = isWatched(item.id, item.type);
  const watchedBtn = document.createElement('button');
  watchedBtn.type = 'button';
  watchedBtn.className = 'movie-card__menu-item';
  watchedBtn.setAttribute('role', 'menuitem');
  watchedBtn.innerHTML =
    `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"></polyline></svg><span>${watchedNow ? 'Mark as unwatched' : 'Mark as watched'}</span>`;
  watchedBtn.addEventListener('click', async (event) => {
    event.stopPropagation();
    watchedBtn.disabled = true;
    try {
      await toggleWatchedFromCard(savedItem, watchBtn);
    } finally {
      closeActiveCardMenu({ restoreFocus: true });
    }
  });

  const previewItemBtn = document.createElement('button');
  previewItemBtn.type = 'button';
  previewItemBtn.className = 'movie-card__menu-item';
  previewItemBtn.setAttribute('role', 'menuitem');
  previewItemBtn.innerHTML =
    '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg><span>Quick preview</span>';
  previewItemBtn.addEventListener('click', (event) => {
    event.stopPropagation();
    closeActiveCardMenu({ restoreFocus: false });
    openQuickPreviewModal(savedItem, watchBtn);
  });

  menu.appendChild(listBtn);
  menu.appendChild(watchedBtn);
  menu.appendChild(previewItemBtn);

  card.classList.add('is-menu-open');
  card.appendChild(menu);
  trigger.setAttribute('aria-expanded', 'true');
  activeCardMenu = { card, trigger, menu };
}

/**
 * Cari trailer YouTube terbaik dari response videos TMDB (prioritas Trailer resmi).
 */
function pickQuickPreviewTrailer(videosData) {
  const list = (videosData && Array.isArray(videosData.results)) ? videosData.results : [];
  const youtubeVideos = list.filter((v) => v && v.site === 'YouTube' && v.key);
  if (youtubeVideos.length === 0) return null;
  return (
    youtubeVideos.find((v) => v.type === 'Trailer' && v.official) ||
    youtubeVideos.find((v) => v.type === 'Trailer') ||
    youtubeVideos.find((v) => v.type === 'Teaser') ||
    youtubeVideos[0]
  );
}

/**
 * Modal pratinjau cepat (Quick Preview) ala Netflix untuk kartu film/TV:
 * menampilkan backdrop, trailer inline, sinopsis, genre, tombol Watchlist,
 * Save to list, dan tombol ke halaman detail tanpa harus pindah halaman dulu.
 */
async function openQuickPreviewModal(item, sourceWatchBtn) {
  if (!item || !item.id || typeof createDialog !== 'function') return;

  const mediaType = item.type === 'tv' ? 'tv' : 'movie';
  const detailUrl = `detail.html?id=${item.id}&type=${mediaType}`;
  const dialog = createDialog('dialog--quick-preview');

  const body = document.createElement('div');
  body.className = 'quick-preview';

  // Media header (backdrop + slot trailer)
  const media = document.createElement('div');
  media.className = 'quick-preview__media';

  const mediaImg = document.createElement('img');
  mediaImg.className = 'quick-preview__backdrop';
  mediaImg.alt = item.title || '';
  const initialPoster = item.posterPath && typeof getImageUrl === 'function' ? getImageUrl(item.posterPath, 'poster') : null;
  if (initialPoster) {
    mediaImg.src = initialPoster;
    mediaImg.classList.add('quick-preview__backdrop--poster');
    attachImageFallback(mediaImg);
  }
  media.appendChild(mediaImg);

  const badge = document.createElement('span');
  badge.className = 'quick-preview__badge';
  badge.textContent = mediaType === 'tv' ? 'TV Show' : 'Movie';
  media.appendChild(badge);

  const trailerSlot = document.createElement('div');
  trailerSlot.className = 'quick-preview__trailer';
  trailerSlot.hidden = true;
  media.appendChild(trailerSlot);

  body.appendChild(media);

  // Konten teks & aksi
  const content = document.createElement('div');
  content.className = 'quick-preview__content';

  const titleEl = document.createElement('h2');
  titleEl.className = 'quick-preview__title';
  titleEl.textContent = item.title || '';
  content.appendChild(titleEl);

  const taglineEl = document.createElement('p');
  taglineEl.className = 'quick-preview__tagline';
  taglineEl.hidden = true;
  content.appendChild(taglineEl);

  const metaRow = document.createElement('div');
  metaRow.className = 'quick-preview__meta';

  const ratingSpan = document.createElement('span');
  ratingSpan.className = 'quick-preview__rating';
  ratingSpan.innerHTML =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/></svg>';
  ratingSpan.appendChild(document.createTextNode(formatRating(item.rating)));
  metaRow.appendChild(ratingSpan);

  const yearSpan = document.createElement('span');
  yearSpan.className = 'quick-preview__year';
  yearSpan.textContent = item.year || '-';
  metaRow.appendChild(yearSpan);

  const runtimeSpan = document.createElement('span');
  runtimeSpan.className = 'quick-preview__runtime';
  runtimeSpan.hidden = true;
  metaRow.appendChild(runtimeSpan);

  content.appendChild(metaRow);

  const genresEl = document.createElement('div');
  genresEl.className = 'quick-preview__genres';
  content.appendChild(genresEl);

  const overviewEl = document.createElement('p');
  overviewEl.className = 'quick-preview__overview quick-preview__overview--loading';
  overviewEl.textContent = 'Loading preview...';
  content.appendChild(overviewEl);

  const actions = document.createElement('div');
  actions.className = 'quick-preview__actions';

  const detailLink = document.createElement('a');
  detailLink.className = 'btn btn--primary';
  detailLink.href = detailUrl;
  detailLink.textContent = 'View Full Details';
  actions.appendChild(detailLink);

  const trailerBtn = document.createElement('button');
  trailerBtn.type = 'button';
  trailerBtn.className = 'btn btn--outline';
  trailerBtn.textContent = 'Watch Trailer';
  trailerBtn.hidden = true;
  actions.appendChild(trailerBtn);

  const cloudNotReady = typeof CinevraCloud !== 'undefined' && CinevraCloud.state().phase !== 'ready';
  const watchToggleBtn = document.createElement('button');
  watchToggleBtn.type = 'button';
  watchToggleBtn.className = 'btn btn--ghost';
  watchToggleBtn.disabled = cloudNotReady;
  const syncWatchButton = () => {
    const saved = typeof isInWatchlist === 'function' && isInWatchlist(item.id, mediaType);
    const activeLang = typeof getPreferredLanguage === 'function' ? getPreferredLanguage() : 'en-US';
    watchToggleBtn.textContent = translateUiText(saved ? 'In Watchlist' : 'Add to Watchlist', activeLang);
    watchToggleBtn.setAttribute('aria-pressed', String(saved));
    watchToggleBtn.classList.toggle('is-active', saved);
    if (sourceWatchBtn) {
      sourceWatchBtn.classList.toggle('is-active', saved);
      sourceWatchBtn.setAttribute('aria-pressed', String(saved));
    }
  };
  syncWatchButton();
  watchToggleBtn.addEventListener('click', async () => {
    watchToggleBtn.disabled = true;
    try {
      await toggleWatchlist({
        id: item.id,
        type: mediaType,
        title: item.title,
        posterPath: item.posterPath || null,
        rating: item.rating || 0,
        year: item.year || '-',
      });
      syncWatchButton();
    } finally {
      watchToggleBtn.disabled = false;
    }
  });
  actions.appendChild(watchToggleBtn);

  const listBtn = document.createElement('button');
  listBtn.type = 'button';
  listBtn.className = 'btn btn--ghost';
  listBtn.disabled = cloudNotReady;
  listBtn.textContent = 'Save to list';
  listBtn.addEventListener('click', () => {
    if (typeof openListPicker === 'function') {
      openListPicker(
        {
          id: item.id,
          type: mediaType,
          title: item.title,
          posterPath: item.posterPath || null,
          rating: item.rating || 0,
          year: item.year || '-',
        },
        () => syncWatchButton()
      );
    }
  });
  actions.appendChild(listBtn);

  content.appendChild(actions);
  body.appendChild(content);

  dialog.appendChild(body);
  dialog.appendChild(buildDialogCloseButton(dialog));

  // Hentikan trailer saat modal ditutup supaya audio tidak tetap jalan
  dialog.addEventListener('close', () => {
    trailerSlot.innerHTML = '';
    trailerSlot.hidden = true;
  });

  dialog.showModal();
  if (typeof getPreferredLanguage === 'function' && getPreferredLanguage() === 'id-ID') {
    translateSubtreeToId(dialog);
  }

  // Ambil detail lengkap + trailer dari TMDB secara paralel (otomatis pakai cache sessionStorage)
  const fetchDetailFn = mediaType === 'tv'
    ? (typeof fetchTVDetails === 'function' ? fetchTVDetails : null)
    : (typeof fetchMovieDetails === 'function' ? fetchMovieDetails : null);
  const fetchVideosFn = mediaType === 'tv'
    ? (typeof fetchTVVideos === 'function' ? fetchTVVideos : null)
    : (typeof fetchMovieVideos === 'function' ? fetchMovieVideos : null);

  if (!fetchDetailFn) {
    overviewEl.classList.remove('quick-preview__overview--loading');
    overviewEl.textContent = 'No synopsis available yet.';
    return;
  }

  try {
    const [detailResult, videosResult] = await Promise.allSettled([
      fetchDetailFn(item.id),
      fetchVideosFn ? fetchVideosFn(item.id) : Promise.resolve(null),
    ]);

    if (!dialog.open) return;

    if (detailResult.status === 'fulfilled' && detailResult.value) {
      const details = detailResult.value;
      const fullTitle = mediaType === 'tv' ? details.name : details.title;
      if (fullTitle) titleEl.textContent = fullTitle;

      const backdropUrl = details.backdrop_path && typeof getImageUrl === 'function'
        ? getImageUrl(details.backdrop_path, 'backdropSmall')
        : null;
      if (backdropUrl) {
        mediaImg.src = backdropUrl;
        mediaImg.classList.remove('quick-preview__backdrop--poster');
      }

      if (details.tagline) {
        taglineEl.textContent = details.tagline;
        taglineEl.hidden = false;
      }

      if (details.vote_average) {
        ratingSpan.innerHTML =
          '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/></svg>';
        ratingSpan.appendChild(document.createTextNode(formatRating(details.vote_average)));
      }

      const rawDate = mediaType === 'tv' ? details.first_air_date : details.release_date;
      if (rawDate) yearSpan.textContent = formatYear(rawDate);

      if (mediaType === 'movie' && details.runtime) {
        runtimeSpan.textContent = formatRuntime(details.runtime);
        runtimeSpan.hidden = false;
      } else if (mediaType === 'tv' && details.number_of_seasons) {
        const count = details.number_of_seasons;
        runtimeSpan.textContent = `${count} ${count === 1 ? 'season' : 'seasons'}`;
        runtimeSpan.hidden = false;
      }

      genresEl.innerHTML = '';
      (details.genres || []).slice(0, 4).forEach((g) => {
        const pill = document.createElement('span');
        pill.className = 'quick-preview__genre';
        pill.textContent = g.name;
        genresEl.appendChild(pill);
      });

      overviewEl.classList.remove('quick-preview__overview--loading');
      overviewEl.textContent = (details.overview && details.overview.trim()) || 'No synopsis available yet.';
    } else {
      overviewEl.classList.remove('quick-preview__overview--loading');
      overviewEl.textContent = 'Could not load preview right now.';
    }

    const trailer = videosResult.status === 'fulfilled' ? pickQuickPreviewTrailer(videosResult.value) : null;
    if (trailer && trailer.key) {
      trailerBtn.hidden = false;
      let playing = false;
      trailerBtn.addEventListener('click', () => {
        playing = !playing;
        if (playing) {
          trailerSlot.innerHTML = '';
          const iframe = document.createElement('iframe');
          iframe.src = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(trailer.key)}?autoplay=1&rel=0`;
          iframe.title = `${titleEl.textContent} Trailer`;
          iframe.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture';
          iframe.allowFullscreen = true;
          trailerSlot.appendChild(iframe);
          trailerSlot.hidden = false;
          trailerBtn.textContent = 'Hide Trailer';
        } else {
          trailerSlot.innerHTML = '';
          trailerSlot.hidden = true;
          trailerBtn.textContent = 'Watch Trailer';
        }
        if (typeof getPreferredLanguage === 'function' && getPreferredLanguage() === 'id-ID') {
          translateSubtreeToId(trailerBtn);
        }
      });
    }
    if (typeof getPreferredLanguage === 'function' && getPreferredLanguage() === 'id-ID') {
      translateSubtreeToId(dialog);
    }
  } catch (error) {
    if (!dialog.open) return;
    overviewEl.classList.remove('quick-preview__overview--loading');
    overviewEl.textContent = 'Could not load preview right now.';
    if (typeof getPreferredLanguage === 'function' && getPreferredLanguage() === 'id-ID') {
      translateSubtreeToId(dialog);
    }
  }
}

function createMovieCard(item) {
  const card = document.createElement('article');
  card.className = 'movie-card';

  const posterWrap = document.createElement('div');
  posterWrap.className = 'movie-card__poster-wrap';

  const detailUrl = `detail.html?id=${item.id}&type=${item.type}`;

  // poster dibungkus <a> asli (bukan div + click listener) supaya card bisa
  // difokus keyboard, kebaca screen reader sebagai link, dan bisa dibuka di
  // tab baru lewat ctrl/cmd-klik atau klik tengah
  const posterLink = document.createElement('a');
  posterLink.className = 'movie-card__poster-link';
  posterLink.href = detailUrl;
  posterLink.setAttribute('aria-label', item.title);

  const poster = item.posterPath ? getImageUrl(item.posterPath, 'posterSmall') : null;

  if (poster) {
    const img = document.createElement('img');
    applyPosterSrcset(img, item.posterPath);
    img.src = poster;
    img.alt = ''; // dekoratif, nama link-nya udah kebaca dari aria-label di posterLink
    img.loading = 'lazy';
    img.decoding = 'async';
    attachImageFallback(img);
    posterLink.appendChild(img);
  } else {
    const noPoster = document.createElement('div');
    noPoster.className = 'movie-card__no-poster';
    noPoster.textContent = item.title;
    posterLink.appendChild(noPoster);
  }

  posterWrap.appendChild(posterLink);

  const previewBtn = document.createElement('button');
  previewBtn.type = 'button';
  previewBtn.className = 'movie-card__preview-btn';
  previewBtn.setAttribute('aria-label', `Quick preview for ${item.title}`);
  previewBtn.title = 'Quick preview';
  previewBtn.innerHTML =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg>';
  posterWrap.appendChild(previewBtn);

  const ratingBadge = document.createElement('span');
  ratingBadge.className = 'movie-card__rating';
  // SVG di sini konten statis (bukan dari luar), aman dipasang lewat innerHTML
  ratingBadge.innerHTML =
    '<svg viewBox="0 0 24 24"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/></svg>';
  ratingBadge.appendChild(document.createTextNode(formatRating(item.rating)));
  posterWrap.appendChild(ratingBadge);

  const cloudNotReady = typeof CinevraCloud !== 'undefined' && CinevraCloud.state().phase !== 'ready';

  const watchBtn = document.createElement('button');
  watchBtn.type = 'button';
  const alreadySaved = isInWatchlist(item.id, item.type);
  watchBtn.className = `movie-card__watch-btn${alreadySaved ? ' is-active' : ''}`;
  watchBtn.setAttribute('aria-label', 'Add to Watchlist');
  watchBtn.setAttribute('aria-pressed', String(alreadySaved));
  watchBtn.disabled = cloudNotReady;
  watchBtn.innerHTML =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 5c0-1.1.9-2 2-2h10a2 2 0 0 1 2 2v16l-7-4-7 4V5z"/></svg>';
  posterWrap.appendChild(watchBtn);

  const moreBtn = document.createElement('button');
  moreBtn.type = 'button';
  moreBtn.className = 'movie-card__more-btn';
  moreBtn.setAttribute('aria-haspopup', 'menu');
  moreBtn.setAttribute('aria-expanded', 'false');
  moreBtn.setAttribute('aria-label', `More actions for ${item.title}`);
  moreBtn.disabled = cloudNotReady;
  moreBtn.innerHTML =
    '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="12" cy="5" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="12" cy="19" r="2"/></svg>';
  posterWrap.appendChild(moreBtn);

  // judul juga dibungkus <a> sendiri (bukan cuma poster), pola umum di
  // card film/TV, biar tetap bisa diklik/di-tap walau posternya gagal load
  const titleLink = document.createElement('a');
  titleLink.className = 'movie-card__title-link';
  titleLink.href = detailUrl;

  const title = document.createElement('h3');
  title.className = 'movie-card__title';
  title.textContent = item.title;
  titleLink.appendChild(title);

  const meta = document.createElement('p');
  meta.className = 'movie-card__meta';
  meta.textContent = item.metaText || item.year || '-';

  card.appendChild(posterWrap);
  card.appendChild(titleLink);
  card.appendChild(meta);

  // tombol watchlist di dalam card (sibling dari posterLink, bukan nested
  // di dalamnya, jadi klik di sini gak ikut mentrigger navigasi <a>)
  watchBtn.addEventListener('click', async (event) => {
    event.stopPropagation();
    const { metaText, ...savedItem } = item;
    const nowActive = await toggleWatchlist(savedItem);
    watchBtn.classList.toggle('is-active', nowActive);
    watchBtn.setAttribute('aria-pressed', String(nowActive));
    playWatchBtnPop(watchBtn);
  });

  previewBtn.addEventListener('click', (event) => {
    event.stopPropagation();
    const { metaText, ...savedItem } = item;
    openQuickPreviewModal(savedItem, watchBtn);
  });

  moreBtn.addEventListener('click', (event) => {
    event.stopPropagation();
    openCardActionMenu(card, moreBtn, item, watchBtn);
  });

  return card;
}

/**
 * Membuat kartu orang (aktor/kru) dengan tampilan sejajar kartu film,
 * dipakai di hasil pencarian. Nama diset lewat textContent, bukan innerHTML.
 * @param {Object} person - { id, name, profilePath, department }
 * @returns {HTMLElement}
 */
function createPersonCard(person) {
  const card = document.createElement('article');
  card.className = 'movie-card';

  const posterWrap = document.createElement('div');
  posterWrap.className = 'movie-card__poster-wrap';

  const personUrl = `person.html?id=${person.id}`;

  const posterLink = document.createElement('a');
  posterLink.className = 'movie-card__poster-link';
  posterLink.href = personUrl;
  posterLink.setAttribute('aria-label', person.name);

  const photo = person.profilePath ? getImageUrl(person.profilePath, 'profileCard') : null;
  if (photo) {
    const img = document.createElement('img');
    img.src = photo;
    img.alt = '';
    img.loading = 'lazy';
    attachImageFallback(img);
    posterLink.appendChild(img);
  } else {
    const noPhoto = document.createElement('div');
    noPhoto.className = 'movie-card__no-poster';
    noPhoto.textContent = person.name;
    posterLink.appendChild(noPhoto);
  }
  posterWrap.appendChild(posterLink);

  const titleLink = document.createElement('a');
  titleLink.className = 'movie-card__title-link';
  titleLink.href = personUrl;

  const title = document.createElement('h3');
  title.className = 'movie-card__title';
  title.textContent = person.name;
  titleLink.appendChild(title);

  const meta = document.createElement('p');
  meta.className = 'movie-card__meta';
  meta.textContent = person.department || 'Person';

  card.appendChild(posterWrap);
  card.appendChild(titleLink);
  card.appendChild(meta);
  return card;
}

/**
 * Menampilkan beberapa kartu skeleton (placeholder) sementara data dimuat.
 * @param {HTMLElement} container
 * @param {number} count
 */
function renderCardSkeletons(container, count = 6) {
  container.innerHTML = '';
  for (let i = 0; i < count; i += 1) {
    const skeleton = document.createElement('div');
    skeleton.className = 'movie-card skeleton-card';
    skeleton.innerHTML = `
      <div class="movie-card__poster-wrap skeleton"></div>
      <div class="skeleton-text skeleton"></div>
      <div class="skeleton-text skeleton-text--sm skeleton"></div>
    `;
    container.appendChild(skeleton);
  }
}

/**
 * Mengisi <select id="yearFilter"> dengan pilihan tahun,
 * dari tahun sekarang (+1 buat film yang akan rilis) mundur ke 1950.
 * Dipakai bareng di movies.js & tv-shows.js.
 */
function populateYearFilter(selectElement) {
  const currentYear = new Date().getFullYear();
  for (let y = currentYear + 1; y >= 1950; y -= 1) {
    const option = document.createElement('option');
    option.value = y;
    option.textContent = y;
    selectElement.appendChild(option);
  }
}

/**
 * Membuat komponen dropdown multi-select (dipakai buat filter Genre
 * di movies.js & tv-shows.js, karena user bisa pilih lebih dari satu genre).
 * @param {Object} options
 *   fetchGenres  - fungsi async yang return { genres: [{id, name}] }
 *   initialIds   - array genre id yang sudah aktif dari awal (misal dari URL)
 *   onChange     - dipanggil dengan array genre id terbaru tiap kali berubah
 */
function initGenreMultiSelect({ fetchGenres, initialIds = [], onChange }) {
  const toggle = document.getElementById('genreToggle');
  const toggleLabel = document.getElementById('genreToggleLabel');
  const panel = document.getElementById('genrePanel');
  if (!toggle || !panel) return;

  let selected = initialIds.map(String);
  let genreList = [];

  function updateLabel() {
    if (selected.length === 0) {
      toggleLabel.textContent = 'All Genres';
    } else if (selected.length === 1) {
      const genre = genreList.find((g) => String(g.id) === selected[0]);
      toggleLabel.textContent = genre ? genre.name : '1 Genre';
    } else {
      toggleLabel.textContent = `${selected.length} Genres`;
    }
  }

  fetchGenres()
    .then((data) => {
      genreList = data.genres || [];

      // nama genre dari TMDB -> bikin elemen lalu isi lewat textContent
      panel.innerHTML = '';

      const panelHead = document.createElement('div');
      panelHead.className = 'multi-select__head';
      const panelTitle = document.createElement('span');
      panelTitle.className = 'multi-select__title';
      panelTitle.textContent = 'Genres';
      const panelClose = document.createElement('button');
      panelClose.type = 'button';
      panelClose.className = 'multi-select__close';
      panelClose.setAttribute('aria-label', 'Close genres');
      panelClose.innerHTML =
        '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>';
      panelClose.addEventListener('click', () => {
        panel.classList.remove('is-open');
        toggle.classList.remove('is-open');
        toggle.setAttribute('aria-expanded', 'false');
        toggle.focus();
      });
      panelHead.append(panelTitle, panelClose);
      panel.appendChild(panelHead);

      genreList.forEach((g) => {
        const label = document.createElement('label');
        label.className = 'multi-select__option';

        const checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        checkbox.value = g.id;
        checkbox.checked = selected.includes(String(g.id));

        label.appendChild(checkbox);
        label.appendChild(document.createTextNode(g.name));
        panel.appendChild(label);
      });

      const clearBtn = document.createElement('button');
      clearBtn.type = 'button';
      clearBtn.className = 'multi-select__clear';
      clearBtn.id = 'genreClearBtn';
      clearBtn.textContent = 'Clear all';
      panel.appendChild(clearBtn);

      updateLabel();

      panel.querySelectorAll('input[type="checkbox"]').forEach((checkbox) => {
        checkbox.addEventListener('change', () => {
          selected = checkbox.checked
            ? [...selected, checkbox.value]
            : selected.filter((id) => id !== checkbox.value);
          updateLabel();
          onChange([...selected]);
        });
      });

      document.getElementById('genreClearBtn').addEventListener('click', () => {
        selected = [];
        panel.querySelectorAll('input[type="checkbox"]').forEach((cb) => {
          cb.checked = false;
        });
        updateLabel();
        onChange([...selected]);
      });
    })
    .catch((error) => {
      console.error('Gagal memuat daftar genre:', error);
      panel.innerHTML = `<p class="navbar__search-empty">Failed to load genres.</p>`;
    });

  toggle.addEventListener('click', (event) => {
    event.stopPropagation();
    const isOpen = panel.classList.toggle('is-open');
    toggle.classList.toggle('is-open', isOpen);
    toggle.setAttribute('aria-expanded', String(isOpen));
  });

  document.addEventListener('click', (event) => {
    if (!toggle.contains(event.target) && !panel.contains(event.target)) {
      panel.classList.remove('is-open');
      toggle.classList.remove('is-open');
      toggle.setAttribute('aria-expanded', 'false');
    }
  });

  // Escape nutup dropdown-nya, balikin fokus ke tombol toggle
  panel.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    panel.classList.remove('is-open');
    toggle.classList.remove('is-open');
    toggle.setAttribute('aria-expanded', 'false');
    toggle.focus();
  });
}

/* =========================================================
   SCROLL REVEAL
   Dipakai untuk elemen yang mau fade-up pas discroll ke viewport.
   IntersectionObserver dibuat sekali (revealObserver), lalu dipakai
   ulang tiap kali ada elemen baru yang perlu di-observe.
   ========================================================= */

let revealObserver = null;

function getRevealObserver() {
  if (revealObserver) return revealObserver;

  revealObserver = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          revealObserver.unobserve(entry.target); // cukup sekali animasi per elemen
        }
      });
    },
    { threshold: 0.12, rootMargin: '0px 0px -40px 0px' }
  );

  return revealObserver;
}

/**
 * Mendaftarkan satu elemen supaya di-fade-up otomatis pas masuk viewport.
 * @param {HTMLElement} el
 * @param {number} index - urutan elemen (buat delay cascade), opsional
 */
function observeReveal(el, index = 0) {
  if (!el) return;
  el.classList.add('reveal');
  el.style.setProperty('--reveal-index', index);
  getRevealObserver().observe(el);
}

/**
 * Mendaftarkan semua elemen yang sudah punya class "reveal" di HTML
 * (dipanggil sekali di awal, buat elemen statis kayak section di home).
 */
function initScrollReveal() {
  document.querySelectorAll('.reveal').forEach((el) => getRevealObserver().observe(el));
}

/* =========================================================
   SCROLL TO TOP BUTTON
   ========================================================= */

function initScrollTopButton() {
  const btn = document.createElement('button');
  btn.className = 'scroll-top-btn';
  btn.type = 'button';
  btn.setAttribute('aria-label', 'Back to top');
  btn.innerHTML = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="19" x2="12" y2="5"></line><polyline points="5 12 12 5 19 12"></polyline></svg>`;
  document.body.appendChild(btn);

  btn.addEventListener('click', () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });

  window.addEventListener('scroll', () => {
    btn.classList.toggle('is-visible', window.scrollY > 500);
  });
}

/* =========================================================
   PAGE PROGRESS BAR
   ========================================================= */

let progressHideTimer = null;

/**
 * Menampilkan progress bar tipis di atas layar dan
   menganimasikannya maju sampai ~78% (belum penuh, nunggu
   dipanggil hidePageProgress() saat data selesai diambil).
 */
function showPageProgress() {
  let bar = document.getElementById('pageProgress');
  if (!bar) {
    bar = document.createElement('div');
    bar.id = 'pageProgress';
    bar.className = 'page-progress';
    document.body.prepend(bar);
  }

  clearTimeout(progressHideTimer);
  bar.classList.remove('is-done');
  // reset dulu ke 0% sebelum dianimasikan lagi, biar transition-nya kelihatan
  bar.style.transition = 'none';
  bar.style.width = '0%';
  // force reflow supaya reset di atas benar-benar diterapkan sebelum class baru ditambahkan
  void bar.offsetWidth;
  bar.style.transition = '';
  bar.classList.add('is-loading');
}

/**
 * Menyelesaikan progress bar (lompat ke 100%) lalu memudarkannya.
 */
function hidePageProgress() {
  const bar = document.getElementById('pageProgress');
  if (!bar) return;

  bar.classList.remove('is-loading');
  bar.classList.add('is-done');

  progressHideTimer = setTimeout(() => {
    bar.classList.remove('is-done');
    bar.style.opacity = '0';
    bar.style.width = '0%';
  }, 400);
}

/* =========================================================
   INFINITE SCROLL (opsional, dipakai di movies.html & tv-shows.html)
   Tombol "Load More" yang sudah ada TETAP berfungsi normal.
   Toggle ini cuma nambahin opsi: kalau dinyalakan, tombol yang sama
   otomatis "diklik" begitu kelihatan di layar waktu di-scroll,
   jadi browsing di HP gak perlu tap-tap manual tiap mau lanjut.
   Preferensi disimpan di localStorage biar diingat di kunjungan berikutnya.
   ========================================================= */

function isInfiniteScrollEnabled() {
  try {
    return localStorage.getItem(INFINITE_SCROLL_STORAGE_KEY) === 'true';
  } catch (error) {
    return false;
  }
}

function setInfiniteScrollEnabled(enabled) {
  try {
    localStorage.setItem(INFINITE_SCROLL_STORAGE_KEY, enabled ? 'true' : 'false');
  } catch (error) {
    // localStorage gak tersedia (mode private ketat, dsb), preferensi
    // cukup berlaku untuk sesi ini saja, gak masalah
  }
}

/**
 * @param {HTMLButtonElement} loadMoreBtn - tombol Load More yang sudah ada di halaman
 */
function initInfiniteScroll(loadMoreBtn) {
  const toggleInput = document.getElementById('infiniteScrollToggle');
  if (!toggleInput || !loadMoreBtn) return;

  toggleInput.checked = isInfiniteScrollEnabled();
  let observer = null;

  const observerCallback = (entries) => {
    entries.forEach((entry) => {
      // .click() otomatis gak akan ngapa-ngapain kalau tombolnya
      // sedang disabled (lagi loading) atau disembunyikan (data habis),
      // jadi gak perlu pengecekan tambahan di sini
      if (entry.isIntersecting) loadMoreBtn.click();
    });
  };

  const startObserving = () => {
    if (observer) return;
    // rootMargin dibuat lebar biar mulai loading sebelum tombolnya
    // beneran keliatan penuh, jadi transisinya berasa mulus
    observer = new IntersectionObserver(observerCallback, { rootMargin: '400px' });
    observer.observe(loadMoreBtn);
  };

  const stopObserving = () => {
    if (!observer) return;
    observer.disconnect();
    observer = null;
  };

  if (toggleInput.checked) startObserving();

  toggleInput.addEventListener('change', () => {
    setInfiniteScrollEnabled(toggleInput.checked);
    toggleInput.checked ? startObserving() : stopObserving();
  });
}

/* =========================================================
   NAVBAR AUTO-HIDE (mobile)
   Header disembunyikan pas user scroll ke bawah, biar layar HP
   lebih lega buat lihat poster/konten. Muncul lagi begitu di-scroll
   ke atas dikit aja, jadi menu/search tetap gampang dijangkau.
   Class .navbar--hidden cuma berefek di breakpoint mobile (lihat style.css).
   ========================================================= */

function initNavbarAutoHide() {
  const navbar = document.querySelector('.navbar');
  if (!navbar) return;

  let lastScrollY = window.scrollY;
  let ticking = false;
  const REVEAL_THRESHOLD = 80; // di atas titik ini (deket puncak halaman), header selalu tampil

  const updateNavbar = () => {
    const currentScrollY = window.scrollY;

    // jangan sembunyikan header selagi menu hamburger atau search mobile lagi kebuka,
    // biar panelnya gak keliatan "ngambang" tanpa header di atasnya
    const menuOpen =
      document.querySelector('.navbar__links.is-open') ||
      document.querySelector('.navbar__search.is-mobile-open');

    if (menuOpen || currentScrollY <= REVEAL_THRESHOLD) {
      navbar.classList.remove('navbar--hidden');
    } else if (currentScrollY > lastScrollY) {
      navbar.classList.add('navbar--hidden'); // lagi scroll ke bawah
    } else {
      navbar.classList.remove('navbar--hidden'); // lagi scroll ke atas
    }

    lastScrollY = currentScrollY;
    ticking = false;
  };

  window.addEventListener('scroll', () => {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(updateNavbar);
  });
}

/* =========================================================
  INIT - dijalankan di semua halaman
   ========================================================= */

document.addEventListener('DOMContentLoaded', () => {
  initNavbarToggle();
  highlightActiveNavLink();
  initNavbarSearch();
  initMobileSearchToggle();
  initSearchShortcut();
  initShortcutsModal();
  initNavbarPreferences();
  initSpoilerFreeReveal();
  initLanguageToggle();
  initUiLanguage();
  initScrollReveal();
  initScrollTopButton();
  initNavbarAutoHide();
  initSurpriseMeButton();
});
// Pilihan platform mengikuti negara dan jenis katalog, bukan daftar hardcode.
function initStreamingFilters({ type, state, onChange }) {
  const country = document.getElementById('streamingCountry');
  const platform = document.getElementById('streamingPlatform');
  const hint = document.getElementById('streamingHint');
  let request = 0;
  let providersLoading = false;
  const sync = () => {
    if (state.watchRegion && ![...country.options].some(option => option.value === state.watchRegion)) {
      country.add(new Option(state.watchRegion, state.watchRegion));
    }
    country.value = state.watchRegion;
    const search = Boolean(state.searchQuery);
    country.disabled = search;
    platform.disabled = search || !state.watchRegion || providersLoading;
    hint.textContent = search
      ? 'Clear the title search to browse by streaming platform and country.'
      : 'Streaming availability by JustWatch. Includes subscriptions, free streaming and ads.';
  };
  const loadProviders = async () => {
    const version = ++request;
    providersLoading = true;
    platform.replaceChildren(new Option('All platforms', ''));
    if (state.providerId) {
      platform.add(new Option(`Selected platform ${state.providerId}`, state.providerId));
      platform.value = state.providerId;
    }
    sync();
    if (!state.watchRegion) { providersLoading = false; sync(); return; }
    try {
      const data = await fetchStreamingProviders(type, state.watchRegion);
      if (version !== request) return;
      platform.replaceChildren(new Option('All platforms', ''));
      (data.results || []).sort((a, b) => a.provider_name.localeCompare(b.provider_name)).forEach(provider => {
        platform.add(new Option(provider.provider_name, provider.provider_id));
      });
      if (state.providerId && ![...platform.options].some(option => option.value === state.providerId)) {
        state.providerId = '';
        onChange();
      }
      platform.value = state.providerId;
      providersLoading = false;
      sync();
    } catch {
      if (version !== request) return;
      providersLoading = false;
      sync();
      platform.disabled = true;
      hint.textContent = 'Could not load platforms. Change country to retry.';
    }
  };
  country.addEventListener('change', () => {
    state.watchRegion = country.value;
    state.providerId = '';
    state.list = '';
    if (typeof setPreferredWatchRegion === 'function') {
      setPreferredWatchRegion(country.value);
    }
    loadProviders();
    onChange();
  });
  platform.addEventListener('change', () => {
    state.providerId = platform.value;
    state.list = '';
    onChange();
  });
  fetchStreamingRegions().then(data => {
    const regions = data.results || [];
    country.replaceChildren(new Option('All countries', ''));
    regions.sort((a, b) => (a.english_name || a.iso_3166_1).localeCompare(b.english_name || b.iso_3166_1)).forEach(region => {
      country.add(new Option(region.english_name || region.iso_3166_1, region.iso_3166_1));
    });
    if (state.watchRegion && !regions.some(region => region.iso_3166_1 === state.watchRegion)) {
      state.watchRegion = '';
      state.providerId = '';
      onChange();
    }
    sync();
    loadProviders();
  }).catch(() => {
    sync();
    loadProviders();
  });
  sync();
  return sync;
}

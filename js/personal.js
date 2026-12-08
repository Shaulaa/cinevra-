function extractPersonalRuntime(type, details) {
  if (!details || typeof details !== 'object') return null;
  if (type === 'movie') {
    return Number.isFinite(details.runtime) && details.runtime > 0 ? Math.round(details.runtime) : null;
  }
  const epTimes = Array.isArray(details.episode_run_time)
    ? details.episode_run_time.filter(n => Number.isFinite(n) && n > 0)
    : [];
  if (epTimes.length) {
    return Math.round(epTimes.reduce((sum, n) => sum + n, 0) / epTimes.length);
  }
  const lastEp = details.last_episode_to_air?.runtime;
  return Number.isFinite(lastEp) && lastEp > 0 ? Math.round(lastEp) : null;
}

function normalizeDiaryItem(item) {
  if (!item || typeof item.title !== 'string' || !item.title.trim()) return null;
  const normalized = {
    title: item.title.trim().slice(0, 300),
    posterPath: typeof item.posterPath === 'string' && /^\/[a-zA-Z0-9_-]+\.(jpg|png|webp)$/i.test(item.posterPath) ? item.posterPath : null,
    year: /^\d{4}$/.test(String(item.year || '')) ? String(item.year) : '',
  };
  if (Number.isInteger(item.runtime) && item.runtime > 0 && item.runtime <= 2000) {
    normalized.runtime = item.runtime;
  }
  return normalized;
}

function normalizePersonalRecord(record) {
  return {
    rating: Number.isInteger(record?.rating) && record.rating >= 1 && record.rating <= 10 ? record.rating : '',
    watchedOn: typeof record?.watchedOn === 'string' ? record.watchedOn : '',
    note: typeof record?.note === 'string' ? record.note.slice(0, 1000) : '',
    episodes: Array.isArray(record?.episodes) ? [...new Set(record.episodes.filter(key => typeof key === 'string' && /^\d+:\d+$/.test(key)))] : [],
    item: normalizeDiaryItem(record?.item),
  };
}

function getPersonalRecord(type, id) {
  try {
    const records = JSON.parse((typeof CinevraCloud !== 'undefined' ? CinevraCloud.read('cinevra_personal') : localStorage.getItem('cinevra_personal')));
    const record = records && records[`${type}:${id}`];
    return normalizePersonalRecord(record);
  } catch {
    return normalizePersonalRecord(null);
  }
}

function isDiaryDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

// Cuma baca catatan yang ada, progres episode saja bukan entri diary.
function getDiaryEntries() {
  const records = JSON.parse((typeof CinevraCloud !== 'undefined' ? CinevraCloud.read('cinevra_personal') : localStorage.getItem('cinevra_personal')) || '{}');
  if (!records || typeof records !== 'object' || Array.isArray(records)) throw new Error('Invalid personal records');
  return Object.entries(records).flatMap(([key, value]) => {
    const match = /^(movie|tv):([1-9]\d*)$/.exec(key);
    if (!match || !Number.isSafeInteger(Number(match[2]))) return [];
    const record = normalizePersonalRecord(value);
    record.watchedOn = isDiaryDate(record.watchedOn) ? record.watchedOn : '';
    if (!record.rating && !record.watchedOn && !record.note.trim()) return [];
    return [{ key, type: match[1], id: Number(match[2]), ...record }];
  });
}

function savePersonalRecord(type, id, patch) {
  let records;
  try { records = JSON.parse((typeof CinevraCloud !== 'undefined' ? CinevraCloud.read('cinevra_personal') : localStorage.getItem('cinevra_personal'))); } catch { records = {}; }
  if (!records || typeof records !== 'object' || Array.isArray(records)) records = {};
  records[`${type}:${id}`] = { ...getPersonalRecord(type, id), ...patch };
  if (typeof CinevraCloud !== 'undefined') return CinevraCloud.write('cinevra_personal', JSON.stringify(records));
  localStorage.setItem('cinevra_personal', JSON.stringify(records));
}

function initPersonalDetails(item, details) {
  const section = document.getElementById('personalSection');
  section.hidden = false;
  const form = document.getElementById('personalForm');
  if (typeof CinevraCloud !== 'undefined' && CinevraCloud.state().user) section.querySelector('p').textContent = 'Your review is private and saved to your account.';
  if (typeof CinevraCloud !== 'undefined' && CinevraCloud.state().phase !== 'ready') form.querySelectorAll('input,select,textarea,button').forEach(control => control.disabled = true);
  const rating = document.getElementById('personalRating');
  const date = document.getElementById('personalDate');
  const note = document.getElementById('personalNote');
  for (let value = 1; value <= 10; value++) rating.add(new Option(`${value} / 10`, value));
  const populate = () => {
    const record = getPersonalRecord(item.type, item.id);
    rating.value = record.rating;
    date.value = record.watchedOn;
    note.value = record.note;
  };
  populate();
  if (typeof window !== 'undefined' && window.location?.hash === '#personalSection') {
    section.scrollIntoView({ block: 'start', behavior: 'instant' });
    rating.focus({ preventScroll: true });
  }
  const status = document.getElementById('personalStatus');
  form.addEventListener('submit', async event => {
    event.preventDefault();
    try {
      await savePersonalRecord(item.type, item.id, {
        rating: rating.value ? Number(rating.value) : '', watchedOn: date.value, note: note.value.trim(),
        item: normalizeDiaryItem({
          title: item.title,
          posterPath: item.posterPath,
          year: (item.releaseDate || '').slice(0, 4),
          runtime: extractPersonalRuntime(item.type, details),
        }),
      });
      status.textContent = typeof CinevraCloud !== 'undefined' && CinevraCloud.state().user ? 'Saved to your account' : 'Saved on this browser';
      form.dataset && (form.dataset.dirty = 'false');
    } catch (error) { status.textContent = error.cinevra ? error.message : 'Could not save. Browser storage is unavailable or full.'; }
  });
  document.getElementById('personalClear').addEventListener('click', async () => {
    try {
      await savePersonalRecord(item.type, item.id, { rating: '', watchedOn: '', note: '' });
      populate();
      status.textContent = 'Personal review cleared';
    } catch (error) { status.textContent = error.cinevra ? error.message : 'Could not clear your review. Please try again.'; }
  });
  if (item.type === 'tv') initEpisodeTracker(item.id, details);
}

// Bantu parsing angka season/episode positif biar key selalu valid.
function parseEpisodeInt(value, allowZero = false) {
  if (typeof value === 'number') {
    return Number.isInteger(value) && (allowZero ? value >= 0 : value > 0) ? value : null;
  }
  if (typeof value === 'string' && /^\d+$/.test(value.trim())) {
    const num = Number(value.trim());
    return Number.isSafeInteger(num) && (allowZero ? num >= 0 : num > 0) ? num : null;
  }
  return null;
}

// Ambil daftar key "season:episode" yang valid untuk satu season.
function getSeasonEpisodeKeys(seasonNumber, episodes) {
  const season = parseEpisodeInt(seasonNumber, true);
  if (season === null || !Array.isArray(episodes)) return [];
  const seen = new Set();
  const keys = [];
  for (const ep of episodes) {
    const epNum = ep && typeof ep === 'object' ? parseEpisodeInt(ep.episode_number, false) : null;
    if (epNum === null) continue;
    const key = `${season}:${epNum}`;
    if (!seen.has(key)) {
      seen.add(key);
      keys.push(key);
    }
  }
  return keys;
}

// Hitung progres satu season plus episode pertama yang belum ditonton (Up Next).
function computeSeasonProgress(seasonNumber, episodes, watchedSet) {
  const season = parseEpisodeInt(seasonNumber, true);
  const watched = watchedSet instanceof Set
    ? watchedSet
    : new Set(Array.isArray(watchedSet) ? watchedSet : []);
  if (season === null || !Array.isArray(episodes)) {
    return { watchedCount: 0, totalCount: 0, allWatched: false, upNext: null };
  }
  const seen = new Set();
  let watchedCount = 0;
  let totalCount = 0;
  let upNext = null;
  for (const ep of episodes) {
    const epNum = ep && typeof ep === 'object' ? parseEpisodeInt(ep.episode_number, false) : null;
    if (epNum === null) continue;
    const key = `${season}:${epNum}`;
    if (seen.has(key)) continue;
    seen.add(key);
    totalCount += 1;
    if (watched.has(key)) {
      watchedCount += 1;
    } else if (!upNext) {
      upNext = ep;
    }
  }
  return {
    watchedCount,
    totalCount,
    allWatched: totalCount > 0 && watchedCount === totalCount,
    upNext,
  };
}

// Tambah atau hapus semua episode satu season tanpa nyentuh season lain.
function toggleSeasonEpisodes(existingEpisodes, seasonNumber, episodes, markAll) {
  const next = new Set(
    Array.isArray(existingEpisodes)
      ? existingEpisodes.filter(key => typeof key === 'string' && /^\d+:\d+$/.test(key))
      : []
  );
  const seasonKeys = getSeasonEpisodeKeys(seasonNumber, episodes);
  for (const key of seasonKeys) {
    if (markAll) next.add(key);
    else next.delete(key);
  }
  return [...next].sort((a, b) => {
    const [sa, ea] = a.split(':').map(Number);
    const [sb, eb] = b.split(':').map(Number);
    return sa - sb || ea - eb;
  });
}

function initEpisodeTracker(id, details) {
  const section = document.getElementById('episodeSection');
  section.hidden = false;
  const select = document.getElementById('episodeSeason');
  const list = document.getElementById('episodeList');
  const status = document.getElementById('episodeStatus');
  const toggle = document.getElementById('episodeSeasonToggle');
  const seasons = (details.seasons || []).filter(season => season.season_number > 0 && season.episode_count > 0);
  const total = seasons.reduce((sum, season) => sum + season.episode_count, 0);
  const validKeys = new Set(seasons.flatMap(season => Array.from({ length: season.episode_count }, (_, index) => `${season.season_number}:${index + 1}`)));

  // Pasang bar Up Next & aksi cepat satu season tepat di atas daftar episode.
  const existingBar = typeof section.querySelector === 'function' ? section.querySelector('.episode-tracker__season-bar') : null;
  const seasonBar = existingBar || document.createElement('div');
  seasonBar.className = 'episode-tracker__season-bar';
  seasonBar.hidden = true;

  const upNextBox = document.createElement('div');
  upNextBox.className = 'episode-tracker__upnext';
  const upNextText = document.createElement('span');
  upNextText.className = 'episode-tracker__upnext-text';
  const upNextBtn = document.createElement('button');
  upNextBtn.type = 'button';
  upNextBtn.className = 'btn btn--primary episode-tracker__upnext-btn';
  upNextBtn.textContent = 'Mark watched';
  upNextBox.append(upNextText, upNextBtn);

  const seasonActions = document.createElement('div');
  seasonActions.className = 'episode-tracker__season-actions';
  const seasonToggleBtn = document.createElement('button');
  seasonToggleBtn.type = 'button';
  seasonToggleBtn.className = 'btn btn--outline episode-tracker__season-toggle';
  seasonToggleBtn.textContent = 'Mark entire season watched';
  seasonActions.append(seasonToggleBtn);

  seasonBar.replaceChildren(upNextBox, seasonActions);
  if (!existingBar) {
    if (typeof list.before === 'function') list.before(seasonBar);
    else if (list.parentNode && typeof list.parentNode.insertBefore === 'function') list.parentNode.insertBefore(seasonBar, list);
    else section.append(seasonBar);
  }

  const cloudState = () => (typeof CinevraCloud !== 'undefined' && typeof CinevraCloud.state === 'function' ? CinevraCloud.state() : null);
  const notifyFailure = message => {
    status.textContent = message;
    if (typeof showToast === 'function') showToast(message);
  };

  const progress = () => {
    const watched = getPersonalRecord('tv', id).episodes.filter(key => validKeys.has(key)).length;
    document.getElementById('episodeProgress').value = watched;
    document.getElementById('episodeProgress').max = total || 1;
    document.getElementById('episodeProgressText').textContent = `${watched} of ${total} episodes watched (${total ? Math.round(watched / total * 100) : 0}%)`;
  };
  seasons.forEach(season => select.add(new Option(season.name || `Season ${season.season_number}`, season.season_number)));
  let request = 0;
  let episodes = [];
  let saving = false;

  const update = () => {
    const state = cloudState();
    const locked = saving || Boolean(state && (state.busy || state.phase !== 'ready'));
    const watched = new Set(getPersonalRecord('tv', id).episodes);
    list.querySelectorAll('input').forEach(input => {
      input.checked = watched.has(input.value);
      input.disabled = locked;
    });
    const seasonInfo = computeSeasonProgress(select.value, episodes, watched);
    const hasEpisodes = seasonInfo.totalCount > 0;
    const toggleLabel = seasonInfo.allWatched ? 'Clear season' : 'Mark entire season watched';
    toggle.textContent = toggleLabel;
    toggle.disabled = !hasEpisodes || locked;
    seasonToggleBtn.textContent = toggleLabel;
    seasonToggleBtn.disabled = !hasEpisodes || locked;

    if (!hasEpisodes) {
      seasonBar.hidden = true;
      upNextBtn.hidden = true;
      upNextBtn.disabled = true;
    } else {
      seasonBar.hidden = false;
      if (seasonInfo.allWatched) {
        upNextText.textContent = `Season ${select.value} complete`;
        upNextText.className = 'episode-tracker__upnext-text episode-tracker__upnext-text--complete';
        upNextBtn.hidden = true;
        upNextBtn.disabled = true;
      } else if (seasonInfo.upNext) {
        const ep = seasonInfo.upNext;
        upNextText.textContent = `Up next: S${select.value} · E${ep.episode_number} — ${ep.name || 'Untitled'}`;
        upNextText.className = 'episode-tracker__upnext-text';
        upNextBtn.hidden = false;
        upNextBtn.disabled = locked;
        if (typeof upNextBtn.setAttribute === 'function') {
          upNextBtn.setAttribute('aria-label', `Mark S${select.value} E${ep.episode_number} as watched`);
        }
      }
    }
    progress();
  };

  const save = async nextEpisodes => {
    const state = cloudState();
    if (saving || state?.busy) {
      notifyFailure('Another change is being saved. Please wait.');
      update();
      return;
    }
    if (state && state.phase !== 'ready') {
      notifyFailure(state.phase === 'error'
        ? 'Your account library is unavailable. Retry loading it first.'
        : 'Your account library is still loading. Please wait.');
      update();
      return;
    }
    if (state?.offline) {
      notifyFailure("You're offline. Reconnect to save changes.");
      update();
      return;
    }
    saving = true;
    update();
    try {
      await savePersonalRecord('tv', id, { episodes: [...nextEpisodes] });
      status.textContent = state?.user ? 'Progress saved to your account' : 'Progress saved on this browser';
    } catch (error) {
      notifyFailure(error?.cinevra ? error.message : 'Could not save progress. Browser storage is unavailable or full.');
    } finally {
      saving = false;
      update();
    }
  };

  const load = async () => {
    const version = ++request;
    const season = select.value;
    list.replaceChildren();
    episodes = [];
    seasonBar.hidden = true;
    toggle.disabled = true;
    seasonToggleBtn.disabled = true;
    upNextBtn.disabled = true;
    status.textContent = 'Loading episodes...';
    try {
      const data = await fetchTVSeason(id, season);
      if (version !== request) return;
      episodes = (data.episodes || []).filter(episode => validKeys.has(`${season}:${episode.episode_number}`));
      episodes.forEach(episode => {
        const label = document.createElement('label');
        label.className = 'episode-row';
        const input = document.createElement('input');
        input.type = 'checkbox';
        input.value = `${season}:${episode.episode_number}`;
        const text = document.createElement('span');
        text.textContent = `Episode ${episode.episode_number} · ${episode.name || 'Untitled'}`;
        label.append(input, text);
        list.append(label);
        input.addEventListener('change', async () => {
          const existing = getPersonalRecord('tv', id).episodes;
          const nextEpisodes = toggleSeasonEpisodes(existing, season, [episode], input.checked);
          await save(nextEpisodes);
        });
      });
      status.textContent = episodes.length ? '' : 'No episodes available for this season.';
      update();
    } catch {
      if (version === request) {
        status.textContent = 'Could not load episodes. Use Retry to try again.';
        update();
      }
    }
  };

  const handleSeasonToggle = async () => {
    if (!episodes.length) return;
    const existing = getPersonalRecord('tv', id).episodes;
    const { allWatched } = computeSeasonProgress(select.value, episodes, new Set(existing));
    const nextEpisodes = toggleSeasonEpisodes(existing, select.value, episodes, !allWatched);
    await save(nextEpisodes);
  };

  upNextBtn.addEventListener('click', async () => {
    if (!episodes.length) return;
    const existing = getPersonalRecord('tv', id).episodes;
    const { upNext } = computeSeasonProgress(select.value, episodes, new Set(existing));
    if (!upNext) return;
    const nextEpisodes = toggleSeasonEpisodes(existing, select.value, [upNext], true);
    await save(nextEpisodes);
  });

  toggle.addEventListener('click', handleSeasonToggle);
  seasonToggleBtn.addEventListener('click', handleSeasonToggle);
  select.addEventListener('change', load);
  document.getElementById('episodeRetry').addEventListener('click', load);
  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('library:state', update);
  }
  progress();
  if (seasons.length) load(); else {
    select.disabled = true;
    toggle.disabled = true;
    seasonToggleBtn.disabled = true;
    document.getElementById('episodeRetry').disabled = true;
    status.textContent = 'No regular seasons available yet.';
  }
}

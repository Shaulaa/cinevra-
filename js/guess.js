/* =========================================================
   CINEVRA - js/guess.js
   Mini-game "Guess the Movie": tebak film/serial TV dari frame
   backdrop yang buram & petunjuk bertahap, dengan skor, nyawa,
   dan best streak tersimpan di localStorage.
   ========================================================= */

const GUESS_STATS_STORAGE_KEY = 'cinevra_guess_stats';
const GUESS_MAX_LIVES = 3;
const GUESS_BLUR_LEVELS = [24, 14, 7, 2];

function loadGuessStats() {
  const fallback = { bestScore: 0, bestStreak: 0, gamesPlayed: 0 };
  try {
    const raw = localStorage.getItem(GUESS_STATS_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return fallback;
    return {
      bestScore: Number.isInteger(parsed.bestScore) && parsed.bestScore >= 0 ? parsed.bestScore : 0,
      bestStreak: Number.isInteger(parsed.bestStreak) && parsed.bestStreak >= 0 ? parsed.bestStreak : 0,
      gamesPlayed: Number.isInteger(parsed.gamesPlayed) && parsed.gamesPlayed >= 0 ? parsed.gamesPlayed : 0,
    };
  } catch {
    return fallback;
  }
}

function saveGuessStats(stats) {
  const clean = {
    bestScore: Number.isInteger(stats?.bestScore) && stats.bestScore >= 0 ? stats.bestScore : 0,
    bestStreak: Number.isInteger(stats?.bestStreak) && stats.bestStreak >= 0 ? stats.bestStreak : 0,
    gamesPlayed: Number.isInteger(stats?.gamesPlayed) && stats.gamesPlayed >= 0 ? stats.gamesPlayed : 0,
  };
  try {
    localStorage.setItem(GUESS_STATS_STORAGE_KEY, JSON.stringify(clean));
  } catch {
    // mode private / kuota penuh, skor tetap berjalan di sesi aktif
  }
  return clean;
}

/**
 * Hitung poin ronde berdasarkan jumlah petunjuk ekstra yang dibuka & streak saat ini.
 */
function calculateRoundPoints({ streak = 0, hintsUsed = 0 } = {}) {
  const safeHints = Math.max(0, Number(hintsUsed) || 0);
  const safeStreak = Math.max(0, Number(streak) || 0);
  const base = Math.max(40, 100 - safeHints * 20);
  const bonus = Math.min(safeStreak * 15, 75);
  return base + bonus;
}

/**
 * Sembunyikan judul film/serial di dalam teks sinopsis supaya clue
 * tidak membocorkan jawabannya secara langsung.
 */
function maskMovieTitleInText(text, title) {
  if (typeof text !== 'string' || !text.trim()) return '';
  if (typeof title !== 'string' || !title.trim()) return text;

  const cleanTitle = title.trim();
  const candidates = [cleanTitle];
  const mainPart = cleanTitle.split(/[:\-–]/)[0].trim();
  if (mainPart.length >= 4 && mainPart.toLowerCase() !== cleanTitle.toLowerCase()) {
    candidates.push(mainPart);
  }

  let masked = text;
  candidates.forEach((phrase) => {
    const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    masked = masked.replace(new RegExp(escaped, 'gi'), '████');
  });
  return masked;
}

function getGuessItemKey(item) {
  return `${item.type}:${item.id}`;
}

/**
 * Pilih satu soal acak beserta 3 pengecoh (distractor) dari pool.
 * Mengembalikan null bila pool valid berisi kurang dari 4 judul.
 */
function pickQuizQuestion(pool, usedKeys, randomFn = Math.random) {
  if (!Array.isArray(pool)) return null;

  const valid = [];
  const seen = new Set();
  for (const item of pool) {
    if (!item || !item.id || !item.title || (item.type !== 'movie' && item.type !== 'tv')) continue;
    const key = getGuessItemKey(item);
    if (seen.has(key)) continue;
    seen.add(key);
    valid.push(item);
  }
  if (valid.length < 4) return null;

  const tracked = usedKeys instanceof Set ? usedKeys : new Set();
  const withVisuals = valid.filter((item) => Boolean(item.backdropPath || item.posterPath));
  const targetPool = withVisuals.length >= 4 ? withVisuals : valid;

  let candidates = targetPool.filter((item) => !tracked.has(getGuessItemKey(item)));
  if (candidates.length === 0) {
    tracked.clear();
    candidates = targetPool;
  }

  const pickIndex = (len) => {
    const raw = typeof randomFn === 'function' ? randomFn() : Math.random();
    const safe = Number.isFinite(raw) ? Math.min(Math.max(raw, 0), 0.999999999999) : 0;
    return Math.floor(safe * len);
  };

  const answer = candidates[pickIndex(candidates.length)];
  const answerKey = getGuessItemKey(answer);
  tracked.add(answerKey);

  // utamakan pengecoh dengan tipe yang sama supaya tebakan lebih seru
  const sameType = valid.filter((item) => getGuessItemKey(item) !== answerKey && item.type === answer.type);
  const otherType = valid.filter((item) => getGuessItemKey(item) !== answerKey && item.type !== answer.type);
  const distractorSource = sameType.length >= 3 ? sameType : [...sameType, ...otherType];

  const remaining = distractorSource.slice();
  const distractors = [];
  while (distractors.length < 3 && remaining.length > 0) {
    const idx = pickIndex(remaining.length);
    distractors.push(remaining.splice(idx, 1)[0]);
  }

  // Fisher-Yates shuffle deterministik bila randomFn di-inject
  const options = [answer, ...distractors];
  for (let i = options.length - 1; i > 0; i -= 1) {
    const j = pickIndex(i + 1);
    [options[i], options[j]] = [options[j], options[i]];
  }

  return { answer, options };
}

function normalizeTmdbQuizItem(raw, type, genreMap) {
  const title = type === 'tv' ? raw.name : raw.title;
  if (!raw || !raw.id || !title) return null;
  const date = type === 'tv' ? raw.first_air_date : raw.release_date;
  const genres = Array.isArray(raw.genre_ids)
    ? raw.genre_ids.map((gid) => genreMap.get(gid)).filter(Boolean)
    : [];
  return {
    id: raw.id,
    type,
    title: String(title).trim(),
    posterPath: raw.poster_path || null,
    backdropPath: raw.backdrop_path || null,
    rating: raw.vote_average || 0,
    year: date ? String(date).slice(0, 4) : '-',
    genres,
    overview: typeof raw.overview === 'string' ? raw.overview.trim() : '',
  };
}

if (typeof CinevraCloud !== 'undefined') CinevraCloud.boot(initGuessGame);
else if (typeof document !== 'undefined') document.addEventListener('DOMContentLoaded', initGuessGame);

function initGuessGame() {
  const stage = document.getElementById('guessStage');
  if (!stage) return;

  const statusEl = document.getElementById('guessStatus');
  const frameWrap = stage.querySelector('.guess-frame');
  const frameImg = document.getElementById('guessFrameImg');
  const roundBadge = document.getElementById('guessRoundBadge');
  const hintBtn = document.getElementById('guessHintBtn');
  const pointsInfo = document.getElementById('guessPointsInfo');
  const cluesList = document.getElementById('guessCluesList');
  const optionsWrap = document.getElementById('guessOptions');
  const feedbackWrap = document.getElementById('guessFeedback');
  const feedbackMsg = document.getElementById('guessFeedbackMsg');
  const detailLink = document.getElementById('guessDetailLink');
  const watchlistBtn = document.getElementById('guessWatchlistBtn');
  const nextBtn = document.getElementById('guessNextBtn');

  const scoreEl = document.getElementById('guessScore');
  const streakEl = document.getElementById('guessStreak');
  const livesEl = document.getElementById('guessLives');
  const bestScoreEl = document.getElementById('guessBestScore');
  const bestStreakEl = document.getElementById('guessBestStreak');

  const gameOverWrap = document.getElementById('guessGameOver');
  const overTitle = document.getElementById('guessOverTitle');
  const overSummary = document.getElementById('guessOverSummary');
  const playAgainBtn = document.getElementById('guessPlayAgainBtn');

  const modePopularBtn = document.getElementById('guessModePopular');
  const modeWatchlistBtn = document.getElementById('guessModeWatchlist');

  let mode = 'popular';
  let popularPool = null;
  let activePool = [];
  const usedKeys = new Set();
  let stats = loadGuessStats();

  let score = 0;
  let streak = 0;
  let lives = GUESS_MAX_LIVES;
  let round = 0;
  let hintsUsed = 0;
  let currentQuestion = null;
  let roundResolved = false;

  const showStatus = (msg) => {
    if (!statusEl) return;
    statusEl.textContent = msg;
    statusEl.hidden = !msg;
  };

  function updateHud() {
    scoreEl.textContent = String(score);
    streakEl.textContent = String(streak);
    bestScoreEl.textContent = String(stats.bestScore);
    bestStreakEl.textContent = String(stats.bestStreak);

    livesEl.replaceChildren();
    livesEl.setAttribute('aria-label', `${lives} lives remaining`);
    for (let i = 0; i < GUESS_MAX_LIVES; i += 1) {
      const heart = document.createElement('span');
      heart.className = `guess-heart${i >= lives ? ' is-lost' : ''}`;
      heart.setAttribute('aria-hidden', 'true');
      heart.innerHTML =
        '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/></svg>';
      livesEl.appendChild(heart);
    }
  }

  function updateBlurAndPoints() {
    const blur = roundResolved ? 0 : GUESS_BLUR_LEVELS[Math.min(hintsUsed, GUESS_BLUR_LEVELS.length - 1)];
    if (frameImg && frameImg.style) {
      frameImg.style.setProperty('--guess-blur', `${blur}px`);
    }
    if (frameWrap) frameWrap.classList.toggle('is-revealed', roundResolved);
    const potential = calculateRoundPoints({ streak, hintsUsed });
    pointsInfo.textContent = `${potential} pts available`;
    hintBtn.disabled = roundResolved || hintsUsed >= 3;
  }

  function appendClue(label, value) {
    const li = document.createElement('li');
    li.className = 'guess-clue';
    const strong = document.createElement('strong');
    strong.textContent = `${label}:`;
    li.append(strong, document.createTextNode(` ${value}`));
    cluesList.appendChild(li);
  }

  function syncWatchlistButton(item) {
    if (!watchlistBtn || !item) return;
    const saved = typeof isInWatchlist === 'function' && isInWatchlist(item.id, item.type);
    watchlistBtn.textContent = saved ? 'In Watchlist' : 'Add to Watchlist';
    watchlistBtn.classList.toggle('is-active', saved);
    watchlistBtn.setAttribute('aria-pressed', String(saved));
  }

  async function hydrateAnswerExtrasIfMissing(answer) {
    if (answer.overview && answer.genres && answer.genres.length && answer.backdropPath) return;
    try {
      const fetchFn = answer.type === 'tv' ? fetchTVDetails : fetchMovieDetails;
      const details = await fetchFn(answer.id);
      if (!details) return;
      if (!answer.overview && details.overview) answer.overview = details.overview.trim();
      if ((!answer.genres || !answer.genres.length) && Array.isArray(details.genres)) {
        answer.genres = details.genres.map((g) => g.name).filter(Boolean);
      }
      if (!answer.backdropPath && details.backdrop_path) {
        answer.backdropPath = details.backdrop_path;
        if (currentQuestion && currentQuestion.answer === answer) {
          const url = getImageUrl(answer.backdropPath, 'backdropSmall');
          if (url) frameImg.src = url;
        }
      }
    } catch {
      // biarkan clue fallback tetap tampil
    }
  }

  function revealNextClue() {
    if (roundResolved || !currentQuestion || hintsUsed >= 3) return;
    hintsUsed += 1;
    const ans = currentQuestion.answer;

    if (hintsUsed === 1) {
      const typeLabel = ans.type === 'tv' ? 'TV Show' : 'Movie';
      appendClue('Year & Type', `${typeLabel} · ${ans.year || '-'}`);
    } else if (hintsUsed === 2) {
      const genreText = Array.isArray(ans.genres) && ans.genres.length ? ans.genres.slice(0, 3).join(', ') : 'Various genres';
      const ratingText = typeof formatRating === 'function' ? formatRating(ans.rating) : (ans.rating || 'N/A');
      appendClue('Rating & Genres', `★ ${ratingText} · ${genreText}`);
    } else if (hintsUsed === 3) {
      const masked = maskMovieTitleInText(ans.overview, ans.title) || 'No synopsis available.';
      appendClue('Synopsis', masked);
    }

    updateBlurAndPoints();
  }

  function resolveGuess(chosenItem) {
    if (roundResolved || !currentQuestion) return;
    roundResolved = true;

    const { answer } = currentQuestion;
    const isCorrect = getGuessItemKey(chosenItem) === getGuessItemKey(answer);

    optionsWrap.querySelectorAll('.guess-option').forEach((btn) => {
      btn.disabled = true;
      const btnKey = btn.getAttribute('data-item-key');
      if (btnKey === getGuessItemKey(answer)) {
        btn.classList.add('is-correct');
      } else if (!isCorrect && btnKey === getGuessItemKey(chosenItem)) {
        btn.classList.add('is-wrong');
      }
    });

    if (isCorrect) {
      const pts = calculateRoundPoints({ streak, hintsUsed });
      score += pts;
      streak += 1;
      feedbackMsg.textContent = `Spot on! "${answer.title}" (+${pts} pts)`;
      if (score > stats.bestScore) stats.bestScore = score;
      if (streak > stats.bestStreak) stats.bestStreak = streak;
      stats = saveGuessStats(stats);
    } else {
      lives = Math.max(0, lives - 1);
      streak = 0;
      feedbackMsg.textContent = `Not quite — it was "${answer.title}" (${answer.year || '-'})`;
    }

    detailLink.href = `detail.html?id=${answer.id}&type=${answer.type}`;
    syncWatchlistButton(answer);
    nextBtn.textContent = lives > 0 ? 'Next round' : 'See final score';
    feedbackWrap.hidden = false;
    updateBlurAndPoints();
    updateHud();
  }

  function startNextRound() {
    if (lives <= 0) {
      stats.gamesPlayed += 1;
      stats = saveGuessStats(stats);
      stage.hidden = true;
      gameOverWrap.hidden = false;
      overTitle.textContent = 'Game Over';
      overSummary.textContent = `Final score: ${score} pts · Best score: ${stats.bestScore} pts · Best streak: ${stats.bestStreak}`;
      return;
    }

    const question = pickQuizQuestion(activePool, usedKeys);
    if (!question) {
      stage.hidden = true;
      showStatus('Need at least 4 titles in this pool to play.');
      return;
    }

    round += 1;
    hintsUsed = 0;
    roundResolved = false;
    currentQuestion = question;
    gameOverWrap.hidden = true;
    stage.hidden = false;
    feedbackWrap.hidden = true;
    cluesList.replaceChildren();
    roundBadge.textContent = `Round ${round}`;

    const imgPath = question.answer.backdropPath || question.answer.posterPath;
    const imgUrl = imgPath && typeof getImageUrl === 'function'
      ? getImageUrl(imgPath, question.answer.backdropPath ? 'backdropSmall' : 'poster')
      : '';
    frameImg.src = imgUrl || (typeof IMAGE_FALLBACK_SRC !== 'undefined' ? IMAGE_FALLBACK_SRC : '');

    if (mode === 'watchlist') {
      hydrateAnswerExtrasIfMissing(question.answer);
    }

    optionsWrap.replaceChildren();
    question.options.forEach((opt, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'guess-option';
      btn.setAttribute('data-item-key', getGuessItemKey(opt));

      const keyBadge = document.createElement('span');
      keyBadge.className = 'guess-option__key';
      keyBadge.textContent = String(idx + 1);

      const label = document.createElement('span');
      label.className = 'guess-option__label';
      label.textContent = opt.title;

      btn.append(keyBadge, label);
      btn.addEventListener('click', () => resolveGuess(opt));
      optionsWrap.appendChild(btn);
    });

    updateBlurAndPoints();
    updateHud();
  }

  function resetMatch() {
    score = 0;
    streak = 0;
    lives = GUESS_MAX_LIVES;
    round = 0;
    usedKeys.clear();
    updateHud();
    startNextRound();
  }

  async function ensurePopularPool() {
    if (popularPool) return popularPool;
    showStatus('Loading cinema quiz pool...');
    try {
      const [mPop, mTop, tvPop, mGenres, tvGenres] = await Promise.allSettled([
        fetchPopularMovies(1),
        fetchTopRatedMovies(1),
        fetchPopularTV(1),
        fetchMovieGenres(),
        fetchTVGenres(),
      ]);

      const movieGenreMap = new Map(
        ((mGenres.status === 'fulfilled' && mGenres.value?.genres) || []).map((g) => [g.id, g.name])
      );
      const tvGenreMap = new Map(
        ((tvGenres.status === 'fulfilled' && tvGenres.value?.genres) || []).map((g) => [g.id, g.name])
      );

      const items = [
        ...((mPop.status === 'fulfilled' && mPop.value?.results) || []).map((r) => normalizeTmdbQuizItem(r, 'movie', movieGenreMap)),
        ...((mTop.status === 'fulfilled' && mTop.value?.results) || []).map((r) => normalizeTmdbQuizItem(r, 'movie', movieGenreMap)),
        ...((tvPop.status === 'fulfilled' && tvPop.value?.results) || []).map((r) => normalizeTmdbQuizItem(r, 'tv', tvGenreMap)),
      ].filter(Boolean);

      popularPool = items;
      showStatus('');
      return popularPool;
    } catch {
      showStatus('Could not load titles from TMDB. Check your connection and retry.');
      return [];
    }
  }

  async function switchMode(nextMode) {
    mode = nextMode;
    modePopularBtn.classList.toggle('is-active', mode === 'popular');
    modePopularBtn.setAttribute('aria-pressed', String(mode === 'popular'));
    modeWatchlistBtn.classList.toggle('is-active', mode === 'watchlist');
    modeWatchlistBtn.setAttribute('aria-pressed', String(mode === 'watchlist'));

    if (mode === 'watchlist') {
      const wl = typeof getWatchlist === 'function' ? getWatchlist() : [];
      if (wl.length < 4) {
        stage.hidden = true;
        gameOverWrap.hidden = true;
        showStatus('Save at least 4 titles to your Watchlist to play with your own collection.');
        return;
      }
      showStatus('');
      activePool = wl.map((item) => ({
        id: item.id,
        type: item.type === 'tv' ? 'tv' : 'movie',
        title: item.title,
        posterPath: item.posterPath || null,
        backdropPath: null,
        rating: item.rating || 0,
        year: item.year || '-',
        genres: [],
        overview: '',
      }));
      resetMatch();
      return;
    }

    activePool = await ensurePopularPool();
    if (activePool.length >= 4) {
      resetMatch();
    } else {
      stage.hidden = true;
      showStatus('Could not load enough titles right now. Please try again.');
    }
  }

  hintBtn.addEventListener('click', revealNextClue);
  nextBtn.addEventListener('click', startNextRound);
  playAgainBtn.addEventListener('click', resetMatch);

  if (watchlistBtn) {
    watchlistBtn.addEventListener('click', async () => {
      if (!currentQuestion || typeof toggleWatchlist !== 'function') return;
      const ans = currentQuestion.answer;
      await toggleWatchlist({
        id: ans.id,
        type: ans.type,
        title: ans.title,
        posterPath: ans.posterPath || null,
        rating: ans.rating || 0,
        year: ans.year || '-',
      });
      syncWatchlistButton(ans);
    });
  }

  modePopularBtn.addEventListener('click', () => switchMode('popular'));
  modeWatchlistBtn.addEventListener('click', () => switchMode('watchlist'));

  // Dukungan shortcut keyboard 1-4 untuk memilih jawaban & Enter untuk lanjut ronde
  document.addEventListener('keydown', (event) => {
    if (stage.hidden || document.querySelector('dialog[open]')) return;
    const active = document.activeElement;
    const tag = active && active.tagName ? active.tagName.toUpperCase() : '';
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

    if (!roundResolved && ['1', '2', '3', '4'].includes(event.key) && currentQuestion) {
      const idx = Number(event.key) - 1;
      const choice = currentQuestion.options[idx];
      if (choice) {
        event.preventDefault();
        resolveGuess(choice);
      }
    }
  });

  if (frameImg && typeof attachImageFallback === 'function') {
    attachImageFallback(frameImg);
  }

  updateHud();
  switchMode('popular');
}

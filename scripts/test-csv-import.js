const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const storage = new Map();
let watchlist = [];
let customLists = [];
const context = vm.createContext({
  localStorage: {
    getItem: key => storage.get(key) || null,
    setItem: (key, value) => storage.set(key, value),
  },
  document: { addEventListener() {} },
  console,
  AbortController,
  isInWatchlist: (id, type) => watchlist.some(i => i.id === id && i.type === type),
  addToWatchlist: async item => {
    if (!watchlist.some(i => i.id === item.id && i.type === item.type)) {
      watchlist.unshift({ ...item });
    }
  },
  isWatched: (id, type) => Boolean(watchlist.find(i => i.id === id && i.type === type)?.watched),
  setWatchedStatus: async (id, type, watched) => {
    const found = watchlist.find(i => i.id === id && i.type === type);
    if (found) found.watched = watched;
  },
  createCustomList: async (name, items = []) => {
    if (!name.trim()) return { error: 'Give your list a name.' };
    const list = { id: `list_${customLists.length + 1}`, name: name.trim(), items: [...items] };
    customLists.push(list);
    return { list };
  },
});

vm.runInContext(fs.readFileSync('js/personal.js', 'utf8'), context);
vm.runInContext(fs.readFileSync('js/csv-import.js', 'utf8'), context);

(async () => {
  // 1. RFC4180 edge cases: UTF-8 BOM, CRLF, quoted commas, escaped "", multiline notes
  const bomCsv = '\uFEFFDate,Name,Year,Letterboxd URI,Rating,Watched Date,Review\r\n'
    + '2025-01-10,"The Good, the Bad and the Ugly",1966,https://boxd.it/1,4.5,2025-01-09,"He said ""iconic""\r\nand meant it."\r\n'
    + '2025-02-01,Arrival,2016,https://boxd.it/2,5,2025-02-01,Stunning\r\n'
    + '\r\n';
  const rows = context.parseCsvRows(bomCsv);
  assert.equal(rows.length, 3);
  assert.equal(rows[0][0], 'Date');
  assert.equal(rows[1][1], 'The Good, the Bad and the Ugly');
  assert.equal(rows[1][6], 'He said "iconic"\r\nand meant it.');

  // 2. Letterboxd auto-detection & rating conversion (0.5..5 -> 1..10)
  const lbParsed = context.parseImportCsv(bomCsv, { fileName: 'diary.csv' });
  assert.equal(lbParsed.error, null);
  assert.equal(lbParsed.format, 'letterboxd');
  assert.equal(lbParsed.subType, 'diary');
  assert.equal(lbParsed.entries.length, 2);
  assert.equal(lbParsed.entries[0].rating, 9);
  assert.equal(lbParsed.entries[0].watchedOn, '2025-01-09');
  assert.equal(lbParsed.entries[0].watched, true);
  assert.equal(lbParsed.entries[1].rating, 10);
  assert.equal(context.convertLetterboxdRating('0.5'), 1);
  assert.equal(context.convertLetterboxdRating('2.5'), 5);
  assert.equal(context.convertLetterboxdRating('3.5'), 7);
  assert.equal(context.convertLetterboxdRating('6'), '');

  // Letterboxd watchlist.csv must not mark entries as watched
  const lbWatchlistCsv = 'Date,Name,Year,Letterboxd URI\n2025-03-01,Past Lives,2023,https://boxd.it/3\n';
  const lbWatchlist = context.parseImportCsv(lbWatchlistCsv, { fileName: 'watchlist.csv' });
  assert.equal(lbWatchlist.format, 'letterboxd');
  assert.equal(lbWatchlist.subType, 'watchlist');
  assert.equal(lbWatchlist.entries[0].watched, false);
  assert.equal(lbWatchlist.entries[0].watchedOn, '');

  // 3. IMDb auto-detection
  const imdbCsv = 'Const,Your Rating,Date Rated,Title,URL,Title Type,IMDb Rating,Runtime (mins),Year\n'
    + 'tt0133093,9,2024-11-20,The Matrix,https://www.imdb.com/title/tt0133093/,movie,8.7,136,1999\n'
    + 'tt0903747,10,2024-12-01,Breaking Bad,https://www.imdb.com/title/tt0903747/,tvSeries,9.5,49,2008\n';
  const imdbParsed = context.parseImportCsv(imdbCsv, { fileName: 'ratings.csv' });
  assert.equal(imdbParsed.error, null);
  assert.equal(imdbParsed.format, 'imdb');
  assert.equal(imdbParsed.subType, 'ratings');
  assert.equal(imdbParsed.entries.length, 2);
  assert.equal(imdbParsed.entries[0].imdbId, 'tt0133093');
  assert.equal(imdbParsed.entries[0].rating, 9);
  assert.equal(imdbParsed.entries[1].titleType, 'tvSeries');

  // Unsupported format returns error
  const badParsed = context.parseImportCsv('Foo,Bar\n1,2\n');
  assert.equal(badParsed.format, 'unknown');
  assert.ok(badParsed.error);

  // 4. Row cap at 2000
  const manyLines = ['Date,Name,Year,Letterboxd URI'];
  for (let i = 1; i <= 2050; i++) {
    manyLines.push(`2025-01-01,Movie ${i},2020,https://boxd.it/${i}`);
  }
  const capped = context.parseImportCsv(manyLines.join('\n'));
  assert.equal(capped.totalRows, 2050);
  assert.equal(capped.truncated, true);
  assert.equal(capped.entries.length, 2000);

  // 5. Matching logic: IMDb /find + Letterboxd searchMovies + bounded concurrency (4) + progress
  let active = 0;
  let maxActive = 0;
  const findCalls = [];
  const mockTmdbFetch = async (endpoint, params) => {
    active++;
    maxActive = Math.max(maxActive, active);
    findCalls.push({ endpoint, params });
    await new Promise(resolve => setImmediate(resolve));
    active--;
    if (endpoint === '/find/tt0133093') {
      return {
        movie_results: [{ id: 603, title: 'The Matrix', poster_path: '/matrix.jpg', vote_average: 8.2, release_date: '1999-03-30' }],
        tv_results: [],
      };
    }
    if (endpoint === '/find/tt0903747') {
      return {
        movie_results: [],
        tv_results: [{ id: 1396, name: 'Breaking Bad', poster_path: '/bb.jpg', vote_average: 8.9, first_air_date: '2008-01-20' }],
      };
    }
    return { movie_results: [], tv_results: [] };
  };

  const progressUpdates = [];
  const imdbMatched = await context.matchCsvEntries(imdbParsed.entries, {
    concurrency: 4,
    tmdbFetchFn: mockTmdbFetch,
    onProgress: p => progressUpdates.push(p),
  });
  assert.equal(imdbMatched.aborted, false);
  assert.equal(imdbMatched.matched.length, 2);
  assert.equal(imdbMatched.matched[0].item.id, 603);
  assert.equal(imdbMatched.matched[0].item.type, 'movie');
  assert.equal(imdbMatched.matched[1].item.id, 1396);
  assert.equal(imdbMatched.matched[1].item.type, 'tv');
  assert.equal(findCalls[0].params.external_source, 'imdb_id');
  assert.equal(progressUpdates.at(-1).completed, 2);

  // Letterboxd exact year + normalized title matching & concurrency <= 4
  const lbEntries = Array.from({ length: 10 }, (_, idx) => ({
    index: idx,
    source: 'letterboxd',
    title: idx === 0 ? 'Dune' : `Film ${idx}`,
    year: idx === 0 ? '2021' : '2020',
    imdbId: '',
    titleType: 'movie',
    rating: 8,
    watchedOn: '2025-05-01',
    note: idx === 0 ? 'Loved the sound design' : '',
    watched: true,
  }));

  active = 0;
  maxActive = 0;
  const mockSearchMovies = async query => {
    active++;
    maxActive = Math.max(maxActive, active);
    await new Promise(resolve => setImmediate(resolve));
    active--;
    if (query === 'Dune') {
      return {
        results: [
          { id: 841, title: 'Dune', release_date: '1984-12-14', poster_path: '/dune84.jpg', vote_average: 6.2, popularity: 40 },
          { id: 438631, title: 'Dune', release_date: '2021-09-15', poster_path: '/dune21.jpg', vote_average: 7.8, popularity: 90 },
        ],
      };
    }
    return {
      results: [{ id: 1000 + Number(query.split(' ')[1]), title: query, release_date: '2020-06-01', poster_path: null, vote_average: 7.0 }],
    };
  };

  const lbMatched = await context.matchCsvEntries(lbEntries, {
    concurrency: 4,
    searchMoviesFn: mockSearchMovies,
  });
  assert.equal(lbMatched.matched.length, 10);
  assert.equal(lbMatched.matched[0].item.id, 438631, 'Must prefer exact release year 2021 over 1984');
  assert.ok(maxActive <= 4, `Concurrency exceeded 4: ${maxActive}`);

  // 6. Abort / Cancel support
  const abortController = new AbortController();
  const abortedResult = await context.matchCsvEntries(lbEntries, {
    concurrency: 4,
    signal: abortController.signal,
    searchMoviesFn: async query => {
      abortController.abort();
      await new Promise(resolve => setImmediate(resolve));
      return { results: [{ id: 1, title: query, release_date: '2020-01-01' }] };
    },
  });
  assert.equal(abortedResult.aborted, true);

  // 7. Apply & safe merge (never overwrite existing non-empty personal fields)
  context.savePersonalRecord('movie', 603, {
    rating: 7,
    watchedOn: '',
    note: 'My original note',
  });

  const applyWatchlistRes = await context.applyCsvImport(imdbMatched.matched, {
    destination: 'watchlist',
    importPersonal: true,
  });
  assert.equal(applyWatchlistRes.error, null);
  assert.equal(watchlist.length, 2);
  assert.equal(context.isWatched(603, 'movie'), true);
  const matrixPersonal = context.getPersonalRecord('movie', 603);
  assert.equal(matrixPersonal.rating, 7, 'Must NOT overwrite existing rating');
  assert.equal(matrixPersonal.note, 'My original note', 'Must NOT overwrite existing note');
  assert.equal(matrixPersonal.watchedOn, '2024-11-20', 'Must fill empty watchedOn');

  const bbPersonal = context.getPersonalRecord('tv', 1396);
  assert.equal(bbPersonal.rating, 10);
  assert.equal(bbPersonal.watchedOn, '2024-12-01');

  // Apply to new custom list
  const applyListRes = await context.applyCsvImport(lbMatched.matched.slice(0, 2), {
    destination: 'list',
    listName: 'Letterboxd Import',
    importPersonal: true,
  });
  assert.equal(applyListRes.error, null);
  assert.equal(customLists.length, 1);
  assert.equal(customLists[0].name, 'Letterboxd Import');
  assert.equal(customLists[0].items.length, 2);

  // 8. CSV Export (Letterboxd-compatible + RFC4180 + round-trip)
  assert.equal(context.escapeCsvCell('Simple'), 'Simple');
  assert.equal(context.escapeCsvCell('A, "Quoted"\nNote'), '"A, ""Quoted""\nNote"');
  assert.equal(context.formatLetterboxdRating(9), '4.5');
  assert.equal(context.formatLetterboxdRating(8), '4');
  assert.equal(context.formatLetterboxdRating(''), '');

  const exportedWatchlist = context.buildWatchlistCsv([
    { id: 550, type: 'movie', title: 'Fight Club', year: '1999', watched: true },
    { id: 1396, type: 'tv', title: 'Breaking, "Bad"', year: '2008', watched: false },
  ]);
  assert.ok(exportedWatchlist.startsWith('tmdbID,Title,Year,Type,Watched\r\n'));
  assert.ok(exportedWatchlist.includes('550,Fight Club,1999,movie,Yes'));
  assert.ok(exportedWatchlist.includes('1396,"Breaking, ""Bad""",2008,tv,No'));

  const exportedDiary = context.buildDiaryCsv([
    {
      id: 438631,
      type: 'movie',
      rating: 9,
      watchedOn: '2026-05-12',
      note: 'Stunning, "epic"\nre-watch!',
      item: { title: 'Dune', year: '2021' },
    },
  ]);
  assert.ok(exportedDiary.startsWith('tmdbID,Title,Year,WatchedDate,Rating,Review\r\n'));
  assert.ok(exportedDiary.includes('438631,Dune,2021,2026-05-12,4.5,"Stunning, ""epic""\nre-watch!"'));

  // Round-trip: exported Diary CSV can be parsed right back by Cinevra's importer
  const roundTrip = context.parseImportCsv(exportedDiary);
  assert.equal(roundTrip.error, null);
  assert.equal(roundTrip.entries.length, 1);
  assert.equal(roundTrip.entries[0].title, 'Dune');
  assert.equal(roundTrip.entries[0].year, '2021');
  assert.equal(roundTrip.entries[0].rating, 9);
  assert.equal(roundTrip.entries[0].watchedOn, '2026-05-12');
  assert.equal(roundTrip.entries[0].note, 'Stunning, "epic"\nre-watch!');

  console.log('CSV import/export parser, format detection, row cap, matching, cancel, round-trip and safe merge tests passed');
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});

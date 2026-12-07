const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const shareHandler = require('../api/share.js');

function createMockRes() {
  const headers = {};
  return {
    statusCode: 200,
    headers,
    body: '',
    setHeader(key, value) { headers[key.toLowerCase()] = value; },
    end(chunk) { this.body = String(chunk || ''); },
  };
}

(async () => {
  // 1. Title OG preview (movie) + redirect for normal browsers
  const mockFetch = async (url) => {
    assert.ok(url.includes('/movie/550'), `Expected TMDB movie 550 fetch, got ${url}`);
    return {
      ok: true,
      json: async () => ({
        title: 'Fight Club',
        release_date: '1999-10-15',
        vote_average: 8.43,
        genres: [{ name: 'Drama' }, { name: 'Thriller' }],
        overview: 'An insomniac office worker and a devil-may-care soap maker form an underground club.',
        backdrop_path: '/hZkgoQYus5vegHoetLkCJzb17zJ.jpg',
        poster_path: '/pB8BM7pdSp6B6Ih7QZ4DrQ3PmJK.jpg',
      }),
    };
  };

  const handler = shareHandler.createHandler({ fetchImpl: mockFetch, env: { TMDB_API_KEY: 'test-key' } });
  const resMovie = createMockRes();
  await handler({
    method: 'GET',
    headers: { host: 'cinevra.vercel.app', 'x-forwarded-proto': 'https' },
    query: { kind: 'title', type: 'movie', id: '550' },
  }, resMovie);

  assert.equal(resMovie.statusCode, 200);
  assert.match(resMovie.headers['content-type'], /text\/html/);
  assert.match(resMovie.headers['cache-control'], /s-maxage=3600/);
  assert.ok(resMovie.body.includes('property="og:title" content="Fight Club (1999) — Cinevra"'));
  assert.ok(resMovie.body.includes('https://image.tmdb.org/t/p/w1280/hZkgoQYus5vegHoetLkCJzb17zJ.jpg'));
  assert.ok(resMovie.body.includes('★ 8.4/10 · Drama, Thriller'));
  assert.ok(resMovie.body.includes('window.location.replace("/detail.html?id=550&type=movie")'));

  // 2. Bot rewrite mode (bot=1) must NOT emit redirect loop back to /detail.html
  const resBot = createMockRes();
  await handler({
    method: 'GET',
    headers: { host: 'cinevra.vercel.app', 'x-forwarded-proto': 'https' },
    query: { kind: 'title', type: 'movie', id: '550', bot: '1' },
  }, resBot);
  assert.equal(resBot.statusCode, 200);
  assert.equal(resBot.body.includes('http-equiv="refresh"'), false, 'Bot rewrite must not redirect-loop');
  assert.equal(resBot.body.includes('window.location.replace'), false, 'Bot rewrite must not JS-redirect');

  // 3. List OG preview + XSS escaping on list name & description
  const resList = createMockRes();
  await handler({
    method: 'GET',
    headers: { host: 'cinevra.vercel.app', 'x-forwarded-proto': 'https' },
    query: {
      kind: 'list',
      v: '1',
      n: 'Top "</script><script>alert(1)</script>',
      d: 'Must-watch <films> & shows',
      r: '1',
      i: '550:m,603:m',
    },
  }, resList);
  assert.equal(resList.statusCode, 200);
  assert.equal(resList.body.includes('<script>alert(1)'), false, 'XSS payload must be escaped');
  assert.ok(resList.body.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.ok(resList.body.includes('https://image.tmdb.org/t/p/w1280/hZkgoQYus5vegHoetLkCJzb17zJ.jpg'));
  assert.ok(resList.body.includes('/shared.html#v=1'));

  // 4. Invalid ID / method rejected cleanly with no-store
  const resBadId = createMockRes();
  await handler({ method: 'GET', headers: { host: 'cinevra.vercel.app' }, query: { kind: 'title', type: 'movie', id: '../etc' } }, resBadId);
  assert.equal(resBadId.statusCode, 400);
  assert.equal(resBadId.headers['cache-control'], 'no-store');

  const resPost = createMockRes();
  await handler({ method: 'POST', headers: { host: 'cinevra.vercel.app' }, query: {} }, resPost);
  assert.equal(resPost.statusCode, 405);
  assert.equal(resPost.headers['allow'], 'GET, HEAD');

  // 5. Fallback image when TMDB fetch fails
  const failingHandler = shareHandler.createHandler({
    fetchImpl: async () => { throw new Error('timeout'); },
    env: { TMDB_API_KEY: 'test-key' },
  });
  const resFallback = createMockRes();
  await failingHandler({
    method: 'GET',
    headers: { host: 'cinevra.vercel.app', 'x-forwarded-proto': 'https' },
    query: { kind: 'title', type: 'tv', id: '1399' },
  }, resFallback);
  assert.equal(resFallback.statusCode, 200);
  assert.ok(resFallback.body.includes('https://cinevra.vercel.app/assets/images/image.png'));

  // 6. Client library.js encode/decode works with SHARE_PREVIEW_URL (/share/list?...)
  const libCtx = vm.createContext({
    window: {
      location: { origin: 'https://cinevra.vercel.app', pathname: '/watchlist.html' },
      CINEVRA_CONFIG: { SHARE_PREVIEW_URL: '/share' },
    },
    URLSearchParams,
    console,
  });
  vm.runInContext(fs.readFileSync('js/library.js', 'utf8'), libCtx);
  const richUrl = libCtx.encodeListToURL({ name: 'Sci-Fi Picks', ranked: true, items: [{ id: 550, type: 'movie' }] });
  assert.ok(richUrl.startsWith('https://cinevra.vercel.app/share/list?'), `Expected /share/list? URL, got ${richUrl}`);
  const decoded = libCtx.decodeURLToListData(richUrl);
  assert.equal(decoded.name, 'Sci-Fi Picks');
  assert.equal(decoded.ranked, true);
  assert.deepEqual(JSON.parse(JSON.stringify(decoded.items)), [{ id: 550, type: 'movie' }]);

  console.log('Dynamic Open Graph share endpoint, bot rewrite, XSS escaping, fallback and client URL tests passed');
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

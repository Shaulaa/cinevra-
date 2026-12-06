const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const tmdbProxy = require('../api/tmdb.js');

function createMockRes() {
  const headers = {};
  return {
    statusCode: 200,
    headers,
    body: null,
    setHeader(name, value) { headers[name.toLowerCase()] = value; },
    json(payload) { this.body = payload; },
    end(raw) { this.body = raw ? JSON.parse(raw) : null; },
  };
}

(async () => {
  // 1. Valid path dengan TMDB_API_KEY + stripping client api_key
  const upstreamCalls = [];
  const handlerWithKey = tmdbProxy.createHandler({
    env: { TMDB_API_KEY: 'server-secret-key' },
    fetchImpl: async (url, options) => {
      upstreamCalls.push({ url: new URL(url), options });
      return { ok: true, status: 200, text: async () => JSON.stringify({ page: 2, results: [{ id: 1 }] }) };
    },
  });

  const resOk = createMockRes();
  await handlerWithKey(
    { method: 'GET', url: '/api/tmdb?path=%2Fmovie%2Fpopular&page=2&api_key=client-spoof&API_KEY=client-spoof-2&language=en-US' },
    resOk,
  );
  assert.equal(resOk.statusCode, 200);
  assert.equal(resOk.body.page, 2);
  assert.equal(resOk.headers['cache-control'], 'public, s-maxage=600, stale-while-revalidate=86400');
  assert.equal(upstreamCalls.length, 1);
  assert.equal(upstreamCalls[0].url.origin, 'https://api.themoviedb.org');
  assert.equal(upstreamCalls[0].url.pathname, '/3/movie/popular');
  assert.equal(upstreamCalls[0].url.searchParams.get('page'), '2');
  assert.equal(upstreamCalls[0].url.searchParams.get('language'), 'en-US');
  assert.equal(upstreamCalls[0].url.searchParams.get('api_key'), 'server-secret-key');
  assert.equal(upstreamCalls[0].url.searchParams.has('path'), false);
  assert.equal(upstreamCalls[0].url.searchParams.has('API_KEY'), false);

  // 2. Valid path dengan TMDB_READ_TOKEN (Bearer auth, tanpa api_key di query)
  const bearerCalls = [];
  const handlerWithBearer = tmdbProxy.createHandler({
    env: { TMDB_READ_TOKEN: 'server-bearer-token' },
    fetchImpl: async (url, options) => {
      bearerCalls.push({ url: new URL(url), options });
      return { ok: true, status: 200, text: async () => JSON.stringify({ id: 42 }) };
    },
  });

  const resBearer = createMockRes();
  await handlerWithBearer(
    { method: 'GET', query: { path: '/tv/42/season/1', api_key: 'client-spoof' } },
    resBearer,
  );
  assert.equal(resBearer.statusCode, 200);
  assert.equal(bearerCalls[0].url.pathname, '/3/tv/42/season/1');
  assert.equal(bearerCalls[0].url.searchParams.has('api_key'), false);
  assert.equal(bearerCalls[0].options.headers.Authorization, 'Bearer server-bearer-token');

  // 3. Tolak path traversal, double slash, URL penuh, dan karakter ilegal
  const badPaths = [
    undefined,
    '',
    'movie/popular',
    '/movie/../account',
    '/movie//popular',
    'https://evil.example/movie/popular',
    '//evil.example/movie/popular',
    '/movie/popular?api_key=leak',
    '/movie/popular#frag',
    '/movie/%2e%2e/secret',
    '/movie/with space',
  ];
  for (const badPath of badPaths) {
    const resBad = createMockRes();
    await handlerWithKey({ method: 'GET', query: badPath === undefined ? {} : { path: badPath } }, resBad);
    assert.equal(resBad.statusCode, 400, `Expected 400 for path: ${String(badPath)}`);
    assert.equal(resBad.headers['cache-control'], 'no-store');
  }
  assert.equal(upstreamCalls.length, 1, 'Invalid paths must never reach upstream TMDB');

  // 4. Tolak method selain GET
  for (const method of ['POST', 'PUT', 'DELETE', 'PATCH']) {
    const resMethod = createMockRes();
    await handlerWithKey({ method, query: { path: '/movie/popular' } }, resMethod);
    assert.equal(resMethod.statusCode, 405, `Expected 405 for ${method}`);
    assert.equal(resMethod.headers.allow, 'GET');
    assert.equal(resMethod.headers['cache-control'], 'no-store');
  }

  // 5. Error upstream & kredensial kosong harus no-store
  const handlerUpstreamErr = tmdbProxy.createHandler({
    env: { TMDB_API_KEY: 'server-secret-key' },
    fetchImpl: async () => ({ ok: false, status: 404, text: async () => JSON.stringify({ status_message: 'Not found' }) }),
  });
  const resErr = createMockRes();
  await handlerUpstreamErr({ method: 'GET', query: { path: '/movie/99999999' } }, resErr);
  assert.equal(resErr.statusCode, 404);
  assert.equal(resErr.headers['cache-control'], 'no-store');

  const handlerNoCreds = tmdbProxy.createHandler({ env: {}, fetchImpl: async () => { throw Error('should not fetch'); } });
  const resNoCreds = createMockRes();
  await handlerNoCreds({ method: 'GET', query: { path: '/movie/popular' } }, resNoCreds);
  assert.equal(resNoCreds.statusCode, 500);
  assert.equal(resNoCreds.headers['cache-control'], 'no-store');

  // 6. Integrasi client js/api.js saat TMDB_PROXY_URL diset
  const warnings = [];
  const clientCalls = [];
  const sessionMap = new Map();
  const clientCtx = vm.createContext({
    window: { CINEVRA_CONFIG: { TMDB_PROXY_URL: '/api/tmdb', TMDB_API_KEY: '' } },
    URL,
    console: { ...console, warn: (...args) => warnings.push(args.join(' ')) },
    sessionStorage: {
      getItem: key => sessionMap.get(key) || null,
      setItem: (key, val) => sessionMap.set(key, val),
    },
    fetch: async (url, options) => {
      clientCalls.push({ url, options });
      return { ok: true, json: async () => ({ results: [{ id: 7 }] }) };
    },
  });
  vm.runInContext(fs.readFileSync('js/api.js', 'utf8'), clientCtx);
  assert.equal(warnings.length, 0, 'Must not warn about missing TMDB_API_KEY when TMDB_PROXY_URL is set');
  const first = await vm.runInContext('fetchPopularMovies(2)', clientCtx);
  assert.equal(first.results[0].id, 7);
  assert.equal(clientCalls.length, 1);
  const parsed = new URL(clientCalls[0].url, 'https://cinevra.test');
  assert.equal(parsed.pathname, '/api/tmdb');
  assert.equal(parsed.searchParams.get('path'), '/movie/popular');
  assert.equal(parsed.searchParams.get('page'), '2');
  assert.equal(parsed.searchParams.get('language'), 'en-US');
  assert.equal(parsed.searchParams.has('api_key'), false);
  assert.ok(sessionMap.has('cinevra_cache:/movie/popular?language=en-US&page=2'), 'Cache key format must stay identical');
  // panggil ulang harus baca dari sessionStorage tanpa fetch ulang
  await vm.runInContext('fetchPopularMovies(2)', clientCtx);
  assert.equal(clientCalls.length, 1);

  console.log('TMDB proxy validation, auth, cache-control, and client integration tests passed');
})().catch(error => { console.error(error); process.exitCode = 1; });

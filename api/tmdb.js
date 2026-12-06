// =========================================================
// CINEVRA - api/tmdb.js
// =========================================================
// Vercel Serverless Function buat nge-proxy request GET ke TMDB.
// Tujuannya biar TMDB_API_KEY / TMDB_READ_TOKEN gak pernah bocor
// ke browser (js/config.js cuma nyimpen TMDB_PROXY_URL: '/api/tmdb').
// =========================================================

const TMDB_BASE_URL = 'https://api.themoviedb.org/3';
const SAFE_PATH_RE = /^[a-zA-Z0-9/_-]+$/;
const CACHE_CONTROL_OK = 'public, s-maxage=600, stale-while-revalidate=86400';

/**
 * Validasi path endpoint TMDB dari client.
 * Harus mulai dari '/', cuma boleh huruf/angka/garis miring/strip/underscore,
 * dan gak boleh ada '..', '//', atau skema URL penuh.
 */
function validatePath(endpoint) {
  if (typeof endpoint !== 'string' || !endpoint) return false;
  if (!endpoint.startsWith('/')) return false;
  if (endpoint.includes('..') || endpoint.includes('//')) return false;
  return SAFE_PATH_RE.test(endpoint);
}

/**
 * Ambil query params dari req.query (Vercel) atau parse manual dari req.url (Node).
 */
function extractQuery(req) {
  if (req && req.query && typeof req.query === 'object') {
    return req.query;
  }
  const url = new URL((req && req.url) || '/', 'http://localhost');
  const query = {};
  url.searchParams.forEach((value, key) => {
    query[key] = value;
  });
  return query;
}

/**
 * Susun URL & header upstream ke TMDB dari query client dan env server.
 * Parameter api_key dari client selalu dibuang biar gak bisa nimpa atau nyelip.
 */
function buildUpstreamRequest(query, env = process.env) {
  const rawPath = Array.isArray(query.path) ? query.path[0] : query.path;
  if (!validatePath(rawPath)) {
    return { error: 'Invalid TMDB path.', status: 400 };
  }

  const readToken = (env.TMDB_READ_TOKEN || '').trim();
  const apiKey = (env.TMDB_API_KEY || '').trim();
  if (!readToken && !apiKey) {
    return { error: 'TMDB credentials are not configured on the server.', status: 500 };
  }

  const upstreamUrl = new URL(`${TMDB_BASE_URL}${rawPath}`);
  for (const [key, rawValue] of Object.entries(query)) {
    const lower = key.toLowerCase();
    if (lower === 'path' || lower === 'api_key') continue;
    if (rawValue === undefined || rawValue === null) continue;
    const value = Array.isArray(rawValue) ? rawValue[0] : rawValue;
    if (value !== '') {
      upstreamUrl.searchParams.set(key, String(value));
    }
  }

  const headers = { Accept: 'application/json' };
  if (readToken) {
    headers.Authorization = `Bearer ${readToken}`;
  } else {
    upstreamUrl.searchParams.set('api_key', apiKey);
  }

  return { url: upstreamUrl.toString(), headers };
}

function sendJson(res, status, payload, cacheControl) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', cacheControl);
  if (typeof res.json === 'function') {
    res.json(payload);
  } else {
    res.end(JSON.stringify(payload));
  }
}

/**
 * Factory biar handler gampang dites di Node dengan mock fetch & env.
 */
function createHandler({ fetchImpl = globalThis.fetch, env = process.env } = {}) {
  return async function handler(req, res) {
    if (!req || req.method !== 'GET') {
      res.setHeader('Allow', 'GET');
      return sendJson(res, 405, { error: 'Method not allowed.' }, 'no-store');
    }

    const query = extractQuery(req);
    const built = buildUpstreamRequest(query, env);
    if (built.error) {
      return sendJson(res, built.status, { error: built.error }, 'no-store');
    }

    try {
      const upstream = await fetchImpl(built.url, {
        method: 'GET',
        headers: built.headers,
      });

      const text = await upstream.text();
      let payload;
      try {
        payload = text ? JSON.parse(text) : {};
      } catch {
        payload = { error: 'Upstream returned invalid JSON.' };
      }

      const cacheControl = upstream.ok ? CACHE_CONTROL_OK : 'no-store';
      return sendJson(res, upstream.status, payload, cacheControl);
    } catch {
      return sendJson(res, 502, { error: 'Failed to reach TMDB upstream.' }, 'no-store');
    }
  };
}

const handler = createHandler();
handler.createHandler = createHandler;
handler.validatePath = validatePath;
handler.buildUpstreamRequest = buildUpstreamRequest;

module.exports = handler;

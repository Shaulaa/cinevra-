// =========================================================
// CINEVRA - api/share.js
// =========================================================
// Vercel Serverless Function buat menghasilkan halaman HTML dengan
// meta Open Graph & Twitter Card dinamis (judul, sinopsis, rating,
// dan backdrop HD dari TMDB) untuk:
//   - /share/movie/:id dan /share/tv/:id
//   - /share/list?v=1&n=...&i=...
//   - /detail.html?id=...&type=... khusus crawler sosmed (WhatsApp,
//     Discord, Telegram, Twitter/X, Facebook, Slack) lewat rewrite.
//
// Untuk browser biasa yang membuka /share/..., halaman langsung
// redirect ke detail.html atau shared.html#... tanpa delay.
// =========================================================

const TMDB_BASE_URL = 'https://api.themoviedb.org/3';
const TMDB_IMAGE_BASE = 'https://image.tmdb.org/t/p';
const CACHE_CONTROL_OK = 'public, s-maxage=3600, stale-while-revalidate=86400';
const FETCH_TIMEOUT_MS = 4000;

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function truncateText(text, maxLength = 200) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLength) return clean;
  return `${clean.slice(0, Math.max(0, maxLength - 1)).trimEnd()}\u2026`;
}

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

function firstParam(query, key) {
  const raw = query && query[key];
  if (Array.isArray(raw)) return raw[0] || '';
  return raw == null ? '' : String(raw);
}

function getOrigin(req) {
  const headers = (req && req.headers) || {};
  const protoHeader = headers['x-forwarded-proto'] || 'https';
  const proto = String(protoHeader).split(',')[0].trim() === 'http' ? 'http' : 'https';
  const rawHost = headers['x-forwarded-host'] || headers.host || 'cinevra.vercel.app';
  const host = String(rawHost).split(',')[0].trim().replace(/[^a-zA-Z0-9.:-]/g, '');
  return `${proto}://${host || 'cinevra.vercel.app'}`;
}

function parsePositiveId(raw) {
  if (!/^[1-9]\d{0,9}$/.test(String(raw || ''))) return null;
  const num = Number(raw);
  return Number.isSafeInteger(num) && num > 0 ? num : null;
}

function parseListQuery(query) {
  const version = firstParam(query, 'v').trim();
  const name = firstParam(query, 'n').trim().slice(0, 120);
  const description = firstParam(query, 'd').trim().slice(0, 240);
  const ranked = firstParam(query, 'r') === '1';
  const rawItems = firstParam(query, 'i');

  if (!version || !name || !rawItems) return null;

  const items = rawItems
    .split(',')
    .filter(Boolean)
    .slice(0, 100)
    .map((pair) => {
      const [idPart, typeCode] = pair.split(':');
      const id = parsePositiveId(idPart);
      const type = typeCode === 'm' ? 'movie' : typeCode === 't' ? 'tv' : null;
      if (!id || !type) return null;
      return { id, type };
    })
    .filter(Boolean);

  if (items.length === 0) return null;

  const cleanParams = new URLSearchParams({
    v: '1',
    n: name,
    i: items.map((item) => `${item.id}:${item.type === 'movie' ? 'm' : 't'}`).join(','),
  });
  if (description) cleanParams.set('d', description);
  if (ranked) cleanParams.set('r', '1');

  return {
    name,
    description,
    ranked,
    items,
    hashParams: cleanParams.toString(),
  };
}

async function fetchTmdbDetails(type, id, { fetchImpl = globalThis.fetch, env = process.env } = {}) {
  const readToken = (env.TMDB_READ_TOKEN || '').trim();
  const apiKey = (env.TMDB_API_KEY || '').trim();
  if (!readToken && !apiKey) return null;

  const url = new URL(`${TMDB_BASE_URL}/${type}/${id}`);
  url.searchParams.set('language', 'en-US');

  const headers = { Accept: 'application/json' };
  if (readToken) {
    headers.Authorization = `Bearer ${readToken}`;
  } else {
    url.searchParams.set('api_key', apiKey);
  }

  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS) : null;
  try {
    const response = await fetchImpl(url.toString(), {
      method: 'GET',
      headers,
      signal: controller ? controller.signal : undefined,
    });
    if (!response || !response.ok) return null;
    return await response.json();
  } catch {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function pickPreviewImage(details, origin) {
  const fallback = `${origin}/assets/images/image.png`;
  if (!details || typeof details !== 'object') return fallback;
  if (typeof details.backdrop_path === 'string' && details.backdrop_path.startsWith('/')) {
    return `${TMDB_IMAGE_BASE}/w1280${details.backdrop_path}`;
  }
  if (typeof details.poster_path === 'string' && details.poster_path.startsWith('/')) {
    return `${TMDB_IMAGE_BASE}/w780${details.poster_path}`;
  }
  return fallback;
}

function buildTitleMeta(type, id, details, origin) {
  const targetPath = `/detail.html?id=${id}&type=${type}`;
  const canonicalUrl = `${origin}/share/${type}/${id}`;
  const fallbackImage = `${origin}/assets/images/image.png`;

  if (!details) {
    return {
      title: 'Cinevra — Discover Movies & TV Shows',
      description: 'Explore ratings, trailers, cast, streaming availability, and build your personal watchlist on Cinevra.',
      image: fallbackImage,
      ogType: type === 'movie' ? 'video.movie' : 'video.tv_show',
      canonicalUrl,
      targetPath,
    };
  }

  const rawTitle = details.title || details.name || 'Untitled';
  const rawDate = details.release_date || details.first_air_date || '';
  const year = /^\d{4}/.test(rawDate) ? rawDate.slice(0, 4) : '';
  const title = year ? `${rawTitle} (${year}) — Cinevra` : `${rawTitle} — Cinevra`;

  const parts = [];
  if (typeof details.vote_average === 'number' && details.vote_average > 0) {
    parts.push(`\u2605 ${details.vote_average.toFixed(1)}/10`);
  }
  if (Array.isArray(details.genres) && details.genres.length > 0) {
    const genreNames = details.genres.slice(0, 3).map((g) => g && g.name).filter(Boolean);
    if (genreNames.length) parts.push(genreNames.join(', '));
  }
  if (details.overview) {
    parts.push(details.overview);
  }

  const description = truncateText(
    parts.length ? parts.join(' \u00b7 ') : 'View details, trailer, cast, and streaming options on Cinevra.',
    200
  );

  return {
    title,
    description,
    image: pickPreviewImage(details, origin),
    ogType: type === 'movie' ? 'video.movie' : 'video.tv_show',
    canonicalUrl,
    targetPath,
  };
}

function buildListMeta(listInfo, firstDetails, origin) {
  const count = listInfo.items.length;
  const countLabel = `${count} ${count === 1 ? 'title' : 'titles'}`;
  const title = `${listInfo.name} (${countLabel}) — Cinevra`;
  const defaultDesc = `${listInfo.ranked ? 'Ranked list' : 'Curated list'} of ${countLabel} shared from Cinevra.`;
  const description = truncateText(listInfo.description || defaultDesc, 200);
  const targetPath = `/shared.html#${listInfo.hashParams}`;
  const canonicalUrl = `${origin}/share/list?${listInfo.hashParams}`;

  return {
    title,
    description,
    image: pickPreviewImage(firstDetails, origin),
    ogType: 'website',
    canonicalUrl,
    targetPath,
  };
}

function renderShareHtml({ title, description, image, ogType, canonicalUrl, targetPath, shouldRedirect = true }) {
  const safeTitle = escapeHtml(title);
  const safeDesc = escapeHtml(description);
  const safeImage = escapeHtml(image);
  const safeType = escapeHtml(ogType || 'website');
  const safeCanonical = escapeHtml(canonicalUrl);
  const safeTargetAttr = escapeHtml(targetPath);
  // JSON.stringify + escape '<' mencegah penutupan tag </script>
  const safeTargetJs = JSON.stringify(targetPath).replace(/</g, '\\u003c');

  const redirectMeta = shouldRedirect
    ? `\n  <meta http-equiv="refresh" content="0;url=${safeTargetAttr}">`
    : '';
  const redirectScript = shouldRedirect
    ? `\n  <script>window.location.replace(${safeTargetJs});</script>`
    : '';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${safeTitle}</title>
  <meta name="description" content="${safeDesc}">
  <meta name="theme-color" content="#0b0b0e">
  <link rel="canonical" href="${safeCanonical}">
  <meta property="og:type" content="${safeType}">
  <meta property="og:site_name" content="Cinevra">
  <meta property="og:title" content="${safeTitle}">
  <meta property="og:description" content="${safeDesc}">
  <meta property="og:image" content="${safeImage}">
  <meta property="og:url" content="${safeCanonical}">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="${safeTitle}">
  <meta name="twitter:description" content="${safeDesc}">
  <meta name="twitter:image" content="${safeImage}">${redirectMeta}
  <style>
    body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #0b0b0e; color: #f5f5f7; font-family: system-ui, -apple-system, sans-serif; padding: 24px; text-align: center; }
    a { color: #e3b341; text-decoration: none; font-weight: 600; }
    a:hover { text-decoration: underline; }
    p { color: #a1a1aa; max-width: 48ch; line-height: 1.6; }
  </style>
</head>
<body>
  <main>
    <h1>${safeTitle}</h1>
    <p>${safeDesc}</p>
    <p><a href="${safeTargetAttr}">Open on Cinevra</a></p>
  </main>${redirectScript}
</body>
</html>`;
}

function sendHtml(res, status, html, cacheControl) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', cacheControl);
  if (typeof res.send === 'function') {
    res.send(html);
  } else {
    res.end(html);
  }
}

function createHandler({ fetchImpl = globalThis.fetch, env = process.env } = {}) {
  return async function handler(req, res) {
    if (!req || (req.method !== 'GET' && req.method !== 'HEAD')) {
      res.setHeader('Allow', 'GET, HEAD');
      return sendHtml(res, 405, '<p>Method not allowed.</p>', 'no-store');
    }

    const query = extractQuery(req);
    const origin = getOrigin(req);
    const kind = firstParam(query, 'kind').toLowerCase();
    const isBotRewrite = firstParam(query, 'bot') === '1';

    if (kind === 'list') {
      const listInfo = parseListQuery(query);
      if (!listInfo) {
        const html = renderShareHtml({
          title: 'Shared List — Cinevra',
          description: 'Explore curated movie and TV lists on Cinevra.',
          image: `${origin}/assets/images/image.png`,
          ogType: 'website',
          canonicalUrl: `${origin}/watchlist.html`,
          targetPath: '/watchlist.html',
          shouldRedirect: !isBotRewrite,
        });
        return sendHtml(res, 400, html, 'no-store');
      }

      const first = listInfo.items[0];
      const firstDetails = await fetchTmdbDetails(first.type, first.id, { fetchImpl, env });
      const meta = buildListMeta(listInfo, firstDetails, origin);
      const html = renderShareHtml({ ...meta, shouldRedirect: !isBotRewrite });
      return sendHtml(res, 200, html, firstDetails ? CACHE_CONTROL_OK : 'public, s-maxage=300');
    }

    // Default: kind=title
    const type = firstParam(query, 'type').toLowerCase() === 'tv' ? 'tv' : firstParam(query, 'type').toLowerCase() === 'movie' ? 'movie' : '';
    const id = parsePositiveId(firstParam(query, 'id'));

    if (!type || !id) {
      const html = renderShareHtml({
        title: 'Cinevra — Discover Movies & TV Shows',
        description: 'Discover movies and TV shows with a dark, cinematic look on Cinevra.',
        image: `${origin}/assets/images/image.png`,
        ogType: 'website',
        canonicalUrl: `${origin}/index.html`,
        targetPath: '/index.html',
        shouldRedirect: !isBotRewrite,
      });
      return sendHtml(res, 400, html, 'no-store');
    }

    const details = await fetchTmdbDetails(type, id, { fetchImpl, env });
    const meta = buildTitleMeta(type, id, details, origin);
    const html = renderShareHtml({ ...meta, shouldRedirect: !isBotRewrite });
    return sendHtml(res, 200, html, details ? CACHE_CONTROL_OK : 'public, s-maxage=300');
  };
}

const handler = createHandler();
handler.createHandler = createHandler;
handler.escapeHtml = escapeHtml;
handler.parseListQuery = parseListQuery;
handler.buildTitleMeta = buildTitleMeta;
handler.buildListMeta = buildListMeta;
handler.renderShareHtml = renderShareHtml;

module.exports = handler;

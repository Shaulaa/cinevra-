const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require('playwright');

const mime = {
  '.html': 'text/html',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json',
};

const server = http.createServer((req, res) => {
  const pathname = new URL(req.url, 'http://localhost').pathname.slice(1) || 'index.html';
  if (pathname === 'js/config.js') {
    res.setHeader('Content-Type', 'text/javascript');
    return res.end("window.CINEVRA_CONFIG={TMDB_API_KEY:'test-key'};");
  }
  const file = path.resolve(pathname);
  if (!file.startsWith(process.cwd() + path.sep)) {
    res.writeHead(403);
    return res.end();
  }
  fs.readFile(file, (error, data) => {
    res.writeHead(error ? 404 : 200, { 'Content-Type': mime[path.extname(file)] || 'application/octet-stream' });
    res.end(error ? 'Not found' : data);
  });
});

(async () => {
  let browser;
  try {
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const origin = `http://127.0.0.1:${server.address().port}`;
    const launchOpts = { headless: true };
    if (process.env.PLAYWRIGHT_CHANNEL !== 'bundled') {
      launchOpts.channel = process.env.PLAYWRIGHT_CHANNEL || 'chrome';
    }
    browser = await chromium.launch(launchOpts);

    const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));

    await context.route('https://**/*', async (route) => {
      const url = new URL(route.request().url());
      if (url.hostname === 'api.themoviedb.org') {
        if (url.pathname.includes('/genre/')) {
          return route.fulfill({ json: { genres: [{ id: 18, name: 'Drama' }, { id: 878, name: 'Sci-Fi' }] } });
        }
        return route.fulfill({
          json: {
            results: [
              { id: 101, title: 'Interstellar', name: 'Interstellar', release_date: '2014-11-05', first_air_date: '2014-11-05', vote_average: 8.6, genre_ids: [878, 18], overview: 'Space journey.', poster_path: null, backdrop_path: null },
              { id: 102, title: 'Arrival', name: 'Arrival', release_date: '2016-11-10', first_air_date: '2016-11-10', vote_average: 7.9, genre_ids: [878, 18], overview: 'First contact.', poster_path: null, backdrop_path: null },
              { id: 103, title: 'Inception', name: 'Inception', release_date: '2010-07-16', first_air_date: '2010-07-16', vote_average: 8.4, genre_ids: [878], overview: 'Dream heist.', poster_path: null, backdrop_path: null },
              { id: 104, title: 'Dune', name: 'Dune', release_date: '2021-10-22', first_air_date: '2021-10-22', vote_average: 8.0, genre_ids: [878], overview: 'Arrakis.', poster_path: null, backdrop_path: null },
            ],
          },
        });
      }
      await route.fulfill({ status: 200, body: '', contentType: 'text/css' });
    });

    // 1. Index: Account & Display dropdown, Theme, Grid Density, '?' Shortcuts modal
    await page.goto(`${origin}/index.html`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#accountSlot .navbar__account-trigger');
    for (const width of [390, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `Home overflow at ${width}`);
    }

    await page.locator('#accountSlot .navbar__account-trigger').click();
    await page.locator('#accountDropdown').waitFor({ state: 'visible' });
    await page.locator('#accountDropdown [data-theme-choice="oled"]').click();
    assert.equal(await page.evaluate(() => document.documentElement.getAttribute('data-theme')), 'oled');
    await page.locator('#accountDropdown [data-density-choice="compact"]').click();
    assert.equal(await page.evaluate(() => document.documentElement.getAttribute('data-grid-density')), 'compact');
    await page.locator('#accountDropdown .navbar__account-close').click();

    await page.keyboard.press('?');
    await page.locator('.dialog--shortcuts[open]').waitFor();
    await page.locator('.dialog--shortcuts .dialog__close').click();
    assert.equal(await page.locator('.dialog--shortcuts').count(), 0);

    // 2. Guess the Movie: quiz loads, clue reveals, option resolves round
    await page.goto(`${origin}/guess.html`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#guessOptions .guess-option');
    assert.equal(await page.locator('#guessOptions .guess-option').count(), 4);
    await page.locator('#guessHintBtn').click();
    assert.equal(await page.locator('#guessCluesList .guess-clue').count(), 1);
    await page.locator('#guessOptions .guess-option').first().click();
    await page.locator('#guessFeedback').waitFor({ state: 'visible' });

    // 3. Diary: heatmap renders and filters by clicked date
    await page.addInitScript(() => {
      localStorage.setItem('cinevra_personal', JSON.stringify({
        'movie:101': { rating: 9, watchedOn: '2026-03-15', note: 'Great', rewatches: ['2026-06-20'], item: { title: 'Interstellar', posterPath: null, year: '2014' } },
      }));
    });
    await page.goto(`${origin}/diary.html`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#diaryHeatmapGrid .diary-heatmap__cell[data-date="2026-06-20"]');
    await page.locator('#diaryHeatmapGrid .diary-heatmap__cell[data-date="2026-06-20"]').click();
    assert.match(await page.locator('#diaryHeatmapActiveDateText').textContent(), /20 Jun 2026/);
    assert.equal(await page.locator('.diary-entry').count(), 1);

    assert.deepEqual(errors, []);
    console.log('Playwright E2E browser tests passed: Home prefs, shortcuts modal, Guess the Movie, and Diary heatmap');
  } finally {
    await browser?.close();
    await new Promise((resolve) => server.close(resolve));
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { spawnSync } = require('node:child_process');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cinevra-config-'));
fs.mkdirSync(path.join(dir, 'scripts')); fs.mkdirSync(path.join(dir, 'js'));
fs.copyFileSync('scripts/generate-config.js', path.join(dir, 'scripts/generate-config.js'));
fs.copyFileSync('scripts/version-assets.js', path.join(dir, 'scripts/version-assets.js'));
function run(env) {
  return spawnSync(process.execPath, ['scripts/generate-config.js'], {
    cwd: dir,
    env: { ...process.env, VERCEL: '', TMDB_USE_PROXY: '', TMDB_READ_TOKEN: '', SUPABASE_URL: '', SUPABASE_PUBLISHABLE_KEY: '', ...env },
    encoding: 'utf8',
  });
}
try {
  const key = "quote' newline\n\\safe";
  assert.equal(run({ TMDB_API_KEY: key }).status, 0);
  const context = vm.createContext({ window: {} });
  vm.runInContext(fs.readFileSync(path.join(dir, 'js/config.js'), 'utf8'), context);
  assert.equal(context.window.CINEVRA_CONFIG.TMDB_API_KEY, key);
  assert.equal(context.window.CINEVRA_CONFIG.TMDB_PROXY_URL, undefined);

  // mode proxy lewat TMDB_USE_PROXY=1 gak boleh ngebocorin TMDB_API_KEY ke js/config.js
  assert.equal(run({ TMDB_API_KEY: 'super-secret-tmdb-key', TMDB_USE_PROXY: '1' }).status, 0);
  const proxyRaw = fs.readFileSync(path.join(dir, 'js/config.js'), 'utf8');
  assert.equal(proxyRaw.includes('super-secret-tmdb-key'), false, 'Proxy config must not expose TMDB_API_KEY');
  const proxyCtx = vm.createContext({ window: {} });
  vm.runInContext(proxyRaw, proxyCtx);
  assert.equal(proxyCtx.window.CINEVRA_CONFIG.TMDB_PROXY_URL, '/api/tmdb');
  assert.equal(proxyCtx.window.CINEVRA_CONFIG.SHARE_PREVIEW_URL, '/share');
  assert.equal(proxyCtx.window.CINEVRA_CONFIG.TMDB_API_KEY, '');

  // mode proxy otomatis aktif di Vercel
  assert.equal(run({ TMDB_API_KEY: 'vercel-secret-tmdb-key', VERCEL: '1' }).status, 0);
  const vercelRaw = fs.readFileSync(path.join(dir, 'js/config.js'), 'utf8');
  assert.equal(vercelRaw.includes('vercel-secret-tmdb-key'), false, 'Vercel config must not expose TMDB_API_KEY');
  const vercelCtx = vm.createContext({ window: {} });
  vm.runInContext(vercelRaw, vercelCtx);
  assert.equal(vercelCtx.window.CINEVRA_CONFIG.TMDB_PROXY_URL, '/api/tmdb');
  assert.equal(vercelCtx.window.CINEVRA_CONFIG.SHARE_PREVIEW_URL, '/share');
  assert.equal(vercelCtx.window.CINEVRA_CONFIG.TMDB_API_KEY, '');

  assert.notEqual(run({ SUPABASE_URL: 'https://example.supabase.co' }).status, 0);
  assert.notEqual(run({ SUPABASE_URL: 'https://example.supabase.co', SUPABASE_PUBLISHABLE_KEY: 'sb_secret_forbidden' }).status, 0);
  const legacy = 'a.' + Buffer.from(JSON.stringify({ role: 'service_role' })).toString('base64url') + '.c';
  assert.notEqual(run({ SUPABASE_URL: 'https://example.supabase.co', SUPABASE_PUBLISHABLE_KEY: legacy }).status, 0);
  assert.equal(run({ SUPABASE_URL: 'https://example.supabase.co', SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test' }).status, 0);
  console.log('Public config escaping, proxy mode, optional setup and secret-key rejection tests passed');
} finally {
  assert.ok(path.resolve(dir).startsWith(path.resolve(os.tmpdir()) + path.sep));
  fs.rmSync(dir, { recursive: true });
}

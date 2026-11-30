// =========================================================
// CINEVRA - scripts/version-assets.js
// =========================================================
// Dipanggil dari generate-config.js waktu build di Vercel aja.
//
// Nambahin ?v=<hash isi file> ke tiap css/js yang dipanggil di HTML.
// Karena URL-nya ikut berubah tiap isi file berubah, browser boleh
// nyimpen file css/js selama setahun (lihat vercel.json) tanpa risiko
// pengunjung nyangkut di versi lama habis deploy.
//
// Sengaja gak jalan di lokal biar file HTML di repo gak ikut keubah.
// =========================================================

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const root = path.join(__dirname, '..');
const assetPattern = /(\s(?:href|src)=")((?:css|js)\/[^"?#]+\.(?:css|js))"/g;

function versionAssets() {
  const hashes = new Map();
  const hashOf = (file) => {
    if (!hashes.has(file)) {
      const content = fs.readFileSync(path.join(root, file));
      hashes.set(file, crypto.createHash('sha256').update(content).digest('hex').slice(0, 10));
    }
    return hashes.get(file);
  };

  const pages = fs.readdirSync(root).filter((name) => name.endsWith('.html'));
  for (const page of pages) {
    const pagePath = path.join(root, page);
    const html = fs.readFileSync(pagePath, 'utf8');
    const next = html.replace(assetPattern, (match, attr, file) => {
      // file yang gak ada dibiarin apa adanya, biar build gak gagal gara-gara typo
      if (!fs.existsSync(path.join(root, file))) return match;
      return `${attr}${file}?v=${hashOf(file)}"`;
    });
    if (next !== html) fs.writeFileSync(pagePath, next);
  }
  console.log(`[version-assets] ${hashes.size} file css/js diberi versi di ${pages.length} halaman`);
}

module.exports = { versionAssets };

if (require.main === module) versionAssets();

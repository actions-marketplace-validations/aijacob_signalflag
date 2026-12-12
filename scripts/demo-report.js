// Builds the README images from a real run against the demo site in
// test/fixtures/demo, served under harbour-coffee.test by request routing.
// Vendor scripts are local stubs, so nothing reaches a real ad platform.
//
//   node scripts/demo-report.js
//
// Writes assets/demo-report.html, assets/report.png, assets/report-matrix.png
// and .github/social-preview.png.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { main } from '../src/cli.js';
import { offlineVendors } from '../test/helpers/vendors.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const demoDir = path.join(root, 'test', 'fixtures', 'demo');
const HOST = 'harbour-coffee.test';
const pages = { '/': 'index.html', '/pricing': 'pricing.html', '/contact': 'contact.html' };

/** @param {import('playwright').BrowserContext} context */
async function demoSite(context) {
  await offlineVendors(context);
  await context.route(`https://${HOST}/**`, async (route) => {
    const u = new URL(route.request().url());
    // A landing redirect that drops the query string. Done client-side here
    // because Playwright does not re-route a fulfilled 3xx; the e2e tests cover
    // server redirects against a real HTTP server.
    if (u.pathname === '/offer') {
      return route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>Winter offer</title><script>location.replace("/pricing")</script>' });
    }
    if (u.pathname.startsWith('/api/')) return route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' });
    const file = /** @type {Record<string, string>} */ (pages)[u.pathname];
    if (!file) return route.fulfill({ status: 404, body: 'not found' });
    return route.fulfill({ status: 200, contentType: 'text/html', body: readFileSync(path.join(demoDir, file), 'utf8') });
  });
}

const assets = path.join(root, 'assets');
mkdirSync(assets, { recursive: true });
const cwd = path.join(root, '.tmp');
mkdirSync(cwd, { recursive: true });
writeFileSync(
  path.join(cwd, 'signalflag.config.json'),
  JSON.stringify({
    expect: [
      { vendor: 'gtm', id: 'GTM-DEMO01' },
      { vendor: 'ga4', id: 'G-DEMO123' },
      { vendor: 'meta', id: '1234567890123456' },
      { vendor: 'tiktok', id: 'CDEMOTT01', pages: ['/pricing*'] },
    ],
    consent: { flows: 'all' },
    attribution: { check: 'all' },
    crawl: { delayMs: 0, waitMs: 800 },
  })
);

const report = path.join(assets, 'demo-report.html');
const code = await main(
  [`https://${HOST}/offer?utm_source=meta&utm_medium=paid_social`, `https://${HOST}/`, `https://${HOST}/pricing`, `https://${HOST}/contact`, '--simulate', '--confirm-domain', HOST, '--html', report, '--no-color'],
  { cwd, hooks: { context: demoSite } }
);
process.stdout.write(`demo run exit code ${code}\n`);

const { chromium } = await import('playwright');
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2, colorScheme: 'light' });
await page.goto('file://' + report.replace(/\\/g, '/'));
await page.screenshot({ path: path.join(assets, 'report.png'), clip: { x: 0, y: 0, width: 1280, height: 860 } });
const matrix = page.locator('section').nth(1);
await matrix.screenshot({ path: path.join(assets, 'report-matrix.png') });

// Social preview, 1280x640.
const logo = readFileSync(path.join(assets, 'logo.svg'), 'utf8');
const shot = readFileSync(path.join(assets, 'report.png')).toString('base64');
const social = await browser.newPage({ viewport: { width: 1280, height: 640 }, deviceScaleFactor: 1 });
await social.setContent(`<!doctype html><html><head><style>
body{margin:0;width:1280px;height:640px;background:#f7f5f0;font-family:ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif;color:#1d1f21;overflow:hidden;position:relative}
.left{position:absolute;left:72px;top:150px;width:520px}
.brand{display:flex;align-items:center;gap:18px;font-size:64px;font-weight:800;letter-spacing:-.02em}
.brand svg{width:84px;height:84px}
p{font-size:30px;line-height:1.3;margin:28px 0 0;color:#3a3d42}
.tags{margin-top:34px;font-size:18px;color:#6b6f76;line-height:1.6}
.shot{position:absolute;left:660px;top:70px;width:760px;border-radius:10px;box-shadow:0 18px 50px rgba(0,0,0,.18);border:1px solid #e3ded3}
.bar{position:absolute;left:0;right:0;bottom:0;height:10px;background:linear-gradient(90deg,#f2b705 0 50%,#d9480f 50% 100%)}
</style></head><body>
<div class="left"><div class="brand">${logo}<span>signalflag</span></div>
<p>Know your pixels fire before you spend on ads.</p>
<div class="tags">Meta Pixel, GA4, GTM, Google Ads, TikTok, LinkedIn, Snap, X, Clarity, Hotjar, Yandex. Consent, redirects, UTMs, conversions. CLI, agent skill, Claude Code plugin, GitHub Action.</div></div>
<img class="shot" src="data:image/png;base64,${shot}">
<div class="bar"></div></body></html>`);
mkdirSync(path.join(root, '.github'), { recursive: true });
await social.screenshot({ path: path.join(root, '.github', 'social-preview.png') });
await browser.close();
process.stdout.write('wrote assets/demo-report.html, assets/report.png, assets/report-matrix.png, .github/social-preview.png\n');

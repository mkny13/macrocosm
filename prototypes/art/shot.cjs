// Screenshot a prototype page (uses the globally installed Playwright):
//   node prototypes/art/shot.cjs <url> <out.png> [deviceScaleFactor]
(async () => {
const { chromium } = require('playwright');

const [url, out, scale = '1'] = process.argv.slice(2);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1000, height: 700 }, deviceScaleFactor: Number(scale) });
page.on('pageerror', (e) => console.error('pageerror', e.message));
page.on('console', (m) => m.type() === 'error' && console.error('console', m.text()));
await page.goto(url, { waitUntil: 'networkidle' });
await page.waitForTimeout(2500);
await page.screenshot({ path: out });
await browser.close();
})();

'use strict';

// End-to-end smoke test: loads the unpacked extension in Chromium, opens a
// local fixture page and checks that the report renders and that the
// highlight, copy and export actions work.
// Usage: npm run smoke   (SMOKE_SCREENSHOTS=<dir> to save screenshots)
//
// Playwright cannot click the toolbar button, so the activeTab grant that a
// real click gives is replaced, in a temporary copy of the extension only,
// by a host permission for http://127.0.0.1/*. The shipped manifest is not
// changed.

const fs = require('node:fs');
const crypto = require('node:crypto');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');

const root = path.resolve(__dirname, '..');
const fixture = fs.readFileSync(path.join(root, 'test', 'fixtures', 'smoke.html'));
const pngIcon = fs.readFileSync(path.join(root, 'extension', 'icons', 'icon-128.png'));
const shotDir = process.env.SMOKE_SCREENSHOTS || '';

function startServer() {
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    if (url.pathname === '/') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      return res.end(fixture);
    }
    if (url.pathname.startsWith('/img/')) {
      res.writeHead(200, { 'content-type': 'image/png' });
      return res.end(pngIcon);
    }
    res.writeHead(404);
    res.end();
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

// The extension has no service worker to read its id from, so the test copy
// gets a throwaway "key"; Chrome derives the id from it deterministically.
function prepareExtension() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'seo-ext-'));
  fs.cpSync(path.join(root, 'extension'), dir, { recursive: true });
  const manifestPath = path.join(dir, 'manifest.json');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  manifest.host_permissions = ['http://127.0.0.1/*'];
  const { publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const der = publicKey.export({ type: 'spki', format: 'der' });
  manifest.key = der.toString('base64');
  const id = [...crypto.createHash('sha256').update(der).digest('hex').slice(0, 32)]
    .map((c) => String.fromCharCode(97 + parseInt(c, 16)))
    .join('');
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
  return { dir, id };
}

function findChromium() {
  if (process.env.CHROMIUM_PATH) return process.env.CHROMIUM_PATH;
  try {
    const expected = chromium.executablePath();
    if (fs.existsSync(expected)) return undefined; // Playwright's own build is installed.
  } catch (e) {
    /* fall through */
  }
  // Fall back to any Playwright-managed full Chromium build on this machine.
  const cache =
    process.env.PLAYWRIGHT_BROWSERS_PATH ||
    (process.platform === 'win32'
      ? path.join(process.env.LOCALAPPDATA || '', 'ms-playwright')
      : path.join(os.homedir(), process.platform === 'darwin' ? 'Library/Caches/ms-playwright' : '.cache/ms-playwright'));
  if (!fs.existsSync(cache)) return undefined;
  const builds = fs
    .readdirSync(cache)
    .filter((name) => /^chromium-\d+$/.test(name))
    .sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]));
  for (const build of builds) {
    const candidates = [
      path.join(cache, build, 'chrome-win64', 'chrome.exe'),
      path.join(cache, build, 'chrome-win', 'chrome.exe'),
      path.join(cache, build, 'chrome-linux', 'chrome'),
      path.join(cache, build, 'chrome-linux64', 'chrome'),
      path.join(cache, build, 'chrome-mac', 'Chromium.app', 'Contents', 'MacOS', 'Chromium')
    ];
    const hit = candidates.find((p) => fs.existsSync(p));
    if (hit) return hit;
  }
  return undefined;
}

const t0 = Date.now();
function step(msg) {
  console.log(`[${((Date.now() - t0) / 1000).toFixed(1)}s] ${msg}`);
}

async function shot(page, name) {
  if (!shotDir) return;
  fs.mkdirSync(shotDir, { recursive: true });
  await page.screenshot({ path: path.join(shotDir, `${name}.png`), fullPage: true });
}

async function main() {
  const server = await startServer();
  const base = `http://127.0.0.1:${server.address().port}/`;
  const { dir: extDir, id: extensionId } = prepareExtension();
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'seo-profile-'));
  const executablePath = findChromium();

  const context = await chromium.launchPersistentContext(profile, {
    headless: process.env.HEADED ? false : true,
    executablePath,
    args: [`--disable-extensions-except=${extDir}`, `--load-extension=${extDir}`]
  });

  try {
    step(`browser: ${context.browser() ? context.browser().version() : 'chromium'} (${executablePath || 'playwright default'})`);
    const page = await context.newPage();
    await page.goto(base);

    step(`extension id: ${extensionId}`);

    // Read the fixture's tab id from an extension page (no worker to ask).
    const helper = await context.newPage();
    await helper.goto(`chrome-extension://${extensionId}/popup/popup.html?tabId=-1`);
    const tabId = await helper.evaluate(async (url) => {
      const tabs = await chrome.tabs.query({});
      const tab = tabs.find((t) => t.url && t.url.startsWith(url));
      return tab ? tab.id : null;
    }, base);
    assert.ok(Number.isInteger(tabId), 'fixture tab id');
    step(`fixture tab id: ${tabId}`);

    // Open the report in its own window, like the real popup floats over the
    // page, so the audited tab stays the visible, active tab of its window.
    // (A background tab's renderer can be paused, which stalls injection.)
    const popupUrl = `chrome-extension://${extensionId}/popup/popup.html?tabId=${tabId}`;
    const [popup] = await Promise.all([
      context.waitForEvent('page'),
      helper.evaluate((url) => chrome.windows.create({ url, width: 460, height: 820 }), popupUrl)
    ]);
    await helper.close();
    await page.bringToFront();
    popup.on('pageerror', (err) => console.error('popup error:', err.message));
    popup.on('console', (msg) => {
      if (msg.type() === 'error') console.error('popup console:', msg.text());
    });
    await popup.waitForLoadState();
    await popup.setViewportSize({ width: 440, height: 760 });
    await popup.waitForSelector('#summary:not([hidden]), .status.error', { timeout: 30000 });
    assert.equal(await popup.locator('.status.error').count(), 0, 'no error: ' + (await popup.textContent('#status')));

    // Summary and checklist
    const passed = Number(await popup.textContent('#passed'));
    const total = Number(await popup.textContent('#total'));
    step(`checks passed: ${passed}/${total}`);
    assert.equal(total, 16);
    assert.equal(passed, 9);
    assert.equal(await popup.textContent('#page-host'), new URL(base).host);
    const checkRows = await popup.$$eval('.checks li', (rows) =>
      rows.map((r) => r.querySelector('.label').textContent + ': ' + r.querySelector('.pill').textContent)
    );
    assert.ok(checkRows.includes('Description length: Warn'));
    assert.ok(checkRows.includes('Images have alt attributes: Fail'));
    assert.ok(checkRows.includes('Structured data (JSON-LD): Fail'));
    assert.equal(await popup.getAttribute('.foot a', 'href'), 'https://www.asimsaleem.dev');
    await shot(popup, 'overview');

    // Keyboard navigation between tabs
    await popup.focus('#tab-overview');
    await popup.keyboard.press('ArrowRight');
    assert.equal(await popup.getAttribute('#tab-headings', 'aria-selected'), 'true');
    assert.equal(await popup.isVisible('#panel-headings'), true);
    const nodes = await popup.$$eval('#panel-headings .node', (els) => els.map((e) => e.textContent));
    step(`headings tree: ${nodes.length} nodes`);
    assert.equal(nodes.length, 4);
    assert.ok(nodes.some((n) => n.includes('H4') && n.includes('skips H3')));
    await popup.click('#panel-headings button:has-text("Collapse all")');
    assert.equal(await popup.locator('#panel-headings details[open]').count(), 0);
    await shot(popup, 'headings');

    // Images: list, highlight toggle and locate
    await popup.click('#tab-images');
    const imgItems = await popup.$$eval('#panel-images > .items .item-title', (els) => els.map((e) => e.textContent));
    assert.deepEqual(imgItems, ['two.png', 'four.png']);
    await popup.click('#panel-images [data-highlight="img-missing"]');
    await page.waitForFunction(() => document.querySelectorAll('[data-seo-inspector-mark]').length === 2);
    const marked = await page.$$eval('[data-seo-inspector-mark]', (els) => els.map((e) => e.getAttribute('src')));
    step(`highlighted on page: ${marked.join(', ')}`);
    assert.deepEqual(marked, ['/img/two.png', '/img/four.png']);
    const outline = await page.$eval('[data-seo-inspector-mark]', (el) => getComputedStyle(el).outlineStyle);
    assert.equal(outline, 'solid', 'highlight CSS applied');
    assert.equal(await popup.getAttribute('#panel-images [data-highlight="img-missing"]', 'aria-pressed'), 'true');
    await popup.click('#panel-images > .items .item:nth-child(2) button');
    await page.waitForFunction(() => !!document.querySelector('[data-seo-inspector-mark="focus"]'));
    assert.equal(await page.getAttribute('[data-seo-inspector-mark="focus"]', 'src'), '/img/four.png');
    await shot(popup, 'images');
    await popup.click('#panel-images [data-highlight="img-missing"]');
    await page.waitForFunction(() => document.querySelectorAll('[data-seo-inspector-mark]').length === 0);
    step('highlights cleared');

    // Links: empty-text link highlight
    await popup.click('#tab-links');
    await popup.click('#panel-links [data-highlight="a-empty"]');
    await page.waitForFunction(() => document.querySelectorAll('[data-seo-inspector-mark]').length === 1);
    assert.equal(await page.getAttribute('[data-seo-inspector-mark]', 'href'), '/cart');
    await shot(popup, 'links');

    // Social and schema
    await popup.click('#tab-social');
    const ogRows = await popup.locator('#panel-social tbody tr').count();
    assert.equal(ogRows, 4);
    await shot(popup, 'social');
    await popup.click('#tab-schema');
    const blocks = await popup.$$eval('#panel-schema .block .pill', (els) => els.map((e) => e.textContent));
    assert.deepEqual(blocks, ['Valid', 'Error']);
    await popup.click('#panel-schema .block:nth-of-type(1) summary');
    await shot(popup, 'schema');

    // Copy as Markdown
    await popup.click('#copy-md');
    await popup.waitForSelector('.status.toast');
    const toastText = await popup.textContent('#status');
    step(`copy: ${toastText}`);
    assert.equal(toastText, 'Markdown report copied');

    // Export JSON
    const [download] = await Promise.all([popup.waitForEvent('download'), popup.click('#export-json')]);
    const file = await download.path();
    const exported = JSON.parse(fs.readFileSync(file, 'utf8'));
    step(`export: ${download.suggestedFilename()}`);
    assert.match(download.suggestedFilename(), /^seo-127\.0\.0\.1-\d{4}-\d{2}-\d{2}\.json$/);
    assert.equal(exported.tool, 'SEO Inspector');
    assert.equal(exported.report.summary.passed, 9);

    // Theme toggle persists
    await popup.click('#theme-toggle');
    const theme = await popup.evaluate(() => localStorage.getItem('seo-inspector-theme'));
    assert.ok(theme === 'light' || theme === 'dark');
    await popup.click('#tab-overview');
    await popup.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
    await shot(popup, 'overview-dark');

    // Pages extensions may not read show a friendly message, not a crash.
    const blocked = await context.newPage();
    await blocked.goto('chrome://version/');
    const blockedId = await popup.evaluate(async () => {
      const tabs = await chrome.tabs.query({});
      // Without the "tabs" permission chrome:// URLs are hidden, so the
      // blocked tab is the one whose URL the extension cannot see.
      const t = tabs.find((x) => !x.url);
      return t ? t.id : null;
    });
    const errPage = await context.newPage();
    await errPage.goto(`chrome-extension://${extensionId}/popup/popup.html?tabId=${blockedId}`);
    await errPage.waitForSelector('.status.error', { timeout: 15000 });
    step(`restricted page: "${await errPage.textContent('#status')}"`);

    console.log('smoke test passed');
  } finally {
    // Chromium on Windows can take a long time to shut down gracefully;
    // don't let that hold the result hostage.
    await Promise.race([context.close(), new Promise((resolve) => setTimeout(resolve, 5000))]);
    server.close();
    for (const dir of [extDir, profile]) {
      try {
        fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
      } catch (e) {
        // A lingering browser process may still hold the profile; it is a temp dir.
      }
    }
  }
}

main().then(
  () => process.exit(0),
  (err) => {
    console.error(err);
    process.exit(1);
  }
);

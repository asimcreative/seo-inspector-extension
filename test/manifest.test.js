'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const extDir = path.join(root, 'extension');
const manifest = JSON.parse(fs.readFileSync(path.join(extDir, 'manifest.json'), 'utf8'));
const pkg = require('../package.json');

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? walk(full) : [full];
  });
}

test('manifest is MV3 with only activeTab and scripting', () => {
  assert.equal(manifest.manifest_version, 3);
  assert.deepEqual([...manifest.permissions].sort(), ['activeTab', 'scripting']);
  assert.equal(manifest.host_permissions, undefined);
  assert.equal(manifest.optional_host_permissions, undefined);
  assert.equal(manifest.content_scripts, undefined);
  assert.equal(manifest.background, undefined, 'no background worker is needed');
});

test('manifest metadata matches package.json and the changelog', () => {
  assert.equal(manifest.version, pkg.version);
  assert.equal(manifest.author, 'Muhammad Asim Saleem');
  assert.equal(manifest.homepage_url, 'https://github.com/asimcreative/seo-inspector-extension');
  assert.ok(manifest.description.length <= 132, 'Web Store description limit');
  const changelog = fs.readFileSync(path.join(root, 'CHANGELOG.md'), 'utf8');
  assert.ok(changelog.includes(`## ${pkg.version} - `), 'changelog has an entry for this version');
});

test('every file the manifest references exists', () => {
  const files = [manifest.action.default_popup, ...Object.values(manifest.icons), ...Object.values(manifest.action.default_icon)];
  for (const file of files) assert.ok(fs.existsSync(path.join(extDir, file)), `missing ${file}`);
});

test('popup references existing files and injected files exist', () => {
  const html = fs.readFileSync(path.join(extDir, 'popup', 'popup.html'), 'utf8');
  const refs = [...html.matchAll(/(?:src|href)="([^"#:]+)"/g)].map((m) => m[1]);
  assert.ok(refs.length >= 6);
  for (const ref of refs) assert.ok(fs.existsSync(path.join(extDir, 'popup', ref)), `missing ${ref}`);
  const popupJs = fs.readFileSync(path.join(extDir, 'popup', 'popup.js'), 'utf8');
  const injected = [...popupJs.matchAll(/files:\s*\[([^\]]+)\]/g)].flatMap((m) => m[1].match(/'([^']+)'/g).map((s) => s.slice(1, -1)));
  assert.deepEqual(injected, ['lib/audit.js']);
  for (const f of injected) assert.ok(fs.existsSync(path.join(extDir, f)), `missing injected ${f}`);
});

test('popup footer credits the developer', () => {
  const html = fs.readFileSync(path.join(extDir, 'popup', 'popup.html'), 'utf8');
  assert.match(html, /<a href="https:\/\/www\.asimsaleem\.dev"[^>]*>Developed by Asim Saleem<\/a>/);
});

test('extension code makes no network requests and loads no remote code', () => {
  const code = walk(extDir).filter((f) => /\.(js|html|css)$/.test(f));
  for (const file of code) {
    const src = fs.readFileSync(file, 'utf8');
    assert.doesNotMatch(src, /\bfetch\s*\(|XMLHttpRequest|sendBeacon|new\s+WebSocket|importScripts\s*\(/, file);
    assert.doesNotMatch(src, /<script[^>]+src="https?:/i, file);
    assert.doesNotMatch(src, /<link[^>]+href="https?:[^"]+\.css/i, file);
    assert.doesNotMatch(src, /@import\s+url\(\s*['"]?https?:/i, file);
    assert.doesNotMatch(src, /\beval\s*\(|new Function\s*\(/, file);
  }
});

test('page data is never written with innerHTML in the popup', () => {
  const popupJs = fs.readFileSync(path.join(extDir, 'popup', 'popup.js'), 'utf8');
  assert.doesNotMatch(popupJs, /\.innerHTML\s*=|insertAdjacentHTML|outerHTML\s*=/);
});

test('icons exist in all required sizes', () => {
  for (const size of [16, 32, 48, 128]) {
    const buf = fs.readFileSync(path.join(extDir, 'icons', `icon-${size}.png`));
    assert.equal(buf.readUInt32BE(16), size, `icon-${size}.png width`);
    assert.equal(buf.readUInt32BE(20), size, `icon-${size}.png height`);
  }
});

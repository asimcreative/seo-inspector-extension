'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { estimateTitlePixels } = require('../extension/lib/audit.js');
const { page, run } = require('./helpers.js');

test('title: value, length, count and pixel estimate', () => {
  const { meta } = run(page({ head: '<title>  Handmade   Leather Wallets | Karachi  </title>' }));
  assert.equal(meta.title.present, true);
  assert.equal(meta.title.value, 'Handmade Leather Wallets | Karachi');
  assert.equal(meta.title.length, 34);
  assert.equal(meta.title.count, 1);
  assert.ok(meta.title.pixels > 250 && meta.title.pixels < 400, `pixels ${meta.title.pixels}`);
});

test('title: missing, empty, duplicated and svg titles ignored', () => {
  assert.equal(run(page()).meta.title.present, false);
  assert.equal(run(page({ head: '<title>   </title>' })).meta.title.present, false);
  const dup = run(page({ head: '<title>One</title><title>Two</title>' })).meta.title;
  assert.equal(dup.count, 2);
  assert.equal(dup.value, 'One');
  const svg = run(page({ head: '<title>Real</title>', body: '<svg><title>Icon</title></svg>' })).meta.title;
  assert.equal(svg.count, 1);
});

test('estimateTitlePixels: wide letters cost more than narrow ones', () => {
  assert.ok(estimateTitlePixels('WWWWWWWWWW') > estimateTitlePixels('iiiiiiiiii') * 3);
  assert.equal(estimateTitlePixels(''), 0);
  assert.equal(estimateTitlePixels('日本', 20), 40);
});

test('meta description: case-insensitive name, length, duplicates', () => {
  const { meta } = run(page({ head: '<meta name="Description" content="Shop wallets.">' }));
  assert.equal(meta.description.present, true);
  assert.equal(meta.description.length, 13);
  assert.equal(run(page()).meta.description.present, false);
  const dup = run(page({ head: '<meta name="description" content="a"><meta name="description" content="b">' }));
  assert.equal(dup.meta.description.count, 2);
});

test('canonical: absolute and matching the page URL', () => {
  const { meta } = run(page({ head: '<link rel="canonical" href="https://example.com/page">' }));
  assert.equal(meta.canonical.present, true);
  assert.equal(meta.canonical.absolute, true);
  assert.equal(meta.canonical.match, 'exact');
  assert.equal(meta.canonical.inBody, false);
});

test('canonical: relative href, trailing slash, other URL, hash ignored', () => {
  const rel = run(page({ head: '<link rel="canonical" href="/page">' }), 'https://example.com/page#top').meta.canonical;
  assert.equal(rel.absolute, false);
  assert.equal(rel.href, 'https://example.com/page');
  assert.equal(rel.match, 'exact');
  const slash = run(page({ head: '<link rel="canonical" href="https://example.com/page/">' })).meta.canonical;
  assert.equal(slash.match, 'trailing-slash');
  const other = run(page({ head: '<link rel="canonical" href="https://example.com/">' })).meta.canonical;
  assert.equal(other.match, 'different');
  const www = run(page({ head: '<link rel="canonical" href="https://example.com">' }), 'https://www.example.com/').meta.canonical;
  assert.equal(www.match, 'www');
});

test('canonical: missing, multiple, rel token list, body placement', () => {
  assert.equal(run(page()).meta.canonical.present, false);
  const multi = run(page({ head: '<link rel="canonical" href="/a"><link rel="Canonical" href="/b">' })).meta.canonical;
  assert.equal(multi.count, 2);
  assert.equal(multi.distinct, 2);
  const same = run(page({ head: '<link rel="canonical" href="/a"><link rel="canonical" href="https://example.com/a">' })).meta.canonical;
  assert.equal(same.count, 2);
  assert.equal(same.distinct, 1);
  const body = run(page({ body: '<link rel="preload canonical" href="https://example.com/page">' })).meta.canonical;
  assert.equal(body.present, true);
  assert.equal(body.inBody, true);
});

test('robots: noindex, nofollow, none and googlebot', () => {
  const r1 = run(page({ head: '<meta name="robots" content="NOINDEX, follow">' })).meta.robots;
  assert.equal(r1.noindex, true);
  assert.equal(r1.nofollow, false);
  const r2 = run(page({ head: '<meta name="robots" content="none">' })).meta.robots;
  assert.equal(r2.noindex, true);
  assert.equal(r2.nofollow, true);
  const r3 = run(page({ head: '<meta name="googlebot" content="nofollow">' })).meta.robots;
  assert.equal(r3.nofollow, true);
  assert.deepEqual(r3.tags, [{ name: 'googlebot', content: 'nofollow' }]);
  const r4 = run(page({ head: '<meta name="robots" content="index, follow, max-image-preview:large">' })).meta.robots;
  assert.equal(r4.noindex, false);
  assert.equal(r4.nofollow, false);
});

test('viewport: present, missing and zoom-blocking values', () => {
  const ok = run(page({ head: '<meta name="viewport" content="width=device-width, initial-scale=1">' })).meta.viewport;
  assert.equal(ok.present, true);
  assert.deepEqual(ok.issues, []);
  assert.equal(run(page()).meta.viewport.present, false);
  const bad = run(page({ head: '<meta name="viewport" content="width=1024, user-scalable=no, maximum-scale=1">' })).meta.viewport;
  assert.equal(bad.issues.length, 3);
});

test('lang attribute: present, valid, missing, invalid', () => {
  assert.deepEqual(run(page({ lang: 'en-PK' })).meta.lang, { present: true, value: 'en-PK', valid: true });
  assert.equal(run(page({ lang: null })).meta.lang.present, false);
  assert.equal(run(page({ lang: 'english language' })).meta.lang.valid, false);
});

test('charset: meta charset, http-equiv and undeclared', () => {
  assert.equal(run(page({ head: '<meta charset="utf-8">' })).meta.charset.declared, 'utf-8');
  const eq = run(page({ head: '<meta http-equiv="Content-Type" content="text/html; charset=ISO-8859-1">' }));
  assert.equal(eq.meta.charset.declared, 'ISO-8859-1');
  const none = run(page()).meta.charset;
  assert.equal(none.present, false);
  assert.ok(none.effective.length > 0);
});

test('hreflang alternates are listed with absolute URLs', () => {
  const { meta } = run(page({
    head: '<link rel="alternate" hreflang="ur-PK" href="/ur/page"><link rel="alternate" hreflang="x-default" href="https://example.com/page">'
  }));
  assert.deepEqual(meta.hreflang, [
    { lang: 'ur-PK', href: 'https://example.com/ur/page' },
    { lang: 'x-default', href: 'https://example.com/page' }
  ]);
});

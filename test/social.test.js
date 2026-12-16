'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { page, run } = require('./helpers.js');

const FULL_OG = [
  '<meta property="og:title" content="Leather Wallets">',
  '<meta property="og:type" content="website">',
  '<meta property="og:image" content="https://example.com/og.jpg">',
  '<meta property="og:image:alt" content="A brown wallet">',
  '<meta property="og:url" content="https://example.com/page">',
  '<meta property="og:description" content="Handmade in Karachi.">',
  '<meta property="og:site_name" content="Acme">'
].join('');

test('complete Open Graph set has no OG issues', () => {
  const { social } = run(page({ head: FULL_OG + '<meta name="twitter:card" content="summary_large_image">' }));
  assert.equal(social.ogComplete, true);
  assert.equal(social.og.length, 7);
  assert.equal(social.twitterCard, 'summary_large_image');
  assert.deepEqual(social.issues.filter((i) => i.level === 'warn'), []);
  // Twitter title/description/image fall back to og: tags (info only).
  assert.deepEqual(social.issues.map((i) => i.key), ['twitter:title', 'twitter:description', 'twitter:image']);
  assert.ok(social.issues.every((i) => i.level === 'info'));
});

test('missing required and recommended tags are reported', () => {
  const { social } = run(page({ head: '<meta property="og:title" content="Only title">' }));
  assert.equal(social.ogComplete, false);
  const warn = social.issues.filter((i) => i.level === 'warn').map((i) => i.key);
  assert.deepEqual(warn, ['og:type', 'og:image', 'og:url', 'twitter:card', 'twitter:description', 'twitter:image']);
  const info = social.issues.filter((i) => i.level === 'info').map((i) => i.key);
  assert.deepEqual(info, ['og:description', 'og:site_name', 'og:image:alt', 'twitter:title']);
});

test('relative og:image is flagged; name= and property= both read', () => {
  const { social } = run(page({
    head: '<meta property="og:image" content="/og.jpg"><meta property="twitter:card" content="summary"><meta name="twitter:site" content="@acme">'
  }));
  assert.ok(social.issues.some((i) => i.message === 'og:image should be an absolute URL'));
  assert.equal(social.twitterCard, 'summary');
  assert.deepEqual(social.twitter.map((t) => t.key), ['twitter:card', 'twitter:site']);
});

test('empty content counts as missing', () => {
  const { social } = run(page({ head: '<meta property="og:title" content="  ">' }));
  assert.ok(social.issues.some((i) => i.key === 'og:title' && i.level === 'warn'));
});

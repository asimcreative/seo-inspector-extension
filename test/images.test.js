'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { page, run } = require('./helpers.js');

test('counts images and separates missing from empty alt', () => {
  const { images } = run(page({
    body: [
      '<img src="/a.jpg" alt="Brown wallet" width="10" height="10">',
      '<img src="/b.jpg">',
      '<img src="c.jpg" alt="">',
      '<img src="/d.jpg" alt="   " role="presentation">',
      '<img src="https://cdn.example.net/e.png">'
    ].join('')
  }));
  assert.equal(images.total, 5);
  assert.equal(images.withAlt, 1);
  assert.equal(images.missingAltCount, 2);
  assert.equal(images.emptyAltCount, 2);
  assert.deepEqual(images.missingAlt, [
    { index: 1, src: 'https://example.com/b.jpg', decorative: false },
    { index: 4, src: 'https://cdn.example.net/e.png', decorative: false }
  ]);
  assert.deepEqual(images.emptyAlt.map((i) => [i.index, i.decorative]), [[2, false], [3, true]]);
  assert.equal(images.noDimensions, 4);
});

test('lazy loading: native loading=lazy and script lazy-loaders', () => {
  const { images } = run(page({
    body: [
      '<img src="/a.jpg" alt="a" loading="lazy">',
      '<img src="/b.jpg" alt="b" loading="LAZY">',
      '<img src="/c.jpg" alt="c" loading="eager">',
      '<img src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" data-src="/real.jpg">'
    ].join('')
  }));
  assert.equal(images.lazyNative, 2);
  assert.equal(images.lazyScript, 1);
  // The placeholder pixel is swapped for the real lazy source in the list.
  assert.equal(images.missingAlt[0].src, 'https://example.com/real.jpg');
});

test('respects <base href> when resolving image URLs', () => {
  const { images } = run(page({ head: '<base href="https://static.example.org/assets/">', body: '<img src="x.png">' }));
  assert.equal(images.missingAlt[0].src, 'https://static.example.org/assets/x.png');
});

test('page without images', () => {
  const { images } = run(page({ body: '<p>text</p>' }));
  assert.equal(images.total, 0);
  assert.deepEqual(images.missingAlt, []);
});

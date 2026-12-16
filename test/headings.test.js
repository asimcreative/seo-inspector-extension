'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { page, run } = require('./helpers.js');

test('well-formed outline builds a nested tree without warnings', () => {
  const { headings } = run(page({
    body: '<h1>Wallets</h1><h2>Leather</h2><h3>Bifold</h3><h3>Trifold</h3><h2>Canvas</h2>'
  }));
  assert.equal(headings.total, 5);
  assert.deepEqual(headings.counts, { h1: 1, h2: 2, h3: 2, h4: 0, h5: 0, h6: 0 });
  assert.deepEqual(headings.h1, ['Wallets']);
  assert.deepEqual(headings.warnings, []);
  assert.equal(headings.tree.length, 1);
  const [h1] = headings.tree;
  assert.equal(h1.children.length, 2);
  assert.deepEqual(h1.children[0].children.map((n) => n.text), ['Bifold', 'Trifold']);
  assert.equal(h1.children[1].text, 'Canvas');
});

test('no H1 is reported', () => {
  const { headings } = run(page({ body: '<h2>Only a subheading</h2>' }));
  assert.deepEqual(headings.warnings.map((w) => w.type), ['no-h1']);
});

test('multiple H1s are reported', () => {
  const { headings } = run(page({ body: '<h1>A</h1><h1>B</h1>' }));
  assert.equal(headings.counts.h1, 2);
  assert.ok(headings.warnings.some((w) => w.type === 'multiple-h1' && w.message.startsWith('2 H1')));
});

test('skipped levels are flagged on the item and as warnings', () => {
  const { headings } = run(page({ body: '<h1>A</h1><h3>B</h3><h4>C</h4><h2>D</h2><h5>E</h5>' }));
  const skips = headings.warnings.filter((w) => w.type === 'skipped-level');
  assert.deepEqual(skips.map((w) => w.message), [
    'H1 is followed by H3 (skips H2)',
    'H2 is followed by H5 (skips H3)'
  ]);
  assert.equal(headings.items[1].skippedFrom, 1);
  assert.equal(headings.items[2].skippedFrom, undefined, 'h3 -> h4 is fine');
  // Going back up (h4 -> h2) is never a skip.
  assert.equal(headings.items[3].skippedFrom, undefined);
});

test('H1 not being the first heading is reported', () => {
  const { headings } = run(page({ body: '<h2>Promo</h2><h1>Title</h1>' }));
  assert.ok(headings.warnings.some((w) => w.type === 'h1-not-first'));
  assert.equal(headings.tree.length, 2);
});

test('heading text falls back to aria-label and image alt; empty headings warned', () => {
  const { headings } = run(page({
    body: '<h1><img src="/logo.png" alt="Acme Wallets"></h1><h2 aria-label="Sale">50%</h2><h2>  </h2>'
  }));
  assert.equal(headings.items[0].text, 'Acme Wallets');
  assert.equal(headings.items[1].text, 'Sale');
  assert.equal(headings.items[2].empty, true);
  assert.ok(headings.warnings.some((w) => w.type === 'empty' && w.message === '1 empty heading'));
});

test('page without headings has an empty outline and a no-H1 warning', () => {
  const { headings } = run(page({ body: '<p>Hi</p>' }));
  assert.equal(headings.total, 0);
  assert.deepEqual(headings.tree, []);
  assert.deepEqual(headings.warnings.map((w) => w.type), ['no-h1']);
});

test('long heading text is truncated', () => {
  const { headings } = run(page({ body: `<h1>${'word '.repeat(60)}</h1>` }));
  assert.equal(headings.items[0].text.length, 160);
  assert.ok(headings.items[0].text.endsWith('…'));
});

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { JSDOM } = require('jsdom');
const { seoInspectorMark, HIGHLIGHT_CSS } = require('../extension/lib/highlight.js');
const { audit } = require('../extension/lib/audit.js');

const BODY = [
  '<img src="/a.jpg" alt="ok">',
  '<img src="/b.jpg">',
  '<img src="/c.jpg">',
  '<a href="/x">Text</a>',
  '<a href="/cart"><svg></svg></a>'
].join('');

/** Runs the function from its source text inside the page, as Chrome does. */
function mark(dom, ...args) {
  const src = `(${seoInspectorMark.toString()})(...${JSON.stringify(args)})`;
  return JSON.parse(JSON.stringify(dom.window.eval(src)));
}

function makeDom(body = BODY) {
  return new JSDOM(`<!doctype html><html><body>${body}</body></html>`, {
    url: 'https://example.com/',
    runScripts: 'outside-only'
  });
}

const marks = (dom) =>
  [...dom.window.document.querySelectorAll('[data-seo-inspector-mark]')].map(
    (el) => `${el.getAttribute('src') || el.getAttribute('href')}=${el.getAttribute('data-seo-inspector-mark')}`
  );

test('marks the images reported as missing alt, with focus on one', () => {
  const dom = makeDom();
  const report = audit(dom.window.document);
  const result = mark(dom, 'img', report.images.missingAlt, 2);
  assert.equal(result.marked, 2);
  assert.equal(result.missing, 0);
  assert.deepEqual(marks(dom), ['/b.jpg=on', '/c.jpg=focus']);
});

test('marks links without text', () => {
  const dom = makeDom();
  const report = audit(dom.window.document);
  mark(dom, 'a', report.links.empty);
  assert.deepEqual(marks(dom), ['/cart=on']);
});

test('finds elements by source when the page changed after the audit', () => {
  const dom = makeDom();
  const report = audit(dom.window.document);
  const doc = dom.window.document;
  // A carousel inserts a new image at the top after the audit ran.
  const extra = doc.createElement('img');
  extra.setAttribute('src', '/new.jpg');
  doc.body.prepend(extra);
  const result = mark(dom, 'img', report.images.missingAlt);
  assert.equal(result.marked, 2);
  assert.deepEqual(marks(dom), ['/b.jpg=on', '/c.jpg=on']);
});

test('reports targets that no longer exist', () => {
  const dom = makeDom();
  const result = mark(dom, 'img', [{ index: 9, src: 'https://example.com/gone.jpg' }]);
  assert.deepEqual(result, { marked: 0, missing: 1, invisible: 0 });
});

test('clear removes every mark; a new call replaces old marks', () => {
  const dom = makeDom();
  const report = audit(dom.window.document);
  mark(dom, 'img', report.images.missingAlt);
  mark(dom, 'a', report.links.empty);
  assert.deepEqual(marks(dom), ['/cart=on']);
  assert.deepEqual(mark(dom, 'clear'), { marked: 0, missing: 0, invisible: 0 });
  assert.deepEqual(marks(dom), []);
});

test('highlight CSS only targets the marker attribute', () => {
  const selectors = HIGHLIGHT_CSS.match(/[^{}]+(?=\{)/g);
  assert.ok(selectors.every((s) => s.startsWith('[data-seo-inspector-mark')));
});

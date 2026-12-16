'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { toMarkdown, toJSON, fileName, escapeMarkdown } = require('../extension/lib/report.js');
const { run } = require('./helpers.js');

const fixture = (name) => fs.readFileSync(path.join(__dirname, 'fixtures', name), 'utf8');

test('markdown report has every section and the checks-passed line', () => {
  const report = run(fixture('good.html'));
  const text = toMarkdown(report, { generatedAt: '2026-12-16 10:00' });
  for (const heading of ['# SEO report:', '## Checklist', '## Meta tags', '## Headings (4)', '## Images (1)', '## Links (2)', '## Social tags', '## Structured data']) {
    assert.ok(text.includes(heading), `missing ${heading}`);
  }
  assert.match(text, /\*\*Checks passed: 16\/16\*\*/);
  assert.match(text, /Generated 2026-12-16 10:00 with SEO Inspector\./);
  assert.match(text, /\| PASS \| Title tag \| Present \|/);
  assert.match(text, /^- H1: Handmade leather wallets$/m);
  assert.match(text, /^ {2}- H2: Card holders$/m);
  assert.match(text, /^ {4}- H3: Slim$/m);
  assert.match(text, /JSON-LD block 1: Product/);
  assert.doesNotMatch(text, /\n{3,}/);
});

test('markdown report lists problems from a poor page', () => {
  const text = toMarkdown(run(fixture('bad.html')));
  assert.match(text, /\*\*Checks passed: 0\/\d+\*\*/);
  assert.match(text, /\| FAIL \| Meta description \| Missing or empty \|/);
  assert.match(text, /> No H1 heading on the page/);
  assert.match(text, /- H2: Welcome\n {2}- H4: Deals \(skips from H2\)/);
  assert.match(text, /Missing alt: https:\/\/example\.com\/hero\.jpg/);
  assert.match(text, /JSON-LD block 1: parse error:/);
  assert.match(text, /No Open Graph or Twitter tags found\./);
});

test('markdown escaping keeps tables intact', () => {
  assert.equal(escapeMarkdown('a | b *c* <d>\nnext'), 'a \\| b \\*c\\* \\<d\\> next');
});

test('JSON export wraps the report with tool metadata and parses back', () => {
  const report = run(fixture('good.html'));
  const text = toJSON(report, { version: '1.0.0', generatedAt: '2026-12-16T10:00:00.000Z' });
  const parsed = JSON.parse(text);
  assert.equal(parsed.tool, 'SEO Inspector');
  assert.equal(parsed.version, '1.0.0');
  assert.deepEqual(parsed.report, report);
});

test('file names use the host and the local date', () => {
  const d = new Date(2026, 11, 16);
  assert.equal(fileName('https://www.example.com/a?b', 'json', d), 'seo-www.example.com-2026-12-16.json');
  assert.equal(fileName('not a url', 'md', d), 'seo-page-2026-12-16.md');
});

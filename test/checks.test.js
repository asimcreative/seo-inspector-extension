'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { run } = require('./helpers.js');

const fixture = (name) => fs.readFileSync(path.join(__dirname, 'fixtures', name), 'utf8');
const byId = (report) => Object.fromEntries(report.checks.map((c) => [c.id, c]));

test('a well-optimised page passes every counted check', () => {
  const report = run(fixture('good.html'));
  const failing = report.checks.filter((c) => c.status === 'warn' || c.status === 'fail');
  assert.deepEqual(failing, []);
  assert.equal(report.summary.passed, report.summary.total);
  assert.equal(report.summary.total, 16);
  assert.equal(byId(report)['json-ld'].detail, 'Product');
});

test('a poorly optimised page fails the expected checks', () => {
  const report = run(fixture('bad.html'));
  const c = byId(report);
  assert.equal(c.title.status, 'warn');
  assert.equal(c['title-length'].status, 'warn');
  assert.equal(c.description.status, 'fail');
  assert.equal(c['description-length'], undefined, 'no length check without a description');
  assert.equal(c.canonical.status, 'fail');
  assert.equal(c.indexable.status, 'fail');
  assert.equal(c.follow.status, 'warn');
  assert.equal(c.viewport.status, 'fail');
  assert.equal(c.lang.status, 'fail');
  assert.equal(c.charset.status, 'warn');
  assert.equal(c.h1.status, 'fail');
  assert.equal(c['heading-order'].status, 'warn');
  assert.equal(c['img-alt'].status, 'fail');
  assert.equal(c['img-alt'].detail, '1 of 2 missing alt');
  assert.equal(c['link-text'].status, 'warn');
  assert.equal(c['open-graph'].status, 'warn');
  assert.equal(c['twitter-card'].status, 'warn');
  assert.equal(c['json-ld'].status, 'fail');
  assert.equal(report.summary.passed, 0);
  assert.equal(report.summary.total, report.summary.warnings + report.summary.failures);
});

test('info checks are shown but not counted', () => {
  const report = run('<!doctype html><html lang="en"><head><title>x</title></head><body><h1>x</h1></body></html>');
  const c = byId(report);
  assert.equal(c['img-alt'].status, 'info');
  assert.equal(c['json-ld'].status, 'info');
  const counted = report.checks.filter((ch) => ch.status !== 'info').length;
  assert.equal(report.summary.total, counted);
});

test('canonical pointing elsewhere is informational, not a failure', () => {
  const report = run(fixture('good.html'), 'https://example.com/page?utm_source=x');
  assert.equal(byId(report).canonical.status, 'info');
});

test('duplicate canonicals: identical is a warning, conflicting is a failure', () => {
  const head = (a, b) => `<html lang="en"><head><link rel="canonical" href="${a}"><link rel="canonical" href="${b}"></head><body></body></html>`;
  assert.equal(byId(run(head('https://example.com/page', '/page'))).canonical.status, 'warn');
  assert.equal(byId(run(head('https://example.com/page', '/other'))).canonical.status, 'fail');
});

test('canonical pointing at the www / non-www twin is a warning that names the target', () => {
  const html = '<html lang="en"><head><link rel="canonical" href="https://example.com"></head><body></body></html>';
  const check = byId(run(html, 'https://www.example.com/')).canonical;
  assert.equal(check.status, 'warn');
  assert.equal(check.detail, 'Points to https://example.com/ - the non-www version of this URL');
});

test('long but character-valid titles are flagged by pixel width', () => {
  const title = 'WWWWWWWWWW WWWWWWWWWW WWWWWWWWWW WWWWWWWWWW';
  const report = run(`<html lang="en"><head><title>${title}</title></head><body></body></html>`);
  const check = byId(report)['title-length'];
  assert.equal(check.status, 'warn');
  assert.match(check.detail, /px wide/);
});

test('report is JSON-serialisable (crosses the extension messaging boundary)', () => {
  const report = run(fixture('good.html'));
  assert.deepEqual(JSON.parse(JSON.stringify(report)), report);
});

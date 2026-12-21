'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { page, run } = require('./helpers.js');

const ld = (json, type = 'application/ld+json') => `<script type="${type}">${json}</script>`;

test('valid JSON-LD blocks report their @type values', () => {
  const { structuredData } = run(page({
    head:
      ld('{"@context":"https://schema.org","@type":"Organization","name":"Acme"}') +
      ld('[{"@context":"https://schema.org","@type":"BreadcrumbList"},{"@type":["Product","IndividualProduct"]}]')
  }));
  assert.equal(structuredData.count, 2);
  assert.equal(structuredData.validCount, 2);
  assert.deepEqual(structuredData.blocks[0].types, ['Organization']);
  assert.equal(structuredData.blocks[0].context, 'https://schema.org');
  assert.deepEqual(structuredData.blocks[1].types, ['BreadcrumbList', 'Product', 'IndividualProduct']);
  assert.deepEqual(structuredData.types, ['Organization', 'BreadcrumbList', 'Product', 'IndividualProduct']);
  assert.ok(structuredData.blocks[0].preview.includes('"Acme"'));
});

test('@graph items are read', () => {
  const { structuredData } = run(page({
    body: ld('{"@context":"https://schema.org","@graph":[{"@type":"WebSite"},{"@type":"WebPage"},{"@type":"WebSite"}]}')
  }));
  assert.deepEqual(structuredData.blocks[0].types, ['WebSite', 'WebPage']);
});

test('invalid JSON is reported with the parser error, never thrown', () => {
  const { structuredData } = run(page({ head: ld('{"@type":"Product",}') + ld('   ') }));
  assert.equal(structuredData.count, 2);
  assert.equal(structuredData.validCount, 0);
  assert.equal(structuredData.blocks[0].valid, false);
  assert.ok(structuredData.blocks[0].error.length > 0);
  assert.equal(structuredData.blocks[1].error, 'Empty script block');
});

test('HTML comment and CDATA wrappers are tolerated; type attribute is case-insensitive', () => {
  const { structuredData } = run(page({
    head:
      ld('<!-- {"@context":"http://schema.org","@type":"LocalBusiness"} -->', 'Application/LD+JSON') +
      ld('//<![CDATA[\n{"@context":"https://schema.org","@type":"FAQPage"}\n//]]>')
  }));
  assert.deepEqual(structuredData.types, ['LocalBusiness', 'FAQPage']);
});

test('warnings for missing @type and non-schema.org context', () => {
  const { structuredData } = run(page({
    head: ld('{"@context":"https://schema.org","name":"x"}') + ld('{"@type":"Thing"}')
  }));
  assert.equal(structuredData.blocks[0].warning, 'No @type found');
  assert.equal(structuredData.blocks[1].warning, 'No schema.org @context');
});

test('a list of contexts that includes schema.org gives no warning', () => {
  const { structuredData } = run(page({
    head:
      ld('{"@context":["https://schema.org",{"@language":"en"}],"@type":"Article"}') +
      ld('{"@context":["https://www.w3.org/ns/activitystreams",{"@vocab":"https://schema.org/"}],"@type":"Person"}') +
      ld('{"@context":["https://www.w3.org/ns/activitystreams"],"@type":"Note"}') +
      ld('{"@context":[],"@type":"Thing"}')
  }));
  assert.deepEqual(structuredData.blocks.map((b) => b.context), [
    'https://schema.org',
    'https://www.w3.org/ns/activitystreams, https://schema.org/',
    'https://www.w3.org/ns/activitystreams',
    'object'
  ]);
  assert.deepEqual(structuredData.blocks.map((b) => b.warning), [
    undefined, undefined, 'No schema.org @context', 'No schema.org @context'
  ]);
});

test('ignores other script types and lists top-level microdata', () => {
  const { structuredData } = run(page({
    head: '<script type="application/json">{"a":1}</script><script>var x = 1;</script>',
    body:
      '<div itemscope itemtype="https://schema.org/Product"><span itemprop="offers" itemscope itemtype="https://schema.org/Offer"></span></div>' +
      '<div itemscope itemtype="http://schema.org/Review"></div>'
  }));
  assert.equal(structuredData.count, 0);
  assert.deepEqual(structuredData.microdata, ['Product', 'Review']);
});

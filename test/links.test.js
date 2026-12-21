'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { page, run } = require('./helpers.js');

test('classifies internal, external, same-page and other links', () => {
  const { links } = run(page({
    body: [
      '<a href="/about">About</a>',
      '<a href="https://www.example.com/shop">Shop</a>',
      '<a href="contact">Contact</a>',
      '<a href="https://github.com/asimcreative">GitHub</a>',
      '<a href="https://github.com/">GitHub home</a>',
      '<a href="https://twitter.com/x" rel="nofollow noopener">X</a>',
      '<a href="#reviews">Reviews</a>',
      '<a href="mailto:hello@example.com">Mail</a>',
      '<a href="tel:+920000000">Call</a>',
      '<a href="javascript:void(0)">Menu</a>',
      '<a name="no-href">ignored</a>'
    ].join('')
  }));
  assert.equal(links.total, 10);
  assert.equal(links.internal, 3, 'www. and bare host are the same site');
  assert.equal(links.external, 3);
  assert.equal(links.samepage, 1);
  assert.equal(links.other, 3);
  assert.equal(links.nofollow, 1);
  assert.deepEqual(links.externalDomains, [
    { domain: 'github.com', count: 2 },
    { domain: 'twitter.com', count: 1 }
  ]);
});

test('sponsored and ugc rel values are counted', () => {
  const { links } = run(page({
    body: '<a href="https://a.test/" rel="sponsored">a</a><a href="https://b.test/" rel="ugc nofollow">b</a>'
  }));
  assert.equal(links.sponsored, 1);
  assert.equal(links.ugc, 1);
  assert.equal(links.nofollow, 1);
});

test('links without accessible text are listed', () => {
  const { links } = run(page({
    body: [
      '<a href="/cart"><svg><path d="M0 0"/></svg></a>',
      '<a href="/wish"><img src="/h.svg" alt=""></a>',
      '<a href="/home"><img src="/logo.svg" alt="Home"></a>',
      '<a href="/search" aria-label="Search"><i class="icon"></i></a>',
      '<a href="/menu" title="Menu"></a>',
      '<a href="https://facebook.com/acme">  </a>'
    ].join('')
  }));
  assert.equal(links.emptyCount, 3);
  assert.deepEqual(links.empty, [
    { index: 0, href: 'https://example.com/cart' },
    { index: 1, href: 'https://example.com/wish' },
    { index: 5, href: 'https://facebook.com/acme' }
  ]);
});

test('aria-labelledby names a link, even with several ids', () => {
  const { links } = run(page({
    body: [
      '<span id="cart-label">Cart</span><span id="cart-count" aria-label="3 items">3</span>',
      '<a href="/cart" aria-labelledby="cart-label cart-count"><svg><path d="M0 0"/></svg></a>',
      '<a href="/gone" aria-labelledby="missing-id"><svg><path d="M0 0"/></svg></a>'
    ].join('')
  }));
  assert.equal(links.emptyCount, 1, 'a label pointing at a missing id does not count');
  assert.deepEqual(links.empty, [{ index: 1, href: 'https://example.com/gone' }]);
});

test('a name on the icon inside a link counts as link text', () => {
  const { links } = run(page({
    body: [
      '<a href="https://facebook.com/acme"><svg role="img" aria-label="Facebook"><path d="M0 0"/></svg></a>',
      '<a href="/cart"><i class="icon-cart" aria-label="Cart"></i></a>',
      '<a href="/hidden"><svg aria-hidden="true" aria-label="Hidden"><path d="M0 0"/></svg></a>',
      '<a href="/blank"><svg role="img" aria-label=" "><path d="M0 0"/></svg></a>'
    ].join('')
  }));
  assert.deepEqual(links.empty, [
    { index: 2, href: 'https://example.com/hidden' },
    { index: 3, href: 'https://example.com/blank' }
  ]);
});

test('page without links', () => {
  const { links } = run(page({ body: '<p>none</p>' }));
  assert.equal(links.total, 0);
  assert.equal(links.emptyCount, 0);
  assert.deepEqual(links.externalDomains, []);
});

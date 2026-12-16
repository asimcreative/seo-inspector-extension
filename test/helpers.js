'use strict';

const { JSDOM } = require('jsdom');
const { audit } = require('../extension/lib/audit.js');

/** Parses HTML into a jsdom document at the given URL. Scripts never run. */
function makeDoc(html, url = 'https://example.com/page') {
  return new JSDOM(html, { url }).window.document;
}

/** Wraps head/body fragments in a minimal page. */
function page({ head = '', body = '', lang = 'en' } = {}) {
  const langAttr = lang === null ? '' : ` lang="${lang}"`;
  return `<!doctype html><html${langAttr}><head>${head}</head><body>${body}</body></html>`;
}

function run(html, url = 'https://example.com/page') {
  return audit(makeDoc(html, url), { url });
}

module.exports = { makeDoc, page, run };

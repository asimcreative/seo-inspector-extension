/*
 * SEO Inspector - page audit.
 *
 * Pure functions that read a DOM `document` and return a plain, JSON-safe
 * report. Nothing here touches the network, extension APIs or the page's
 * own JavaScript, so the same code runs injected into a tab (isolated world)
 * and under jsdom in the unit tests.
 */
(function (root) {
  'use strict';

  var LIMITS = {
    titleMin: 30,
    titleMax: 60,
    titlePixelMax: 600,
    descriptionMin: 70,
    descriptionMax: 160,
    listMax: 250
  };

  // Arial advance widths (units per 1000 em) for printable ASCII 32..126.
  // Search result titles render at roughly 20px Arial on desktop, so the sum
  // gives a usable estimate of how much of a title fits before truncation.
  var ARIAL_WIDTHS = [
    278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278,
    556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556,
    1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778,
    667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556,
    333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556,
    556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584
  ];

  /* ------------------------------------------------------------------ */
  /* Helpers                                                             */
  /* ------------------------------------------------------------------ */

  function clean(text) {
    return String(text == null ? '' : text).replace(/\s+/g, ' ').trim();
  }

  function truncate(text, max) {
    return text.length > max ? text.slice(0, max - 1) + '…' : text;
  }

  function toArray(list) {
    return Array.prototype.slice.call(list || []);
  }

  function resolveUrl(href, base) {
    try {
      return new URL(href, base).href;
    } catch (e) {
      return null;
    }
  }

  function relTokens(el) {
    return clean(el.getAttribute('rel')).toLowerCase().split(' ').filter(Boolean);
  }

  function metaByName(doc, name) {
    return toArray(doc.querySelectorAll('meta[name]')).filter(function (m) {
      return clean(m.getAttribute('name')).toLowerCase() === name;
    });
  }

  function stripHash(url) {
    var i = url.indexOf('#');
    return i === -1 ? url : url.slice(0, i);
  }

  /** Estimated rendered width of a search result title, in pixels. */
  function estimateTitlePixels(text, fontSize) {
    var size = fontSize || 20;
    var units = 0;
    for (var i = 0; i < text.length; i++) {
      var code = text.charCodeAt(i);
      if (code >= 32 && code <= 126) units += ARIAL_WIDTHS[code - 32];
      else if (code >= 0x2e80) units += 1000; // CJK and other full-width scripts
      else units += 556;
    }
    return Math.round((units * size) / 1000);
  }

  /* ------------------------------------------------------------------ */
  /* Meta tags                                                           */
  /* ------------------------------------------------------------------ */

  function auditTitle(doc) {
    var els = toArray(doc.querySelectorAll('title')).filter(function (el) {
      return !el.closest('svg');
    });
    var value = els.length ? clean(els[0].textContent) : '';
    return {
      present: els.length > 0 && value.length > 0,
      value: value,
      length: value.length,
      pixels: estimateTitlePixels(value),
      count: els.length
    };
  }

  function auditDescription(doc) {
    var els = metaByName(doc, 'description');
    var value = els.length ? clean(els[0].getAttribute('content')) : '';
    return {
      present: els.length > 0 && value.length > 0,
      value: value,
      length: value.length,
      count: els.length
    };
  }

  function auditCanonical(doc, pageUrl) {
    var els = toArray(doc.querySelectorAll('link[rel]')).filter(function (el) {
      return relTokens(el).indexOf('canonical') !== -1;
    });
    if (!els.length) return { present: false, count: 0 };
    var el = els[0];
    var raw = clean(el.getAttribute('href'));
    var href = raw ? resolveUrl(raw, doc.baseURI || pageUrl) : null;
    var match = 'different';
    if (href) {
      var a = stripHash(href);
      var b = stripHash(pageUrl);
      if (a === b) match = 'exact';
      else if (a.replace(/\/+$/, '') === b.replace(/\/+$/, '')) match = 'trailing-slash';
    }
    return {
      present: Boolean(raw),
      count: els.length,
      raw: raw,
      href: href,
      absolute: /^https?:\/\//i.test(raw),
      inBody: Boolean(el.closest('body')),
      match: href ? match : 'invalid'
    };
  }

  function parseDirectives(content) {
    return clean(content)
      .toLowerCase()
      .split(',')
      .map(function (d) {
        return d.trim();
      })
      .filter(Boolean);
  }

  function auditRobots(doc) {
    var found = [];
    ['robots', 'googlebot', 'bingbot'].forEach(function (name) {
      metaByName(doc, name).forEach(function (el) {
        found.push({ name: name, content: clean(el.getAttribute('content')) });
      });
    });
    var directives = [];
    found.forEach(function (tag) {
      directives = directives.concat(parseDirectives(tag.content));
    });
    var none = directives.indexOf('none') !== -1;
    return {
      tags: found,
      directives: directives,
      noindex: none || directives.indexOf('noindex') !== -1,
      nofollow: none || directives.indexOf('nofollow') !== -1
    };
  }

  function auditViewport(doc) {
    var el = metaByName(doc, 'viewport')[0];
    if (!el) return { present: false, issues: [] };
    var content = clean(el.getAttribute('content'));
    var props = {};
    content.split(/[,;]/).forEach(function (part) {
      var kv = part.split('=');
      if (kv.length === 2) props[kv[0].trim().toLowerCase()] = kv[1].trim().toLowerCase();
    });
    var issues = [];
    if (props.width !== 'device-width') issues.push('width is not set to device-width');
    if (props['user-scalable'] === 'no' || props['user-scalable'] === '0') {
      issues.push('user-scalable=no blocks pinch zoom');
    }
    if (props['maximum-scale'] && parseFloat(props['maximum-scale']) < 2) {
      issues.push('maximum-scale below 2 limits zoom');
    }
    return { present: true, content: content, issues: issues };
  }

  function auditLang(doc) {
    var value = clean(doc.documentElement && doc.documentElement.getAttribute('lang'));
    return {
      present: value.length > 0,
      value: value,
      valid: /^[a-z]{2,3}(-[a-z0-9]{2,8})*$/i.test(value)
    };
  }

  function auditCharset(doc) {
    var declared = '';
    var el = doc.querySelector('meta[charset]');
    if (el) declared = clean(el.getAttribute('charset'));
    if (!declared) {
      toArray(doc.querySelectorAll('meta[http-equiv]')).some(function (m) {
        if (clean(m.getAttribute('http-equiv')).toLowerCase() !== 'content-type') return false;
        var hit = /charset\s*=\s*([\w-]+)/i.exec(m.getAttribute('content') || '');
        if (hit) declared = hit[1];
        return Boolean(hit);
      });
    }
    return {
      declared: declared,
      present: declared.length > 0,
      // What the browser actually used; may come from the HTTP header.
      effective: doc.characterSet || ''
    };
  }

  function auditHreflang(doc) {
    return toArray(doc.querySelectorAll('link[hreflang]'))
      .filter(function (el) {
        return relTokens(el).indexOf('alternate') !== -1;
      })
      .map(function (el) {
        return {
          lang: clean(el.getAttribute('hreflang')),
          href: resolveUrl(clean(el.getAttribute('href')), doc.baseURI) || ''
        };
      });
  }

  function auditMeta(doc, pageUrl) {
    return {
      title: auditTitle(doc),
      description: auditDescription(doc),
      canonical: auditCanonical(doc, pageUrl),
      robots: auditRobots(doc),
      viewport: auditViewport(doc),
      lang: auditLang(doc),
      charset: auditCharset(doc),
      hreflang: auditHreflang(doc)
    };
  }

  /* ------------------------------------------------------------------ */
  /* Entry point                                                         */
  /* ------------------------------------------------------------------ */

  function audit(doc, options) {
    var opts = options || {};
    var url = opts.url || doc.URL;
    return {
      url: url,
      meta: auditMeta(doc, url)
    };
  }

  var api = {
    LIMITS: LIMITS,
    audit: audit,
    auditMeta: auditMeta,
    estimateTitlePixels: estimateTitlePixels
  };

  root.SeoInspector = Object.assign(root.SeoInspector || {}, api);
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);

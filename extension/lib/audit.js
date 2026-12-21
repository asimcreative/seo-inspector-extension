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
      else if (a.replace(/^(https?:\/\/)www\./i, '$1') === b.replace(/^(https?:\/\/)www\./i, '$1')) match = 'www';
    }
    var distinct = [];
    els.forEach(function (link) {
      var u = resolveUrl(clean(link.getAttribute('href')), doc.baseURI || pageUrl) || '';
      if (distinct.indexOf(u) === -1) distinct.push(u);
    });
    return {
      present: Boolean(raw),
      count: els.length,
      distinct: distinct.length,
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
  /* Headings                                                            */
  /* ------------------------------------------------------------------ */

  /** Text a screen reader or crawler would use for an element. */
  function accessibleText(el) {
    // aria-labelledby wins over everything else; it lists one or more ids.
    var ids = clean(el.getAttribute('aria-labelledby'));
    if (ids && el.ownerDocument) {
      var labelled = clean(
        ids
          .split(' ')
          .map(function (id) {
            var ref = el.ownerDocument.getElementById(id);
            return ref ? clean(ref.getAttribute('aria-label')) || clean(ref.textContent) : '';
          })
          .join(' ')
      );
      if (labelled) return labelled;
    }
    var label = clean(el.getAttribute('aria-label'));
    if (label) return label;
    var text = clean(el.textContent);
    if (text) return text;
    // No text: use the names of the images and icons inside. Icon links often
    // carry the name on the icon, as in <a><svg aria-label="Facebook"></a>.
    var alts = toArray(el.querySelectorAll('img[alt], [aria-label]'))
      .map(function (part) {
        var hidden = part.closest('[aria-hidden="true"]');
        var name = hidden ? '' : clean(part.getAttribute('aria-label'));
        return name || clean(part.getAttribute('alt'));
      })
      .filter(Boolean);
    if (alts.length) return alts.join(' ');
    var svgTitle = el.querySelector('svg title');
    if (svgTitle && clean(svgTitle.textContent)) return clean(svgTitle.textContent);
    return clean(el.getAttribute('title'));
  }

  function auditHeadings(doc) {
    var items = toArray(doc.querySelectorAll('h1, h2, h3, h4, h5, h6')).map(function (el, index) {
      var text = accessibleText(el);
      return { index: index, level: Number(el.tagName.charAt(1)), text: truncate(text, 160), empty: !text };
    });

    var counts = { h1: 0, h2: 0, h3: 0, h4: 0, h5: 0, h6: 0 };
    var skipped = [];
    items.forEach(function (item, i) {
      counts['h' + item.level] += 1;
      var prev = i > 0 ? items[i - 1].level : 0;
      // A jump of more than one level deeper (h2 -> h4) skips a level.
      // The first heading is judged against the "no H1" rule instead.
      if (i > 0 && item.level > prev + 1) {
        item.skippedFrom = prev;
        skipped.push({ index: item.index, from: prev, to: item.level });
      }
    });

    var roots = [];
    var stack = [];
    items.forEach(function (item) {
      var node = { index: item.index, level: item.level, text: item.text, children: [] };
      if (item.empty) node.empty = true;
      if (item.skippedFrom) node.skippedFrom = item.skippedFrom;
      while (stack.length && stack[stack.length - 1].level >= item.level) stack.pop();
      if (stack.length) stack[stack.length - 1].children.push(node);
      else roots.push(node);
      stack.push(node);
    });

    var warnings = [];
    if (counts.h1 === 0) warnings.push({ type: 'no-h1', message: 'No H1 heading on the page' });
    if (counts.h1 > 1) warnings.push({ type: 'multiple-h1', message: counts.h1 + ' H1 headings (one is recommended)' });
    if (items.length && counts.h1 > 0 && items[0].level !== 1) {
      warnings.push({ type: 'h1-not-first', message: 'The first heading is an H' + items[0].level + ', not the H1' });
    }
    skipped.forEach(function (s) {
      warnings.push({
        type: 'skipped-level',
        index: s.index,
        message: 'H' + s.from + ' is followed by H' + s.to + ' (skips H' + (s.from + 1) + ')'
      });
    });
    var empty = items.filter(function (item) {
      return item.empty;
    });
    if (empty.length) {
      warnings.push({ type: 'empty', message: empty.length + ' empty heading' + (empty.length > 1 ? 's' : '') });
    }

    return {
      total: items.length,
      counts: counts,
      h1: items
        .filter(function (item) {
          return item.level === 1;
        })
        .map(function (item) {
          return item.text;
        }),
      items: items,
      tree: roots,
      warnings: warnings
    };
  }

  /* ------------------------------------------------------------------ */
  /* Images                                                              */
  /* ------------------------------------------------------------------ */

  var LAZY_SRC_ATTRS = ['data-src', 'data-lazy-src', 'data-original', 'data-srcset'];

  function imageSource(img, base) {
    var src = img.currentSrc || img.getAttribute('src') || '';
    if (!src || /^data:image\/gif;base64,R0lGOD/i.test(src)) {
      // Placeholder pixel: prefer the real source a lazy-loader will swap in.
      for (var i = 0; i < LAZY_SRC_ATTRS.length; i++) {
        var v = img.getAttribute(LAZY_SRC_ATTRS[i]);
        if (v) {
          src = v.split(/\s+/)[0];
          break;
        }
      }
    }
    if (!src) return '';
    if (/^data:/i.test(src)) return src.length <= 20000 ? src : '';
    return resolveUrl(src, base) || '';
  }

  function auditImages(doc) {
    var base = doc.baseURI;
    var imgs = toArray(doc.querySelectorAll('img'));
    var missing = [];
    var empty = [];
    var lazyNative = 0;
    var lazyScript = 0;
    var noDimensions = 0;

    imgs.forEach(function (img, index) {
      var src = imageSource(img, base);
      var decorative =
        /^(presentation|none)$/i.test(clean(img.getAttribute('role'))) || img.getAttribute('aria-hidden') === 'true';
      if (clean(img.getAttribute('loading')).toLowerCase() === 'lazy') lazyNative += 1;
      else if (
        LAZY_SRC_ATTRS.some(function (a) {
          return img.hasAttribute(a);
        })
      ) {
        lazyScript += 1;
      }
      if (!img.hasAttribute('width') || !img.hasAttribute('height')) noDimensions += 1;

      if (!img.hasAttribute('alt')) {
        missing.push({ index: index, src: src, decorative: decorative });
      } else if (!clean(img.getAttribute('alt'))) {
        empty.push({ index: index, src: src, decorative: decorative });
      }
    });

    return {
      total: imgs.length,
      withAlt: imgs.length - missing.length - empty.length,
      missingAltCount: missing.length,
      emptyAltCount: empty.length,
      missingAlt: missing.slice(0, LIMITS.listMax),
      emptyAlt: empty.slice(0, LIMITS.listMax),
      lazyNative: lazyNative,
      lazyScript: lazyScript,
      noDimensions: noDimensions
    };
  }

  /* ------------------------------------------------------------------ */
  /* Links                                                               */
  /* ------------------------------------------------------------------ */

  function siteHost(hostname) {
    return String(hostname || '')
      .toLowerCase()
      .replace(/^www\./, '');
  }

  function auditLinks(doc, pageUrl) {
    var base = doc.baseURI || pageUrl;
    var pageHost = '';
    try {
      pageHost = siteHost(new URL(pageUrl).hostname);
    } catch (e) {
      /* opaque page URL: every http(s) link counts as external */
    }

    var result = {
      total: 0,
      internal: 0,
      external: 0,
      samepage: 0,
      other: 0,
      nofollow: 0,
      sponsored: 0,
      ugc: 0,
      emptyCount: 0,
      empty: [],
      externalDomains: []
    };
    var domains = {};

    toArray(doc.querySelectorAll('a[href]')).forEach(function (a, index) {
      result.total += 1;
      var raw = clean(a.getAttribute('href'));
      var rel = relTokens(a);
      if (rel.indexOf('nofollow') !== -1) result.nofollow += 1;
      if (rel.indexOf('sponsored') !== -1) result.sponsored += 1;
      if (rel.indexOf('ugc') !== -1) result.ugc += 1;

      var href = resolveUrl(raw, base);
      // samepage: "#section" jumps; other: mailto:, tel:, javascript: etc.
      var kind = 'other';
      if (raw === '' || raw.charAt(0) === '#') {
        kind = 'samepage';
      } else if (href && /^https?:$/i.test(new URL(href).protocol)) {
        var host = siteHost(new URL(href).hostname);
        kind = host === pageHost ? 'internal' : 'external';
        if (kind === 'external') domains[host] = (domains[host] || 0) + 1;
      }
      result[kind] += 1;

      if (!accessibleText(a)) {
        result.emptyCount += 1;
        if (result.empty.length < LIMITS.listMax) result.empty.push({ index: index, href: href || raw });
      }
    });

    result.externalDomains = Object.keys(domains)
      .map(function (d) {
        return { domain: d, count: domains[d] };
      })
      .sort(function (x, y) {
        return y.count - x.count || (x.domain < y.domain ? -1 : 1);
      })
      .slice(0, 15);
    return result;
  }

  /* ------------------------------------------------------------------ */
  /* Open Graph and Twitter cards                                        */
  /* ------------------------------------------------------------------ */

  // og:title, og:type, og:image and og:url are required by the Open Graph
  // protocol; the rest improve how shared links look.
  var OG_REQUIRED = ['og:title', 'og:type', 'og:image', 'og:url'];
  var OG_RECOMMENDED = ['og:description', 'og:site_name', 'og:image:alt'];
  // X/Twitter falls back to the matching og: tag when these are absent.
  var TWITTER_FALLBACKS = {
    'twitter:title': 'og:title',
    'twitter:description': 'og:description',
    'twitter:image': 'og:image'
  };

  function collectTags(doc, prefix) {
    var tags = [];
    toArray(doc.querySelectorAll('meta[property], meta[name]')).forEach(function (m) {
      var key = clean(m.getAttribute('property') || m.getAttribute('name')).toLowerCase();
      if (key.indexOf(prefix) !== 0) return;
      tags.push({ key: key, value: clean(m.getAttribute('content')) });
    });
    return tags;
  }

  function firstValue(tags, key) {
    for (var i = 0; i < tags.length; i++) if (tags[i].key === key && tags[i].value) return tags[i].value;
    return '';
  }

  function auditSocial(doc) {
    var og = collectTags(doc, 'og:');
    var twitter = collectTags(doc, 'twitter:');
    var issues = [];

    OG_REQUIRED.forEach(function (key) {
      if (!firstValue(og, key)) issues.push({ key: key, level: 'warn', message: 'Missing ' + key + ' (required)' });
    });
    OG_RECOMMENDED.forEach(function (key) {
      if (!firstValue(og, key)) issues.push({ key: key, level: 'info', message: 'Missing ' + key + ' (recommended)' });
    });
    ['og:image', 'og:url'].forEach(function (key) {
      var v = firstValue(og, key);
      if (v && !/^https?:\/\//i.test(v)) {
        issues.push({ key: key, level: 'warn', message: key + ' should be an absolute URL' });
      }
    });

    if (!firstValue(twitter, 'twitter:card')) {
      issues.push({ key: 'twitter:card', level: 'warn', message: 'Missing twitter:card' });
    }
    Object.keys(TWITTER_FALLBACKS).forEach(function (key) {
      if (firstValue(twitter, key)) return;
      var fallback = TWITTER_FALLBACKS[key];
      if (firstValue(og, fallback)) {
        issues.push({ key: key, level: 'info', message: 'No ' + key + '; ' + fallback + ' will be used' });
      } else {
        issues.push({ key: key, level: 'warn', message: 'Missing ' + key + ' and no ' + fallback + ' fallback' });
      }
    });

    return {
      og: og,
      twitter: twitter,
      issues: issues,
      ogComplete: OG_REQUIRED.every(function (key) {
        return Boolean(firstValue(og, key));
      }),
      twitterCard: firstValue(twitter, 'twitter:card')
    };
  }

  /* ------------------------------------------------------------------ */
  /* Structured data                                                     */
  /* ------------------------------------------------------------------ */

  function collectTypes(node, out, depth) {
    if (!node || typeof node !== 'object' || depth > 3) return;
    if (Array.isArray(node)) {
      node.forEach(function (n) {
        collectTypes(n, out, depth);
      });
      return;
    }
    var t = node['@type'];
    (Array.isArray(t) ? t : t ? [t] : []).forEach(function (v) {
      if (typeof v === 'string' && out.indexOf(v) === -1) out.push(v);
    });
    if (Array.isArray(node['@graph'])) collectTypes(node['@graph'], out, depth + 1);
  }

  function contextOf(data) {
    var first = Array.isArray(data) ? data[0] : data;
    if (!first || typeof first !== 'object') return '';
    var ctx = first['@context'];
    // JSON-LD also allows a list: ["https://schema.org", { "@language": "en" }].
    var names = (Array.isArray(ctx) ? ctx : [ctx])
      .map(function (part) {
        if (typeof part === 'string') return part;
        return part && typeof part === 'object' && typeof part['@vocab'] === 'string' ? part['@vocab'] : '';
      })
      .filter(Boolean);
    return names.join(', ') || (ctx ? 'object' : '');
  }

  function stripWrappers(text) {
    return text
      .trim()
      .replace(/^<!--/, '')
      .replace(/-->$/, '')
      .replace(/^\s*\/\/\s*<!\[CDATA\[/, '')
      .replace(/\/\/\s*\]\]>\s*$/, '')
      .trim();
  }

  function auditStructuredData(doc) {
    var blocks = toArray(doc.querySelectorAll('script[type]'))
      .filter(function (s) {
        return clean(s.getAttribute('type')).toLowerCase() === 'application/ld+json';
      })
      .map(function (s, index) {
        var raw = stripWrappers(s.textContent || '');
        var block = { index: index, valid: false, types: [], context: '', size: raw.length, error: '' };
        if (!raw) {
          block.error = 'Empty script block';
          return block;
        }
        try {
          var data = JSON.parse(raw);
          block.valid = true;
          collectTypes(data, block.types, 0);
          block.context = contextOf(data);
          block.preview = truncate(JSON.stringify(data, null, 2), 4000);
          if (!block.types.length) block.warning = 'No @type found';
          else if (!/schema\.org/i.test(block.context)) block.warning = 'No schema.org @context';
        } catch (err) {
          block.error = String((err && err.message) || err).slice(0, 200);
          block.preview = truncate(raw, 600);
        }
        return block;
      });

    // Top-level microdata items (nested itemscopes belong to their parent).
    var microdata = [];
    toArray(doc.querySelectorAll('[itemscope][itemtype]')).forEach(function (el) {
      if (el.parentElement && el.parentElement.closest('[itemscope]')) return;
      clean(el.getAttribute('itemtype'))
        .split(' ')
        .forEach(function (t) {
          var name = t.replace(/^https?:\/\/schema\.org\//i, '');
          if (name && microdata.indexOf(name) === -1) microdata.push(name);
        });
    });

    var types = [];
    blocks.forEach(function (b) {
      b.types.forEach(function (t) {
        if (types.indexOf(t) === -1) types.push(t);
      });
    });

    return {
      count: blocks.length,
      validCount: blocks.filter(function (b) {
        return b.valid;
      }).length,
      blocks: blocks,
      types: types,
      microdata: microdata
    };
  }

  /* ------------------------------------------------------------------ */
  /* Checklist                                                           */
  /* ------------------------------------------------------------------ */

  function plural(n, word) {
    return n + ' ' + word + (n === 1 ? '' : 's');
  }

  /**
   * Turns the findings into a transparent checklist. Each check is pass,
   * warn or fail; "info" checks are shown but not counted. The summary is
   * simply how many counted checks passed - not a ranking prediction.
   */
  function buildChecks(report) {
    var m = report.meta;
    var checks = [];
    function add(id, section, label, status, detail) {
      checks.push({ id: id, section: section, label: label, status: status, detail: detail });
    }

    // Title
    if (!m.title.present) add('title', 'meta', 'Title tag', 'fail', 'No title, or the title is empty');
    else if (m.title.count > 1) add('title', 'meta', 'Title tag', 'warn', m.title.count + ' title tags; only the first is used');
    else add('title', 'meta', 'Title tag', 'pass', 'Present');
    if (m.title.present) {
      var tl = m.title.length;
      var tStatus = tl < LIMITS.titleMin || tl > LIMITS.titleMax ? 'warn' : 'pass';
      var tDetail = tl + ' characters (aim for ' + LIMITS.titleMin + '-' + LIMITS.titleMax + ')';
      if (tStatus === 'pass' && m.title.pixels > LIMITS.titlePixelMax) {
        tStatus = 'warn';
        tDetail += ', about ' + m.title.pixels + 'px wide so it may be cut off';
      }
      add('title-length', 'meta', 'Title length', tStatus, tDetail);
    }

    // Description
    if (!m.description.present) add('description', 'meta', 'Meta description', 'fail', 'Missing or empty');
    else if (m.description.count > 1) {
      add('description', 'meta', 'Meta description', 'warn', m.description.count + ' description tags; only one is used');
    } else add('description', 'meta', 'Meta description', 'pass', 'Present');
    if (m.description.present) {
      var dl = m.description.length;
      add(
        'description-length',
        'meta',
        'Description length',
        dl < LIMITS.descriptionMin || dl > LIMITS.descriptionMax ? 'warn' : 'pass',
        dl + ' characters (aim for ' + LIMITS.descriptionMin + '-' + LIMITS.descriptionMax + ')'
      );
    }

    // Canonical
    var c = m.canonical;
    if (!c.present) add('canonical', 'meta', 'Canonical URL', 'warn', 'No canonical link');
    else if (c.count > 1 && c.distinct > 1) add('canonical', 'meta', 'Canonical URL', 'fail', c.count + ' canonical links point to different URLs');
    else if (c.count > 1) add('canonical', 'meta', 'Canonical URL', 'warn', c.count + ' identical canonical links; keep one');
    else if (c.inBody) add('canonical', 'meta', 'Canonical URL', 'warn', 'Canonical link is in <body>; search engines expect it in <head>');
    else if (!c.absolute) add('canonical', 'meta', 'Canonical URL', 'warn', 'Relative URL; use an absolute URL');
    else if (c.match === 'www') add('canonical', 'meta', 'Canonical URL', 'warn', 'Points to ' + c.href + ' - the ' + (/^https?:\/\/www\./i.test(c.href) ? 'www' : 'non-www') + ' version of this URL');
    else if (c.match === 'different') add('canonical', 'meta', 'Canonical URL', 'info', 'Points to ' + c.href + ' - fine if intentional');
    else if (c.match === 'trailing-slash') add('canonical', 'meta', 'Canonical URL', 'info', 'Differs from this URL by a trailing slash');
    else add('canonical', 'meta', 'Canonical URL', 'pass', 'Absolute and matches this URL');

    // Robots
    if (m.robots.noindex) add('indexable', 'meta', 'Indexable', 'fail', 'robots meta contains noindex');
    else add('indexable', 'meta', 'Indexable', 'pass', m.robots.tags.length ? 'No noindex directive' : 'No robots meta (defaults to index, follow)');
    if (m.robots.nofollow) add('follow', 'meta', 'Links followed', 'warn', 'robots meta contains nofollow');

    // Viewport, lang, charset
    if (!m.viewport.present) add('viewport', 'meta', 'Mobile viewport', 'fail', 'No viewport meta tag');
    else if (m.viewport.issues.length) add('viewport', 'meta', 'Mobile viewport', 'warn', m.viewport.issues.join('; '));
    else add('viewport', 'meta', 'Mobile viewport', 'pass', m.viewport.content);

    if (!m.lang.present) add('lang', 'meta', 'Language (html lang)', 'fail', 'No lang attribute on <html>');
    else if (!m.lang.valid) add('lang', 'meta', 'Language (html lang)', 'warn', '"' + m.lang.value + '" is not a valid language code');
    else add('lang', 'meta', 'Language (html lang)', 'pass', m.lang.value);

    if (m.charset.present) add('charset', 'meta', 'Character set', 'pass', m.charset.declared);
    else add('charset', 'meta', 'Character set', 'warn', 'Not declared in HTML (browser used ' + (m.charset.effective || 'unknown') + ')');

    // Headings
    var h = report.headings;
    if (h.counts.h1 === 0) add('h1', 'headings', 'One H1 heading', 'fail', 'No H1');
    else if (h.counts.h1 > 1) add('h1', 'headings', 'One H1 heading', 'warn', h.counts.h1 + ' H1 headings');
    else add('h1', 'headings', 'One H1 heading', 'pass', h.h1[0] || '(empty)');
    var skips = h.warnings.filter(function (w) {
      return w.type === 'skipped-level';
    }).length;
    if (h.total) {
      add('heading-order', 'headings', 'Heading levels in order', skips ? 'warn' : 'pass', skips ? plural(skips, 'skipped level') : 'No skipped levels');
    }

    // Images
    var img = report.images;
    if (img.total) {
      add(
        'img-alt',
        'images',
        'Images have alt attributes',
        img.missingAltCount ? 'fail' : 'pass',
        img.missingAltCount ? img.missingAltCount + ' of ' + img.total + ' missing alt' : 'All ' + plural(img.total, 'image') + ' have alt'
      );
    } else add('img-alt', 'images', 'Images have alt attributes', 'info', 'No images on the page');

    // Links
    var l = report.links;
    if (l.total) {
      add(
        'link-text',
        'links',
        'Links have accessible text',
        l.emptyCount ? 'warn' : 'pass',
        l.emptyCount ? plural(l.emptyCount, 'link') + ' without text' : 'All ' + plural(l.total, 'link') + ' have text'
      );
    }

    // Social
    var s = report.social;
    var ogMissing = s.issues
      .filter(function (i) {
        return i.level === 'warn' && i.key.indexOf('og:') === 0 && /^Missing/.test(i.message);
      })
      .map(function (i) {
        return i.key;
      });
    add('open-graph', 'social', 'Open Graph tags', ogMissing.length ? 'warn' : 'pass', ogMissing.length ? 'Missing ' + ogMissing.join(', ') : 'title, type, image and url present');
    add('twitter-card', 'social', 'Twitter card', s.twitterCard ? 'pass' : 'warn', s.twitterCard || 'No twitter:card');

    // Structured data
    var sd = report.structuredData;
    if (!sd.count) add('json-ld', 'schema', 'Structured data (JSON-LD)', 'info', 'None found (optional)');
    else if (sd.validCount < sd.count) {
      add('json-ld', 'schema', 'Structured data (JSON-LD)', 'fail', plural(sd.count - sd.validCount, 'block') + ' failed to parse');
    } else add('json-ld', 'schema', 'Structured data (JSON-LD)', 'pass', sd.types.join(', ') || plural(sd.count, 'block'));

    var counted = checks.filter(function (ch) {
      return ch.status !== 'info';
    });
    return {
      checks: checks,
      summary: {
        passed: counted.filter(function (ch) {
          return ch.status === 'pass';
        }).length,
        total: counted.length,
        warnings: counted.filter(function (ch) {
          return ch.status === 'warn';
        }).length,
        failures: counted.filter(function (ch) {
          return ch.status === 'fail';
        }).length
      }
    };
  }

  /* ------------------------------------------------------------------ */
  /* Entry point                                                         */
  /* ------------------------------------------------------------------ */

  function audit(doc, options) {
    var opts = options || {};
    var url = opts.url || doc.URL;
    var report = {
      url: url,
      meta: auditMeta(doc, url),
      headings: auditHeadings(doc),
      images: auditImages(doc),
      links: auditLinks(doc, url),
      social: auditSocial(doc),
      structuredData: auditStructuredData(doc)
    };
    var result = buildChecks(report);
    report.checks = result.checks;
    report.summary = result.summary;
    return report;
  }

  var api = {
    LIMITS: LIMITS,
    audit: audit,
    auditMeta: auditMeta,
    auditHeadings: auditHeadings,
    accessibleText: accessibleText,
    auditImages: auditImages,
    auditLinks: auditLinks,
    auditSocial: auditSocial,
    auditStructuredData: auditStructuredData,
    buildChecks: buildChecks,
    estimateTitlePixels: estimateTitlePixels
  };

  root.SeoInspector = Object.assign(root.SeoInspector || {}, api);
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);

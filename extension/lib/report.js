/*
 * SEO Inspector - report export.
 *
 * Turns an audit report (see audit.js) into Markdown or JSON text for the
 * "Copy as Markdown" and "Export JSON" buttons. Pure functions, no DOM.
 */
(function (root) {
  'use strict';

  var STATUS_LABEL = { pass: 'PASS', warn: 'WARN', fail: 'FAIL', info: 'INFO' };

  function md(text) {
    // Escape characters that would break a Markdown table cell or inline text.
    return String(text == null ? '' : text)
      .replace(/\\/g, '\\\\')
      .replace(/\|/g, '\\|')
      .replace(/([*_`[\]<>])/g, '\\$1')
      .replace(/\r?\n/g, ' ');
  }

  function yesNo(v) {
    return v ? 'yes' : 'no';
  }

  function outline(nodes, depth, lines) {
    nodes.forEach(function (n) {
      var flag = n.skippedFrom ? ' (skips from H' + n.skippedFrom + ')' : n.empty ? ' (empty)' : '';
      lines.push(new Array(depth + 1).join('  ') + '- H' + n.level + ': ' + md(n.text || '(empty)') + flag);
      outline(n.children, depth + 1, lines);
    });
  }

  function toMarkdown(report, options) {
    var opts = options || {};
    var m = report.meta;
    var lines = [];
    var s = report.summary;

    lines.push('# SEO report: ' + md(report.url));
    lines.push('');
    if (opts.generatedAt) lines.push('Generated ' + opts.generatedAt + ' with SEO Inspector.');
    lines.push('');
    lines.push('**Checks passed: ' + s.passed + '/' + s.total + '** (' + s.warnings + ' warnings, ' + s.failures + ' failures)');
    lines.push('');

    lines.push('## Checklist');
    lines.push('');
    lines.push('| Status | Check | Detail |');
    lines.push('| --- | --- | --- |');
    report.checks.forEach(function (c) {
      lines.push('| ' + STATUS_LABEL[c.status] + ' | ' + md(c.label) + ' | ' + md(c.detail) + ' |');
    });
    lines.push('');

    lines.push('## Meta tags');
    lines.push('');
    lines.push('| Tag | Value |');
    lines.push('| --- | --- |');
    lines.push('| Title (' + m.title.length + ' chars, ~' + m.title.pixels + 'px) | ' + md(m.title.value || '(missing)') + ' |');
    lines.push('| Description (' + m.description.length + ' chars) | ' + md(m.description.value || '(missing)') + ' |');
    lines.push('| Canonical | ' + md(m.canonical.present ? m.canonical.href : '(missing)') + ' |');
    lines.push('| Robots | ' + md(m.robots.directives.join(', ') || '(not set)') + ' |');
    lines.push('| Viewport | ' + md(m.viewport.present ? m.viewport.content : '(missing)') + ' |');
    lines.push('| Language | ' + md(m.lang.value || '(missing)') + ' |');
    lines.push('| Charset | ' + md(m.charset.declared || '(not declared)') + ' |');
    if (m.hreflang.length) {
      lines.push('| hreflang | ' + md(m.hreflang.map(function (h) { return h.lang; }).join(', ')) + ' |');
    }
    lines.push('');

    var h = report.headings;
    lines.push('## Headings (' + h.total + ')');
    lines.push('');
    h.warnings.forEach(function (w) {
      lines.push('> ' + md(w.message));
    });
    if (h.warnings.length) lines.push('');
    if (h.tree.length) outline(h.tree, 0, lines);
    else lines.push('No headings found.');
    lines.push('');

    var img = report.images;
    lines.push('## Images (' + img.total + ')');
    lines.push('');
    lines.push('- With alt text: ' + img.withAlt);
    lines.push('- Missing alt attribute: ' + img.missingAltCount);
    lines.push('- Empty alt (fine for decorative images): ' + img.emptyAltCount);
    lines.push('- Native lazy loading: ' + img.lazyNative + (img.lazyScript ? ', script lazy loading: ' + img.lazyScript : ''));
    lines.push('- Without width/height attributes: ' + img.noDimensions);
    img.missingAlt.forEach(function (i) {
      lines.push('  - Missing alt: ' + md(i.src && i.src.indexOf('data:') !== 0 ? i.src : '(inline image)'));
    });
    lines.push('');

    var l = report.links;
    lines.push('## Links (' + l.total + ')');
    lines.push('');
    lines.push('- Internal: ' + l.internal + ', external: ' + l.external + ', same-page: ' + l.samepage + ', other: ' + l.other);
    lines.push('- nofollow: ' + l.nofollow + ', sponsored: ' + l.sponsored + ', ugc: ' + l.ugc);
    lines.push('- Without accessible text: ' + l.emptyCount);
    l.empty.forEach(function (e) {
      lines.push('  - ' + md(e.href));
    });
    if (l.externalDomains.length) {
      lines.push('- Top external domains: ' + l.externalDomains.map(function (d) { return md(d.domain) + ' (' + d.count + ')'; }).join(', '));
    }
    lines.push('');

    var so = report.social;
    lines.push('## Social tags');
    lines.push('');
    if (so.og.length || so.twitter.length) {
      lines.push('| Property | Content |');
      lines.push('| --- | --- |');
      so.og.concat(so.twitter).forEach(function (t) {
        lines.push('| ' + md(t.key) + ' | ' + md(t.value) + ' |');
      });
      lines.push('');
    } else {
      lines.push('No Open Graph or Twitter tags found.');
      lines.push('');
    }
    so.issues.forEach(function (i) {
      lines.push('- ' + (i.level === 'warn' ? 'WARN' : 'INFO') + ': ' + md(i.message));
    });
    if (so.issues.length) lines.push('');

    var sd = report.structuredData;
    lines.push('## Structured data');
    lines.push('');
    if (!sd.count) lines.push('No JSON-LD blocks found.');
    sd.blocks.forEach(function (b) {
      var head = '- JSON-LD block ' + (b.index + 1) + ': ';
      if (b.valid) lines.push(head + (b.types.length ? md(b.types.join(', ')) : '(no @type)') + (b.warning ? ' - ' + md(b.warning) : ''));
      else lines.push(head + 'parse error: ' + md(b.error));
    });
    if (sd.microdata.length) lines.push('- Microdata: ' + md(sd.microdata.join(', ')));
    lines.push('');

    return lines.join('\n').replace(/\n{3,}/g, '\n\n');
  }

  function toJSON(report, options) {
    var opts = options || {};
    var out = {
      tool: 'SEO Inspector',
      version: opts.version || '',
      generatedAt: opts.generatedAt || '',
      report: report
    };
    return JSON.stringify(out, null, 2) + '\n';
  }

  /** "seo-example.com-2026-12-16.json" style file name. */
  function fileName(url, ext, date) {
    var host = 'page';
    try {
      host = new URL(url).hostname || 'page';
    } catch (e) {
      /* keep default */
    }
    var d = date || new Date();
    var stamp = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    return 'seo-' + host.replace(/[^a-z0-9.-]/gi, '_') + '-' + stamp + '.' + ext;
  }

  var api = { toMarkdown: toMarkdown, toJSON: toJSON, fileName: fileName, escapeMarkdown: md };

  root.SeoInspector = Object.assign(root.SeoInspector || {}, api);
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);

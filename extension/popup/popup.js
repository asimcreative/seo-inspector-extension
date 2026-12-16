/* SEO Inspector popup: runs the audit in the active tab and renders it. */
(function () {
  'use strict';

  var params = new URLSearchParams(location.search);
  var popoutTabId = params.has('tabId') ? Number(params.get('tabId')) : null;
  var THEME_KEY = 'seo-inspector-theme';
  var THUMBS_KEY = 'seo-inspector-thumbnails';

  var state = { tab: null, report: null, generatedAt: null, highlight: null, cssInserted: false };
  var $ = function (id) {
    return document.getElementById(id);
  };

  /* ------------------------------------------------------------------ */
  /* DOM helpers - page data is only ever inserted as text               */
  /* ------------------------------------------------------------------ */

  function h(tag, attrs) {
    var el = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (key) {
        var v = attrs[key];
        if (v == null || v === false) return;
        if (key === 'class') el.className = v;
        else if (key === 'text') el.textContent = v;
        else if (key.indexOf('on') === 0) el.addEventListener(key.slice(2), v);
        else el.setAttribute(key, v === true ? '' : v);
      });
    }
    for (var i = 2; i < arguments.length; i++) append(el, arguments[i]);
    return el;
  }

  function append(parent, child) {
    if (child == null || child === false) return;
    if (Array.isArray(child)) child.forEach(function (c) { append(parent, c); });
    else parent.appendChild(typeof child === 'string' || typeof child === 'number' ? document.createTextNode(String(child)) : child);
  }

  var STATUS_TEXT = { pass: 'Pass', warn: 'Warn', fail: 'Fail', info: 'Info' };

  function pill(status, text) {
    return h('span', { class: 'pill ' + status, text: text || STATUS_TEXT[status] });
  }

  function sectionTitle(text, extra) {
    return h('h2', { class: 'section-title' }, h('span', { text: text }), extra || null);
  }

  function emptyState(text) {
    return h('p', { class: 'empty-state', text: text });
  }

  function plural(n, word) {
    return n + ' ' + word + (n === 1 ? '' : 's');
  }

  function setStatus(text, kind) {
    var el = $('status');
    el.className = 'status' + (kind ? ' ' + kind : '');
    el.textContent = text || '';
  }

  /* ------------------------------------------------------------------ */
  /* Theme                                                               */
  /* ------------------------------------------------------------------ */

  function currentTheme() {
    var set = document.documentElement.getAttribute('data-theme');
    if (set) return set;
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }

  function initTheme() {
    var btn = $('theme-toggle');
    function label() {
      var next = currentTheme() === 'dark' ? 'light' : 'dark';
      btn.setAttribute('aria-label', 'Switch to ' + next + ' theme');
      btn.title = 'Switch to ' + next + ' theme';
    }
    btn.addEventListener('click', function () {
      var next = currentTheme() === 'dark' ? 'light' : 'dark';
      document.documentElement.setAttribute('data-theme', next);
      try {
        localStorage.setItem(THEME_KEY, next);
      } catch (e) {
        /* ignore */
      }
      label();
    });
    label();
  }

  /* ------------------------------------------------------------------ */
  /* Tabs (WAI-ARIA tabs pattern, automatic activation)                  */
  /* ------------------------------------------------------------------ */

  function tabs() {
    return Array.prototype.slice.call(document.querySelectorAll('[role="tab"]'));
  }

  function selectTab(tab, focus) {
    tabs().forEach(function (t) {
      var on = t === tab;
      t.setAttribute('aria-selected', String(on));
      t.tabIndex = on ? 0 : -1;
      $(t.getAttribute('aria-controls')).hidden = !on;
    });
    if (focus) tab.focus();
    tab.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  function initTabs() {
    tabs().forEach(function (tab, i, all) {
      tab.addEventListener('click', function () {
        selectTab(tab, false);
      });
      tab.addEventListener('keydown', function (e) {
        var next = null;
        if (e.key === 'ArrowRight') next = all[(i + 1) % all.length];
        else if (e.key === 'ArrowLeft') next = all[(i - 1 + all.length) % all.length];
        else if (e.key === 'Home') next = all[0];
        else if (e.key === 'End') next = all[all.length - 1];
        if (next) {
          e.preventDefault();
          selectTab(next, true);
        }
      });
    });
  }

  function setBadge(name, count, kind) {
    var el = document.querySelector('[data-badge="' + name + '"]');
    el.textContent = count ? String(count) : '';
    el.className = 'badge' + (count ? ' ' + kind : '');
  }

  /* ------------------------------------------------------------------ */
  /* Running the audit                                                   */
  /* ------------------------------------------------------------------ */

  var RESTRICTED = [
    /^(chrome|edge|brave|opera|vivaldi|about|devtools|view-source|chrome-extension|extension):/i,
    /^https:\/\/chromewebstore\.google\.com\//i,
    /^https:\/\/chrome\.google\.com\/webstore/i,
    /^https:\/\/microsoftedge\.microsoft\.com\/addons/i
  ];

  function friendlyError(err, url) {
    var msg = String((err && err.message) || err || '');
    if (url && /^file:/i.test(url)) {
      return 'To audit local files, enable "Allow access to file URLs" for SEO Inspector on the extensions page.';
    }
    if ((url && RESTRICTED.some(function (re) { return re.test(url); })) || /cannot be scripted|extensions gallery|chrome:\/\/|cannot access a chrome/i.test(msg)) {
      return 'Browser pages and extension stores cannot be inspected. Open a normal web page and try again.';
    }
    if (/No tab with id|No frame with id|Frame with ID 0 was removed/i.test(msg)) {
      return 'That tab is no longer available. Open the page again and click the toolbar icon.';
    }
    if (/Cannot access contents of|must request permission|activeTab/i.test(msg)) {
      if (url && /^https?:/i.test(url)) {
        return 'Access to this tab has expired (it navigated or reloaded). Click the SEO Inspector toolbar icon on the page to audit it again.';
      }
      // Without access the tab URL is hidden, so this may be a browser page.
      return 'This tab cannot be inspected. Browser pages (chrome://, edge://) and extension stores are off limits to extensions; on a normal web page, click the SEO Inspector toolbar icon again.';
    }
    return 'Could not audit this page: ' + msg;
  }

  function getTab() {
    if (popoutTabId != null) {
      if (!Number.isInteger(popoutTabId) || popoutTabId < 0) return Promise.reject(new Error('No tab with id ' + params.get('tabId')));
      return chrome.tabs.get(popoutTabId);
    }
    return chrome.tabs.query({ active: true, currentWindow: true }).then(function (list) {
      return list[0];
    });
  }

  function runAudit(tabId) {
    return chrome.scripting
      .executeScript({ target: { tabId: tabId }, files: ['lib/audit.js'] })
      .then(function () {
        return chrome.scripting.executeScript({
          target: { tabId: tabId },
          func: function () {
            return globalThis.SeoInspector.audit(document, { url: location.href });
          }
        });
      })
      .then(function (results) {
        var res = results && results[0];
        if (!res || !res.result) throw new Error('The page returned no result.');
        return res.result;
      });
  }

  function scan() {
    $('summary').hidden = true;
    $('tabs').hidden = true;
    document.querySelectorAll('[role="tabpanel"]').forEach(function (p) { p.hidden = true; });
    $('copy-md').disabled = true;
    $('export-json').disabled = true;
    setStatus('Auditing this page…', 'busy');

    return Promise.resolve()
      .then(getTab)
      .then(function (tab) {
        if (!tab) throw new Error('No active tab.');
        state.tab = tab;
        var host = '';
        try {
          host = tab.url ? new URL(tab.url).host || tab.url : '';
        } catch (e) {
          host = '';
        }
        $('page-host').textContent = host || tab.title || 'Current tab';
        $('page-host').title = tab.url || '';
        if (tab.url && RESTRICTED.some(function (re) { return re.test(tab.url); })) {
          throw new Error('cannot be scripted');
        }
        return runAudit(tab.id);
      })
      .then(function (report) {
        state.report = report;
        state.generatedAt = new Date();
        if (report.url) {
          try {
            $('page-host').textContent = new URL(report.url).host || report.url;
            $('page-host').title = report.url;
          } catch (e) {
            /* keep tab host */
          }
        }
        render(report);
        setStatus('');
        $('copy-md').disabled = false;
        $('export-json').disabled = false;
      })
      .catch(function (err) {
        setStatus(friendlyError(err, state.tab && state.tab.url), 'error');
      });
  }

  /* ------------------------------------------------------------------ */
  /* Rendering                                                           */
  /* ------------------------------------------------------------------ */

  function render(report) {
    var s = report.summary;
    $('passed').textContent = s.passed;
    $('total').textContent = s.total;
    var meter = $('meter');
    meter.setAttribute('aria-valuemax', s.total);
    meter.setAttribute('aria-valuenow', s.passed);
    meter.setAttribute('aria-valuetext', s.passed + ' of ' + s.total + ' checks passed');
    $('meter-fill').style.width = (s.total ? Math.round((s.passed / s.total) * 100) : 0) + '%';
    var chips = $('chips');
    chips.textContent = '';
    append(chips, [
      pill('pass', s.passed + ' passed'),
      s.warnings ? pill('warn', plural(s.warnings, 'warning')) : null,
      s.failures ? pill('fail', plural(s.failures, 'failure')) : null
    ]);
    $('summary').hidden = false;

    renderOverview(report);
    renderHeadings(report.headings);
    renderImages(report.images);
    renderLinks(report.links);
    renderSocial(report.social);
    renderSchema(report.structuredData);

    $('tabs').hidden = false;
    var selected = document.querySelector('[role="tab"][aria-selected="true"]') || tabs()[0];
    selectTab(selected, false);
  }

  function lengthBar(length, min, max, scale) {
    var pct = function (v) {
      return Math.min(100, (v / scale) * 100) + '%';
    };
    return h(
      'div',
      { class: 'length-bar', 'aria-hidden': 'true' },
      h('span', { class: 'ok-zone', style: 'left:' + pct(min) + ';width:calc(' + pct(max) + ' - ' + pct(min) + ')' }),
      h('span', { class: 'mark', style: 'left:' + pct(length) })
    );
  }

  function kvItem(key, value, opts) {
    var o = opts || {};
    return h(
      'div',
      { class: 'kv-item' },
      h('div', { class: 'kv-head' }, h('span', { class: 'kv-key', text: key }), o.badge || null),
      h('div', { class: 'kv-val' + (o.mono ? ' mono' : '') + (value ? '' : ' missing'), text: value || o.missing || 'Not set' }),
      o.extra || null
    );
  }

  function checkStatus(report, id) {
    var c = report.checks.filter(function (ch) { return ch.id === id; })[0];
    return c ? pill(c.status, c.status === 'pass' ? 'OK' : null) : null;
  }

  function renderOverview(report) {
    var panel = $('panel-overview');
    panel.textContent = '';
    var m = report.meta;
    var L = globalThis.SeoInspector.LIMITS;

    var list = h('ul', { class: 'checks' });
    report.checks.forEach(function (c) {
      list.appendChild(
        h('li', null, pill(c.status), h('span', { class: 'label', text: c.label }), h('span', { class: 'detail', text: c.detail }))
      );
    });

    var robots = m.robots.directives.length ? m.robots.directives.join(', ') : '';
    var canonicalNote = !m.canonical.present
      ? null
      : m.canonical.match === 'exact'
        ? 'Matches this URL'
        : m.canonical.match === 'trailing-slash'
          ? 'Differs from this URL by a trailing slash'
          : m.canonical.match === 'www'
            ? 'Points to the ' + (/^https?:\/\/www\./i.test(m.canonical.href) ? 'www' : 'non-www') + ' version of this URL'
            : 'Points to a different URL';

    append(panel, [
      sectionTitle('Checklist', h('span', { class: 'muted', text: report.summary.passed + '/' + report.summary.total })),
      list,
      sectionTitle('Meta tags'),
      h(
        'div',
        { class: 'kv' },
        kvItem('Title', m.title.value, {
          badge: checkStatus(report, 'title-length') || checkStatus(report, 'title'),
          missing: 'Missing',
          extra: m.title.present
            ? [
                lengthBar(m.title.length, L.titleMin, L.titleMax, 80),
                h('p', { class: 'note', text: m.title.length + ' characters · about ' + m.title.pixels + 'px of ~600px' })
              ]
            : null
        }),
        kvItem('Meta description', m.description.value, {
          badge: checkStatus(report, 'description-length') || checkStatus(report, 'description'),
          missing: 'Missing',
          extra: m.description.present
            ? [
                lengthBar(m.description.length, L.descriptionMin, L.descriptionMax, 200),
                h('p', { class: 'note', text: m.description.length + ' characters' })
              ]
            : null
        }),
        kvItem('Canonical', m.canonical.present ? m.canonical.href : '', {
          mono: true,
          missing: 'Missing',
          badge: checkStatus(report, 'canonical'),
          extra: canonicalNote ? h('p', { class: 'note', text: canonicalNote + (m.canonical.absolute ? '' : ' · relative href') }) : null
        }),
        kvItem('Robots', robots, {
          mono: true,
          missing: 'Not set (index, follow)',
          badge: checkStatus(report, 'indexable'),
          extra: m.robots.tags.length > 1 ? h('p', { class: 'note', text: m.robots.tags.map(function (t) { return t.name; }).join(', ') }) : null
        }),
        kvItem('Viewport', m.viewport.present ? m.viewport.content : '', { mono: true, missing: 'Missing', badge: checkStatus(report, 'viewport') }),
        kvItem('Language', m.lang.value, { mono: true, missing: 'Missing', badge: checkStatus(report, 'lang') }),
        kvItem('Charset', m.charset.declared, {
          mono: true,
          missing: 'Not declared in HTML',
          badge: checkStatus(report, 'charset'),
          extra: m.charset.effective ? h('p', { class: 'note', text: 'Browser is using ' + m.charset.effective }) : null
        }),
        m.hreflang.length
          ? kvItem('hreflang', m.hreflang.map(function (x) { return x.lang; }).join(', '), { mono: true })
          : null
      )
    ]);

    var s = report.summary;
    setBadge('overview', s.failures || s.warnings, s.failures ? 'fail' : 'warn');
  }

  function treeNode(node) {
    var text = h('span', { class: 'node-text' + (node.empty ? ' empty' : ''), text: node.text || '(empty heading)' });
    var row = h(
      'span',
      { class: 'node' + (node.skippedFrom || node.empty ? ' flag' : '') },
      h('span', { class: 'lvl h' + node.level, text: 'H' + node.level }),
      text,
      node.skippedFrom ? pill('warn', 'skips H' + (node.skippedFrom + 1)) : null
    );
    if (!node.children.length) return h('li', { class: 'leaf' }, row);
    return h(
      'li',
      null,
      h('details', { open: true }, h('summary', null, row), h('ul', null, node.children.map(treeNode)))
    );
  }

  function renderHeadings(hd) {
    var panel = $('panel-headings');
    panel.textContent = '';
    var counts = h('div', { class: 'stats six' });
    ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'].forEach(function (k) {
      var bad = k === 'h1' && hd.counts.h1 !== 1;
      counts.appendChild(
        h('div', { class: 'stat' + (bad ? (hd.counts.h1 ? ' warn' : ' fail') : '') }, h('b', { text: hd.counts[k] }), h('span', { text: k.toUpperCase() }))
      );
    });

    var warnings = h('ul', { class: 'warnings' });
    hd.warnings.forEach(function (w) {
      warnings.appendChild(h('li', null, pill(w.type === 'no-h1' ? 'fail' : 'warn'), h('span', { text: w.message })));
    });

    var tree = h('ul', { class: 'tree' }, hd.tree.map(treeNode));
    var toolbar = h(
      'div',
      { class: 'toolbar' },
      h('button', { class: 'btn-sm', type: 'button', text: 'Expand all', onclick: function () { setAll(tree, true); } }),
      h('button', { class: 'btn-sm', type: 'button', text: 'Collapse all', onclick: function () { setAll(tree, false); } })
    );

    append(panel, [
      sectionTitle('Counts', h('span', { class: 'muted', text: plural(hd.total, 'heading') })),
      counts,
      hd.warnings.length ? sectionTitle('Warnings') : null,
      hd.warnings.length ? warnings : null,
      sectionTitle('Outline', hd.total ? toolbar : null),
      hd.total ? tree : emptyState('No headings on this page.')
    ]);
    setBadge('headings', hd.warnings.length, hd.counts.h1 === 0 ? 'fail' : 'warn');
  }

  function setAll(root, open) {
    root.querySelectorAll('details').forEach(function (d) { d.open = open; });
  }

  function stat(value, label, kind) {
    return h('div', { class: 'stat' + (kind ? ' ' + kind : '') }, h('b', { text: value }), h('span', { text: label }));
  }

  function showThumbnails() {
    try {
      return localStorage.getItem(THUMBS_KEY) !== 'off';
    } catch (e) {
      return true;
    }
  }

  function thumbnail(src) {
    if (showThumbnails() && /^(https?:|data:image\/)/i.test(src || '')) {
      return h('img', { class: 'thumb', src: src, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer', width: 44, height: 44 });
    }
    return h('span', { class: 'thumb none', 'aria-hidden': 'true', text: 'IMG' });
  }

  function fileLabel(src) {
    if (!src) return '(no source)';
    if (/^data:/i.test(src)) return 'Inline image (data URL)';
    try {
      var u = new URL(src);
      var name = u.pathname.split('/').filter(Boolean).pop();
      return decodeURIComponent(name || u.host);
    } catch (e) {
      return src;
    }
  }

  function locateButton(key, kind, targets, item, name) {
    return h('button', {
      class: 'btn-sm',
      type: 'button',
      text: 'Locate',
      'aria-label': 'Locate ' + name + ' on the page',
      onclick: function () {
        highlight(key, kind, targets, item.index);
      }
    });
  }

  function imageItem(img, label, key, targets) {
    return h(
      'li',
      { class: 'item' },
      thumbnail(img.src),
      h(
        'div',
        { class: 'item-body' },
        h('div', { class: 'item-title', text: fileLabel(img.src), title: img.src }),
        h('div', { class: 'item-sub', text: label + (img.decorative ? ' · marked decorative' : '') })
      ),
      locateButton(key, 'img', targets, img, fileLabel(img.src))
    );
  }

  function renderImages(im) {
    var panel = $('panel-images');
    panel.textContent = '';
    if (!im.total) {
      append(panel, emptyState('No <img> elements on this page.'));
      setBadge('images', 0);
      return;
    }
    append(panel, [
      h(
        'div',
        { class: 'stats' },
        stat(im.total, 'Images'),
        stat(im.withAlt, 'With alt text'),
        stat(im.missingAltCount, 'Missing alt', im.missingAltCount ? 'fail' : ''),
        stat(im.emptyAltCount, 'Empty alt', im.emptyAltCount ? 'warn' : ''),
        stat(im.lazyNative + im.lazyScript, 'Lazy-loaded'),
        stat(im.noDimensions, 'No width/height')
      ),
      h('p', { class: 'note', text: 'Lazy-loaded: ' + im.lazyNative + ' native (loading="lazy"), ' + im.lazyScript + ' via a script (data-src). Images without width and height can cause layout shift.' }),
      h(
        'label',
        { class: 'check-label' },
        h('input', {
          type: 'checkbox',
          id: 'thumbs',
          checked: showThumbnails(),
          onchange: function (e) {
            try {
              localStorage.setItem(THUMBS_KEY, e.target.checked ? 'on' : 'off');
            } catch (err) {
              /* ignore */
            }
            renderImages(im);
            var box = $('thumbs');
            if (box) box.focus();
          }
        }),
        'Show thumbnails (loaded from the image URLs the page already uses)'
      )
    ]);

    append(
      panel,
      sectionTitle(
        'Missing alt attribute (' + im.missingAltCount + ')',
        im.missingAlt.length ? highlightToggle('img-missing', 'img', im.missingAlt, 'Highlight on page') : null
      )
    );
    if (im.missingAlt.length) {
      append(panel, h('ul', { class: 'items' }, im.missingAlt.map(function (img) { return imageItem(img, 'No alt attribute', 'img-missing', im.missingAlt); })));
      if (im.missingAltCount > im.missingAlt.length) {
        append(panel, h('p', { class: 'note', text: 'Showing the first ' + im.missingAlt.length + '.' }));
      }
    } else {
      append(panel, emptyState('Every image has an alt attribute.'));
    }

    if (im.emptyAlt.length) {
      append(
        panel,
        h(
          'details',
          { class: 'more' },
          h('summary', { text: 'Empty alt (' + im.emptyAltCount + ') – fine for purely decorative images' }),
          h('div', { class: 'toolbar spaced' }, highlightToggle('img-empty', 'img', im.emptyAlt, 'Highlight empty-alt images')),
          h('ul', { class: 'items' }, im.emptyAlt.map(function (img) { return imageItem(img, 'alt=""', 'img-empty', im.emptyAlt); }))
        )
      );
    }
    setBadge('images', im.missingAltCount, 'fail');
  }

  function renderLinks(l) {
    var panel = $('panel-links');
    panel.textContent = '';
    if (!l.total) {
      append(panel, emptyState('No links on this page.'));
      setBadge('links', 0);
      return;
    }
    append(panel, [
      h(
        'div',
        { class: 'stats' },
        stat(l.total, 'Links'),
        stat(l.internal, 'Internal'),
        stat(l.external, 'External'),
        stat(l.nofollow, 'nofollow'),
        stat(l.samepage + l.other, 'Anchors / other'),
        stat(l.emptyCount, 'No text', l.emptyCount ? 'warn' : '')
      ),
      h('p', { class: 'note', text: 'sponsored: ' + l.sponsored + ' · ugc: ' + l.ugc + ' · same-page (#): ' + l.samepage + ' · mailto/tel/javascript: ' + l.other })
    ]);

    append(
      panel,
      sectionTitle('Links without text (' + l.emptyCount + ')', l.empty.length ? highlightToggle('a-empty', 'a', l.empty, 'Highlight on page') : null)
    );
    if (l.empty.length) {
      append(
        panel,
        h(
          'ul',
          { class: 'items' },
          l.empty.map(function (e) {
            return h(
              'li',
              { class: 'item' },
              h('div', { class: 'item-body' }, h('div', { class: 'item-sub', text: e.href, title: e.href })),
              locateButton('a-empty', 'a', l.empty, e, 'link to ' + e.href)
            );
          })
        )
      );
    } else {
      append(panel, emptyState('Every link has text a crawler or screen reader can read.'));
    }

    if (l.externalDomains.length) {
      append(panel, [
        sectionTitle('Top external domains'),
        h(
          'ul',
          { class: 'domains' },
          l.externalDomains.map(function (d) {
            return h('li', null, h('span', { text: d.domain }), h('span', { class: 'muted', text: String(d.count) }));
          })
        )
      ]);
    }
    setBadge('links', l.emptyCount, 'warn');
  }

  function tagTable(tags) {
    return h(
      'div',
      { class: 'table-wrap' },
      h(
        'table',
        null,
        h('thead', null, h('tr', null, h('th', { scope: 'col', text: 'Property' }), h('th', { scope: 'col', text: 'Content' }))),
        h(
          'tbody',
          null,
          tags.map(function (t) {
            return h('tr', null, h('td', { text: t.key }), h('td', { text: t.value || '(empty)' }));
          })
        )
      )
    );
  }

  function renderSocial(so) {
    var panel = $('panel-social');
    panel.textContent = '';
    var issues = h('ul', { class: 'warnings' });
    so.issues.forEach(function (i) {
      issues.appendChild(h('li', null, pill(i.level === 'warn' ? 'warn' : 'info'), h('span', { text: i.message })));
    });
    append(panel, [
      sectionTitle('Open Graph (' + so.og.length + ')'),
      so.og.length ? tagTable(so.og) : emptyState('No og: tags found.'),
      sectionTitle('Twitter / X (' + so.twitter.length + ')'),
      so.twitter.length ? tagTable(so.twitter) : emptyState('No twitter: tags found.'),
      so.issues.length ? sectionTitle('Missing or recommended') : null,
      so.issues.length ? issues : null
    ]);
    var warn = so.issues.filter(function (i) { return i.level === 'warn'; }).length;
    setBadge('social', warn, 'warn');
  }

  function renderSchema(sd) {
    var panel = $('panel-schema');
    panel.textContent = '';
    append(panel, sectionTitle('JSON-LD blocks (' + sd.count + ')'));
    if (!sd.count) append(panel, emptyState('No JSON-LD structured data found. It is optional, but helps search engines understand products, articles, organisations and more.'));
    sd.blocks.forEach(function (b) {
      var title = b.valid ? (b.types.length ? b.types.join(', ') : 'No @type') : 'Invalid JSON';
      append(
        panel,
        h(
          'details',
          { class: 'block' },
          h(
            'summary',
            null,
            h('span', { class: 'block-title', text: 'Block ' + (b.index + 1) + ': ' + title }),
            b.valid ? (b.warning ? pill('warn', 'Check') : pill('pass', 'Valid')) : pill('fail', 'Error')
          ),
          h(
            'div',
            { class: 'block-body' },
            b.error ? h('p', { class: 'note', text: 'Parse error: ' + b.error }) : null,
            b.warning ? h('p', { class: 'note', text: b.warning }) : null,
            b.context ? h('p', { class: 'note', text: '@context: ' + b.context }) : null,
            b.preview ? h('pre', { text: b.preview }) : null
          )
        )
      );
    });
    if (sd.microdata.length) {
      append(panel, [sectionTitle('Microdata'), h('p', { class: 'kv-val mono', text: sd.microdata.join(', ') })]);
    }
    var invalid = sd.count - sd.validCount;
    setBadge('schema', invalid || sd.count, invalid ? 'fail' : 'ok');
  }

  /* ------------------------------------------------------------------ */
  /* Highlighting on the page                                            */
  /* ------------------------------------------------------------------ */

  function highlightToggle(key, kind, targets, label) {
    return h('button', {
      class: 'btn-sm',
      type: 'button',
      text: label,
      'data-highlight': key,
      'aria-pressed': String(state.highlight === key),
      onclick: function () {
        if (state.highlight === key) clearHighlight();
        else highlight(key, kind, targets);
      }
    });
  }

  function syncToggles() {
    document.querySelectorAll('[data-highlight]').forEach(function (b) {
      b.setAttribute('aria-pressed', String(b.getAttribute('data-highlight') === state.highlight));
    });
  }

  var toastTimer = null;
  function toast(text) {
    var el = $('status');
    el.className = 'status toast';
    el.textContent = text;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      if (el.classList.contains('toast')) setStatus('');
    }, 2600);
  }

  function highlight(key, kind, targets, focusIndex) {
    var tabId = state.tab && state.tab.id;
    if (tabId == null) return Promise.resolve();
    var lib = globalThis.SeoInspector;
    var ready = state.cssInserted
      ? Promise.resolve()
      : chrome.scripting.insertCSS({ target: { tabId: tabId }, css: lib.HIGHLIGHT_CSS }).then(function () {
          state.cssInserted = true;
        });
    var slim = targets.map(function (t) {
      return { index: t.index, src: t.src, href: t.href };
    });
    return ready
      .then(function () {
        return chrome.scripting.executeScript({
          target: { tabId: tabId },
          func: lib.seoInspectorMark,
          args: [kind, slim, focusIndex == null ? -1 : focusIndex]
        });
      })
      .then(function (results) {
        var r = (results && results[0] && results[0].result) || { marked: 0, missing: 0, invisible: 0 };
        state.highlight = key;
        syncToggles();
        var what = kind === 'img' ? 'image' : 'link';
        var msg = r.marked ? 'Highlighted ' + plural(r.marked, what) : 'Nothing to highlight';
        if (r.invisible) msg += ' (' + r.invisible + ' not visible)';
        if (r.missing) msg += ', ' + r.missing + ' no longer on the page';
        toast(msg);
      })
      .catch(function (err) {
        setStatus(friendlyError(err, state.tab && state.tab.url), 'error');
      });
  }

  function clearHighlight() {
    var tabId = state.tab && state.tab.id;
    var lib = globalThis.SeoInspector;
    state.highlight = null;
    syncToggles();
    if (tabId == null) return Promise.resolve();
    return chrome.scripting
      .executeScript({ target: { tabId: tabId }, func: lib.seoInspectorMark, args: ['clear', []] })
      .then(function () {
        if (!state.cssInserted) return null;
        state.cssInserted = false;
        return chrome.scripting.removeCSS({ target: { tabId: tabId }, css: lib.HIGHLIGHT_CSS });
      })
      .then(function () {
        toast('Highlights cleared');
      })
      .catch(function () {
        /* the tab navigated away; there is nothing left to clear */
      });
  }

  /* ------------------------------------------------------------------ */
  /* Copy and export                                                     */
  /* ------------------------------------------------------------------ */

  function stamp(d) {
    var p = function (n) {
      return String(n).padStart(2, '0');
    };
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).catch(function () {
        return legacyCopy(text);
      });
    }
    return legacyCopy(text);
  }

  function legacyCopy(text) {
    var area = h('textarea', { 'aria-hidden': 'true', style: 'position:fixed;left:-9999px;top:0' });
    area.value = text;
    document.body.appendChild(area);
    area.select();
    var ok = document.execCommand('copy');
    area.remove();
    return ok ? Promise.resolve() : Promise.reject(new Error('copy failed'));
  }

  function copyMarkdown() {
    if (!state.report) return;
    var text = globalThis.SeoInspector.toMarkdown(state.report, { generatedAt: stamp(state.generatedAt) });
    copyText(text).then(
      function () {
        toast('Markdown report copied');
      },
      function () {
        toast('Could not copy to the clipboard');
      }
    );
  }

  function exportJson() {
    if (!state.report) return;
    var lib = globalThis.SeoInspector;
    var text = lib.toJSON(state.report, {
      version: chrome.runtime.getManifest().version,
      generatedAt: state.generatedAt.toISOString()
    });
    var url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    var a = h('a', { href: url, download: lib.fileName(state.report.url, 'json', state.generatedAt) });
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () {
      URL.revokeObjectURL(url);
    }, 10000);
    toast('JSON report saved');
  }

  /* ------------------------------------------------------------------ */
  /* Wiring                                                              */
  /* ------------------------------------------------------------------ */

  function init() {
    $('version').textContent = chrome.runtime.getManifest().version;
    if (popoutTabId != null) {
      document.body.classList.add('popout');
      $('popout').hidden = true;
    }
    initTheme();
    initTabs();
    $('rescan').addEventListener('click', scan);
    $('copy-md').addEventListener('click', copyMarkdown);
    $('export-json').addEventListener('click', exportJson);
    $('popout').addEventListener('click', function () {
      if (!state.tab) return;
      chrome.tabs.create({ url: chrome.runtime.getURL('popup/popup.html?tabId=' + state.tab.id) });
      window.close();
    });
    scan();
  }

  init();
})();

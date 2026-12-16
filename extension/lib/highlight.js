/*
 * SEO Inspector - on-page highlighting.
 *
 * `seoInspectorMark` is passed to chrome.scripting.executeScript as `func`,
 * which serialises it with toString(). It must therefore be completely
 * self-contained: no closures, no helpers from outside its own body.
 *
 * It tags matching elements with a data attribute; the outline itself comes
 * from HIGHLIGHT_CSS, inserted with chrome.scripting.insertCSS so it is not
 * blocked by the page's Content Security Policy.
 */
(function (root) {
  'use strict';

  var HIGHLIGHT_CSS =
    '[data-seo-inspector-mark]{outline:3px solid #ff2d6f !important;outline-offset:2px !important;' +
    'box-shadow:0 0 0 6px rgba(255,45,111,.28) !important}' +
    '[data-seo-inspector-mark="focus"]{outline-color:#00dca0 !important;' +
    'box-shadow:0 0 0 7px rgba(0,220,160,.45) !important}';

  /**
   * @param {'img'|'a'|'clear'} kind  which elements to mark, or clear all marks
   * @param {{index:number, src?:string, href?:string}[]} targets  items from the audit report
   * @param {number} [focusIndex]  target index to scroll to and emphasise
   * @returns {{marked:number, missing:number, invisible:number}}
   */
  function seoInspectorMark(kind, targets, focusIndex) {
    var ATTR = 'data-seo-inspector-mark';
    var doc = document;
    var old = doc.querySelectorAll('[' + ATTR + ']');
    for (var o = 0; o < old.length; o++) old[o].removeAttribute(ATTR);
    if (kind !== 'img' && kind !== 'a') return { marked: 0, missing: 0, invisible: 0 };

    var els = doc.querySelectorAll(kind === 'img' ? 'img' : 'a[href]');
    function abs(v) {
      if (!v) return '';
      try {
        return new URL(String(v).split(/\s+/)[0], doc.baseURI).href;
      } catch (e) {
        return '';
      }
    }
    function keys(el) {
      if (kind === 'a') return [el.href, abs(el.getAttribute('href'))];
      return [el.currentSrc, el.src, abs(el.getAttribute('src')), abs(el.getAttribute('data-src')),
        abs(el.getAttribute('data-lazy-src')), abs(el.getAttribute('data-original'))];
    }
    function sameItem(el, t) {
      var want = kind === 'img' ? t.src : t.href;
      if (!want) return true; // nothing to compare (inline or empty source)
      return keys(el).indexOf(want) !== -1;
    }

    var marked = 0;
    var missing = 0;
    var invisible = 0;
    var focusEl = null;
    var firstEl = null;
    var used = [];
    (targets || []).forEach(function (t) {
      var el = els[t.index];
      // The page may have changed since the audit; fall back to a lookup.
      if (!el || !sameItem(el, t)) {
        el = null;
        for (var i = 0; i < els.length; i++) {
          if (used.indexOf(els[i]) === -1 && sameItem(els[i], t) && (kind === 'img' ? t.src : t.href)) {
            el = els[i];
            break;
          }
        }
      }
      if (!el) {
        missing += 1;
        return;
      }
      used.push(el);
      var isFocus = t.index === focusIndex;
      el.setAttribute(ATTR, isFocus ? 'focus' : 'on');
      marked += 1;
      if (!firstEl) firstEl = el;
      if (isFocus) focusEl = el;
      var r = el.getBoundingClientRect ? el.getBoundingClientRect() : null;
      if (!r || (r.width === 0 && r.height === 0)) invisible += 1;
    });

    var target = focusEl || firstEl;
    if (target && typeof target.scrollIntoView === 'function') {
      try {
        target.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'smooth' });
      } catch (e) {
        target.scrollIntoView();
      }
    }
    return { marked: marked, missing: missing, invisible: invisible };
  }

  var api = { HIGHLIGHT_CSS: HIGHLIGHT_CSS, seoInspectorMark: seoInspectorMark };

  root.SeoInspector = Object.assign(root.SeoInspector || {}, api);
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);

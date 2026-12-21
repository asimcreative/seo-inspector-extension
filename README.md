# SEO Inspector: free on-page SEO checker extension for Chrome

SEO Inspector is a free, open-source Chrome extension for developers, agencies and content editors that runs a one-click on-page SEO audit of the tab you are looking at: titles, meta tags, headings, image alt text, links, Open Graph, Twitter cards and JSON-LD, with nothing sent anywhere. Built by [Muhammad Asim Saleem](https://www.asimsaleem.dev).

**Install:** `git clone https://github.com/asimcreative/seo-inspector-extension.git`, then load the `extension` folder unpacked ([steps below](#install)). It is not on the Chrome Web Store yet.

[![CI](https://github.com/asimcreative/seo-inspector-extension/actions/workflows/ci.yml/badge.svg)](https://github.com/asimcreative/seo-inspector-extension/actions/workflows/ci.yml) [![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE) [![Manifest V3](https://img.shields.io/badge/manifest-v3-00a67d.svg)](extension/manifest.json) [![Permissions: activeTab + scripting](https://img.shields.io/badge/permissions-activeTab%20%2B%20scripting-00dca0.svg)](#permissions)

| Overview checklist | Headings tab |
| --- | --- |
| ![SEO Inspector popup showing checks passed 9 of 16 with pass, warn and fail results for title, meta description, canonical and robots](docs/popup-overview.png) | ![SEO Inspector headings tab with H1 to H6 counts, a skipped-level warning and the heading outline](docs/popup-headings.png) |

The screenshots show the real popup after auditing the test page used by the smoke test, which has deliberate mistakes.

SEO Inspector is a Chrome extension (it also works in Edge and Brave) for developers, agencies, content editors and store owners who want a quick, honest check of a page before or after it goes live. Click the toolbar button and you get a checklist of what is right and what needs fixing, the heading outline, every image without alt text (and where it is on the page), link counts, social sharing tags and structured data.

- **A checklist, not a magic number.** The summary is "checks passed X/Y". Every check shows why it passed, warned or failed. There is no made-up "SEO score".
- **Shows you where.** "Highlight on page" outlines images without alt text and links without text in the page itself. "Locate" scrolls to a single one.
- **Private by design.** Runs only when you click it, only on that tab, and makes no network requests of its own. No analytics, no remote code, no accounts.
- **Small permission footprint.** `activeTab` and `scripting` only. No "read and change all your data on all websites".

## Contents

- [What it checks](#what-it-checks)
- [What the popup shows](#what-the-popup-shows)
- [Install](#install)
- [Permissions](#permissions)
- [Privacy](#privacy)
- [How it works](#how-it-works)
- [Limitations](#limitations)
- [FAQ](#faq)
- [Development](#development)
- [Packaging](#packaging)
- [Roadmap](#roadmap)
- [License](#license)

## What it checks

| Area | What is read | Flagged when |
| --- | --- | --- |
| Title | `<title>` text, length, estimated pixel width (Arial 20px, like desktop results) | Missing or empty, more than one, shorter than 30 or longer than 60 characters, wider than about 600px |
| Meta description | `<meta name="description">` | Missing or empty, more than one, shorter than 70 or longer than 160 characters |
| Canonical | `<link rel="canonical">` | Missing, several pointing to different URLs (fail) or the same URL repeated, relative URL, placed in `<body>`, pointing to the www / non-www twin of the page. A canonical pointing to any other URL is shown as info, since that is often intentional |
| Robots | `robots`, `googlebot` and `bingbot` meta tags | `noindex` or `none` (fail), `nofollow` (warning) |
| Viewport | `<meta name="viewport">` | Missing, no `width=device-width`, `user-scalable=no`, `maximum-scale` below 2 |
| Language | `<html lang>` | Missing or not a valid language code |
| Charset | `<meta charset>` or `http-equiv="Content-Type"` | Not declared in the HTML (the charset the browser actually used is shown too) |
| hreflang | `<link rel="alternate" hreflang>` | Listed for reference |
| Headings | H1 to H6 in document order, as a tree | No H1, several H1s, H1 not the first heading, skipped levels (H2 followed by H4), empty headings |
| Images | Every `<img>` | Missing `alt` attribute (fail). Empty `alt=""` is listed separately, because it is correct for decorative images. Also counts native and script lazy loading and images without width/height |
| Links | Every `<a href>` | Links with no text a crawler or screen reader can use (no text, no `aria-label` on the link or on an icon inside it, no image alt, no `title`). Counts internal, external, same-page, mailto/tel, `nofollow`, `sponsored` and `ugc` links, and lists the top external domains |
| Open Graph | `og:*` tags | Missing `og:title`, `og:type`, `og:image` or `og:url` (required by the protocol). Missing `og:description`, `og:site_name` or `og:image:alt` is shown as a recommendation. Relative `og:image` / `og:url` |
| Twitter / X | `twitter:*` tags | Missing `twitter:card`. Missing title, description or image is only info when the matching `og:` tag exists, because X falls back to it |
| Structured data | `<script type="application/ld+json">` blocks, top-level microdata | Blocks that fail to parse (the parser's error is shown), blocks without `@type` or without a schema.org `@context`. `@graph` arrays are read. Having no JSON-LD is info, not a failure |

## What the popup shows

- The host name of the audited tab.
- **Checks passed X/Y** with a progress bar and counts of warnings and failures. Info items (for example "no JSON-LD found") are shown but not counted.
- Six tabs, each with a badge showing how many issues it contains:
  - **Overview**: the full checklist with a reason for every result, then the meta tags with length bars for the title and description.
  - **Headings**: H1 to H6 counts, warnings, and the outline as a collapsible tree. Skipped levels are marked on the heading where they happen. Expand all / Collapse all.
  - **Images**: totals, images missing alt text with a thumbnail and file name, a **Highlight on page** toggle, a **Locate** button for each image, and a collapsed list of empty-alt images.
  - **Links**: totals, links without text with **Highlight on page** and **Locate**, and the top external domains.
  - **Social**: Open Graph and Twitter tags as tables, then missing required and recommended tags.
  - **Schema**: each JSON-LD block with its `@type` values, a Valid / Check / Error pill, the parse error if any, and a formatted preview. Microdata types are listed below.
- **Copy Markdown** copies the whole report as Markdown, ready for a ticket, pull request or client email.
- **Export JSON** saves the raw report as `seo-<host>-<date>.json`.
- **Rescan** runs the audit again, for example after content has loaded.
- **Open in a tab** (the arrow icon) moves the report into a full browser tab, which is handy on long pages.
- A light/dark theme toggle. By default the popup follows your system theme, and your choice is remembered.

Everything is keyboard accessible: the tabs follow the standard tab pattern (arrow keys, Home, End), tree nodes and JSON-LD blocks open with Enter or Space, and focus is always visible.

## Install

The extension is not on a web store yet. Load it unpacked:

### Chrome or Brave

1. Download or clone this repository.
2. Open `chrome://extensions` (Brave: `brave://extensions`).
3. Turn on **Developer mode** (top right).
4. Click **Load unpacked** and select the `extension` folder.
5. Pin **SEO Inspector** from the puzzle-piece menu so the button is always visible.

### Microsoft Edge

1. Open `edge://extensions`.
2. Turn on **Developer mode** (left sidebar).
3. Click **Load unpacked** and select the `extension` folder.

To audit local `file://` pages, open the extension's **Details** and turn on **Allow access to file URLs**.

To update, pull the latest code and click the reload icon on the extension's card.

## Permissions

| Permission | Why it is needed |
| --- | --- |
| `activeTab` | Gives the extension temporary access to the tab you are looking at, only when you click the toolbar button. The access ends when the tab navigates or closes. |
| `scripting` | Lets the popup run the audit code in that tab (`chrome.scripting.executeScript`), and add or remove the highlight outline (`insertCSS` / `removeCSS`). |

There are no host permissions, no content scripts and no background worker, so the extension cannot see any page you have not clicked it on. It does not use `tabs`, `storage`, `downloads` or any other permission. The theme and thumbnail preferences are kept in the popup's own `localStorage`, and JSON export uses a normal file download.

## Privacy

- Nothing leaves your browser. The extension makes no network requests of its own, has no analytics, and loads no remote code.
- It only runs when you click the toolbar button, and only on the current tab.
- The report lives in the popup and disappears when it closes. Nothing is stored except your theme and thumbnail preferences.
- Thumbnails in the Images tab are displayed from the image URLs the page already uses (usually straight from the browser cache). Untick **Show thumbnails** and no images are loaded at all.

Full details are in [PRIVACY.md](PRIVACY.md).

## How it works

When you open the popup:

1. `lib/audit.js` is injected into the tab's isolated world with `chrome.scripting.executeScript`. It does not touch the page's own JavaScript.
2. A second call runs `SeoInspector.audit(document)`, a pure function that reads the DOM and returns a plain JSON report: meta tags, heading tree, image and link findings, social tags, parsed JSON-LD and the checklist.
3. The popup renders the report. Page text is only ever inserted with `textContent`, never as HTML.
4. Highlighting sets a `data-seo-inspector-mark` attribute on the matching elements and inserts a small stylesheet with `chrome.scripting.insertCSS`, which works even on pages with a strict Content Security Policy. If the page changed after the audit, elements are matched again by their URL. Turning the toggle off removes both.

The source is in [`extension/lib/audit.js`](extension/lib/audit.js), [`extension/lib/highlight.js`](extension/lib/highlight.js) and [`extension/lib/report.js`](extension/lib/report.js).

## Limitations

- **The rendered page, not the raw HTML.** The audit reads the live DOM, after scripts have run. A search engine that does not run JavaScript may see different content. Compare with "View page source" if that matters for your site.
- **No HTTP headers.** Extensions using `activeTab` cannot read response headers, so `X-Robots-Tag`, canonical `Link` headers, redirects and status codes are not checked. The charset shown as "used by the browser" may come from a header.
- **On-page only.** There is no crawling, no backlink data, no keyword data, no Core Web Vitals and no ranking prediction.
- **Pixel width is an estimate.** It uses Arial character widths at 20px; real truncation depends on the device and the search engine.
- **Single frame.** Only the top-level page is audited, not iframes.
- **Some pages are off limits.** Browser pages (`chrome://`, `edge://`), extension stores and the built-in PDF viewer cannot be inspected by any extension.

## FAQ

### How do I check a page's meta tags, headings and alt text?

Open the page, click the SEO Inspector toolbar button, and the popup shows a checklist of passes, warnings and failures, the heading outline, images missing alt text, link counts, social tags and JSON-LD. **Copy Markdown** copies the whole report.

### What data does the extension read, and does it send anything?

It reads the current tab's DOM (meta tags, headings, images, links and structured data), only when you click the toolbar button. It makes no network requests of its own, has no analytics, and stores nothing except your theme and thumbnail preferences.

### How do I install it from GitHub?

It is not on the Chrome Web Store yet. Clone or download this repository, open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked** and choose the `extension` folder. Full steps are in [Install](#install).

### Is there a keyboard shortcut?

No shortcut is set by default. You can assign one to open the popup at `chrome://extensions/shortcuts` (Edge: `edge://extensions/shortcuts`). Inside the popup, the tabs work with the arrow keys, Home and End.

### Which browsers are supported?

Google Chrome, Microsoft Edge, Brave and other Chromium browsers, version 102 or newer (Manifest V3). Firefox and Safari are not supported.

### Does it give an SEO score?

No. It shows "checks passed X/Y" and the reason for every result instead of a made-up score. It is an on-page check only, with no crawling, keyword or backlink data.

## Development

Requirements: Node 22 or newer.

```bash
npm install
npm test          # unit tests (node:test + jsdom)
npm run smoke     # end-to-end test in Chromium via Playwright
npm run icons     # re-render extension/icons from assets/icon.svg
npm run zip       # build dist/seo-inspector-extension-<version>.zip
```

There is no build step: the files in `extension/` are what the browser loads.

### Project layout

```text
extension/
  manifest.json       Manifest V3
  lib/audit.js        pure audit(document) -> report, plus the checklist
  lib/highlight.js    self-contained marker function + highlight CSS
  lib/report.js       Markdown and JSON export
  popup/              popup.html, popup.css, popup.js, theme-init.js
  icons/              16, 32, 48, 128 px PNGs
assets/icon.svg       icon source
scripts/              build-icons.js, zip.js, smoke.js
test/                 unit tests, HTML fixtures and the smoke-test page
```

### Tests

`npm test` runs every part of the audit against jsdom documents: meta tags, headings, images, links, social tags, structured data, the checklist on a well-optimised and a poorly optimised fixture page, and the Markdown/JSON export. The highlight function is executed from its `toString()` source inside a jsdom window, the same way Chrome serialises it, to prove it is self-contained. Further tests check that the manifest keeps its two permissions, that every referenced file exists, that the popup never uses `innerHTML`, and that the extension code contains no network calls.

`npm run smoke` serves a local fixture page, loads the unpacked extension in Playwright's Chromium, opens the report for that tab, and checks the summary, the checklist, keyboard tab navigation, the heading tree, highlighting and locating images and links on the page, Markdown copy, JSON export, the theme toggle and the message for a `chrome://` page. Because automation cannot click the toolbar button, the smoke test grants a host permission for `http://127.0.0.1/*` (and a throwaway key for a predictable extension id) in a temporary copy of the extension in place of the click's `activeTab` grant; the shipped manifest is unchanged. Set `HEADED=1` to watch it, `SMOKE_SCREENSHOTS=<dir>` to save screenshots of each tab, or `CHROMIUM_PATH` to use a specific Chromium build. Branded Google Chrome no longer accepts `--load-extension`, so use Playwright's Chromium (`npx playwright install chromium`).

### Changing a check

Checks live in `buildChecks()` in `extension/lib/audit.js`, and the length limits in `LIMITS` at the top of the same file. Each check has an id, a status (`pass`, `warn`, `fail` or `info`) and a human-readable detail. Add or update a test in `test/` alongside any change.

## Packaging

```bash
npm run zip
```

Creates `dist/seo-inspector-extension-<version>.zip` containing the contents of `extension/`, ready to upload to the Chrome Web Store or Microsoft Edge Add-ons. The script uses only Node built-ins.

## Roadmap

- Compare the rendered DOM with the original HTML source to spot content that only exists after JavaScript runs.
- Search result preview (title and description as they would appear, desktop and mobile).
- Basic schema.org property checks for common types (Product, Article, BreadcrumbList, FAQPage).
- Audit same-origin iframes.
- Configurable length limits.
- Firefox build.

Suggestions and pull requests are welcome. Please include a test for new checks.

## License

[MIT](LICENSE) © 2026 Muhammad Asim Saleem. Developed by [Asim Saleem](https://www.asimsaleem.dev).

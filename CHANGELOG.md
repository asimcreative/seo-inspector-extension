# Changelog

All notable changes to this project are documented in this file. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [Semantic Versioning](https://semver.org/).

## 1.0.1 - 2026-12-21

### Fixed

- Links and headings named with `aria-labelledby` are no longer reported as having no accessible text.
- Links and headings whose only content is a labelled icon, such as `<a href="..."><svg role="img" aria-label="Facebook"></svg></a>`, are no longer reported as having no accessible text. Labels inside `aria-hidden="true"` are still ignored, as screen readers do.
- JSON-LD with a list of contexts, such as `"@context": ["https://schema.org", {"@language": "en"}]`, no longer gets the "No schema.org @context" warning.

## 1.0.0 - 2026-12-16

First public release.

### Added

- One-click on-page audit of the active tab, run only when the popup is opened.
- Meta checks: title (length and estimated pixel width), meta description, canonical (present, absolute, matches the URL, www / non-www mismatch, identical or conflicting duplicates, placed in body), robots meta (`noindex`, `nofollow`, `none`, googlebot/bingbot), viewport (including zoom-blocking values), `<html lang>`, declared charset, hreflang alternates.
- Headings outline H1 to H6 as a collapsible tree, with warnings for a missing H1, multiple H1s, an H1 that is not the first heading, skipped levels and empty headings.
- Images: totals, missing and empty `alt`, native and script lazy loading, missing width/height, thumbnails, and "Highlight on page" / "Locate" buttons.
- Links: internal, external, same-page and other links, `nofollow` / `sponsored` / `ugc` counts, links without accessible text (with highlighting), top external domains.
- Open Graph and Twitter card tags with missing required and recommended tags.
- JSON-LD blocks with their `@type` values, safe parsing with error messages, and top-level microdata types.
- "Checks passed X/Y" checklist where every check shows its reason.
- Copy the report as Markdown and export it as JSON.
- Light and dark themes, keyboard-accessible tabs, and an "Open in a tab" view.

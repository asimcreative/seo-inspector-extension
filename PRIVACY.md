# Privacy policy

_Last updated: 16 December 2026_

SEO Inspector is a browser extension by Muhammad Asim Saleem. This policy explains what it does with data. The short version: **it collects nothing and sends nothing anywhere.**

## What the extension reads

When you click the SEO Inspector toolbar icon, the extension reads the HTML of the tab you are looking at (meta tags, headings, image and link attributes, Open Graph and Twitter tags, JSON-LD blocks) to build the report shown in the popup. It does this only for that tab and only when you open the popup. It does not run on any other page, in the background or on a schedule.

## What happens to that data

- The report is built inside your browser and shown in the popup.
- It is not stored. Closing the popup discards it.
- It is never sent to the developer or to anyone else. The extension contains no analytics, tracking, advertising or remote code, and it makes no network requests of its own.
- If you click **Copy Markdown** or **Export JSON**, the report goes to your clipboard or to a file you choose. What you do with it after that is up to you.

## Thumbnails

The Images tab shows thumbnails of images that are missing alt text. The popup displays them from the same image URLs the page already uses, so in most cases the browser serves them from its cache. You can turn thumbnails off with the "Show thumbnails" checkbox, and no images are loaded at all.

## Stored settings

The popup remembers two preferences in the extension's own local storage on your device: the light/dark theme and whether thumbnails are shown. Nothing else is stored.

## Permissions

| Permission | Why |
| --- | --- |
| `activeTab` | Lets the extension read the current tab only after you click its toolbar icon. It gives no access to other tabs or to pages you have not opened the popup on. |
| `scripting` | Needed to run the audit code in that tab, and to add or remove the outline used by "Highlight on page". |

The extension does not request access to all websites, your browsing history, cookies, downloads or any other data.

## Changes

If this policy changes, the new version will be published in this file in the project repository, with a new date at the top.

## Contact

Questions can be raised in the project's issue tracker: https://github.com/asimcreative/seo-inspector-extension/issues

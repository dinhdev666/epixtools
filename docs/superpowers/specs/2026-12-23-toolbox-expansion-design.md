# EpixTools Toolbox Expansion — Design

**Date:** 2026-12-23

**Owner:** Phạm Văn Định

**Status:** Approved by the owner's direct instruction to proceed with the recommended approach

> **Historical record (superseded).** This dated spec covers the seven-tool expansion and predates
> consent-gated analytics and the 2026-12-24 three-tool expansion. Current state is described in
> `README.md`, `AGENTS.md`, and the later specs.

## Intent

Grow EpixTools from three tools to seven, and make the product ready for hundreds of tools without turning the header into a directory. Add MD5 hashing, image cropping, image resizing, and screen DPI/PPI inspection. Add a scalable tool registry, localized approximate search, and a searchable tool directory. Reduce header density, improve language-menu legibility, add company/legal pages and a configurable Donate link, and remove every GitHub Pages mention and GitHub repository link from the web interface.

## Approaches considered

1. **A — Catalog page + global quick search (chosen).** Header keeps a small set of primary links, a single compact search trigger that opens a quick-search dialog, a single-button appearance menu, language menu, and Donate. A dedicated `/tools/` page provides full fuzzy search plus category and tag filters. A tool registry drives metadata, search and routes.
2. **B — Search only inside `/tools/`.** Simpler header but search is less discoverable and every search starts with navigation.
3. **C — Category mega-menu in the header.** Breaks down as categories and tools multiply, and is poor on mobile.

A was chosen because it scales in both navigation and content while keeping each page lightweight.

## Goals

- Add four real, client-side tools: MD5, crop image, resize image, screen DPI check.
- Make toolbar navigation independent of the tool count. Adding a tool must not require touching the header.
- Search approximately by localized title, description, category and tags. Ignore Latin diacritics and tolerate common typos. Matching must work in every UI language.
- Let users browse all tools and filter by category and tag; provide an honest, localized empty state.
- Slim the header: one appearance icon-button with a popover for Light/System/Dark; compact language trigger; legible solid language panel.
- Add localized About, Privacy Policy, Terms of Use and Contact pages; add a Donate link whose target is configurable in one place.
- Remove all UI, metadata and structured-data references to GitHub and GitHub Pages.
- Keep all 30 locale catalogs complete and in sync.

## Non-goals

- Backend, accounts, uploads, analytics, ads, server-side processing, payments, or a live contact form.
- Real donation checkout. The Donate URL is a clearly documented placeholder until the owner supplies the final page.
- A custom CMS. Tool definitions and translations remain typed source files.
- Video/audio downloading or any change to YouTube scope.

## Constraints and calls

- Static Astro output, React islands, Tailwind 4 entry, TypeScript strict, pnpm only. No new runtime dependency is needed.
- Every tool runs in the browser. Files never go to EpixTools. The YouTube thumbnail tool remains the only tool that requests third-party content directly from `i.ytimg.com`.
- Tiles: the existing three tools keep their bento cards; new tools use a compact registry-driven card. Home shows featured and new tools; the directory lists all tools.
- Footer no longer lists every tool. It exposes Explore and Legal columns plus Donate, so it remains stable at hundreds of tools.
- `src/config/site.ts` holds `CONTACT_EMAIL` (`contact@epixtools.com` placeholder) and `DONATE_URL` (`https://www.buymeacoffee.com/` placeholder). Replace these values when the owner has final details. Donate opens in a new tab with `noopener noreferrer`.
- Terms are governed by the laws of Vietnam; owner is Phạm Văn Định. Privacy and Terms carry an effective date of 2026-12-23.
- Mobile header: brand, search icon, theme button, language button and menu trigger; primary page links, Donate and full search live in the mobile sheet and search dialog. At the narrowest widths the wordmark hides as before so controls still fit.
- Existing theme storage contract (`epixtools-theme`, values `light`, `dark`, `system`, fallback to system, safe when storage throws) remains unchanged.
- Existing tool behavior and QR/YouTube privacy/rights constraints remain unchanged.

## Experience

### Header

Desktop at >=1120px: brand; primary nav Home / Tools / About; search pill with magnifier and keyboard hint; Donate pill; single appearance button; language menu. Theme button opens a solid popover with Light / System / Dark buttons and current selection shown. Language panel uses solid elevated menu tokens with strong contrast in both themes. Mobile replaces desktop nav with a sheet containing primary links, Donate and contact/legal links.

`Ctrl+K` / `⌘K` opens quick search from anywhere. The dialog focuses the search field, loads the localized static index lazily on first open, filters while typing, supports Up/Down/Enter/Escape, announces result counts, shows a no-results state, and links to the full directory carrying the query. Focus returns to the trigger on close.

### Tools directory (`/tools/`, localized under `/<locale>/tools/`)

A search-first page with a large search input, wrapping category chips and tag chips, result count, clear-filters control, and a responsive grid of tool cards. Search state mirrors `?q=` and `?category=` in the URL so `/tools/?q=crop` opens with the query applied. Unknown query values are ignored safely. The server-rendered React output includes every tool card for no-JS/SEO.

Search runs against a localized index entry: title, description, localized category label, localized tag labels. Latin combining diacritics are folded; `đ` maps to `d`; other scripts retain their marks. Ranking uses field weights title > tags > category > description, token AND semantics, exact/prefix/substring matches and bounded Damerau–Levenshtein typo tolerance. Empty query returns registry order. Category filter is single-select; selected tags are AND-combined.

### Registry and index

`src/lib/tools/registry.ts` is the single source for tool IDs, slugs, paths, category, tag IDs, icon key, featured/new flags and rendering tier. `src/lib/routes.ts` derives tool routes from it and adds static page routes. `src/lib/search/` contains pure normalization, scoring, filtering, a server-side index builder, and a small browser fetch cache. A static JSON file is emitted for each locale at `/tool-index/<locale>.json`; it is excluded from the sitemap. Header receives only the shell-message subset, not the entire catalog. Quick search fetches the index on demand; the directory receives its locale index as a prop.

Categories: Generators (QR), Images (compress, crop, resize), Media (YouTube), Developer (MD5), Display (screen density). Tags are localized labels linked from registry tag IDs.

### New tools

- **MD5 Hash Generator (`/tools/md5-hash/`).** Text/UTF-8 or any local file. Incremental pure-TypeScript MD5 reads files in chunks, reports progress and never freezes permanently; copy button with feedback. Explicit notice that MD5 is a checksum, not encryption, and unsuitable for passwords or sensitive protection. Unit vectors and Node `crypto` cross-checks.
- **Crop Image (`/tools/crop-image/`).** JPG/PNG/WebP up to 25 MiB. Drag the crop frame, resize with corner handles, edit left/top/width/height numerically, choose Free/Original/1:1/4:3/3:2/16:9. Output PNG/JPEG/WebP with lossy quality control; JPEG fills transparency white. Result preview, dimensions, actual bytes and real download. Invalid files show specific errors without losing the current image.
- **Resize Image (`/tools/resize-image/`).** JPG/PNG/WebP up to 25 MiB. Width/height inputs, aspect-ratio lock (on by default, linked rounding), percentage presets 25/50/75/100, lossy quality, PNG/JPEG/WebP output, warning for enlargement, safe dimension limits, result preview and actual download. Locks 1–16384 px per side and at most 64 megapixels of output.
- **Screen DPI Check (`/tools/screen-dpi/`).** Reports browser-accessible values: CSS screen resolution, viewport, device pixel ratio, estimated device pixels and color depth. Clearly states physical DPI is not exposed by browsers. Estimates physical PPI and dot pitch by (a) matching an on-screen ISO ID-1 bank card (85.60 × 53.98 mm) with a slider and (b) entering screen diagonal inches. Explains DPI vs PPI, browser zoom caveat, and includes copy-summary. No upload or network.

### Home

Hero copy covers the wider toolbox. Existing three featured bento cards remain. A "new tools" compact grid is generated from the registry for MD5, crop, resize and screen density, plus a Browse all tools action. Free/open-source section drops GitHub references and links to About. Steps, FAQs, closing actions and metadata describe the wider toolbox. All 30 language links remain.

### Info and legal pages

- `/about/`: what EpixTools is, who builds it, local-first principles, optional Donate and Contact actions.
- `/privacy/`: local processing, the single `epixtools-theme` localStorage key, network requests, YouTube direct requests, external donation services, no accounts/analytics/selling, children's privacy, changes, privacy contact.
- `/terms/`: service description, acceptable use, ownership, third-party services, no warranty, liability limitation, voluntary donations, changes, Vietnam governing law, contact.
- `/contact/`: email-first contact guidance, placeholder email shown as a mailto link, what to include, privacy note (no sensitive files/passwords).

All pages are localized for all 30 locales, use the shared header/footer, have canonical/hreflang/OG metadata, and have page-specific title/description.

## Architecture and files

```text
src/config/site.ts                    contact email, Donate URL, owner constants
src/lib/tools/registry.ts             tool IDs, slugs, categories, tags, metadata flags
src/lib/tools/catalog.ts              translation-key helpers for tool metadata
src/lib/routes.ts                     derived route paths, localized links, alternates
src/lib/search/                        normalize, fuzzy score, filter, index types
src/lib/search/build.ts               localized index builder (server/build side)
src/lib/search/client.ts              cached index fetch for islands
src/lib/image/io.ts                   shared raster validate/decode/encode for crop + resize
src/lib/md5/                          incremental MD5, chunked file hashing, filenames
src/lib/crop/                         crop rect math, canvas crop, naming
src/lib/resize/                       dimension math, canvas resize, naming
src/lib/dpi/                          screen/PPI/calibration math
src/components/react/
  SiteHeader.tsx, SearchDialog.tsx, ThemeControls.tsx, LanguageMenu.tsx
  ToolDirectory.tsx
  Md5Studio.tsx, CropStudio.tsx, ResizeStudio.tsx, ScreenDpiStudio.tsx
src/components/pages/
  HomePage.astro, ToolPage.astro, ToolsPage.astro, InfoPage.astro
src/components/astro/SiteFooter.astro
src/pages/tool-index/[locale].json.ts  static localized search indexes
src/pages/[page].astro                  English info pages
src/pages/[locale]/[page].astro         localized info pages
src/pages/tools/index.astro             English tools directory
src/pages/[locale]/tools/index.astro    localized tools directory
src/styles/                             global.css + per-tool imported css files
tests/unit/                             registry, search, md5, crop, resize, dpi, i18n/routes updates
tests/e2e/                              updated site/home/responsive/a11y + discovery, new tools, info pages
```

## Testing and verification

- Unit: registry uniqueness/completeness, localized index and fuzzy search ranking/typo/diacritics/CJK/filter semantics, MD5 RFC vectors and random cross-check, crop clamping/aspect/filenames, resize ratio/rounding/limits, DPI formulas, 30-locale key/placeholder parity.
- Browser: all localized routes return correct language/metadata/alternates; sitemap excludes static index; quick search keyboard flow; directory typo/diacritic/tag/category/localized search and URL prefill; MD5 text/file/copy; crop real download dimensions; resize real download dimensions/aspect/JPEG white; DPI detected values/calibration/diagonal; legal pages + Donate config; no GitHub/repo references in rendered UI; theme popover and solid language menu; no horizontal overflow at 1440/1024/768/390/360/320 including RTL; axe on representative pages.
- Quality gate: `pnpm lint`, `pnpm typecheck`, `pnpm test`, `node scripts/validate-locales.mjs`, `pnpm build`, `pnpm test:e2e`.
- Visual inspection desktop/mobile light/dark and RTL. No push.

## Review focus

- Search with accents removed, misspellings and non-space scripts must not throw or return misleading matches; empty query preserves clear ordering.
- Very large or corrupt image/hash inputs must produce specific errors or bounded limits instead of hanging the tab or generating false success.
- Crop arithmetic at image edges must never produce zero/negative sizes or out-of-bounds canvas draws.
- Header controls must fit at 320 px and in RTL/long translations; menus must stay readable over dark/bright backdrops.
- Legal/contact/donate links must never point to GitHub; placeholders must be centralized and valid external links must use safe rel attributes.

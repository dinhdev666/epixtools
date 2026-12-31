# EpixTools — Agent Guide

EpixTools is a static multilingual tools site built with Astro 7, React 19, Tailwind CSS 4, and TypeScript 6. Every tool runs in the browser. Read the relevant dated spec under `docs/superpowers/specs/` before changing behaviour; current architecture is described below and in `README.md`.

## Commands

| Command | Purpose |
| --- | --- |
| `pnpm dev` | Local dev server |
| `pnpm build` | Static production build into `dist/` |
| `pnpm preview` | Serve `dist/` |
| `pnpm lint` | ESLint flat config |
| `pnpm typecheck` | `astro check` + strict TypeScript |
| `pnpm test` | Vitest unit tests |
| `pnpm test:e2e` | Playwright browser tests against the preview server |
| `pnpm check:commits` | Validate the latest commit message (or pass `--from`/`--to` for a range) |
| `node scripts/validate-locales.mjs` | Check every locale catalog |

## Map

```text
src/
  components/
    astro/     shared static components (Breadcrumbs, SiteFooter)
    pages/     HomePage, ToolPage, ToolsPage and InfoPage compositions
    react/     hydrated islands: SiteHeader (with SearchDialog, LanguageMenu, ThemeControls), AnalyticsNotice, ToolDirectory and the fifty-three tool studios
    tools/     ToolInfo shared sections and the toolIcons map
    ui/        Brand mark, ThumbnailArt, portal PickerModal, ColorPicker, DateTimePicker and SelectControl
  config/      site constants and resolved build-time analytics settings
  i18n/        locale config, en source catalog, 29 translated catalogs, translator and shell-message helpers
  layouts/     BaseLayout (metadata, theme boot, ambient ground, fonts)
  lib/         engines and helpers
    analytics/ config, notice acknowledgement storage, GTM URL sanitization and browser loader
    age/       strict calendar dates, UTC ordinals, age/date differences and clamped shifting
    base64/    UTF-8/byte conversion, validation and safe filenames
    case/      Unicode-aware eight-style text case conversion
    color/     opaque HEX/RGB/HSL parsing, conversion and CSS formatting
    compress/  validation, format helpers, names, resize, zip and canvas pipeline
    convert/   raster format conversion, quality clamping and safe output names
    contrast/  WCAG relative luminance, ratios, AA/AAA grades and accessible color suggestions
    counter/   grapheme/word/sentence/line statistics and reading time
    crop/      crop rectangle math, canvas crop and filenames
    csv/       RFC 4180 CSV parsing/serialization and CSV/JSON conversion bounds
    dpi/       screen/PPI/calibration math
    exif/      bounded JPEG/TIFF EXIF and GPS reader plus local metadata-stripping pipeline
    diff/      bounded LCS line/word text diff, merged display operations and plain-text reports
    favicon/   square draw geometry, ICO builder, canvas rendering and ZIP
    gradient/  CSS gradient validation, stop helpers, presets and CSS generation
    image/     shared raster validation, decoding, drawing and encoding
    json/      strict bounded JSON scanner and lexeme-preserving formatter/minifier
    jwt/       Base64URL JWT header/payload decoding, optional local HMAC verification, numeric time claims
    md5/       incremental MD5 and chunked file hashing
    palette/   deterministic median-cut palette extraction and RGBA sampling
    password/  Web Crypto rejection sampling, password/passphrase generation and entropy estimates
    rotate/    rotation/flip geometry, filenames and canvas re-encoding
    sha/       Web Crypto SHA-1/256/384/512 text and 25 MiB file hashing with digest comparison
    timestamp/ decimal Unix parsing, Intl date formatting and pure calendar/wall-clock helpers
    unit/      exact conversion factors for seven categories and temperature formulas
    url/       percent encoding/decoding with length and malformed-escape errors
    uuid/      Web Crypto UUID v4/v7 generation, bulk lists and timestamp decoding
    qr/        payload, colors/contrast, SVG renderer and canvas PNG export
    pdf/       bounded local PDF merge/extract/reorder/delete/rotate toolkit
    markdown/  sanitized GFM rendering with blocked remote images and DOMPurify hook
    timezone/  IANA zone validation, DST-aware conversion and meeting overlap planner
    qrscan/    payload/Wi-Fi parsing, geometry, jsQR image/frame decoding and camera helpers
    resize/    dimension math, canvas resize and filenames
    search/    normalization, scoring, filters, index builder and browser fetch cache
    tools/     tool registry, related-tool scoring and translation-key helpers
    youtube/   link parser, thumbnail URLs, probe thresholds and direct CDN fetch
    routes.ts, theme.ts, toolContent.ts, download.ts, clipboard.ts
  pages/       root routes, [locale] routes and static tool-index JSON
  styles/      Tailwind entry, tokens, glass utilities, analytics/discovery, pickers.css, per-tool and RTL rules
```

## Rules

- **TypeScript strict.** No `any`. Prefer `satisfies` for literal catalogs.
- **Pure logic first.** Engines live in `src/lib/<tool>/` and are covered by Vitest. Test changes there before touching UI.
- **Islands only where needed.** The header (with quick search, language and theme controls), the always-on analytics notice, the Tools directory, and the active tool studio are React islands; remaining page content is static Astro.
- **Thirty locales stay in sync.** Every file in `src/i18n/locales/*.ts` mirrors the key order and placeholders of `src/i18n/en.ts`. Protected tokens such as brand names must stay unchanged. Run the locale validator before committing.
- **Theme.** The stored mode in `epixtools-theme` accepts `light`, `dark`, or `system`; anything else falls back to system. An inline head script resolves and applies the mode before paint, and `<html data-theme>` always reflects resolved `light` or `dark`. Private-mode storage failures must not break toggling.
- **RTL.** `dir` flips for `ar`, `ar-EG`, `ur`, `pnb`, and `fa`. Use logical properties (`margin-inline`, `inset-inline`, `text-align: start`). Keep script-aware font stacks.
- **No native picker UI.** Do not use `<input type="color|date|time|datetime-local|month|week">`, `showPicker()`, or native `<select>` popups in tools. Use `ColorPicker`, `DateTimePicker`, `SelectControl`, segmented controls, or another site-styled accessible component under `src/components/ui/`. File inputs stay hidden behind styled dropzones.
- **No backend.** No backend or runtime API routes; `src/pages/tool-index/[locale].json.ts` only emits static build-time JSON search indexes. No server islands, uploads, ads, or accounts. Never add a dependency that ships user data to a server for processing. The only third-party runtime script allowed is Google Tag Manager, used for the always-on Google Analytics integration described below. No session replay, error beacons, advertising pixels, or other trackers.
- **Always-on analytics with privacy guards.** Production builds resolve analytics in `src/config/analytics.ts` from the default container `GTM-NH2ZN8H6` defined in `src/lib/analytics/config.ts`; development stays off by default and `PUBLIC_ANALYTICS_ENABLED=false` is the build-time off switch. `AnalyticsNotice` loads the official GTM container on mount regardless of storage or acknowledgement. Its single **Agree** button only hides the informational notice and stores `localStorage['epixtools-analytics-notice'] === 'acknowledged'`; there is no decline, revoke, or footer settings control, and the retired `epixtools-analytics-consent` key is ignored and cleared. Only `src/lib/analytics/browser.ts` injects the official loader. Failed loads or failed URL sanitization must clean any script and pending `dataLayer` marker. Never put tool inputs, files, hashes, or free-text directory searches into analytics events or URLs seen by GA. `src/lib/search/handoff.ts` captures and removes `q` into module memory before hydration, the hero form passes its term through history state instead of a GET request, `ToolDirectory` keeps free-text searches in memory, `stripSearchTermFromUrl` rechecks the address in the loader, and `<meta name="referrer" content="no-referrer">` blocks `document.referrer` leaks: keep these guards when changing search or analytics. A shared `?q=` URL may still appear in the static host's initial request log before the browser scrubs it.
- **Analytics copy stays truthful.** The notice, home privacy point, Privacy Policy, and Terms all describe always-on Google Analytics with no opt-out control. When changing providers, cookies, data categories, or defaults, update English, all 29 translated catalogs, and the docs together. GA4 measurement IDs and triggers belong in the GTM admin UI, not this repository.
- **YouTube scope.** Only public thumbnail images from `i.ytimg.com`. Never add video or audio extraction. The rights notice stays visible near thumbnail results; do not add a sitewide YouTube disclaimer to the footer or home FAQ.
- **Downloads must be real.** Every download comes from real locally computed output (QR, image, favicon, Base64, PDF, Markdown, MD5 and text exports) or, for thumbnails, the public CDN image fetched as a blob. Never claim success without producing bytes.
- **PDF, Markdown and timezone tools stay local.** PDF actions run through `pdf-lib` in browser memory, refuse encrypted PDFs, and keep file/page caps. Markdown escapes raw HTML, allows only safe links, renders remote images inert by default and passes browser preview through DOMPurify; downloads are real local Blobs. Timezone math uses built-in `Intl` only, states DST gaps/folds, and never calls a timezone API.
- **Push only when asked.** Work stays local until the owner requests a push. `main` is protected: changes land through a pull request with green CI checks; never force-push or bypass the ruleset.

## Commit messages

[Conventional Commits](https://www.conventionalcommits.org/) are enforced by Commitlint. Allowed types: `feat`, `fix`, `docs`, `style`, `refactor`, `perf`, `test`, `build`, `ci`, `chore`, `revert`. Header ≤ 100 characters, subject starts lowercase, no trailing full stop, subject ≥ 4 characters. See [commitlint.config.cjs](commitlint.config.cjs) and [CONTRIBUTING.md](CONTRIBUTING.md).

Validate locally:

```sh
echo "feat: add a tool" | pnpm exec commitlint
pnpm check:commits
```

## Adding a tool

1. Add pure logic under `src/lib/<tool>/` with Vitest tests in `tests/unit/<tool>.test.ts`.
2. Register the tool in `src/lib/tools/registry.ts` (`TOOL_IDS`, `TOOL_SLUGS`, tags/icons/categories and the `TOOLS` entry). Add its icon to `src/components/tools/toolIcons.ts` and its three step icons to `src/components/tools/ToolInfo.astro`. Routes, search index, Home and the Tools directory derive from the registry; the generic `[slug]` pages need no edits.
3. Add metadata and tool-specific copy keys to `src/i18n/en.ts` (including how-to, tips, FAQ and privacy notes), update `TOOL_FAQ_COUNTS`/`TOOL_TIP_COUNTS` in `src/lib/toolContent.ts`, then mirror every key and placeholder in all 29 locale files and update their tests/counts.
4. Add the React island under `src/components/react/<Tool>Studio.tsx` with scoped CSS, labels, live status regions and localized strings. Import it in `src/components/pages/ToolPage.astro` and add its route conditional there.
5. Update `README.md`, `TOOLS.md`, `docs/PRIVACY.md`, `docs/SECURITY.md` and shared count/accessibility/responsive expectations. Keep `public/site.webmanifest` shortcuts curated (4–6 entries), not one per tool.
6. Add Playwright coverage under `tests/e2e/` and run the full quality gate.

## Adding a locale

1. Add the code to `LOCALE_CODES` and the definition to `LOCALES` in `src/i18n/config.ts` (`code`, `nativeName`, `englishName`, `dir`, `ogLocale`).
2. Add `src/i18n/locales/<code>.ts` mirroring `en.ts` key order and placeholders.
3. Add the catalog import and `catalogs` map entry in `src/i18n/index.ts`; route helpers and the language menu read the locale config automatically. Add the code to `EXPECTED_LOCALES` in `tests/unit/i18n.test.ts`.
4. Validate with `node scripts/validate-locales.mjs <code>` and `pnpm test`.

## Design tokens

Tokens live in `src/styles/global.css` under `:root` (light) and `[data-theme='dark']` (dark). Palette: warm optical glass — sage and porcelain grounds, deep pine ink, apricot/vermilion accent, frosted glass surfaces with `backdrop-filter: blur(...)`. Motion is restrained and removed or shortened under `prefers-reduced-motion: reduce`. Keep focus visible.

## Testing

- **Unit (Vitest):** pure logic in `src/lib/`, no DOM.
- **E2E (Playwright):** production preview at `http://127.0.0.1:4321`, real downloads and decode checks, mocked CDN flows for deterministic YouTube tests, RTL and theme checks. The config seeds the acknowledged notice for existing suites; `analytics.spec.ts` uses fresh storage and a mocked `googletagmanager.com` response to verify automatic loading, notice acknowledgement and privacy guards without contacting Google.
- **Before claiming done:** run `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`, `pnpm test:e2e`, and the locale validator. Record actual results.

## Security notes

- All tools are client-side. No server endpoints or uploads. The only third-party runtime script is the always-on GTM loader; see the analytics rule above.
- QR payloads are encoded locally into the matrix; the renderer validates colors and rejects unsafe SVG inputs. Logos must be PNG/JPEG/WebP data URLs up to 2 MiB (2,097,152 bytes); error correction is forced to H when a logo is present.
- QR scanning validates JPG/PNG/WebP inputs up to 25 MiB, paints transparent pixels white and decodes locally with `jsqr`. Only parsed `http:`/`https:` URLs get a link action; other schemes stay inert text. Camera access starts only on explicit click, and tracks stop on match, stop, reset, source switch or unmount.
- Favicon generation decodes JPG/PNG/WebP inputs up to 25 MiB through the shared image pipeline, builds real local PNG/ICO/ZIP blobs, and accepts `contain` (transparent padding) or `cover` (center crop).
- Base64 conversion stays local with strict alphabet/padding checks, a 25 MiB file cap, fatal UTF-8 validation for text decoding and sanitized download filenames.
- Image conversion and EXIF cleanup reuse the 25 MiB raster pipeline; EXIF/TIFF offsets and counts are bounds-checked, GPS stays inert text, and clean copies exist only as real locally re-encoded canvas Blobs.
- Password generation requires Web Crypto `crypto.getRandomValues` with rejection sampling, never falls back to `Math.random`, and keeps secrets in memory only. JSON formatting/minification preserves numeric and string lexemes via token reprinting rather than a lossy `JSON.parse` round-trip, and pretty output aborts beyond 4,000,000 characters.
- Contrast checks validate whole-number opaque sRGB colors; UUIDs require Web Crypto; timestamps accept only bounded decimal Date values; SHA-1 is weak and legacy-only alongside SHA-256/384/512 using Web Crypto `subtle.digest` on text/files capped at 25 MiB; JWT HMAC verification uses `subtle.verify` with an in-memory secret and rejects `none`/algorithm mismatch; text diff is capped at 200,000 characters and 2,000 tokens per side.
- Custom pickers are local React portals with focus traps, focus return, Escape/backdrop close, body scroll lock, keyboard/pointer updates and no third-party widget scripts. Keep them free of native color/date/time/select popups.
- Image decoding uses `createImageBitmap` with an `<img>` fallback; output names strip control characters and path separators, and duplicate names are deduplicated before zipping.
- Thumbnail input goes through a host allowlist and an 11-character ID check before any URL is built. Downloads only touch `i.ytimg.com`.
- Analytics container IDs are normalized and validated as `GTM-[A-Z0-9]{4,20}` before URL construction. GTM loads automatically in enabled builds; the notice acknowledgement only hides the notice and never controls loading. `PUBLIC_ANALYTICS_ENABLED=false` is the build-time off switch. GTM publish access is powerful third-party code execution: protect the Google account, review container changes, and never add tags that read tool inputs.
- Report security issues privately to the repository owner; see [docs/SECURITY.md](docs/SECURITY.md).

## Deploy

GitHub Actions handles pull-request and `main` CI plus Pages deployment. `main` is protected and requires a pull request; open one from a feature branch, wait for commit/locale/lint/typecheck/unit/build/E2E checks to pass, then merge. The custom domain is `epixtools.com`, set in `public/CNAME`. Never commit secrets. See [README.md](README.md).

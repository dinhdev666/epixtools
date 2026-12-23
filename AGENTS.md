# EpixTools — Agent Guide

EpixTools is a static multilingual tools site built with Astro 7, React 19, Tailwind CSS 4, and TypeScript 6. Every tool runs in the browser. Read the design spec before changing behaviour.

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
| `pnpm check:commits` | Validate the latest commit message |
| `node scripts/validate-locales.mjs` | Check every locale catalog |

## Map

```text
src/
  components/
    astro/     static wrappers (SiteFooter)
    pages/     HomePage and ToolPage compositions
    react/     hydrated islands: SiteHeader, LanguageMenu, ThemeControls, AnalyticsConsent, QrStudio, ImageCompressor, ThumbnailStudio
    tools/     ToolInfo shared sections
    ui/        Brand mark, ThumbnailArt
  i18n/        config, en source catalog, 29 locale catalogs, translator
  layouts/     BaseLayout (metadata, theme boot, ambient ground, fonts)
  config/      site constants, build-time analytics settings
  lib/         pure logic
    analytics/ config, consent storage, GTM URL/cookie helpers and browser loader
    qr/        payload, colors/contrast, SVG renderer, canvas PNG export
    compress/  validation, format helpers, names, resize, zip, canvas pipeline
    youtube/   link parser, thumbnail URLs, probe thresholds, proxy fetch
    routes.ts, theme.ts, toolContent.ts, download.ts
  pages/       root routes and [locale] routes
  styles/      Tailwind entry, tokens, glass utilities, responsive and RTL rules
```

## Rules

- **TypeScript strict.** No `any`. Prefer `satisfies` for literal catalogs.
- **Pure logic first.** Engines live in `src/lib/<tool>/` and are covered by Vitest. Test changes there before touching UI.
- **Islands only where needed.** Header, language menu, theme controls, the optional analytics consent control, and the active studio are React islands; the rest is static Astro.
- **Thirty locales stay in sync.** Every file in `src/i18n/locales/*.ts` mirrors the key order and placeholders of `src/i18n/en.ts`. Protected tokens such as brand names must stay unchanged. Run the locale validator before committing.
- **Theme.** `data-theme="light|dark|system"` on `<html>`. An inline head script applies the stored value before paint. Storage key: `epixtools-theme`; only `light`, `dark`, or `system` are accepted, anything else falls back to system. Private-mode storage failures must not break toggling.
- **RTL.** `dir` flips for `ar`, `ar-EG`, `ur`, `pnb`, and `fa`. Use logical properties (`margin-inline`, `inset-inline`, `text-align: start`). Keep script-aware font stacks.
- **No backend.** No API routes, server islands, uploads, ads, or accounts. Never add a dependency that ships user data to a server for processing. The only third-party runtime script allowed is optional Google Tag Manager, used for Google Analytics behind the explicit consent gate described below. No session replay, error beacons, advertising pixels, or other trackers.
- **Consent before analytics.** Production builds enable container `GTM-NH2ZN8H6` from `src/config/analytics.ts`; development stays off by default. `AnalyticsConsent` must not request Google until `localStorage['epixtools-analytics-consent']` is exactly `granted`. Missing, malformed, or unreadable storage means off; an explicit grant while storage throws is memory-only for that page view. Only `src/lib/analytics/browser.ts` injects or revokes the official loader. Failed loads or failed URL sanitization must clean any script and pending `dataLayer` marker, surface the error status, and allow Retry or withdrawal. Other tabs and bfcache restores must reconcile with stored consent and stop a stale grant. Keep the footer `Privacy settings` control and its tests intact. Never put tool inputs, files, hashes, or free-text directory searches into analytics events or URLs seen by GA. `stripSearchTermFromUrl`, the directory's consent-aware URL sync, and `BaseLayout`'s `<meta name="referrer" content="no-referrer">` jointly prevent current-URL and `page_referrer` leaks: keep all three when changing search or analytics.
- **Analytics copy stays truthful.** The banner, home privacy point, Privacy Policy, and Terms all describe optional consent-gated analytics. When changing providers, cookies, data categories, or defaults, update English, all 29 translated catalogs, and the docs together. GA4 measurement IDs and triggers belong in the GTM admin UI, not this repository.
- **YouTube scope.** Only public thumbnail images from `i.ytimg.com`. Never add video or audio extraction. Rights notice stays visible near results and in the footer.
- **Downloads must be real.** QR PNG/SVG and compressed images come from local computation; thumbnail downloads fetch the public CDN image as a blob.
- **No push.** Work stays local until the owner pushes.

## Commit messages

[Conventional Commits](https://www.conventionalcommits.org/) are enforced by Commitlint. Allowed types: `feat`, `fix`, `docs`, `style`, `refactor`, `perf`, `test`, `build`, `ci`, `chore`, `revert`. Header ≤ 100 characters, subject starts lowercase, no trailing full stop, subject ≥ 4 characters. See [commitlint.config.cjs](commitlint.config.cjs) and [CONTRIBUTING.md](CONTRIBUTING.md).

Validate locally:

```sh
echo "feat: add a tool" | pnpm exec commitlint
pnpm check:commits
```

## Adding a tool

1. Add pure logic under `src/lib/<tool>/` with Vitest tests in `tests/unit/<tool>.test.ts`.
2. Add the React island under `src/components/react/<Tool>Studio.tsx`, with labels, live status regions, and localized strings.
3. Add route metadata and copy keys to `src/i18n/en.ts`, then mirror every key and placeholder in all 29 locale files.
4. Add the route slug to `src/lib/routes.ts` and `src/lib/toolContent.ts`, the page wrapper under `src/components/pages/`, and static paths under `src/pages/` and `src/pages/[locale]/`.
5. Add how-to, tips, FAQ, privacy, and related-tool copy if the shared sections need tool-specific entries.
6. Add Playwright coverage under `tests/e2e/` and run the full quality gate.

## Adding a locale

1. Add the locale definition to `src/i18n/config.ts` (code, native name, English name, direction, OG locale, search aliases).
2. Add `src/i18n/locales/<code>.ts` mirroring `en.ts`.
3. Ensure route helpers in `src/lib/routes.ts` and `src/i18n/index.ts` include the catalog automatically; add the code to the locale list used by tests.
4. Validate with `node scripts/validate-locales.mjs <code>` and `pnpm test`.

## Design tokens

Tokens live in `src/styles/global.css` under `:root` (light) and `[data-theme='dark']` (dark). Palette: warm optical glass — sage and porcelain grounds, deep pine ink, apricot/vermilion accent, frosted glass surfaces with `backdrop-filter: blur(...)`. Motion is restrained and removed or shortened under `prefers-reduced-motion: reduce`. Keep focus visible.

## Testing

- **Unit (Vitest):** pure logic in `src/lib/`, no DOM.
- **E2E (Playwright):** production preview at `http://127.0.0.1:4321`, real downloads and decode checks, mocked CDN flows for deterministic YouTube tests, RTL and theme checks. The config seeds `denied` consent for existing suites; `analytics.spec.ts` uses fresh storage and a mocked `googletagmanager.com` response to verify every consent transition without contacting Google.
- **Before claiming done:** run `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`, `pnpm test:e2e`, and the locale validator. Record actual results.

## Security notes

- All tools are client-side. No server endpoints or uploads. The only third-party runtime script is the consent-gated GTM loader; see the analytics rule above.
- QR payloads are encoded locally into the matrix; the renderer validates colors and rejects unsafe SVG inputs. Logos must be PNG/JPEG/WebP data URLs under 2 MB; error correction is forced to H when a logo is present.
- Image decoding uses `createImageBitmap` with an `<img>` fallback; output names strip control characters and path separators, and duplicate names are deduplicated before zipping.
- Thumbnail input goes through a host allowlist and an 11-character ID check before any URL is built. Downloads only touch `i.ytimg.com`.
- Analytics container IDs are normalized and validated as `GTM-[A-Z0-9]{4,20}` before URL construction. GTM runs only after explicit opt-in; turning analytics off persists `denied`, removes the loader, clears readable first-party Google Analytics cookies, and reloads. GTM publish access is powerful third-party code execution: protect the Google account, review container changes, and never add tags that read tool inputs.
- Report security issues privately to the repository owner; see [docs/SECURITY.md](docs/SECURITY.md).

## Deploy

GitHub Actions handles CI and Pages deployment. The custom domain is `epixtools.com`, set in `public/CNAME`. Never commit secrets. See [README.md](README.md).

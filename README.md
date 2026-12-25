# EpixTools

Small tools. Zero uploads. Free online utilities that run entirely in your browser.

Live site: [epixtools.com](https://epixtools.com)

## Tools

| Tool | What it does |
| --- | --- |
| **QR Code Generator** | Text/URL and Wi-Fi payloads, four palettes plus custom colors, square/rounded/dots modules, error-correction levels, optional centered logo, 512/1024/2048 px PNG and standalone SVG export. |
| **QR Code Scanner** | Decodes QR codes from JPG/PNG/WebP images or an explicit camera session, locally with `jsqr`. Shows links, text, email, phone, SMS and Wi-Fi details; only http/https links become clickable. |
| **Image Compressor** | Batch JPG/PNG/WebP compression. Quality 40–95, max width presets, WebP/JPEG/PNG output, before/after sizes, ZIP download. Up to 20 files, 25 MiB each. |
| **Image Cropper** | Free and fixed aspect-ratio cropping with drag handles or exact pixel fields; PNG/JPEG/WebP output up to 25 MiB input. |
| **Image Resizer** | Width/height resizing with ratio lock, percentage presets, quality controls and safe output limits. |
| **Favicon Generator** | Turns a JPG/PNG/WebP image into six PNG sizes (16–512 px), a multi-size `favicon.ico`, an HTML snippet, and a ZIP pack. Supports transparent fit or center-crop fill. |
| **Base64 Encoder & Decoder** | UTF-8 text and local file encoding/decoding, standard and URL-safe Base64 input, copy fallback, and real text/binary downloads up to 25 MiB. |
| **MD5 Hash Generator** | Text and local-file MD5 checksums with incremental file reading and copy feedback. |
| **Screen DPI Checker** | Browser-reported pixel ratio/resolution plus optional bank-card or diagonal PPI estimation. |
| **YouTube Thumbnail Downloader** | Extracts a video ID from most public YouTube URL forms, probes public `i.ytimg.com` thumbnails, and downloads the best available size as JPG. No video or audio download. |

## Highlights

- **Private by design.** Files and text never leave the device. There is no backend or runtime API; search indexes are emitted as static JSON at build time. No accounts or ads. The optional Google Analytics feature is enabled in production builds, but no Google request is made until explicit consent, and analytics can be switched off from the footer.
- **Thirty languages.** English, 简体中文, हिन्दी, Español, العربية, Français, বাংলা, Português, Bahasa Indonesia, اردو, Русский, Deutsch, 日本語, Naijá, العربية المصرية, मराठी, తెలుగు, Kiswahili, Türkçe, Hausa, پنجابی, Tagalog, தமிழ், Tiếng Việt, 粵語, 吴语, 한국어, فارسی, Italiano, Basa Jawa. Arabic, Urdu, Western Punjabi, and Persian render right-to-left.
- **Appearance.** Light, dark, and system modes with a pre-paint theme bootstrap, persisted locally.
- **Static and fast.** Astro pre-renders every locale and route. React hydrates the header (including quick search, theme and language controls), the optional analytics consent control, the Tools directory on `/tools/`, and the active tool studio.

## Tech stack

- Astro 7 + React 19 islands
- Tailwind CSS 4 with custom design tokens
- TypeScript 6 strict mode
- `qrcode`, `jsqr`, `fflate`, Lucide icons, Fontsource Inter Variable
- Vitest, Playwright, ESLint, Commitlint
- pnpm 12, Node `>=22.23.4`

## Getting started

```sh
pnpm install
pnpm dev
```

The dev server prints the local URL. Production output goes to `dist/`:

```sh
pnpm build
pnpm preview
```

## Optional analytics

Production builds enable Google Tag Manager container `GTM-NH2ZN8H6` for Google Analytics, but nothing from Google is requested until a visitor chooses **Allow analytics**; **Essential only**, closing the banner, or ignoring it keeps Google off. The footer **Privacy settings** control reopens the choice. Turning analytics off clears readable first-party Google Analytics cookies and reloads without GTM; open tabs and back-forward-cache restores reconcile with the stored choice. Files, tool inputs, and directory search terms never reach analytics: any free-text `q` search parameter is stripped before GTM loads, later directory searches stay in component memory while analytics is allowed, and every page sends no referrer so a search-bearing URL cannot leak into a later page's analytics. If the GTM script fails to load or the URL cannot be sanitized, the banner reports the failure and offers Retry in place or Turn off; Retry does not reload, while turning analytics off stores `denied` and deliberately reloads without GTM.

The GA4 measurement ID is intentionally not stored here. In Google Tag Manager, add the Google tag for your GA4 property using its real `G-...` ID, choose the triggers you need, and publish the container. Changes to tags, triggers, conversions, and reports happen in GTM without a site deploy. Only visitors who opt in can appear in reports.

To rotate or disable the integration, copy `.env.example` to `.env` and set build-time `PUBLIC_GTM_CONTAINER_ID` and/or `PUBLIC_ANALYTICS_ENABLED` (`true` or `false`). For a permanent change, edit the default in `src/lib/analytics/config.ts`. Invalid IDs disable analytics. Development builds are off unless explicitly enabled. `.env` values are public build inputs, not secrets. With `PUBLIC_ANALYTICS_ENABLED=false`, production pages render no analytics UI and never load GTM.

The integration is implemented in `src/lib/analytics/` and `src/components/react/AnalyticsConsent.tsx`. The design rationale and verification matrix live in [the analytics design](docs/superpowers/specs/2026-12-23-optional-analytics-design.md). See [docs/PRIVACY.md](docs/PRIVACY.md) for the data-flow summary.

## Quality checks

```sh
pnpm lint
pnpm typecheck
pnpm test
pnpm build
pnpm test:e2e
node scripts/validate-locales.mjs
```

Playwright uses local Chrome by default. In CI it uses the bundled Chromium (`pnpm exec playwright install chromium` locally to do the same).

## Project layout

```text
src/
  components/
    astro/      static wrappers (SiteFooter)
    pages/      HomePage, ToolPage, ToolsPage and InfoPage compositions
    react/      hydrated islands: header/search, language/theme controls, analytics consent, tool directory and ten studios
    tools/      shared how-to, tips, FAQ, privacy and related-tools sections, plus the tool icon map
    ui/         brand mark and decorative art
  config/       site constants and resolved build-time analytics settings
  i18n/         locale config, English source catalog, 29 translated catalogs, translator and shell-message helpers
  layouts/      BaseLayout: metadata, canonical, hreflang, theme boot, fonts
  lib/          engines and helpers: analytics/, qr/, qrscan/, compress/, image/, favicon/, base64/, md5/, crop/, resize/, dpi/, youtube/, search/, tools/, routes, theme, toolContent, download
  pages/        English root routes, localized routes and static tool-index JSON
  styles/       Tailwind entry, tokens, glass utilities, analytics/discovery and per-tool CSS
public/         CNAME, favicon and app icons, manifest, robots.txt, OG image
tests/
  unit/         Vitest suites for engines, search, routes and catalogs
  e2e/          Playwright browser suites
  fixtures/     sample images and files
docs/           privacy/security notes and dated historical design specs and plans under superpowers/
scripts/        locale validator, commit-message checker and brand asset generator
```

## Deployment

The site deploys to GitHub Pages with a custom domain.

1. Open a pull request into `main` and merge it after CI passes; `main` is protected from direct pushes.
2. In repository settings, set Pages source to **GitHub Actions**.
3. Set the custom domain to `epixtools.com` and point DNS `A`/`CNAME` records at GitHub Pages.
4. `.github/workflows/deploy.yml` builds with pnpm and publishes `dist/` on every push to `main` (including a merged pull request).

`public/CNAME` and `public/robots.txt` support the custom domain. `@astrojs/sitemap` generates `sitemap-index.xml` and `sitemap-0.xml` into `dist/` during the build.

## Privacy

All ten tools run in the browser. QR content, images, camera frames, text, and files are never sent to EpixTools. The thumbnail tool requests public images directly from YouTube's image CDN. Download thumbnails only when you own them or have permission to use them. EpixTools is not affiliated with YouTube. See [docs/PRIVACY.md](docs/PRIVACY.md).

## Contributing

Read [CONTRIBUTING.md](CONTRIBUTING.md) for conventions and the Conventional Commits rules. AI agents should start with [AGENTS.md](AGENTS.md).

## License

[MIT](LICENSE) © Phạm Văn Định

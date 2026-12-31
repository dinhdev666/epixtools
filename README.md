# EpixTools

Everything you need. Nothing you upload. Free online utilities that run entirely in your browser.

Live site: [epixtools.com](https://epixtools.com)

## Tools

All fifty-three tools are grouped by category in [TOOLS.md](TOOLS.md). The interactive directory is at [epixtools.com/tools](https://epixtools.com/tools/).

## Highlights

- **Private by design.** Files, text, and tool inputs never leave the device. There is no backend or runtime API; search indexes are emitted as static JSON at build time. No accounts or ads. Production builds enable always-on Google Analytics, which never receives tool inputs or free-text directory searches; a notice explains this and offers a single **Agree** acknowledgement.
- **Thirty languages.** English, 简体中文, हिन्दी, Español, العربية, Français, বাংলা, Português, Bahasa Indonesia, اردو, Русский, Deutsch, 日本語, Naijá, العربية المصرية, मराठी, తెలుగు, Kiswahili, Türkçe, Hausa, پنجابی, Tagalog, தமிழ், Tiếng Việt, 粵語, 吴语, 한국어, فارسی, Italiano, Basa Jawa. Arabic, Egyptian Arabic, Urdu, Western Punjabi, and Persian render right-to-left.
- **Appearance.** Light, dark, and system modes with a pre-paint theme bootstrap, persisted locally.
- **Static and fast.** Astro pre-renders every locale and route. React hydrates the header (including quick search, theme and language controls), the always-on analytics notice, the Tools directory on `/tools/`, and the active tool studio.

## Tech stack

- Astro 7 + React 19 islands
- Tailwind CSS 4 with custom design tokens
- TypeScript 6 strict mode
- `qrcode`, `jsqr`, `fflate`, `pdf-lib`, `marked`, `DOMPurify`, Lucide icons, Fontsource Inter Variable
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

## Google Analytics

Production builds enable always-on Google Analytics through Google Tag Manager container `GTM-NH2ZN8H6`. GTM loads automatically on page mount; it does not wait for consent or depend on stored values. A short bottom notice explains that analytics is always on and offers a single **Agree** button. Pressing it only hides the notice and stores `epixtools-analytics-notice=acknowledged`; there is no decline, revoke, or footer **Privacy settings** control. The retired `epixtools-analytics-consent` key is ignored and cleared. The Privacy Policy states that visitors who do not agree should not use the site. This always-on design is not a GDPR-style opt-in or opt-out mechanism; operators are responsible for assessing the legal requirements that apply to their audience.

Files, tool inputs, and free-text directory search terms never reach analytics. An inline module boot script captures a shared `?q=` search term into module memory and removes it from the address before hydration or GTM; the hero search passes its term through session history state instead of a GET `q` request. A shared `?q=` URL still reaches the static host as the initial document request before the browser can scrub it, so static access logs may contain that initial query, but GTM still sees only the cleaned address. The Tools directory restores the captured term into its search field and keeps later free-text queries in component memory only. The loader also rechecks the address before injecting GTM, and every page sends no referrer so a search-bearing URL cannot leak through `document.referrer`. Failed GTM loads remove their script and pending `dataLayer` marker; if the address cannot be sanitized, GTM is not injected.

The GA4 measurement ID is intentionally not stored here. In Google Tag Manager, add the Google tag for your GA4 property using its real `G-...` ID, choose the triggers you need, and publish the container. Changes to tags, triggers, conversions, and reports happen in GTM without a site deploy.

To rotate or disable the integration, copy `.env.example` to `.env` and set build-time `PUBLIC_GTM_CONTAINER_ID` and/or `PUBLIC_ANALYTICS_ENABLED` (`true` or `false`). For a permanent change, edit the default in `src/lib/analytics/config.ts`. Invalid IDs disable analytics. Development builds are off unless explicitly enabled. `.env` values are public build inputs, not secrets. With `PUBLIC_ANALYTICS_ENABLED=false`, production pages render no analytics notice and never load GTM.

The integration is implemented in `src/lib/analytics/` and `src/components/react/AnalyticsNotice.tsx`. See [docs/PRIVACY.md](docs/PRIVACY.md) for the data-flow summary. Historical dated analytics design notes under `docs/superpowers/` describe the earlier opt-in model and are not current behavior.

## Quality checks

```sh
pnpm lint
pnpm typecheck
pnpm test
pnpm build
pnpm test:e2e
node scripts/validate-locales.mjs
pnpm check:budgets
```

Playwright uses local Chrome by default. In CI it uses the bundled Chromium (`pnpm exec playwright install chromium` locally to do the same).

## Project layout

```text
src/
  components/
    astro/      shared static components (Breadcrumbs, SiteFooter)
    pages/      HomePage, ToolPage, ToolsPage and InfoPage compositions
    react/      hydrated islands: header/search, language/theme controls, always-on analytics notice, tool directory and fifty-three studios
    tools/      shared how-to, tips, FAQ, privacy and related-tools sections, plus the tool icon map
    ui/         brand mark, decorative art, custom color/date-time pickers and select control
  config/       site constants and resolved build-time analytics settings
  i18n/         locale config, English source catalog, 29 translated catalogs, translator and shell-message helpers
  layouts/      BaseLayout: metadata, canonical, hreflang, theme boot, fonts
  lib/          engines and helpers: analytics/, qr/, qrscan/, compress/, image/, favicon/, base64/, convert/, password/, json/, exif/, color/, contrast/, uuid/, timestamp/, sha/, diff/, md5/, crop/, resize/, dpi/, youtube/, search/, tools/, pdf/, markdown/, timezone/, age/, case/, csv/, entity/, regex/, scheme/, shadow/, slug/, svgpng/, watermark/, routes, theme, toolContent, download, clipboard
  pages/        English root routes, localized routes and static tool-index JSON
  styles/       Tailwind entry, tokens, glass utilities, analytics/discovery, pickers.css and per-tool CSS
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

All fifty-three tools run in the browser. QR content, images, camera frames, text, URLs, CSV/JSON data, JWT tokens, dates, unit values, generated palettes and gradients, generated passwords, UUIDs, timestamps, SHA hashes, text-diff inputs, JSON, EXIF/GPS fields, colors, and files are never sent to EpixTools. The thumbnail tool requests public images directly from YouTube's image CDN. Its rights notice appears beside the thumbnail results: download only thumbnails you own or have permission to use; EpixTools is not affiliated with YouTube. See [docs/PRIVACY.md](docs/PRIVACY.md).

## Contributing

Read [CONTRIBUTING.md](CONTRIBUTING.md) for conventions and the Conventional Commits rules. AI agents should start with [AGENTS.md](AGENTS.md).

## License

[PolyForm Noncommercial License 1.0.0](LICENSE) © Phạm Văn Định

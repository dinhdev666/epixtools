# EpixTools

Small tools. Zero uploads. Free online utilities that run entirely in your browser.

Live site: [epixtools.com](https://epixtools.com)

## Tools

| Tool | What it does |
| --- | --- |
| **QR Code Generator** | Text/URL and Wi-Fi payloads, four palettes plus custom colors, square/rounded/dots modules, error-correction levels, optional centered logo, 512/1024/2048 px PNG and standalone SVG export. |
| **Image Compressor** | Batch JPG/PNG/WebP compression. Quality 40–95, max width presets, WebP/JPEG/PNG output, before/after sizes, ZIP download. Up to 20 files, 25 MB each. |
| **YouTube Thumbnail Downloader** | Extracts a video ID from most public YouTube URL forms, probes public `i.ytimg.com` thumbnails, and downloads the best available size as JPG. No video or audio download. |

## Highlights

- **Private by design.** Files and text never leave the device. No backend, API routes, accounts, analytics, or ads.
- **Thirty languages.** English, 简体中文, हिन्दी, Español, العربية, Français, বাংলা, Português, Bahasa Indonesia, اردو, Русский, Deutsch, 日本語, Naijá, العربية المصرية, मराठी, తెలుగు, Kiswahili, Türkçe, Hausa, پنجابی, Tagalog, தமிழ், Tiếng Việt, 粵語, 吴语, 한국어, فارسی, Italiano, Basa Jawa. Arabic, Urdu, Western Punjabi, and Persian render right-to-left.
- **Appearance.** Light, dark, and system modes with a pre-paint theme bootstrap, persisted locally.
- **Static and fast.** Astro pre-renders every locale and route. React hydrates only the header and active tool.

## Tech stack

- Astro 7 + React 19 islands
- Tailwind CSS 4 with custom design tokens
- TypeScript 6 strict mode
- `qrcode`, `fflate`, Lucide icons, Fontsource Inter Variable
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

## Quality checks

```sh
pnpm lint
pnpm typecheck
pnpm test
pnpm test:e2e
node scripts/validate-locales.mjs
```

Playwright uses local Chrome by default. In CI it uses the bundled Chromium (`pnpm exec playwright install chromium` locally to do the same).

## Project layout

```text
src/
  components/
    astro/      static wrappers
    pages/      page compositions
    react/      hydrated islands (header, language menu, theme controls, studios)
    tools/      shared how-to, tips, FAQ, privacy, related-tools sections
    ui/         brand mark and decorative art
  i18n/         locale config, English source catalog, 29 translated catalogs
  layouts/      BaseLayout: metadata, canonical, hreflang, theme boot, fonts
  lib/          pure engines: qr/, compress/, youtube/, routes, theme, download
  pages/        English root routes and [locale] routes
  styles/       Tailwind entry, tokens, glass utilities, components
public/         CNAME, favicon, manifest, robots.txt, OG image
tests/
  unit/         Vitest suites for engines, routes, and catalogs
  e2e/          Playwright browser suites
  fixtures/     original test images
docs/           design spec, implementation plan, privacy and security notes
scripts/        locale validator and commit-message checker
```

## Deployment

The site deploys to GitHub Pages with a custom domain.

1. Push `main` to `git@github.com:dinhdev666/epixtools.git`.
2. In repository settings, set Pages source to **GitHub Actions**.
3. Set the custom domain to `epixtools.com` and point DNS `A`/`CNAME` records at GitHub Pages.
4. `.github/workflows/deploy.yml` builds with pnpm and publishes `dist/` on every push to `main`.

`public/CNAME` and `public/robots.txt` support the custom domain. `@astrojs/sitemap` generates `sitemap-index.xml` and `sitemap-0.xml` into `dist/` during the build.

## Privacy

All three tools run in the browser. QR content and images are never sent to EpixTools. The thumbnail tool requests public images directly from YouTube's image CDN. Download thumbnails only when you own them or have permission to use them. EpixTools is not affiliated with YouTube. See [docs/PRIVACY.md](docs/PRIVACY.md).

## Contributing

Read [CONTRIBUTING.md](CONTRIBUTING.md) for conventions and the Conventional Commits rules. AI agents should start with [AGENTS.md](AGENTS.md).

## License

[MIT](LICENSE) © Phạm Văn Định

# EpixTools — Design

**Date:** 2026-12-22  
**Owner:** Phạm Văn Định  
**Status:** Approved for build by the direct build request

> **Historical record (superseded).** This dated spec covers the original three-tool launch.
> It is not the current architecture or product state; see `README.md`, `AGENTS.md`, and the later
> specs under `docs/superpowers/specs/` for the ten-tool site and consent-gated analytics.

## Intent

EpixTools is a free, multilingual utility site at `epixtools.com`, hosted as static files on GitHub Pages. It launches with three everyday tools: a QR code generator, an image compressor, and a YouTube thumbnail downloader. Success means a first-time visitor can understand the offer in three seconds, finish a job on a phone or desktop without an account, and see that the tools respect their data.

## Goals

- Static, zero-server-cost architecture deployable with GitHub Pages and a custom domain.
- Premium glassmorphism interface using blur, translucent layered surfaces, Inter, and Lucide icons.
- Light, dark, and system appearance with no flash of the wrong theme.
- Thirty UI languages, including right-to-left Arabic, Urdu, Western Punjabi, and Persian.
- TypeScript throughout, pnpm only, Tailwind CSS for styling.
- Complete tool flows that run in the browser and produce real downloadable files.
- PolyForm Noncommercial License 1.0.0, contributor guide with Conventional Commits, project agent guide, CI commit validation, and Pages deployment workflow.

## Non-goals (this release)

- User accounts, cloud storage, payments, ads, analytics, or a backend.
- Other tools, browser extensions, native apps, or a user-facing commit dashboard.
- Bypassing YouTube restrictions or downloading videos/audio. Only public thumbnail images at documented `i.ytimg.com` URLs are fetched.
- Offline installation. Pages are static, but no service worker is promised.

## Anti-goals

- Looking like a generic template: purple gradients, floating blobs without purpose, noisy stock illustrations, or rows of indistinguishable feature cards.
- Hiding limits, costs, or network requests. Copy states plainly that YouTube thumbnails come from YouTube's servers and that thumbnails must be used with permission.
- Shipping untranslated fallback text, broken RTL layouts, or dead download buttons.

## Constraints

- Repository: `git@github.com:dinhdev666/epixtools.git`; create the remote locally, do not push.
- Canonical site: `https://epixtools.com`; include `public/CNAME` and base `/`.
- Runtime processing stays client-side. No application API routes or server endpoints.
- Node `>=22.23.4`, pnpm `12.29.0`, TypeScript strict, Astro 7, React 19, Tailwind CSS 4.
- Tool limits: up to 20 input images, 25 MiB each; accepted JPEG, PNG, WebP. Logo uploads up to 2 MiB (PNG, JPEG, WebP).
- Only public thumbnail endpoints are used; no video download/stream extraction.

## Approaches considered

1. **Astro static pages + React islands + Tailwind 4 (chosen).** Each locale and tool is pre-rendered HTML, so search engines and slow phones get real content before hydration. Only the header and active tool ship JavaScript. Locale dictionaries stay on the server for Astro and are passed as serialized props to islands.
2. **Vite + React single-page app.** Fastest scaffold, but every route shares a client bundle, language dictionaries are harder to isolate, and GitHub Pages needs a 404 rewrite fallback. Weaker SEO for a tool discovery site.
3. **Next.js static export.** Strong routing and rendering model, but a much heavier framework for a static utility site, with more deployment and image-pipeline complexity than this brief needs.

The first option is chosen because static generation is the product's cost model made visible: no server, localized SEO pages, and small interactive islands.

## Experience

### Visual direction — "Warm optical glass"

The interface should feel like a calm, sunlit design studio with precision instruments: misty sage and porcelain light, deep pine ink, warm apricot/vermilion accents, frosted glass layers over a softly lit ground. Dark mode becomes a midnight conservatory: nearly black green, restrained jade and amber light pools, luminous warm accent. Glass is functional hierarchy: the header sits on a blurred shelf, workspaces are large instruments, nested controls are quieter inset surfaces. No stock purple. No neon.

Typography is self-hosted Inter Variable for Latin text, with carefully chosen script fallbacks for Arabic, Devanagari, Bengali, Telugu, Tamil, Chinese, and Japanese. Headlines use tight tracking and large scale; body text stays comfortable and plain. RTL switches document direction and uses logical layout properties. Motion is restrained: entry reveals, hover/press feedback, and processing indicators, all removed or shortened under `prefers-reduced-motion`.

### Home

1. **Hero:** "Small tools. Zero uploads." with a short offer paragraph, two actions, trust points, and an "instrument tray" composition containing a real, scannable QR code for `https://epixtools.com`, a compression preview, and a thumbnail preview. Decorative previews are marked as examples.
2. **Toolbox:** bento of the three real tools with individual miniature visuals and direct links.
3. **Privacy:** plain explanation of where files go, including the YouTube exception; a visual "Your file → Your browser → Your download" flow and "0 bytes uploaded to EpixTools servers".
4. **Why free:** static hosting and local processing mean no compute bill to pass on; source-available under the PolyForm Noncommercial License 1.0.0.
5. **How it works:** pick a tool, work in the browser, save the result.
6. **Languages:** the 30 native language names as working links.
7. **FAQ:** factual answers about cost, accounts, uploads, devices, and thumbnail rights.
8. **Closing action:** start with QR code or browse the tools.

### Header and footer

Sticky blurred header with the EpixTools mark, direct tool navigation, a three-way appearance control (light/system/dark), and a searchable language menu. Mobile folds navigation into a frosted sheet while keeping appearance and language reachable. Footer repeats the tool links, project links, author credit, PolyForm Noncommercial License 1.0.0, and YouTube disclaimer.

### Shared tool page

Breadcrumb, tool title and intro, a large glass workspace, then usage steps, practical tips, tool FAQs, a privacy note, and the other two tools. Copy is specific to each tool.

### QR Code Generator

- Modes: Text/URL (default) and Wi-Fi (`WIFI:T:...;S:...;P:...;H:...;;` with proper escaping).
- Live preview generated from a real QR matrix using `qrcode`. Empty content shows a styled placeholder rather than a fake code.
- Style controls: four tested palettes plus native color inputs; module shapes square/rounded/dots; error correction L/M/Q/H; download size 512/1024/2048 px; optional centered logo with 2 MiB limit that forces H correction.
- Preview shows a contrast status. Low contrast warns but does not silently produce a different code.
- Export: real PNG (rasterized on-device) and standalone SVG. Files named `epixtools-qr-code.png` / `.svg`.
- Invalid/oversized payloads show a specific message; buttons never claim success falsely.
- Scannability is protected by a four-module quiet zone, standard finder patterns, and high-contrast defaults. A decode test checks generated output.

### Image Compressor

- One large dropzone (drag/drop, click, keyboard) accepting up to 20 JPG/PNG/WebP files, 25 MiB each. Validation reports skipped files without blocking valid ones.
- Settings: quality 40–95 (default 82), maximum width Original/1920/1280/800/640 (never upscale), output WebP/JPEG/PNG (default WebP). PNG ignores quality and explains that. JPEG fills transparent areas white; WebP preserves alpha.
- On "Compress images": decode with `createImageBitmap`, draw to canvas with high smoothing, encode with `canvas.toBlob`. EXIF orientation is honored where supported. Re-encoded files drop metadata. If same-format/no-resize output is not smaller, return original bytes and label it.
- Results list: thumbnail, filename, original → new size, dimensions, saved pill, per-file status, download button, remove button. Summary shows total saved bytes/percent and processed count. "Download all (.zip)" builds a ZIP locally with `fflate`.
- Memory and UI stay safe: one file at a time, controls locked during processing, object URLs revoked, errors per file.

### YouTube Thumbnail Downloader

- Explicit form accepting `youtube.com/watch?v=`, `youtu.be/`, `/shorts/`, `/live/`, `/embed/`, `/v/`, `m.`, `music.`, `youtube-nocookie.com`, and bare 11-character IDs. Host allowlist; invalid links get guidance.
- Builds public `https://i.ytimg.com/vi/<id>/<file>.jpg` URLs for HD 1280×720, SD 640×480, HQ 480×360, MQ 320×180. Probes each via image load; rejects missing/placeholder results (natural width below threshold). Shows available sizes and explains when HD is unavailable.
- Selecting a quality updates the large preview. Download fetches the image as a blob directly from YouTube's CDN and saves `youtube-<id>-<quality>.jpg`; failures show an inline live-region message.
- No video/audio extraction. Rights notice is visible beside results and in the footer.

## Architecture

```
src/
  components/
    astro/        static page sections, header/footer wrappers
    react/        ThemeControls, LanguageMenu, MobileMenu, tool workspaces
    tools/        shared tool info sections
  i18n/           config, en source catalog, 29 locale catalogs, translator
  layouts/        BaseLayout.astro (metadata, theme boot, ambient ground)
  lib/
    qr/           payload builders, matrix-to-SVG renderer, contrast, PNG export
    compress/     validation, formatting, compression pipeline, zip, filenames
    youtube/      link parsing, URLs, probing, downloading
    routes.ts     locale-aware route helpers
  pages/          static routes for English and prefixed locales
  styles/         Tailwind entry, design tokens, glass utilities
tests/
  unit/           Vitest unit tests
  e2e/            Playwright browser tests
  fixtures/       small original test images
docs/             design, plan, screenshots
public/           CNAME, favicon, manifest, OG image, robots.txt
```

URLs: English at `/` and `/tools/<slug>/`; other locales at `/<locale>/` and `/<locale>/tools/<slug>/`. All have trailing slashes. `<html lang dir>` follows the locale. Each page sets localized title, description, canonical, and full hreflang alternates plus `x-default`.

State persists only in `localStorage` for appearance (`epixtools-theme`: `light|dark|system`) and the browser for nothing else. A tiny inline head script applies the theme before paint. Tool data lives in component memory and is discarded on navigation.

## Error, empty, loading and edge states

- QR: empty → placeholder; too long → localized error; low contrast → warning; export pending/failed → button state + live-region message. Logo read failure → specific error, previous valid logo kept.
- Compressor: empty dropzone; invalid type/size/limit → skipped-file notice; zero-byte or corrupt image → per-file failure; unsupported encoder → per-file failure; no savings → honest label; busy → disabled controls and progress text; ZIP failure → notice. Removing files clears result URLs.
- Thumbnail: empty → guidance; invalid URL → field error tied with `aria-describedby`; loading → status; no available sizes → error; missing HD → lower available defaults selected with note; download pending/failure → button state + live message.
- Global: theme values outside the three accepted strings fall back to system; missing stored locale is irrelevant because locale comes from the URL. Long translations wrap inside controls; buttons never rely on fixed widths.

## Testing and verification

- Unit (Vitest): QR Wi-Fi escaping and payloads, SVG structure/colors/quiet zone/logo/contrast; thumbnail parsing/allowlist/URLs/threshold rules; filename and formatting helpers; locale completeness and placeholder parity.
- QR decode verification (Playwright E2E): `jsQR` decodes the generated raster PNG.
- Browser (Playwright, production preview): real QR generation plus PNG/SVG downloads; Wi-Fi and empty/too-long states; image upload, compression, quality/width/format changes, ZIP download, invalid file skip; thumbnail URL parsing, mocked-CDN full flow for HD and missing-HD cases, real-CDN smoke; theme persistence and system mode; language navigation and Arabic RTL; mobile menu; responsive overflow checks at 1440/1024/768/390.
- Accessibility checks in E2E: landmarks, form labels, button names, visible keyboard focus, Escape closes menus, live regions, reduced-motion behavior. Run axe where practical.
- Visual: Taste look/gate on running production preview, manual inspection of desktop/mobile/light/dark/Arabic screenshots; fix issues found.
- Delivery: `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`, E2E all pass. Validate commit messages locally with CI script. Confirm remote URL and that no push occurred.

## Decisions left to implementation

Exact token values, spacing scale, icon choices within Lucide, probe timeout duration, minor animation timing, test fixture generation, and wording refinements that keep the same meaning and pass copy review.

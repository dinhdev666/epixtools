# EpixTools Launch Implementation Plan

> **Historical record (completed, superseded).** This dated plan records the original three-tool
> launch. Checkboxes reflect the historical task list; current architecture and workflow live in
> `README.md` and `AGENTS.md`.

> **For agentic workers:** Use test-driven-development for logic and browser behaviour. Steps use checkbox syntax.

**Goal:** Ship a polished, static, 30-language EpixTools site with working QR, image compression, and YouTube thumbnail tools, documentation, CI, and a local GitHub remote.

**Architecture:** Astro 7 pre-renders localized routes; React 19 islands implement only interactive controls and tools; Tailwind 4 supplies tokens and utilities. All processing libraries run client-side.

**Tech Stack:** pnpm 12, TypeScript 6, Astro 7, React 19, Tailwind CSS 4, qrcode, fflate, Lucide, Fontsource Inter, Vitest, Playwright, ESLint, Commitlint.

**Spec:** `docs/superpowers/specs/2026-12-22-epixtools-design.md`

## Global Constraints

- No push. Remote is `git@github.com:dinhdev666/epixtools.git`.
- No backend, API routes, analytics, ads, or user accounts.
- All 30 locales must contain every key, with placeholders preserved.
- Glassmorphism, blur, Inter, Lucide, light/dark/system, RTL.
- Every download produces a real file from local computation or a direct public-CDN fetch.

## Review Focus

- Unicode and reserved characters in Wi-Fi payloads and logo-export tainting.
- Corrupt, oversized, transparent, and already-optimized images during compression.
- YouTube links with extra parameters, hostile hosts, missing HD, and network failure.
- RTL and long translations clipping controls or causing horizontal scroll.
- Local storage failure (private mode) must not break theme changes.

## Tasks

### Task 1: Scaffold and quality gates

**Files:** `package.json`, `pnpm-lock.yaml`, `tsconfig.json`, `astro.config.mjs`, `vitest.config.ts`, `eslint.config.mjs`, `playwright.config.ts`, `.gitignore`, `commitlint.config.cjs`, `.github/workflows/{ci,deploy}.yml`, `scripts/check-commits.sh`.

- [x] Install pinned dependencies with pnpm; configure strict TS, Astro React + sitemap, Tailwind Vite plugin.
- [x] Configure lint/type/build/unit/E2E scripts; verify a minimal build before UI work.
- [x] Add CI jobs: commitlint validation plus `pnpm lint`, `typecheck`, `test`, `build`. Add Pages deployment workflow with `CNAME`.
- [x] Verify scripts against minimal fixtures.

### Task 2: Typed i18n and all locales

**Files:** `src/i18n/{en,index,translate,config}.ts`, `src/i18n/locales/*.ts`, `tests/unit/i18n.test.ts`.

- [x] RED: tests for translation interpolation, fallback, placeholder parity and complete locale set.
- [x] GREEN: implement `createTranslator`, `getMessages`, locale metadata, English source dictionary.
- [x] Dispatch parallel translation writers with disjoint locale files; validate all files compile and preserve placeholders.

### Task 3: Route/meta helpers and shared shell

**Files:** `src/lib/routes.ts`, `src/layouts/BaseLayout.astro`, `src/styles/global.css`, `public/*`.

- [x] RED: unit test locale path generation and alternates.
- [x] Implement routes, metadata, hreflang, theme bootstrap, ambient background, fonts, tokens, glass utilities.
- [x] Build accessible `ThemeControls`, `LanguageMenu`, mobile navigation; validate persistence, system changes, Escape/outside close, keyboard focus.

### Task 4: QR engine and studio

**Files:** `src/lib/qr/*`, `src/components/react/QrStudio.tsx`, `tests/unit/qr.test.ts`, `tests/e2e/qr.spec.ts`.

- [x] RED: payload/escaping tests, matrix/SVG invariants, contrast, logo/EC rules, decoder round-trip, PNG/SVG download flow.
- [x] Implement pure builders, SVG renderer, PNG rasterizer, download helper; wire React studio and real-time preview.
- [x] Validate empty, Wi-Fi, low contrast, logo too large/wrong type, long content, exports, keyboard and live feedback.

### Task 5: Image compressor engine and studio

**Files:** `src/lib/compress/*`, `src/components/react/ImageCompressor.tsx`, `tests/unit/compress.test.ts`, `tests/e2e/compress.spec.ts`.

- [x] RED: validation, byte/percent formatting, names/deduplication, ZIP structure, browser compression outputs (dimensions, type, savings behavior, transparency/JPEG matte).
- [x] Implement pipeline, ZIP helper, downloads; wire dropzone/settings/results/summary.
- [x] Validate invalid/oversized/limit/corrupt files, quality/width/format changes, no-upscale, original-kept, batch ZIP, remove/reset, mobile layout.

### Task 6: YouTube thumbnail engine and studio

**Files:** `src/lib/youtube/*`, `src/components/react/ThumbnailStudio.tsx`, `tests/unit/youtube.test.ts`, `tests/e2e/youtube.spec.ts`.

- [x] RED: link parser allowlist/cases, URL/filename builders, probe threshold, downloading and error behavior.
- [x] Implement parser/probe/download helpers and React studio with quality selection and preview.
- [x] Validate invalid links, URL variants, missing HD fallback, all missing, fetch failure, real CDN smoke, rights notice.

### Task 7: Pages and visual system

**Files:** `src/components/pages/*`, `src/components/astro/*`, `src/components/tools/*`, `src/pages/**`, `public/og-image.png`, `docs/screenshots/*`, docs.

- [x] Compose homepage sections and localized tool routes with metadata/sitemap/robots.
- [x] Build reusable how-to, tips, FAQ and related-tools sections.
- [x] Write README, AGENTS.md, CONTRIBUTING.md, LICENSE, security/privacy notes.
- [x] Run design inspection; tune light/dark, desktop/mobile, RTL and typography. Capture final screenshots.

### Task 8: Verification and local git delivery

- [x] Run unit, E2E, lint, typecheck, production build, preview smoke.
- [x] Run Taste inspect/gate and resolve actionable findings.
- [x] Test commit-message script on local commits; ensure every commit is Conventional.
- [x] Confirm remote, working tree, no secrets/large junk, no push. Present evidence and next steps.

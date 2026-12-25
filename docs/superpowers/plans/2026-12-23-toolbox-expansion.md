# EpixTools Toolbox Expansion Implementation Plan

> **Historical record (superseded).** This dated plan covers the seven-tool expansion and predates
> consent-gated analytics and the 2026-12-24 three-tool expansion. Current state is described in
> `README.md`, `AGENTS.md`, and the later docs under `docs/superpowers/`.

> **For agentic workers:** REQUIRED SUB-SKILL: Use executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship four new browser tools, a localized fuzzy-searchable tool registry/directory, a compact header with legible menus, four localized info/legal pages, a placeholder Donate link, and zero GitHub/Pages references in the UI.

**Architecture:** A typed tool registry is the single source for slugs, routes, categories, tags, icons and home/directory flags. Pure search/engine modules live under `src/lib/`, typed locale catalogs under `src/i18n/`, React islands render interactive tools/search/header, and Astro statically generates every localized page plus optional static search-index JSON.

**Tech Stack:** Astro 7 static output, React 19 islands, Tailwind CSS 4 entry with existing global CSS, TypeScript 6 strict, Vitest, Playwright, pnpm. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-23-toolbox-expansion-design.md`

**Execution method:** Native/inline per the owner's instruction not to ask again; independent subagents may implement isolated tool modules, browser tests, and locale translation batches, with the lead owning integration and every gate.

## Global Constraints

- Static output only; no backend, API routes, uploads, analytics, ads or accounts. `src/pages/tool-index/[locale].json.ts` is a build-time static JSON file, not a runtime API.
- All 29 locale files in `src/i18n/locales/*.ts` plus the English source `src/i18n/en.ts` mirror keys/placeholders and are non-empty. No untranslated English fallback for UI copy.
- TypeScript strict, no `any`. Pure engines first, Vitest coverage before UI wiring.
- Theme storage key `epixtools-theme`; values only `light|dark|system`; fallback system; storage failures safe.
- RTL locales `ar`, `ar-EG`, `ur`, `pnb`, `fa` keep logical layout; all widths 320–1440 must not overflow.
- No GitHub Pages mention or GitHub repository link anywhere rendered by the web app, including metadata and JSON-LD.
- Contact email placeholder `contact@epixtools.com` and Donate placeholder `https://www.buymeacoffee.com/` live only in `src/config/site.ts`; external links use `target="_blank" rel="noopener noreferrer"`.
- Image tools accept JPEG/PNG/WebP up to 25 MiB; resize limits 1–16384 px/side and ≤64,000,000 output pixels; JPEG fills transparency white; PNG ignores quality.
- YouTube scope unchanged; only `i.ytimg.com`; rights notice stays visible. QR behavior unchanged.
- No push. Work on `feat/toolbox-expansion`; commits use Conventional Commits.
- Before claiming done: `pnpm lint`, `pnpm typecheck`, `pnpm test`, `node scripts/validate-locales.mjs`, `pnpm build`, `pnpm test:e2e` all pass.

## Review Focus

- Diacritic-free queries, typos and non-space scripts (CJK) must rank sensibly without throwing; empty query returns registry order; category/tag filters combine correctly.
- Huge, empty, corrupt or wrong-type files and zero-length text must produce valid hashes or specific bounded errors; no false success.
- Crop handles and numeric input at every edge must stay inside image bounds with integer width/height ≥1; no out-of-bounds or zero-size draw.
- Resize linked aspect ratio, percentage presets, rounding and limits must stay consistent; JPEG transparency becomes opaque white.
- Header at 320 px, long translations and RTL must keep brand/search/theme/language/menu inside the glass; theme/language panels are solid/readable; dialogs restore focus and Escape closes.
- DPI values must be honest (no invented physical DPI); invalid diagonals/card widths return clear errors. No GitHub/Pages strings remain in rendered HTML.

---

### Task 1: Foundation — config, registry, routes, English catalog

**Files:**
- Create: `src/config/site.ts`, `src/lib/tools/registry.ts`, `src/lib/tools/catalog.ts`, `src/lib/image/io.ts`, `src/i18n/subset.ts`
- Modify: `src/lib/routes.ts`, `src/i18n/en.ts`, `src/lib/toolContent.ts`, `astro.config.mjs`
- Tests: `tests/unit/registry.test.ts`, `tests/unit/routes.test.ts`

**Interfaces:**
- `site.ts`: `CONTACT_EMAIL`, `DONATE_URL`, `OWNER_NAME`, `SITE_URL`.
- `registry.ts` (historical seven-tool snapshot): `TOOL_IDS = ['qr','compress','youtube','md5','crop','resize','dpi'] as const`; `TOOL_SLUGS = ['qr-code','compress-image','youtube-thumbnail','md5-hash','crop-image','resize-image','screen-dpi'] as const`; `TOOL_CATEGORIES = ['generators','images','media','developer','display'] as const`; `TOOL_TAG_IDS` union; `ToolDefinition` fields `id, slug, path, category, tags, icon, featured, isNew, tier: 'bento'|'compact'`. Exports `TOOLS`, `getToolById`, `getToolBySlug`, `getToolRoute`, `getToolSlug`, `isToolSlug`, `isToolId`. Icon mapping lives in `src/components/tools/toolIcons.ts` as `TOOL_ICONS`.
- `routes.ts`: `PAGE_ROUTE_KEYS = ['home','tools','about','privacy','terms','contact'] as const`; `RouteKey = PageRouteKey | ToolRouteKey`; retains `TOOL_SLUGS`, `isToolSlug`, `getToolRoute`, `getToolSlug`, `toolPath`, `localizePath`, `localizeToolPath`, `getAlternates`, `absoluteUrl`; page paths `/tools/`, `/about/`, `/privacy/`, `/terms/`, `/contact/`.
- `en.ts`: all keys used by later tasks. New tool prefixes `md5.*`, `crop.*`, `resize.*`, `dpi.*`; `tool.<id>.name|cardDescription|cta`; `category.*`, `tag.*`, `search.*`, `tools.*`, `about.*`, `privacy.*`, `terms.*`, `contact.*`; updated nav/footer/home copy without GitHub/Pages. Reuse existing `compress.format*`, `compress.qualityLabel`, `compress.qualityHint`, `compress.downloadAria`, `compress.removeAria`.
- `subset.ts`: `getShellMessages(locale): ShellMessages`; `SEARCH_KEY_LIST`, `DIRECTORY_KEY_LIST`, `pickMessages(messages, keys)`. `createTranslator` can accept `Messages`; subsets cast through a helper or widen generic to partial record where needed.
- `image/io.ts`: `ImageFormat = 'webp'|'jpeg'|'png'`; `ImageError` with codes `decode|encode|format|read`; `decodeImageFile(file): Promise<DecodedImage>` (`source,width,height,release`); `encodeCanvasToBlob(canvas, format, quality): Promise<Blob>`; `validateRasterFile(file): 'ok'|'type'|'size'`; `MAX_RASTER_BYTES = 25*1024*1024`.
- `toolContent.ts`: FAQ counts qr3/compress3/youtube4/md5 3/crop3/resize3/dpi3; tip counts qr4/compress4/youtube3/md5 3/crop4/resize4/dpi4.
- `astro.config.mjs`: sitemap filter excludes `/tool-index/`.

**Steps:**
- [x] Write registry/routes tests asserting 7 tool IDs, slugs, categories, unique tags, `/tools/` + legal paths, localized paths and alternates for 30 locales, and presence of metadata keys. Run `pnpm vitest run tests/unit/registry.test.ts tests/unit/routes.test.ts`; expect failures for missing modules/keys.
- [x] Implement config, registry, routes, catalog keys/counts, image io, subset helpers and complete English catalog. Update other unit tests that hard-code three tools.
- [x] Run `pnpm vitest run tests/unit/registry.test.ts tests/unit/routes.test.ts tests/unit/package.test.ts`; expect pass. Commit foundation.

### Task 2: Search and localized static index

**Files:**
- Create: `src/lib/search/normalize.ts`, `src/lib/search/score.ts`, `src/lib/search/types.ts`, `src/lib/search/build.ts`, `src/lib/search/client.ts`, `src/pages/tool-index/[locale].json.ts`
- Tests: `tests/unit/search.test.ts`

**Interfaces:**
- `ToolSearchEntry { id: ToolRouteKey; slug: ToolSlug; path: string; title; description; category: ToolCategoryId; categoryLabel: string; tags: ToolTagId[]; tagLabels: string[]; icon: ToolIcon; featured: boolean; isNew: boolean }`.
- `normalizeSearchText(input): string`: Latin diacritic folding, `đ→d`, lowercase, punctuation to spaces, other scripts intact.
- `scoreTool(entry, query): number`, `searchTools(entries, query, filters?: { category?: ToolCategoryId|null; tags?: ToolTagId[] }): ToolSearchEntry[]`.
- `buildToolSearchIndex(locale): ToolSearchEntry[]` server-side uses registry + `t`.
- `fetchToolIndex(locale): Promise<ToolSearchEntry[]>` browser-cached fetch at `/tool-index/${locale}.json`.
- Endpoint `GET` emits localized JSON for all 30 locale paths; sitemap excludes it.

**Steps:**
- [x] Write failing tests: empty query registry order; exact title; typo `compres`/`thumbnal`; diacritics (`anh` matches ảnh in vi, `cắt` matches `cat`); Vietnamese tag/category/description match; category filtering; multi-tag AND; no-match; CJK substring; punctuation-only; ranking title > description. Run `pnpm vitest run tests/unit/search.test.ts`; expect fail.
- [x] Implement pure normalize/scoring/filter, index builder and fetch cache. Re-run tests; expect pass. Commit search.

### Task 3: MD5 engine and studio

**Files:**
- Create: `src/lib/md5/md5.ts`, `src/components/react/Md5Studio.tsx`, `src/styles/tool-md5.css`
- Tests: `tests/unit/md5.test.ts`, `tests/e2e/md5.spec.ts`

**Interfaces:**
- `createMd5(): { update(data: Uint8Array): void; digestHex(): string }`, `md5Hex(input: Uint8Array|string): string`, `md5File(file: Blob, opts?: { chunkSize?: number; onProgress?: (bytes:number,total:number)=>void; signal?: AbortSignal }): Promise<string>`.
- `Md5Studio({ locale, messages })` region label `t('tool.md5.name')`; modes text/file; output `.md5-output`; button names from keys `md5.action`, `md5.copy`; textarea `#md5-text`.

**Steps:**
- [x] Write RFC 1321 and Node `crypto` cross-check tests across block boundaries; expect fail. Implement incremental MD5. Unit green.
- [x] Add Playwright spec: text empty/unicode, file hash equals Node MD5, copy button feedback, notice visible, no network upload. Expect fail before component route wiring.
- [x] Implement studio with tabs, text/file dropzone, progress, copy fallback message, warning; import own CSS. Commit.

### Task 4: Crop engine and studio

**Files:**
- Create: `src/lib/crop/crop.ts`, `src/components/react/CropStudio.tsx`, `src/styles/tool-crop.css`
- Tests: `tests/unit/crop.test.ts`, `tests/e2e/crop.spec.ts`

**Interfaces:**
- `CropRect { x:number; y:number; width:number; height:number }`, `CropAspect = 'free'|'original'|'1:1'|'4:3'|'3:2'|'16:9'`, `CropHandle = 'nw'|'ne'|'sw'|'se'`.
- `fitAspectRect(imageW,imageH,ratio|null): CropRect`; `clampCropRect(rect,imageW,imageH): CropRect`; `applyCropAspect(rect,ratio,imageW,imageH,anchor?): CropRect`; `resizeCropRect(rect,handle,dx,dy,imageW,imageH,ratio|null,minSize?): CropRect`; `moveCropRect(rect,dx,dy,imageW,imageH): CropRect`; `cropImageFile(file,rect,format,quality): Promise<CropResult>`; `cropFilename(name,w,h,format): string`.
- `CropStudio` region label tool name; file input; numeric `#crop-x/#crop-y/#crop-width/#crop-height`; aspect buttons; handles pointer-operable; buttons `crop.action`, `crop.download`.

**Steps:**
- [x] Write failing unit tests for centering, aspect ratios, corner resize clamping (incl. min 1), negative coordinates, moving at edges, non-integer input normalized to integers, filenames. Expect fail; implement pure crop. Unit green.
- [x] Write e2e: load `photo.jpg`, default full image; select 1:1 -> crop 1100×1100 centered -> download actual blob verify 1100×1100; numeric crop to known region verify output dimensions/pixels; transparent PNG WebP alpha; rejects bad type/size. Expect fail before wiring.
- [x] Implement crop studio pointer drag/keyboard-equivalent numeric controls, preview, error/empty/result states and imports CSS. Commit.

### Task 5: Resize engine and studio

**Files:**
- Create: `src/lib/resize/resize.ts`, `src/components/react/ResizeStudio.tsx`, `src/styles/tool-resize.css`
- Tests: `tests/unit/resize.test.ts`, `tests/e2e/resize.spec.ts`

**Interfaces:**
- `Dimensions { width; height }`; constants `MIN_RESIZE=1`, `MAX_RESIZE_SIDE=16384`, `MAX_RESIZE_PIXELS=64_000_000`.
- `linkedResize(original, requested, changed:'width'|'height', lock): Dimensions`; `scaleByPercent(original,percent): Dimensions`; `validateDimensions(d,fmt?): 'ok'|'range'|'pixels'`; `resizeImageFile(file,{width,height,format,quality}): Promise<ResizeResult>`; `resizeFilename(name,w,h,format): string`.
- `ResizeStudio` region label tool name; inputs `#resize-width`, `#resize-height`, `#resize-lock` (`aria-pressed`); percentage buttons; format/quality controls; `resize.action`, `resize.download`.

**Steps:**
- [x] Unit tests RED: ratio lock from width/height, rounding, unlock, percent presets, min/max/pixel limits, filename. Implement and green.
- [x] E2E RED: default original dims; 50% of 1600×1100 -> 800×550 WebP download; JPEG transparent PNG becomes white; lock ratio from height; oversized limit error; invalid file keeps state. Expect fail.
- [x] Implement studio with preview/result/upscale warning/error/empty states and CSS. Commit.

### Task 6: Screen DPI engine and studio

**Files:**
- Create: `src/lib/dpi/screen.ts`, `src/components/react/ScreenDpiStudio.tsx`, `src/styles/tool-dpi.css`
- Tests: `tests/unit/dpi.test.ts`, `tests/e2e/dpi.spec.ts`

**Interfaces:**
- `CSS_DPI=96`, `CARD_WIDTH_MM=85.6`, `CARD_HEIGHT_MM=53.98`.
- `deviceResolution(screen, dpr): Dimensions`; `ppiFromDiagonal(widthPx,heightPx,diagonal): number|null`; `calibrationFromCardWidth(cardCssPx,dpr): {cssPpi:number;devicePpi:number;dotPitchMm:number}|null`; `formatDensity(value,locale,digits?): string`.
- `ScreenDpiStudio` region label tool name; reads `window.screen`, `window.devicePixelRatio`, viewport, `colorDepth`; card calibration range `#dpi-card-range`; diagonal input `#dpi-diagonal`; copy summary.

**Steps:**
- [x] Unit RED: 86.4mm? use 85.6mm: 323.527… CSS px at 96 PPI; dpr 2 => 192 PPI; dot pitch; 27in 2560×1440 approx 108.79 PPI; zero/negative/NaN invalid; formatting. Implement green.
- [x] E2E RED: detected DPR/96 DPI honest note; change card slider updates estimated PPI; diagonal 27 updates estimate; invalid diagonal message; copy summary; viewport 390 no overflow. Expect fail.
- [x] Implement studio and CSS. Commit.

### Task 7: Header, quick search, theme popover, language legibility

**Files:**
- Create: `src/components/react/SearchDialog.tsx`, `src/components/tools/toolIcons.ts`, `src/styles/discovery.css` (imported in global.css or BaseLayout)
- Modify: `src/components/react/SiteHeader.tsx`, `ThemeControls.tsx`, `LanguageMenu.tsx`, `src/components/react/SearchDialog.tsx`, `src/styles/global.css`
- Tests: `tests/e2e/discovery.spec.ts`, updates `home.spec.ts`, `responsive.spec.ts`, `a11y.spec.ts`

**Interfaces:**
- Header props remain `{locale,messages: ShellMessages,route}`; primary desktop links Home/Tools/About; search trigger `.header-search-button`; Donate `.header-donate` external; ThemeControls `.theme-button` + `.theme-menu`; LanguageMenu unchanged trigger class `.lang-button`, panel `.lang-panel` solid; mobile toggle `.menu-toggle` and panel `#mobile-navigation` with primary/legal/donate links.
- SearchDialog triggers from header, `.search-dialog`, input `.search-dialog-input`, listbox options `.search-result`, shortcut Ctrl/⌘K, lazy `fetchToolIndex`.
- `toolIcons.ts`: map `ToolIcon` names to Lucide components.

**Steps:**
- [x] E2E RED for header: desktop Home/Tools/About + Donate + search; theme single button opens popover Light/System/Dark and persists/system follows OS/storage failure; language panel computed opaque/solid + contrast; Ctrl+K opens, typing `compres` shows Image Compressor, arrows/Enter navigate, Escape restores focus, outside click closes; mobile sheet includes links/Donate; no overflow 320–1440 incl RTL.
- [x] Implement header/search/theme/language/CSS; ensure search index lazy loaded. Re-run targeted e2e after build. Commit.

### Task 8: Tools directory, home, footer and routing integration

**Files:**
- Create: `src/components/react/ToolDirectory.tsx`, `src/components/pages/ToolsPage.astro`, `src/components/pages/InfoPage.astro`, `src/pages/tools/index.astro`, `src/pages/[locale]/tools/index.astro`, `src/pages/[page].astro`, `src/pages/[locale]/[page].astro`, info CSS section(s)
- Modify: `src/components/pages/HomePage.astro`, `ToolPage.astro`, `src/components/tools/ToolInfo.astro`, `src/components/astro/SiteFooter.astro`, `src/layouts/BaseLayout.astro` if needed, `public/site.webmanifest`
- Tests: `tests/e2e/discovery.spec.ts`, `tests/e2e/pages.spec.ts`, update `site.spec.ts`, `home.spec.ts`, `responsive.spec.ts`, `a11y.spec.ts`

**Interfaces:**
- Tools directory: `.directory-search-input`, `.category-filter`, `.tag-filter`, `.directory-card`, `.directory-count`, `.directory-empty`, `.directory-clear`; reads `?q=` and `?category=`; updates URL via replaceState.
- InfoPage routes `about|privacy|terms|contact`, renders localized sections, mailto `CONTACT_EMAIL`, Donate `DONATE_URL` with safe external rel, canonical/OG/hreflang.
- Home renders 3 bento cards + 4 compact registry cards + Browse all tools. Footer Explore/Legal/Donate only; zero GitHub/Pages strings.
- ToolPage renders 7 studios; ToolInfo step/tip/FAQ icons and related tools from registry.

**Steps:**
- [x] E2E RED: `/tools/` search `crop` finds crop, `hash` finds MD5, typo `compres`, Vietnamese diacritic-free query finds Vietnamese tools, category/tag filter, URL prefill, clear/empty state; legal pages render copy + Donate/Contact; footer no github; home 7 tools; all localized routes/sitemap counts.
- [x] Implement directory, tools/Info routes, home/footer/ToolPage/ToolInfo/manifest. Re-run unit + targeted e2e. Commit.

### Task 9: Full 30-locale translations

**Files:**
- Modify: `src/i18n/locales/*.ts` (29 files)
- Tooling: temporary translation helper and JSON batches outside `src` (not kept in the repository).

**Steps:**
- [x] Generate missing/changed key set per locale after English is frozen. Dispatch translation batches to subagents in disjoint locale files/JSON; require exact JSON objects, matching placeholders, unchanged brand/technical names.
- [x] Apply translations preserving `en.ts` key order; run `node scripts/validate-locales.mjs`; expect every locale `✓ ... placeholders match`. Run `pnpm vitest run tests/unit/i18n.test.ts`. Spot-check vi/de/ar/ja. Commit translations.

### Task 10: Full quality gate, visual review, whole-branch review

**Steps:**
- [x] Update remaining tests/expectations (sitemap counts, manifest shortcuts, responsive matrix, a11y). Run `pnpm lint`, `pnpm typecheck`, `pnpm test`, `node scripts/validate-locales.mjs`, `pnpm build`, `pnpm test:e2e`. Fix all failures with RED→GREEN regression tests where behavior changes.
- [x] Inspect screenshots desktop/mobile light/dark + RTL for home, directory, header menus, one new tool, legal page; fix visual/layout issues found and re-run checks.
- [x] Dispatch a fresh reviewer subagent with the plan/spec and branch diff; address Critical/Important findings with tests; record rulings. Update ledger/timeline, complete goal, present deliverables. No push.

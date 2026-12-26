# Five More Client-Side Tools Implementation Plan

> **For agentic workers:** Execute inline with executing-plans and TDD. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Add Image Converter, Password & Passphrase Generator, JSON Formatter & Validator, EXIF Viewer & Remover, and Color Converter to EpixTools, fully client-side.

**Architecture:** Pure TypeScript engines in `src/lib/<tool>/` with Vitest coverage; React islands consume them and reuse shared Canvas/Clipboard/Blob helpers. Registry drives routes/search; English catalog is mirrored into 29 locale files. No runtime dependency or backend is added.

**Tech Stack:** Astro 7, React 19, TypeScript 6 strict, Vitest, Playwright, existing `fflate`, Web Crypto, Canvas, Clipboard API.

**Spec:** `docs/superpowers/specs/2026-12-26-five-more-tools-design.md`

## Global constraints

- No backend/runtime API/upload; output is static for GitHub Pages.
- No new runtime dependency, no `any`, strict TypeScript, pure logic tested first.
- All 30 locale catalogs mirror English keys/placeholders; RTL uses logical properties.
- Analytics never receives tool inputs, generated secrets, JSON text, EXIF/GPS, colors, or files.
- Do not push or merge. Work stays on feature branch `feat/five-more-tools`.

## Tasks

### Task 1: Shared contracts and registry

**Files:** `src/lib/tools/registry.ts`, `src/lib/toolContent.ts`, `src/i18n/en.ts`, tests for registry/routes/search.

**Interfaces:** Routes `convert`, `password`, `json`, `exif`, `color`; slugs `image-converter`, `password-generator`, `json-formatter`, `exif-viewer`, `color-converter`. New tags as listed in spec. Add all English keys for five tools and tags. Existing counts become 15 tools / 21 routes per locale / 630 static pages.

- [ ] Update registry/type unions and English catalog first.
- [ ] Update unit expectations for 15 tools, 21 routes, 630 pages, new flags and tags.

### Task 2: Image conversion engine (RED→GREEN)

**Files:** `src/lib/convert/convert.ts`, `tests/unit/convert.test.ts`, shared `src/lib/image/format.ts`.

**Interfaces:** `detectImageFormat(file): ImageFormat | null`; `defaultConvertTarget(source)`; `convertFilename(name, format)`; `convertImageFile(file, {format, quality}) → Promise<ConvertResult>`; quality range 40–100.

- [ ] Write failing pure/validation tests: format detection, default target, filename sanitization, quality clamping, reject same/unknown format.
- [ ] Implement minimal engine using `decodeImageFile`, `drawRaster`, `encodeCanvasToBlob`; release decoded resources in `finally`.

### Task 3: Password engine (RED→GREEN)

**Files:** `src/lib/password/password.ts`, `tests/unit/password.test.ts`.

**Interfaces:** `RandomInt = (maxExclusive:number)=>number`; `secureRandomInt`; `generatePassword(options, randomInt?)`; `generatePassphrase(options, randomInt?)`; `estimatePasswordEntropy`, `estimatePassphraseEntropy`, `classifyStrength`.

- [ ] Write failing tests for secure RNG only, range/class validation, every selected class present, ambiguity exclusion, deterministic Fisher–Yates, 256 unique words, separator/capitalize/digit, entropy thresholds.
- [ ] Implement rejection sampling, generator, passphrase list/options, entropy estimator.

### Task 4: JSON engine (RED→GREEN)

**Files:** `src/lib/json/format.ts`, `tests/unit/json.test.ts`.

**Interfaces:** `JsonFormatError` codes `empty|size|depth|invalid` with `line`/`column`; `locateJsonError(text)`; `formatJson(text,{mode:'pretty'|'minify'|'validate',indent:2|4}) → JsonResult`.

- [ ] Write failing tests for pretty/minify/validate, indentation, BOM, empty/size/depth errors, line/column for bad tokens, trailing commas, unterminated strings, bad escapes/numbers, trailing content, escaped keys, primitives/arrays.
- [ ] Implement strict bounded scanner location and token-preserving formatting/minification without a lossy value round-trip.

### Task 5: EXIF engines (RED→GREEN)

**Files:** `src/lib/exif/exif.ts`, `src/lib/exif/strip.ts`, `tests/unit/exif.test.ts`.

**Interfaces:** `parseExif(bytes): ExifMetadata`; `readExifFields(bytes): ExifField[]`; `stripMetadataFilename(name, format)`; `stripImageMetadata(file): Promise<StripResult>`.

- [ ] Write failing tests with constructed little/big-endian JPEG APP1 data: make/model/lens/date/exposure/aperture/ISO/focal length/software, GPS N/S/E/W and bounds, non-JPEG/no-EXIF, truncated offsets/counts/types, malformed markers, never out-of-bounds.
- [ ] Implement bounded JPEG segment and TIFF/IFD reader; format display values; implement canvas re-encode strip with shared raster validation and filename sanitization.

### Task 6: Color engine (RED→GREEN)

**Files:** `src/lib/color/color.ts`, `tests/unit/color.test.ts`.

**Interfaces:** `parseColor(input): ParsedColor | null`; `parseHex`, `parseRgb`, `parseHsl`, `rgbToHex`, `hexToRgb`, `rgbToHsl`, `hslToRgb`, `formatRgb`, `formatHsl`.

- [ ] Write failing tests for primary/secondary/gray/black/white conversions, short/long HEX, CSS comma/space syntax, hue wrapping, range rejection, alpha rejection, round-trips and formatting.
- [ ] Implement parsers/conversions with rounding policy and strict bounds.

### Task 7: React studios, icons and shared CSS

**Files:** `src/components/react/{Convert,Password,Json,Exif,Color}Studio.tsx`, `src/styles/tool-kit.css`, `src/components/react/...` imports, `src/components/pages/ToolPage.astro`, `src/components/tools/toolIcons.ts`, `src/components/tools/ToolInfo.astro`, `src/lib/tools/catalog.ts` if needed.

**Interfaces:** Each studio receives `{ locale: string; messages: Messages }`, uses `createTranslator(messages)`, real local outputs, `role="status"`/`aria-live`, accessible labels, copy fallback, and object URL cleanup. Use scoped `.kit-*` classes; logical properties; responsive single column then two columns.

- [ ] Build five islands with controlled forms and honest busy/error/success states.
- [ ] Wire imports/routes/icons/three step icons per tool.
- [ ] Add shared warm-glass CSS and reduced-motion/focus-visible rules.

### Task 8: Locales

**Files:** all `src/i18n/locales/*.ts`.

**Interfaces:** Every locale mirrors new English keys with matching placeholders; technical tokens `HEX`, `RGB`, `HSL`, `JSON`, `EXIF`, `GPS`, `PNG`, `JPEG`, `WebP`, `JPG`, `EpixTools`, `{placeholders}` preserved.

- [ ] Produce translation maps for 29 locales in parallel, disjoint groups.
- [ ] Merge into catalogs in English key order and run `node scripts/validate-locales.mjs`.

### Task 9: Manifest, docs, shared test expectations

**Files:** `public/site.webmanifest`, `README.md`, `docs/PRIVACY.md`, `docs/SECURITY.md`, existing unit/e2e count expectations, a11y/pages/responsive matrices.

- [ ] Add five manifest shortcuts and update copy/counts to fifteen tools / 630 pages.
- [ ] Document local-only processing, limits, and privacy/security controls for new tools.
- [ ] Extend existing site/discovery/a11y/responsive/pages suites for new routes.

### Task 10: Browser coverage for new tools

**Files:** `tests/e2e/{convert,password,json,exif,color}.spec.ts`, helpers in `tests/e2e/support.ts` if shared.

- [ ] Conversion: real PNG→JPEG/WebP/PNG downloads with decoded dimensions/pixels, quality, validation errors.
- [ ] Password: deterministic UI cannot predict randomness, but verify output length/classes/options, regenerate changes output, copy feedback, passphrase mode, entropy display, no storage writes.
- [ ] JSON: format/minify/validate, invalid line/column, copy/download real bytes, size/depth error messages.
- [ ] EXIF: injected JPEG EXIF/GPS fixture shows fields; cleaned download contains no EXIF marker and decodes; non-JPEG still cleans.
- [ ] Color: default sample outputs, input formats, invalid/alpha rejection, picker/copy.

### Task 11: Quality gate and review

- [ ] Run `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`, `node scripts/validate-locales.mjs`, `pnpm test:e2e`.
- [ ] Fresh-context review of full diff; fix Critical/Important findings with tests; rerun gate.
- [ ] Commit(s) on feature branch only; no push.

## Review focus (mapped tests)

1. Secret generation: password tests inject deterministic RNG and verify no insecure fallback; UI E2E checks no localStorage/URL leak.
2. JSON adversarial input: tests cover deep nesting, oversize, invalid escapes/numbers/strings and positions.
3. EXIF bounds: malformed/truncated segments and offsets, invalid GPS, real clean output without APP1/Exif marker.
4. Image bytes: browser E2E decodes outputs, checks dimensions/alpha/white fill and non-empty downloads.
5. Locale/RTL/responsive: validator plus site/a11y/responsive tests cover every new route and 320 px/RTL.

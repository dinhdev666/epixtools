# Five More Tools and Custom Pickers Implementation Plan

> Execute inline with executing-plans and TDD. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Add Color Contrast Checker, UUID Generator, Unix Timestamp Converter, SHA-256/SHA-512 Hash Generator, and Text Diff Checker; replace all native color inputs and selects with branded accessible controls.

**Architecture:** Pure engines under `src/lib/{contrast,uuid,timestamp,sha,diff,color}`; reusable picker/modal/select components under `src/components/ui/`; five new React studios using the existing `kit-*` shell. Registry and i18n remain single sources of truth.

**Tech Stack:** Astro 7, React 19 portals, TypeScript 6, Web Crypto, Intl, Vitest, Playwright. No runtime dependency added.

**Spec:** `docs/superpowers/specs/2026-12-26-more-tools-and-custom-pickers-design.md`

## Global constraints

- No backend/runtime API/upload; static GitHub Pages output only.
- No native `input[type=color|date|time|datetime-local]` or `select` in rendered tools.
- Strict TypeScript; pure logic tested first; 30 locale catalogs stay in sync.
- Warm optical glass tokens, focus-visible, reduced-motion, logical RTL layout, 320 px fit.
- Push only if explicitly requested; work stays on feature branch.

## Tasks

### Task 1: Contracts and English catalog

- Register five ids/slugs/categories/tags/icons/isNew flags in `registry.ts`; add `ToolInfo` icons and `toolContent` counts.
- Add tool metadata, tags, sections for contrast/uuid/timestamp/sha/diff, and `picker.*` keys to `en.ts`.
- Update unit expectations to twenty tools, twenty-six routes, 780 pages.

### Task 2: Contrast engine (RED→GREEN)

**Files:** `src/lib/contrast/contrast.ts`, `tests/unit/contrast.test.ts`.

**Interfaces:** `relativeLuminance(rgb)`, `contrastRatio(fg,bg)`, `evaluateContrast(fg,bg)` returning ratio + AA/AAA normal/large booleans, `suggestAccessibleColor(fg,bg,target=4.5)` returning nearest RGB toward black/white or null.

- Write failing known-vector/threshold/symmetry/suggestion tests.
- Implement sRGB linearization, luminance, ratio, grades, binary-search suggestion.

### Task 3: UUID engine (RED→GREEN)

**Files:** `src/lib/uuid/uuid.ts`, `tests/unit/uuid.test.ts`.

**Interfaces:** `generateUuidV4(randomBytes?)`, `generateUuidV7(now?,randomBytes?)`, `generateUuidList({version,count,uppercase},deps?)`, `UuidError`.

- Test version/variant nibbles, length/format, deterministic bytes/timestamp, v7 timestamp decode, uppercase, 1–250 count, missing Web Crypto, no Math.random.
- Implement secure-byte acquisition, bit setting, formatting, bulk list.

### Task 4: Timestamp + calendar engine (RED→GREEN)

**Files:** `src/lib/timestamp/timestamp.ts`, `src/lib/timestamp/calendar.ts`, `tests/unit/timestamp.test.ts`.

**Interfaces:** `parseUnixTimestamp(raw, unit)`, `formatUnixSeconds(epochMs)`, `zonedDateTimeParts(epochMs, timeZone?, locale?)`, `formatZonedDateTime(...)`, `weekdayName(...)`, `TimestampError`; calendar `daysInMonth`, `buildMonthGrid(year,monthIndex,firstDay)`, `wallClockToDate(parts,mode)`, `dateToWallClock(date,mode)`.

- Test auto/seconds/ms, decimals/negatives, invalid/empty/range, ISO/UTC/local known values, weekday, picker round trips, leap years, 42-cell grids and first-day alignment.
- Implement pure conversion and Intl formatting.

### Task 5: SHA engine (RED→GREEN)

**Files:** `src/lib/sha/sha.ts`, `tests/unit/sha.test.ts`.

**Interfaces:** `hashBytes(bytes,algorithm)`, `hashText(text,algorithm)`, `hashFile(file,algorithm)`, `ShaError`, `MAX_SHA_FILE_BYTES=25 MiB`.

- Write failing NIST vectors for empty/abc, Unicode and random bytes compared to Node crypto, file size/read/missing crypto errors.
- Implement Web Crypto digest wrapping, UTF-8 encoding and bounded file read.

### Task 6: Diff engine (RED→GREEN)

**Files:** `src/lib/diff/diff.ts`, `tests/unit/diff.test.ts`.

**Interfaces:** `diffText(before,after,mode)`, `buildDiffReport(result,mode)`, `DiffError`, limits.

- Test empty/identical/insert/delete/replace, line ending normalization, reconstruction, word tokenization/Unicode, stats, report, too-large/too-many errors.
- Implement bounded LCS dynamic programming and backtracking, tokenizers, merge/report.

### Task 7: Custom controls

**Files:** `src/components/ui/{PickerModal,ColorPicker,DateTimePicker,SelectControl}.tsx`, `src/lib/color/hsv.ts`, `src/styles/pickers.css`, unit tests for HSV/conversions if non-trivial.

- Build portal modal with focus trap/escape/backdrop/return focus/scroll lock.
- Build HSV conversion + ColorPicker with SV drag/keys, hue drag/keys, hex input, presets.
- Build DateTimePicker calendar/time UI with localized names.
- Build accessible SelectControl combobox/listbox with keyboard and outside click.
- Replace native `<input type=color>` in ColorStudio and QrStudio; replace native `<select>` in Password, Json, Qr, ImageCompressor. Ensure no native color/date/time/select remains.

### Task 8: New studios

**Files:** `ContrastStudio.tsx`, `UuidStudio.tsx`, `TimestampStudio.tsx`, `ShaStudio.tsx`, `DiffStudio.tsx`, shared CSS, `ToolPage.astro`, icons.

- Implement all five islands with real outputs, copy/download, localized errors, empty/busy/result states, custom pickers where applicable.
- Integrate registry icons, step icons, routes.

### Task 9: Translations and docs

- Produce `.translations/<locale>.json` maps in parallel for 29 locales; merge in English key order; validate placeholders/tokens/no GitHub references.
- Update manifest shortcuts, README, PRIVACY, SECURITY, AGENTS, spec/plan counts and testing expectations.

### Task 10: Browser tests and gate

- Add Playwright suites for five new tools and picker/select interactions; update existing QR/Color/Password/JSON/Compress tests for custom controls.
- Extend site/discovery/a11y/responsive/pages matrices to 20 tools/780 pages.
- Run lint, typecheck, unit suite, locale validator, build, full E2E; fresh-context review; fix Critical/Important; rerun gate; commit on feature branch.

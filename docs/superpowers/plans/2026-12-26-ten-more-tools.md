# Ten More Client-Side Tools Implementation Plan

> **For agentic workers:** Use subagent-driven-development or executing-plans.
> Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add the ten approved tools with pure engines, localized studios, tests,
and full site integration.

**Architecture:** Pure engines under `src/lib/{url,case,counter,age,unit,jwt,csv,rotate,palette,gradient}/`; React islands under `src/components/react/` using the existing `kit-*` warm-glass shell and existing pickers; registry/i18n remain single sources of truth.

**Tech Stack:** Astro 7, React 19, TypeScript 6, Canvas, Intl, Web Crypto not needed, Vitest, Playwright. No runtime dependency added.

**Spec:** `docs/superpowers/specs/2026-12-26-ten-more-tools-design.md`

## Global constraints

- No backend/runtime API/upload; no new third-party runtime requests.
- No native `input[type=color|date|time|datetime-local]` or `<select>` in tools.
- Strict TypeScript, no `any`; pure logic first with Vitest.
- 30 locale catalogs stay in sync; placeholders and technical tokens intact.
- Warm optical glass, focus-visible, reduced-motion, logical RTL, 320 px fit.
- Push only when asked; work stays local.

## Review Focus

- Very long or malformed user input: bounded engines must return specific errors without freezing the tab or leaking stale results.
- Unicode edge cases: Vietnamese diacritics, emoji grapheme clusters, combining marks, and RTL text in counts/case conversion.
- Date math near month ends, leap days, and time zones: UTC calendar logic must avoid off-by-one days.
- Image alpha/flip/rotation orientation and metadata: preview must match output bytes; transparent pixels follow PNG/WebP vs JPEG white.
- Secret-bearing JWT/CSV text: never log, store, fetch, or present decoded tokens as verified; CSV quoting must round-trip exactly.

---

### Task 1: Contracts and English copy

**Files:** `src/lib/tools/registry.ts`, `src/components/tools/toolIcons.ts`, `src/components/tools/ToolInfo.astro`, `src/lib/toolContent.ts`, `src/i18n/en.ts`, tests updated.

- [ ] Add ids/slugs/tags/icons/categories and 10 compact `isNew` entries; clear old `isNew`.
- [ ] Add step icons and FAQ/tip counts (3 FAQs, 4 tips).
- [ ] Add all English metadata and UI keys appended in a fixed order; add new tag labels.
- [ ] Update registry/routes/search/page-count expectations to 30 tools, 36 routes, 1,080 pages.

### Task 2: Text/data engines (TDD)

**Files:** `src/lib/{url,case,counter,age,unit,jwt,csv}/*.ts`, `tests/unit/{url,case,counter,age,unit,jwt,csv}.test.ts`.

- [ ] URL: component/full encode/decode, malformed escapes, 100k bound.
- [ ] Case: 8 modes, Vietnamese/Unicode, camel/acronym boundaries, punctuation, 200k bound.
- [ ] Counter: graphemes, words, sentences, paragraphs, lines, reading time, fallback.
- [ ] Age: strict date parsing, leap/month-end clamped add/subtract, age and difference, order/future/overflow errors.
- [ ] Unit: exact factors for seven categories, temperature formulas, data decimal/binary, errors.
- [ ] JWT: Bearer, Base64URL, UTF-8/JSON errors, object header/payload, numeric date claims, 50k bound.
- [ ] CSV: RFC quoting/escapes/newlines/BOM, delimiter detection, header safety, JSON direction, bounds/errors.

### Task 3: Image engines (TDD)

**Files:** `src/lib/rotate/rotate.ts`, `src/lib/palette/palette.ts`, `tests/unit/{rotate,palette}.test.ts`.

- [ ] Rotate: geometry, filename, validation, deterministic canvas transform and real encoding.
- [ ] Palette: deterministic median cut, alpha filtering, 2–8 bounds, share ordering, file helper downsampling.

### Task 4: Ten React studios and routing

**Files:** `src/components/react/{Url,Case,Counter,Age,Unit,Jwt,Csv,Rotate,Palette,Gradient}Studio.tsx`, `src/styles/tool-extra.css`, `src/components/pages/ToolPage.astro`.

- [ ] Build accessible studios using frozen keys, `SelectControl`, `DateTimePicker`, `ColorPicker`, hidden file inputs, live status regions, copy fallback, real downloads.
- [ ] Wire route conditionals in `ToolPage.astro`; keep RTL logical properties and 320 px layout.

### Task 5: Locale catalogs

**Files:** `src/i18n/locales/*.ts`, `scripts/translate-new-tools.mjs` (not shipped/runtime).

- [ ] Translate appended keys for 29 locales, preserve placeholders and protected tokens, append in identical order.
- [ ] Run locale validator and `tests/unit/i18n.test.ts`.

### Task 6: Playwright, manifest, docs

**Files:** `tests/e2e/{url,case,counter,age,unit,jwt,csv,rotate,palette,gradient}.spec.ts`, existing site/discovery/a11y/responsive/pages specs, `public/site.webmanifest`, `README.md`, `docs/PRIVACY.md`, `docs/SECURITY.md`.

- [ ] Add engine-backed browser tests for every tool, including real image downloads, error states, and 320 px/RTL checks.
- [ ] Extend matrices and manifest shortcuts; update docs and shared counts.
- [ ] Add unit expectation updates for search index length (30).

### Task 7: Full quality gate and review

- [ ] Run `pnpm lint`, `pnpm typecheck`, `pnpm test`, `node scripts/validate-locales.mjs`.
- [ ] Run `pnpm build`, `pnpm test:e2e`.
- [ ] Fresh-context review; fix Critical/Important; rerun affected checks; commit on feature branch.

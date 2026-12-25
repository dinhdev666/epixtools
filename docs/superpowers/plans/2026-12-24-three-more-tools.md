# Three More Browser Tools Implementation Plan

> **Historical record (completed 2026-12-24).** All steps below are done and verified; this plan is
> retained for rationale, not as an active task list.

> **For agentic workers:** REQUIRED SUB-SKILL: Use subagent-driven-development or executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** Add QR Scanner, Favicon & App Icon Generator, and Base64 Encoder/Decoder to EpixTools with full localization and tests.

**Architecture:** The typed registry drives routes, navigation, search, Home and metadata. Each tool has a pure engine under `src/lib/<tool>/` with Vitest coverage, a React studio island with scoped CSS, and Playwright coverage. Shared i18n/registry wiring is owned by the lead; three implementation agents own disjoint tool files and one or more translation waves own disjoint locale files.

**Tech Stack:** Astro 7, React 19, Tailwind 4, TypeScript 6 strict, Vitest, Playwright, existing `qrcode`/`fflate`/`jsqr`; browser Clipboard, TextEncoder/TextDecoder, Canvas, and MediaDevices APIs.

**Spec:** `docs/superpowers/specs/2026-12-24-three-more-tools-design.md`

## Global Constraints

- No backend, uploads, new network requests, analytics changes, or accounts.
- All tools run locally; downloadable outputs must be real local bytes.
- TypeScript strict, no `any`; pure logic first with unit tests.
- All 30 locale catalogs mirror `src/i18n/en.ts` key order/placeholders and stay non-empty.
- RTL uses logical properties; layouts must fit at 320/390/768/1024/1440 px.
- `pnpm lint`, `pnpm typecheck`, `pnpm test`, `node scripts/validate-locales.mjs`, `pnpm build`, and `pnpm test:e2e` must pass before done.
- No push.

## Task 1: Foundation and shared integration

**Files:** modify `package.json`, `pnpm-lock.yaml`, `src/lib/tools/registry.ts`, `src/i18n/en.ts`, `src/lib/toolContent.ts`, `src/components/tools/toolIcons.ts`, `src/components/tools/ToolInfo.astro`, `src/components/pages/ToolPage.astro`, `public/site.webmanifest`; update shared tests.

**Interfaces:** registry gains IDs `qrscan`, `favicon`, `base64`, slugs above, compact/new flags, categories, tags and icons. `TOOL_FAQ_COUNTS` gains `qrscan:3`, `favicon:3`, `base64:3`; `TOOL_TIP_COUNTS` gains `qrscan:4`, `favicon:4`, `base64:4`. English catalog gains complete `tool.<id>.*`, `tag.*`, and `<id>.*` keys.

**Steps:**
- [x] Promote `jsqr` from devDependencies to dependencies and refresh lockfile.
- [x] Extend registry, icons, metadata, `toolContent`, manifest shortcuts and ToolPage/ToolInfo wiring.
- [x] Update English home/legal copy that names seven tools; keep key order stable.
- [x] Run `pnpm test -- tests/unit/registry.test.ts tests/unit/routes.test.ts` after updating expectations for ten tools/sixteen routes.

## Task 2: Tool implementation slices (parallel, disjoint files)

**Base64 agent files:** `src/lib/base64/**`, `src/components/react/Base64Studio.tsx`, `src/styles/tool-base64.css`, `tests/unit/base64.test.ts`, `tests/e2e/base64.spec.ts`.

**Interfaces:** `encodeUtf8ToBase64(text): string`, `decodeBase64ToUtf8(input): string`, `bytesToBase64(bytes): string`, `base64ToBytes(input): Uint8Array`, `Base64Error` codes `invalid|utf8|size`, filename helpers. UI root `.base64-studio`, textarea `#base64-input`, output `.base64-output`, tabs by accessible names, action/download/copy buttons.

**Steps:**
- [x] RED unit tests: Unicode/emoji roundtrip, empty input, standard+URL-safe+whitespace decode, invalid characters/padding/length, invalid UTF-8, random bytes versus Node `Buffer`, filename sanitization/size limit.
- [x] Implement pure `base64.ts`; run unit test GREEN.
- [x] Build studio with text/file modes, encode/decode actions, copy fallback, downloads, errors, live regions and scoped CSS.
- [x] Add Playwright spec with text roundtrip, file encode/decode real downloads, invalid input, mode reset, clipboard and mobile fit; run against preview after integration.

**Favicon agent files:** `src/lib/favicon/**`, `src/components/react/FaviconStudio.tsx`, `src/styles/tool-favicon.css`, `tests/unit/favicon.test.ts`, `tests/e2e/favicon.spec.ts`.

**Interfaces:** `FAVICON_SIZES`, `FaviconFit = 'contain'|'cover'`, `planSquareDraw(width,height,size,fit)`, `buildIco(entries)`, `faviconFileNames`, `buildFaviconSnippet()`, browser `renderFaviconSet(file,fit)`. UI root `.favicon-studio`, `#favicon-file`, fit buttons, `.favicon-generate`, `.favicon-download`, `.favicon-snippet`, `.favicon-preview`, `.favicon-files`.

**Steps:**
- [x] RED unit tests: contain/cover geometry for landscape/portrait/square/tiny images, ICO directory offsets and embedded PNG payloads, filenames, snippet safety.
- [x] Implement pure `favicon.ts`; unit GREEN.
- [x] Implement browser renderer using shared decode/encode and ZIP helpers; build studio with previews, snippet copy, ZIP download, errors and scoped CSS.
- [x] Add Playwright spec: real ZIP download parsed entries and PNG dimensions, ICO magic/count, transparent padding vs cover, invalid type, snippet copy, mobile fit.

**QR Scanner agent files:** `src/lib/qrscan/**`, `src/components/react/QrScanStudio.tsx`, `src/styles/tool-qrscan.css`, `tests/unit/qrscan.test.ts`, `tests/e2e/qrscan.spec.ts`.

**Interfaces:** `parseWifiPayload(raw)`, `classifyQrPayload(raw)` returning `{kind,raw,url?|...}`, `fitDecodeDimensions(width,height,maxSide)`, browser `decodeQrImageFile(file)` returning decoded text/error codes, camera helpers. UI root `.qrscan-studio`, source tabs Image/Camera, `#qrscan-file`, `.qrscan-camera-start`, `.qrscan-camera-stop`, `.qrscan-result`, `.qrscan-raw`, `.qrscan-copy`.

**Steps:**
- [x] RED unit tests: ZXing Wi-Fi parse with escaped `;,:,\\`, hidden/nopass, URL allowlist, javascript/data URLs classified text, email/phone/sms/text, dimension scaling bounds.
- [x] Implement pure payload/geometry modules; unit GREEN.
- [x] Implement image decoder using shared image IO + jsQR and camera start/scan/stop lifecycle; build studio with contextual result, copy, Wi-Fi fields, errors and scoped CSS.
- [x] Add Playwright spec with generated QR PNGs (URL, Wi-Fi, text, malicious scheme), no-QR/corrupt/wrong-type errors, camera mocked denied/unavailable start flow, copy, reset, mobile fit.

## Task 3: Full localization and docs

**Files:** all `src/i18n/locales/*.ts`, `README.md`, docs privacy/security notes as needed.

**Steps:**
- [x] Freeze English keys; run `pnpm test -- tests/unit/i18n.test.ts` to list missing locale keys.
- [x] Dispatch disjoint locale batches (2–3 locales per agent) with English source and strict instructions: match key order, placeholders, technical tokens, preserve existing locale style.
- [x] Run `node scripts/validate-locales.mjs` and full unit i18n tests; fix any parity/placeholder errors.
- [x] Update README tool table and privacy/security notes for new local-only tools.

## Task 4: Integration, E2E updates, full gate and review

**Steps:**
- [x] Update hard-coded seven-tool/13-route/390-page expectations across unit and e2e tests to ten tools/16 routes/480 pages; update home, discovery, responsive, a11y, site, pages specs and manifest expectations.
- [x] Run unit suite, lint, typecheck; fix all issues.
- [x] Build, run targeted new-tool E2E plus full `pnpm test:e2e`; fix integration/layout/a11y failures.
- [x] Run fresh whole-branch review against spec, address Important findings with tests.
- [x] Re-run all gates and record exact results; no push.

# EpixTools — Ten More Client-Side Tools Design

**Date:** 2026-12-26
**Status:** Approved by the owner's request to add the ten proposed tools

## Intent

Grow EpixTools from twenty to thirty fully client-side tools. Every new tool
runs in the browser, fits the warm optical-glass studio UI, works in all 30
locales including RTL, and ships real local output. No backend, upload,
account, analytics input, or new runtime dependency is added.

## Shared constraints

- No native color, date, time, or select pickers. Reuse `ColorPicker`,
  `DateTimePicker`, `SelectControl`, segmented controls, and hidden file inputs
  behind styled dropzones.
- Pure engines live under `src/lib/<tool>/` with Vitest coverage. Browser
  helpers reuse the shared 25 MiB raster pipeline and release decoded images.
- 30 locale catalogs stay in sync; placeholders and technical tokens survive
  translation. New keys are appended in the same order in every catalog.
- Only public YouTube thumbnail requests use the network. All ten new tools
  make zero network requests.
- New tools are compact cards with `isNew: true`; the previous twenty become
  `isNew: false`. Total catalog: 30 tools, 36 routes, 1,080 localized pages.

## Registry additions

| id | slug | category | icon |
| --- | --- | --- | --- |
| `url` | `url-encoder` | developer | link |
| `case` | `text-case-converter` | developer | case |
| `counter` | `word-counter` | developer | counter |
| `age` | `age-calculator` | display | age |
| `unit` | `unit-converter` | display | unit |
| `jwt` | `jwt-decoder` | developer | jwt |
| `csv` | `csv-json-converter` | developer | csv |
| `rotate` | `rotate-image` | images | rotate |
| `palette` | `image-palette` | images | palette |
| `gradient` | `css-gradient-generator` | developer | gradient |

New tags: `url`, `query`, `case`, `unicode`, `counter`, `stats`, `age`,
`duration`, `calculator`, `unit`, `length`, `temperature`, `jwt`, `token`,
`csv`, `data`, `rotate`, `flip`, `palette`, `extract`, `css`, `gradient`.
Each tool declares at least four unique declared tags. Metadata, how-to, four
tips, privacy note, and three FAQs are provided for each tool.

## Tool contracts

### URL Encoder & Decoder (`src/lib/url/url.ts`)

- `UrlMode = 'component' | 'full'`; `encodeUrl(text, mode)` and
  `decodeUrl(text, mode)`; component mode uses `encodeURIComponent` /
  `decodeURIComponent`, full mode uses `encodeURI` / `decodeURI`.
- Reject input over 100,000 characters and malformed percent escapes with
  `UrlError`. Empty input yields empty output. UI offers mode segmented
  control, swap action, copy, and live output, with no network access.

### Text Case Converter (`src/lib/case/case.ts`)

- `CASE_MODES = ['upper', 'lower', 'title', 'sentence', 'camel', 'pascal',
  'snake', 'kebab']`; `convertCase(text, mode): string`.
- Unicode-aware words, Vietnamese diacritics, camel/acronym boundaries,
  punctuation preserved for title/sentence. Input bounded to 200,000
  characters. UI offers mode buttons, copy, clear, and statistics.

### Word & Character Counter (`src/lib/counter/counter.ts`)

- `countText(text, { locale?, wordsPerMinute? }): TextStats` with grapheme
  characters, characters without spaces, words, sentences, paragraphs, lines,
  and reading minutes. Uses `Intl.Segmenter` when available with grapheme and
  word-safe fallbacks. Input bounded to 500,000 characters.
- UI updates counts as text is typed; shows a stats grid and reading time.

### Age & Date Duration Calculator (`src/lib/age/age.ts`)

- Calendar dates use `CalendarDate { year, month, day }` and UTC ordinals to
  avoid DST drift. Exports `parseCalendarDate`, `formatCalendarDate`,
  `diffCalendarDates(start, end)`, `ageOn(birth, asOf)`, and
  `addDuration(date, { years, months, days }, direction)`.
- Add/subtract clamps month ends and leap days; start must not exceed end for
  difference; birth must not be after as-of date. Dates are bounded to years
  1–9999. UI has Age, Date difference, and Add/subtract modes, custom
  DateTimePicker date selection in UTC, text `YYYY-MM-DD` fields, and copy.
- `AgeError` codes: `invalid`, `future`, `order`, `overflow`.

### Unit Converter (`src/lib/unit/unit.ts`)

- Categories: length, mass, temperature, area, volume, speed, data.
  `UNITS`, `convertUnit(value, category, fromId, toId)`, `UNITS_BY_CATEGORY`.
- Exact factor tables; temperature uses Celsius/Fahrenheit/Kelvin formulas.
  Data distinguishes decimal KB/MB/GB/TB from binary KiB/MiB/GiB/TiB.
  Unknown units, category mismatch, or non-finite values throw `UnitError`.
- UI uses segmented category selector, `SelectControl` unit pickers, numeric
  input, swap, copy, and localized number formatting. Symbols are used for
  units to stay language-neutral.

### JWT Decoder (`src/lib/jwt/jwt.ts`)

- `decodeJwt(token): DecodedJwt` accepts an optional `Bearer ` prefix, requires
  three Base64URL segments, strict UTF-8 and JSON, object header and payload,
  and bounds input to 50,000 characters. Returns pretty JSON strings, parsed
  objects, and the signature string. `JwtError` codes: `empty`, `too-large`,
  `format`, `base64`, `utf8`, `json`, `header`, `payload`.
- `readNumericDate(payload, claim)` reads `exp`, `iat`, or `nbf` as finite
  numeric seconds. UI displays header, payload, claims with UTC/local dates
  and expiry status, copy buttons, and a prominent notice that the signature
  is not verified and tokens are decoded locally.

### CSV ↔ JSON Converter (`src/lib/csv/csv.ts`)

- `CsvDelimiter = ',' | ';' | '\t' | '|'`; `parseCsv`, `serializeCsv`,
  `detectDelimiter`, `csvToJson`, `jsonToCsv`; bounded to 1,000,000
  characters, 50,000 rows, 200 columns. RFC 4180 quoting, escaped quotes,
  embedded newlines, CRLF/LF, BOM handling, blank-line skipping, and clear
  `CsvError` codes (`empty`, `too-large`, `quote`, `rows`, `columns`, `json`,
  `json-shape`, `no-data`).
- CSV → JSON uses the first row as header by default, makes empty/duplicate
  keys safe, and keeps values as strings. JSON → CSV accepts an array of
  objects, unions keys in first-seen order, serializes nested values as
  compact JSON, and outputs CRLF with trailing newline.
- UI has direction segmented control, delimiter `SelectControl`, header
  checkbox, action, output area, copy, and real `.json`/`.csv` download.

### Rotate & Flip Image (`src/lib/rotate/rotate.ts`)

- `RotateDegrees = 0 | 90 | 180 | 270`; `rotatedDimensions`,
  `rotateFilename`, `RotateError`, and `rotateImageFile(file, options)`
  accepting rotation, horizontal/vertical flip, format, and quality.
- Validates JPG/PNG/WebP up to 25 MiB with the shared pipeline; canvas applies
  clockwise rotation then output-space flips, fills white for JPEG, outputs
  real PNG/JPEG/WebP blobs, and releases the decoded source. UI offers
  rotation segmented control, flip toggles, output format/quality controls,
  preview, apply, metadata, and download.

### Image Color Palette Extractor (`src/lib/palette/palette.ts`)

- `extractPalette(rgba, options)` performs deterministic median-cut
  quantization over opaque sampled pixels, ignoring alpha below 128. Accepts
  2–8 colors (default 5), returns hex/rgb/hsl, population share, and throws
  `PaletteError('empty' | 'invalid')` for no opaque pixels or bad bounds.
- `extractPaletteFromFile(file, count)` validates/decode via the shared raster
  pipeline, downsamples to at most 256 px per side, reads pixels locally, and
  releases resources. UI has dropzone, preview, count slider, extract action,
  swatch cards with copy, copy CSS variables, and error/empty states.

### CSS Gradient Generator (`src/lib/gradient/gradient.ts`)

- Types: `GradientKind = 'linear' | 'radial' | 'conic'`; stops with id,
  color, position 0–100; `GRADIENT_PRESETS`.
- `buildGradientCss(config)` validates opaque HEX colors, clamps/sorts stop
  positions, produces CSS and a matching preview value; `addStop`, `removeStop`,
  `updateStop` helpers are pure and deterministic. Default is a three-stop
  linear gradient at 135deg.
- UI uses `ColorPicker` for each stop, range sliders for angle/positions,
  kind segmented control, add/remove stop (2–6), presets, live preview, copy
  CSS, and reset. No unsafe HTML injection; CSS is escaped React text.

## Integration and verification

- Register tools, icons, step icons, `TOOL_FAQ_COUNTS`/`TOOL_TIP_COUNTS`.
- Add all English keys before studios; generate 29 locale blocks from a
  single catalog script, then validate placeholders and technical tokens.
- Wire all ten studios in `ToolPage.astro`; add manifest shortcuts and update
  README, PRIVACY, SECURITY, and test matrices (30 tools / 36 routes / 1,080
  pages).
- Add Vitest suites for every engine and Playwright coverage for every tool,
  including real downloads, errors, 320 px layout, RTL, and accessibility.
- Gate: `pnpm lint`, `pnpm typecheck`, `pnpm test`, locale validator,
  `pnpm build`, `pnpm test:e2e`.

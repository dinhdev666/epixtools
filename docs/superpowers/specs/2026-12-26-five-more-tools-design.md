# EpixTools — Five More Client-Side Tools Design

**Date:** 2026-12-26
**Status:** Approved by the owner's instruction to add the five proposed tools

## Intent

Grow EpixTools from ten to fifteen tools with an Image Converter, Password &
Passphrase Generator, JSON Formatter & Validator, EXIF Viewer & Remover, and
Color Converter. Every tool runs entirely in the browser. GitHub Pages hosts
only static output; there is no backend, runtime API, upload, account, or
server-side processing.

## Non-goals

- No backend, serverless function, upload, cloud storage, accounts, ads, or new
  third-party requests.
- No new runtime dependency. The tools use existing dependencies, Web Crypto,
  Canvas, Clipboard, and local Blob downloads.
- No YouTube video/audio downloading or changes to existing YouTube scope.
- No HEIC/AVIF/SVG conversion; raster input stays JPG/PNG/WebP up to 25 MiB.
- No password storage, history, breach lookup, or network strength service.
- No remote geocoding, maps, or EXIF lookup service.
- No alpha-channel color editing; color conversion covers HEX, RGB, and HSL.

## Shared integration

- Registry order adds `convert`, `password`, `json`, `exif`, `color`.
- Slugs: `image-converter`, `password-generator`, `json-formatter`,
  `exif-viewer`, `color-converter`.
- Categories: convert and exif use `images`; password uses `generators`; json
  and color use `developer`.
- New compact cards are `isNew: true`; the previous eight compact tools become
  `isNew: false`. The three featured bento tools stay unchanged.
- Every new tool has complete English copy, all 29 translated catalogs, static
  routes, real local outputs, accessible live status, and a manifest shortcut.
- All five new tools use one shared scoped stylesheet so the UI stays consistent
  and does not duplicate large per-tool CSS files.

## Image Converter

**Route:** `/tools/image-converter/` · **Studio:** `ConvertStudio` ·
**Engine:** `src/lib/convert/convert.ts`.

- One JPG/PNG/WebP source up to 25 MiB. Shows source format, dimensions, and
  size. Target choices are PNG, JPEG, and WebP, excluding the detected source
  format. Default is WebP unless the source is WebP, then PNG.
- Quality 40–100 is shown for JPEG/WebP targets and ignored for PNG. JPEG fills
  transparency white; PNG/WebP keep alpha. Dimensions stay unchanged.
- Output is a real locally re-encoded Blob with a sanitized descriptive filename.
  Shows a preview, result format, and original/output sizes. Re-encoding removes
  embedded metadata such as EXIF/GPS.
- Pure exports: `CONVERT_QUALITY_MIN`, `CONVERT_QUALITY_MAX`,
  `defaultConvertTarget(source)`, `convertFilename(name, format)`,
  `convertImageFile(file, { format, quality })`.

## Password & Passphrase Generator

**Route:** `/tools/password-generator/` · **Studio:** `PasswordStudio` ·
**Engine:** `src/lib/password/password.ts`.

- Two modes: Password and Passphrase. Password options: length 8–128 (default
  20), lowercase, uppercase, numbers, symbols, exclude ambiguous characters.
  Passphrase options: 4–20 words (default 8), separator, capitalize words,
  append a random digit.
- Randomness comes only from `crypto.getRandomValues` with rejection sampling
  to avoid modulo bias. A missing secure RNG is an explicit error; never fall
  back to `Math.random`.
- Passwords contain at least one character from every selected class. At least
  one class must be enabled, and length must fit every selected class.
- Built-in word list has 256 unique lowercase English words (8 bits per word).
  Passphrase entropy is `wordCount × 8` plus `log2(10)` when a digit is added.
- Shows generated secret only in component state, strength/entropy estimate,
  show/hide toggle, regenerate, and copy with fallback. No storage or logging.
- Pure exports: `generatePassword`, `generatePassphrase`, `secureRandomInt`,
  `estimatePasswordEntropy`, `estimatePassphraseEntropy`, `classifyStrength`,
  `PASSWORD_SYMBOLS`, `PASSPHRASE_WORDS`.

## JSON Formatter & Validator

**Route:** `/tools/json-formatter/` · **Studio:** `JsonStudio` ·
**Engine:** `src/lib/json/format.ts`.

- Input is validated as strict JSON, up to 2,000,000 characters and nesting
  depth 512. Pretty-printed output is capped at 4,000,000 characters and aborts
  before further allocation so small deeply nested inputs cannot exhaust memory.
  A leading UTF-8 BOM is accepted. Empty or whitespace-only input is reported
  separately.
- Format produces 2- or 4-space indentation; Minify removes insignificant
  whitespace; Validate returns a success report without changing the text.
  Both transforms reprint validated lexical tokens, so number literals, escape
  sequences, duplicate keys, key order, and large integers are preserved
  exactly instead of being rounded through `JSON.parse`/`JSON.stringify`.
- Invalid JSON reports a 1-based line and column from a deterministic strict
  grammar scanner, not from browser-specific `JSON.parse` wording.
- Copy and `.json` download produce real text/Blob outputs. Rendering uses
  textareas only; input is never interpreted as HTML.
- Pure exports: `MAX_JSON_CHARS`, `MAX_JSON_DEPTH`, `JsonFormatError`,
  `locateJsonError(text)`, `formatJson(text, { mode, indent })`.

## EXIF Viewer & Remover

**Route:** `/tools/exif-viewer/` · **Studio:** `ExifStudio` ·
**Engines:** `src/lib/exif/exif.ts`, `src/lib/exif/strip.ts`.

- Accepts JPG/PNG/WebP up to 25 MiB. JPEG EXIF (APP1/TIFF, IFD0, Exif SubIFD,
  GPS IFD) is parsed locally with strict bounds checks and no recursion into
  untrusted offsets. PNG/WebP metadata is not interpreted; the UI says EXIF is
  read from JPEG and those formats can still be cleaned.
- Displays only present fields: camera, lens, date taken, exposure, aperture,
  ISO, focal length, software, and GPS coordinates. GPS is shown as decimal
  degrees with hemisphere; there is no map, reverse geocoding, or network call.
- Removal decodes through the shared raster pipeline (honoring orientation),
  draws the full image onto a fresh canvas, and re-encodes in the source format.
  This strips EXIF/GPS and other embedded metadata while preserving visible
  pixels and alpha (JPEG fills alpha white). JPEG/WebP use quality 92.
- The UI discloses that cleaning re-encodes the image and may change lossy
  quality or file size. Download is available only after real clean bytes exist.
- Pure exports: `parseExif(bytes)`, `readExifFields(bytes)`, `ExifField`,
  `ExifMetadata`; `stripMetadataFilename(name, format)`,
  `stripImageMetadata(file)`.

## Color Converter

**Route:** `/tools/color-converter/` · **Studio:** `ColorStudio` ·
**Engine:** `src/lib/color/color.ts`.

- One input accepts HEX (`#RGB`/`#RRGGBB`, optional `#`), `rgb(r,g,b)` (commas
  or spaces), and `hsl(h,s%,l%)` (commas or spaces, optional `deg`/`%`).
  RGB channels must be integers 0–255; saturation/lightness 0–100; hue wraps.
  Alpha formats are rejected with a clear validation message.
- Live preview plus HEX, RGB, and HSL outputs with individual copy buttons and
  fallback. A native color picker can supply a new HEX value. The default
  sample is `#E76F51` so the conversion is useful immediately.
- Pure exports: `parseColor`, `parseHex`, `parseRgb`, `parseHsl`, `rgbToHex`,
  `hexToRgb`, `rgbToHsl`, `hslToRgb`, `formatRgb`, `formatHsl`.

## Review focus

1. Generated secrets use Web Crypto only, contain every selected class, and
   never touch storage, URLs, analytics, or logs.
2. Malformed JSON, deep nesting, and oversized input return specific bounded
   errors without hanging or producing misleading output.
3. Malformed EXIF offsets/counts never throw uncaught or read out of bounds;
   GPS values are bounded and displayed as inert text; clean output really has
   no APP1/Exif bytes and still decodes.
4. Image conversion preserves dimensions, transparency where supported, fills
   JPEG transparency white, and produces real non-empty bytes.
5. All new studios fit 320 px/RTL, expose labels and live status, and all 30
   catalogs mirror English keys and placeholders.

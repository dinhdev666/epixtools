# EpixTools — Three More Browser Tools Design

**Date:** 2026-12-24
**Status:** Approved by the owner's instruction to add the three proposed tools

## Intent

Grow EpixTools from seven to ten client-side tools by adding a QR Code Scanner, a
Favicon & App Icon Generator, and a Base64 Encoder & Decoder. Each tool must be
genuinely useful on its own, keep all inputs on the device, fit the existing
warm-glass studio UI, and work in all 30 locales including RTL layouts.

## Non-goals

- No backend, uploads, accounts, analytics changes, ads, or new third-party requests.
- No QR generation changes and no YouTube video/audio scope changes.
- No live camera relay, QR auto-opening, automatic Wi-Fi joining, or stored history.
- No SVG or AVIF input for the favicon tool; raster input stays JPG/PNG/WebP up to 25 MiB.
- No new runtime dependency except promoting the already-installed `jsqr` to `dependencies`.

## Shared integration

- Registry order becomes: `qr`, `compress`, `youtube`, `md5`, `crop`, `resize`, `dpi`,
  `qrscan`, `favicon`, `base64`.
- New slugs: `qr-code-scanner`, `favicon-generator`, `base64-encoder`.
- New icons: `scan` (ScanLine), `favicon` (AppWindow), `base64` (Braces).
- Categories: `qrscan` and `favicon` use `images`; `base64` uses `developer`.
- New tags: `scan`, `camera`, `decode`, `favicon`, `icon`, `ico`, `base64`, `encode`, `text`.
- New tools are compact cards with `isNew: true`; the previous four compact tools become
  `isNew: false` so "New tools" on Home shows the latest three.
- Every new tool ships complete English copy, all 29 translated catalogs, static
  routes derived from the registry, localized metadata/hreflang, and real downloads.

## QR Code Scanner

**Slug:** `/tools/qr-code-scanner/` — **Studio:** `QrScanStudio`.

- Two explicit sources: image upload/drop and live camera. No upload, no frame storage.
- Image input accepts JPG/PNG/WebP up to 25 MiB through the shared image decoder.
  Transparent pixels are painted white before decoding. Large images are scaled to a
  bounded decode size.
- Camera starts only after an explicit button click, requests
  `getUserMedia({video:{facingMode:'environment'},audio:false})`, scans with `jsqr`,
  stops all tracks on success, stop, source switch, or unmount. Missing API, denied
  permission, and start failure show distinct localized errors.
- Pure payload classifier returns `url | wifi | email | phone | sms | text`. Only
  `http:`/`https:` URLs get an "Open link" action; other schemes stay text. Wi-Fi
  parser handles the ZXing `WIFI:` format produced by the QR generator, including
  escaped values and hidden flags, and displays SSID/password/security.
- Result panel shows kind, raw content, copy action with fallback, and contextual
  Wi-Fi fields. "Scan another" clears the result and camera.

**Pure module:** `src/lib/qrscan/payload.ts` — `parseWifiPayload(raw)`,
`classifyQrPayload(raw)`. Geometry: `src/lib/qrscan/geometry.ts` — `fitDecodeDimensions`.
Browser helpers: `src/lib/qrscan/decode.ts` — `decodeQrImageFile(file)`,
`decodeQrFromMediaFrame`; `src/lib/qrscan/camera.ts` — camera constraints, error mapping and
track stopping; camera scan lifecycle lives in `QrScanStudio`.

## Favicon & App Icon Generator

**Slug:** `/tools/favicon-generator/` — **Studio:** `FaviconStudio`.

- Input JPG/PNG/WebP up to 25 MiB via `src/lib/image/io.ts`; two fit choices:
  `contain` (whole image, transparent padding) and `cover` (center-crop to square).
- Generates PNG icons at 16, 32, 48, 180, 192, 512 pixels using local canvas, plus a
  multi-image `favicon.ico` embedding the 16/32/48 PNG payloads.
- Shows generated previews, an HTML `<head>` snippet with copy fallback, and a real
  `.zip` containing the six PNGs, `favicon.ico`, and `snippet.txt`. A generated icon
  is viewable/downloadable via the ZIP; no server round trip.
- Pure modules: `src/lib/favicon/favicon.ts` with `FAVICON_SIZES`,
  `planSquareDraw(width,height,size,fit)`, `buildIco(entries)`, `faviconFiles()`,
  `buildFaviconSnippet()`. Browser rendering: `src/lib/favicon/render.ts` using the shared
  decode/encode pipeline and `buildResultsZip`.
- Rejects wrong type, oversized, corrupt, and undecodable images with specific errors;
  keeps the previous valid result only when generation succeeds.

## Base64 Encoder & Decoder

**Slug:** `/tools/base64-encoder/` — **Studio:** `Base64Studio`.

- Mode tabs Text/File and operation tabs Encode/Decode.
- Text encode converts UTF-8 to standard Base64. Text decode accepts standard and
  URL-safe Base64, ignores ASCII whitespace, tolerates omitted padding, rejects invalid
  characters/length, and reports invalid UTF-8 separately.
- File encode accepts any local file up to 25 MiB and outputs standard Base64 that can
  be copied or downloaded as `.txt`. File decode accepts a Base64 text file, outputs a
  downloadable binary file; filename is editable and sanitized, default derived safely
  from the input name.
- Copy uses Clipboard API with legacy fallback; downloads use local Blob URLs. Empty
  state, errors, success, and copy feedback are announced.
- Pure module: `src/lib/base64/base64.ts` with `MAX_BASE64_FILE_BYTES`,
  `Base64Error`, `encodeUtf8ToBase64`, `decodeBase64ToUtf8`, `bytesToBase64`,
  `base64ToBytes`, `encodedFilename`, `decodedFilename`, `sanitizeDecodedName`.

## Review focus

1. Malicious QR text such as `javascript:` must never become a clickable action; it
   renders only as escaped text.
2. Camera streams and object URLs must stop/revoke on every exit path, including
   source switches and unmount.
3. Invalid Base64, bad padding, oversized files, and non-UTF-8 decoded bytes must
   surface specific errors and never produce false success.
4. Non-square, transparent, and tiny source images must generate valid PNG/ICO/ZIP
   bytes with correct dimensions and alpha.
5. Long translated labels and studio controls must not overflow at 320/390 px or in
   RTL locales; all 30 catalogs keep exact key parity and placeholders.

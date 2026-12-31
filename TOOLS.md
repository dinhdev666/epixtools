# EpixTools Tools

All fifty-three tools run locally in your browser. This catalog groups them by the same categories used in the [live Tools directory](https://epixtools.com/tools/).

## Generators

| Tool | What it does |
| --- | --- |
| **QR Code Generator** | Text/URL and Wi-Fi payloads, four palettes plus custom colors, square/rounded/dots modules, error-correction levels, optional centered logo, 512/1024/2048 px PNG and standalone SVG export. |
| **Password & Passphrase Generator** | Creates random passwords (8–128 characters) or passphrases of 4–20 words (default 8) with Web Crypto randomness and rejection sampling. Shows an entropy estimate, copy fallback, and never stores or transmits the secret. |
| **UUID Generator** | Generates 1–250 UUID v4 (random) or UUID v7 (time-ordered) values with Web Crypto. Supports uppercase formatting, copy-all, and `.txt` download without storing identifiers. |
| **Barcode Generator** | Generates Code 128 and EAN-13 barcodes as downloadable SVG or PNG. |

## Images

| Tool | What it does |
| --- | --- |
| **QR Code Scanner** | Decodes QR codes from JPG/PNG/WebP images or an explicit camera session, locally with `jsqr`. Shows links, text, email, phone, SMS and Wi-Fi details; only http/https links become clickable. |
| **Image Compressor** | Batch JPG/PNG/WebP compression. Quality 40–95, max width presets, WebP/JPEG/PNG output, before/after sizes, ZIP download. Up to 20 files, 25 MiB each. |
| **Image Cropper** | Free and fixed aspect-ratio cropping with drag handles or exact pixel fields; PNG/JPEG/WebP output up to 25 MiB input. |
| **Image Resizer** | Width/height resizing with ratio lock, percentage presets, quality controls and safe output limits. |
| **Favicon Generator** | Turns a JPG/PNG/WebP image into six PNG sizes (16–512 px), a multi-size `favicon.ico`, an HTML snippet, and a ZIP pack. Supports transparent fit or center-crop fill. |
| **Image Converter** | Converts JPG, PNG, and WebP images to another raster format locally. Keeps dimensions and transparency where supported, offers JPEG/WebP quality 40–100, and downloads the real re-encoded file. |
| **EXIF Viewer & Remover** | Reads JPEG camera, lens, exposure, date, software, and GPS fields locally, then redraws and re-encodes JPG/PNG/WebP in the same format to remove EXIF/GPS metadata. |
| **Rotate & Flip Image** | Rotates JPG/PNG/WebP images by 0°, 90°, 180°, or 270°, flips horizontally/vertically, chooses output format and quality, and downloads a real re-encoded file. |
| **Image Color Palette Extractor** | Extracts 2–8 dominant colors from an image with deterministic median-cut sampling and returns HEX, RGB, HSL, share, and copyable CSS variables. |
| **Image Watermark** | Adds text or logo watermarks to JPG/PNG/WebP images locally with position, opacity, and size controls. |
| **Blur or Pixelate Image** | Selects a rectangular region and blurs or pixelates it locally for privacy before export. |
| **Image Collage Maker** | Combines 2–9 images into a configurable grid collage and exports PNG or JPEG. |
| **Image to PDF** | Converts multiple images into a real multi-page PDF with A4/Letter page sizes and margins. |
| **SVG to PNG Converter** | Sanitizes pasted or uploaded SVG locally and rasterizes it to a PNG at a chosen width. |
| **PDF Toolkit** | Merges PDFs and extracts, reorders, deletes, or rotates pages locally. Rejects encrypted PDFs; up to 20 files, 25 MiB each, 500 pages. |

## Media

| Tool | What it does |
| --- | --- |
| **YouTube Thumbnail Downloader** | Extracts a video ID from most public YouTube URL forms, probes public `i.ytimg.com` thumbnails, and downloads the best available size as JPG. No video or audio download. |

## Developer

| Tool | What it does |
| --- | --- |
| **Base64 Encoder & Decoder** | UTF-8 text and local file encoding/decoding, standard and URL-safe Base64 input, copy fallback, and real text/binary downloads up to 25 MiB. |
| **JSON Formatter & Validator** | Formats with 2/4 spaces, minifies, or validates strict JSON up to 2,000,000 characters and 512 nesting levels, with a 4,000,000-character pretty-output cap. Reports line/column errors, preserves numeric/string lexemes exactly, and offers copy or `.json` download. |
| **Color Converter** | Converts opaque HEX, RGB, and HSL values with a live swatch and a custom warm-glass color picker. Rejects alpha syntax and provides per-format copy buttons. |
| **Color Contrast Checker** | Evaluates opaque foreground/background colors against WCAG AA and AAA for normal and large text, previews both sizes, swaps colors, and suggests the closest accessible text color. |
| **Unix Timestamp Converter** | Converts seconds or milliseconds (with Auto detection) to ISO 8601 UTC, UTC/local date-time, weekday, Unix seconds, and milliseconds. Includes current time and a custom calendar/time picker with local or UTC mode. |
| **SHA-256 & SHA-512 Hash Generator** | Generates Web Crypto SHA-1 (weak, legacy), SHA-256, SHA-384 or SHA-512 checksums from UTF-8 text or any local file up to 25 MiB, with copy feedback and optional expected-checksum comparison. |
| **Text Diff Checker** | Compares two texts by lines or word tokens with a bounded LCS diff. Shows added, removed, and unchanged counts, highlights additions/deletions, supports swap/clear, and copies or downloads a plain-text report. |
| **URL Encoder & Decoder** | Percent-encodes and decodes query components or full URLs locally, including UTF-8 text, spaces, and reserved characters, with specific malformed-escape errors. |
| **Text Case Converter** | Converts Unicode text between UPPERCASE, lowercase, Title Case, Sentence case, camelCase, PascalCase, snake_case, and kebab-case as you type. |
| **Word & Character Counter** | Counts grapheme characters, characters without spaces, words, sentences, paragraphs, lines, and estimated reading time with locale-aware `Intl.Segmenter` rules. |
| **JWT Decoder** | Decodes a JWT header, payload, signature segment, and registered claims locally, with readable time claims and optional in-memory HMAC signature verification for HS256/HS384/HS512; unverified claims stay clearly labelled. |
| **CSV ↔ JSON Converter** | Converts CSV to JSON and a JSON array of objects to CSV with RFC 4180 quoting, delimiter choice, safe headers, copy, and real `.json`/`.csv` downloads. |
| **CSS Gradient Generator** | Builds linear, radial, and conic gradients with 2–6 editable stops, custom color pickers, angle/position controls, presets, live preview, and copyable CSS. |
| **Regex Tester** | Tests JavaScript regular expressions locally with flags, highlighted matches, capture groups, and bounded input. |
| **URL Parser** | Breaks a URL into protocol, host, port, path, hash, and editable query parameters, then rebuilds the final URL. |
| **Slug Generator** | Turns Unicode text, including Vietnamese diacritics, into clean URL slugs with separator and length options. |
| **Line Tools** | Sorts, deduplicates, trims, removes blank lines, reverses, and numbers text lines locally. |
| **HTML Entity Encoder & Decoder** | Encodes and decodes common HTML entities and numeric character references. |
| **Number Base Converter** | Converts arbitrary-precision integers between binary, octal, decimal, hexadecimal, and bases 2–36. |
| **Cron Expression Explainer** | Validates five-field cron expressions, explains each field, and previews the next run times. |
| **HMAC Generator** | Computes HMAC-SHA-256/384/512 over local text or files with Web Crypto and hex/Base64 output. |
| **CSS Box Shadow Generator** | Builds multi-layer CSS box shadows with live preview and copyable declarations. |
| **CSS Border Radius Generator** | Builds rounded-corner CSS with live preview, linked or per-corner controls, and copyable declarations. |
| **Color Scheme Generator** | Generates complementary, analogous, triadic, split-complementary, and monochromatic palettes from a base color. |
| **Color Blindness Simulator** | Simulates protanopia, deuteranopia, tritanopia, and achromatopsia for chosen colors. |
| **MD5 Hash Generator** | Text and local-file MD5 checksums with incremental file reading and copy feedback. |
| **Markdown Editor** | Writes and previews GitHub-flavored Markdown safely, blocks remote images by default, and exports sanitized HTML, Markdown, or plain text. |

## Display

| Tool | What it does |
| --- | --- |
| **Age & Date Duration Calculator** | Calculates exact age, the calendar duration between two dates, or adds/subtracts years, months, and days with month-end and leap-year clamping. |
| **Unit Converter** | Converts length, mass, temperature, area, volume, speed, and data units, distinguishing decimal KB/MB/GB/TB from binary KiB/MiB/GiB/TiB. |
| **Date Difference Calculator** | Calculates day/week/month/year differences, business days, and date shifts with strict calendar math. |
| **Loan Calculator** | Estimates loan payments, total interest, amortization, and compound-interest projections locally. |
| **Screen DPI Checker** | Browser-reported pixel ratio/resolution plus optional bank-card or diagonal PPI estimation. |
| **Time Zone Converter & Meeting Planner** | Converts a date and time across IANA time zones, handles daylight-saving gaps/folds, and finds overlapping meeting hours locally. |

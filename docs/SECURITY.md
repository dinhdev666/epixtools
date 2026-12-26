# Security policy

EpixTools is a static site with no backend and no user accounts. The most valuable things to protect are visitors' local data and the integrity of the deployed site.

## Supported versions

Only the latest deployed version at `epixtools.com` receives fixes.

## Report a vulnerability

Please report suspected vulnerabilities privately to the repository owner (Phạm Văn Định) through GitHub's private vulnerability reporting on `dinhdev666/epixtools` rather than in a public issue. Include the affected page, reproduction steps, impact, and any suggested fix. You should receive a response as soon as practical.

## Scope and design controls

- **Client-only processing:** tool inputs (QR payloads, selected images, camera frames, text and files) stay in the browser; the only tool fetch is the documented public YouTube thumbnail request. There is no server API to attack.
- **QR rendering:** colors are strictly validated hex values; content is encoded by the `qrcode` library. Logos must be base64 PNG/JPEG/WebP data URLs up to 2 MiB (2,097,152 bytes). SVG exports escape content and do not embed remote resources.
- **QR scanning:** only JPG/PNG/WebP inputs up to 25 MiB are decoded; image and camera frames stay in memory, and camera tracks stop on completion, reset, source switch, or unmount. Decoded payloads are treated as untrusted text: only parsed `http:`/`https:` URLs get an open action, so `javascript:`, `data:`, and other schemes remain plain text. Wi-Fi details are display-only and never auto-join.
- **Favicon generation:** source validation and decoding reuse the shared image pipeline; generated canvas outputs are real local PNG/ICO/ZIP blobs. The internal ICO builder checks entry sizes (up to 256 px) and requires non-empty byte payloads, and only receives PNGs produced by the local canvas encoder.
- **Base64:** pure local conversion with strict alphabet/padding checks, a 25 MiB file cap, fatal UTF-8 validation for text decoding, and sanitized download filenames that strip path separators and control characters.
- **Image conversion:** source validation and decoding reuse the shared 25 MiB raster pipeline. Output dimensions equal the decoded source, JPEG fills transparency white, PNG/WebP retain alpha, quality is clamped to 40–100, and downloads contain real non-empty locally encoded bytes. Filenames are sanitized and decoded resources are always released.
- **Password generation:** `secureRandomInt` requires Web Crypto `crypto.getRandomValues` with rejection sampling; it never falls back to `Math.random` and throws on missing randomness. Length/word-count/character-class inputs are validated, generated secrets stay in component memory only, and copy is user-initiated.
- **JSON processing:** input is bounded to 2,000,000 characters and 512 nesting levels, and pretty-print output is capped at 4,000,000 characters with an immediate abort before further allocation. This prevents a small, deeply nested document from expanding into hundreds of megabytes of indentation. A strict local scanner reports deterministic line/column errors. Formatting and minification then reprint lexical tokens, changing only insignificant whitespace while preserving string and numeric lexemes exactly (including large integers, `-0`, and exponents such as `1e400`); no `JSON.parse`/`JSON.stringify` value round-trip can round or null them. Malformed or oversized input never reaches DOM HTML rendering. Output appears only in a read-only textarea or downloaded as JSON text.
- **EXIF parsing and removal:** JPEG marker walking and TIFF/IFD readers bounds-check every segment, offset, count, type size, and value length; cycles are rejected, values are capped at 4,096 bytes, and malformed files return empty metadata rather than throwing. GPS coordinates are validated and rendered as inert text with no geocoding request. Clean copies are produced only by redrawing to a fresh canvas and re-encoding locally, and preview object URLs are revoked.
- **Color converter:** HEX/RGB/HSL parsers accept only bounded opaque values; alpha forms are rejected rather than silently dropped. Output is rendered as escaped React text and the swatch uses a validated HEX background.
- **Contrast, UUID, timestamp and diff engines:** contrast math validates whole-number RGB channels and uses bounded sRGB luminance thresholds; UUID generation requires Web Crypto with no `Math.random` fallback and validates timestamps/counts; timestamp parsing accepts only decimal numeric input within the valid JavaScript Date range; text diff is bounded to 200,000 characters per side and 2,000 tokens per side with a fixed DP cell budget. All output is rendered as escaped text or `<ins>`/`<del>` elements, never raw HTML.
- **SHA hashing:** SHA-256/SHA-512 use Web Crypto `subtle.digest` on locally encoded text or files capped at 25 MiB. Oversized, unreadable, unsupported-algorithm, and missing-Web-Crypto cases return specific errors; no file bytes leave the browser.
- **Custom picker controls:** the portal modal traps focus, closes on Escape/backdrop, restores focus, and locks body scroll. ColorPicker maps pointer/keyboard changes to bounded HSV values and validates HEX input; DateTimePicker uses pure UTC calendar grids and bounded Hour/Minute/Second fields; SelectControl exposes combobox/listbox semantics with keyboard navigation. No native color/date/time/select popup or third-party widget is loaded.
- **Compression:** output filenames strip control characters and path separators; duplicates are deduplicated. Decoding failures are contained per file. No archive is extracted on a server.
- **YouTube tool:** input is parsed against an allowlist of YouTube hosts and an 11-character ID pattern; thumbnail URLs are built from that ID and fixed filenames on `i.ytimg.com`. Nothing else is fetched.
- **Always-on analytics:** enabled production builds load GTM container `GTM-NH2ZN8H6` automatically from `AnalyticsNotice` on mount, regardless of storage, prior choice, or acknowledgement. The ID is normalized and must match `GTM-[A-Z0-9]{4,20}` before the loader URL is created. The notice's single **Agree** button only hides the notice and stores `epixtools-analytics-notice=acknowledged`; there is no decline, cookie-clearing, revocation, or footer settings control, and the retired `epixtools-analytics-consent` key is ignored and removed on mount. `BaseLayout`'s inline `searchBoot` captures any free-text `q` parameters into `window.__epixtoolsInitialQuery`, removes them from the address before hydration or GTM, and the directory restores the captured term into its input while keeping later free-text terms only in component memory. The loader repeats `stripSearchTermFromUrl` before injecting GTM; if history sanitization fails it refuses to inject, and failed scripts remove themselves and their pending `dataLayer` marker. `<meta name="referrer" content="no-referrer">` keeps a search-bearing URL out of a later page's `document.referrer`/GA `page_referrer`. No GA4 API secret, measurement ID, or other credential belongs in this repository; the container's published tags control what runs. Treat GTM publish access as production code execution: enable 2FA on the Google account, limit and review access, audit tags/triggers/variables before publishing, and never read files, text, tool inputs, directory search terms, or form values in custom analytics code.
- **Dependencies:** pinned in `package.json` and `pnpm-lock.yaml`; `main` is protected by a pull-request rule. CI validates commit messages, all locale catalogs, lint, typecheck, unit tests, production build, and Playwright E2E.
- **Headers and third parties:** GitHub Pages controls response headers. Apart from the always-on Google Tag Manager loader, the site ships no third-party runtime scripts. Google Analytics can set the cookies listed in [PRIVACY.md](PRIVACY.md). No Content-Security-Policy is set in this repository, so the GTM allowlist is enforced by the application code, not a browser policy.

## Out of scope

- Denial of service against GitHub Pages or YouTube's CDN
- Issues in browsers or third-party services themselves
- Misconfiguration or unauthorized changes inside the owner's Google Tag Manager or Analytics accounts
- Social engineering or physical access
- Reports based only on automated scanner output without a practical impact

## Safe harbor

Good-faith research that respects visitors' data and avoids service disruption is welcome. Do not access other people's devices or data, and give reasonable time to fix an issue before disclosure.

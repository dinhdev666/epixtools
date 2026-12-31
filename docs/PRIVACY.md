# Privacy

EpixTools keeps files, tool inputs, and free-text directory searches out of Google Analytics. In production builds Google Analytics is always on, loads automatically, and never receives those inputs.

## What stays on the device

- **QR codes:** the text, URL, or Wi-Fi details you type are encoded into a QR matrix locally. Export happens on the device with the Canvas API or an SVG blob.
- **Image compression:** files are decoded, resized, and re-encoded in browser memory. They are never uploaded. Downloads and ZIP archives are assembled locally.
- **QR scanning:** images are decoded locally with `jsqr`. Camera access starts only when you press the camera button, frames are processed in memory and never uploaded or stored, and all tracks stop when scanning ends, you switch source, or you leave the page.
- **Image conversion and metadata removal:** selected images are decoded and redrawn on a fresh local canvas, then re-encoded as a Blob for download. JPEG EXIF fields and GPS coordinates are read from the local bytes and displayed only as text; there is no map, reverse geocoding, or location lookup. Re-encoding strips embedded metadata from the exported copy and never changes the original file.
- **Passwords and passphrases:** generated values come from `crypto.getRandomValues` with rejection sampling and exist only in React component memory while the tab is open. They are never written to storage, cookies, URLs, analytics, or logs, and disappear on refresh or navigation. There is no insecure `Math.random` fallback.
- **JSON and color utilities:** pasted JSON is scanned, parsed, and formatted in memory up to 2,000,000 input characters, 512 nesting levels, and a 4,000,000-character formatted-output safety cap. Color values and the custom color picker are handled locally. Copy uses the Clipboard API with a temporary-textarea fallback; downloads use local Blob URLs.
- **Contrast, UUIDs, timestamps, SHA and text diff:** contrast ratios are computed from opaque sRGB colors; UUID v4/v7 values use `crypto.getRandomValues`; timestamps are converted with JavaScript dates and localized with `Intl`; SHA-1/SHA-256/SHA-384/SHA-512 use Web Crypto on text or a local file up to 25 MiB; text-diff comparisons run in memory with bounded inputs. None of these tools sends inputs or results to EpixTools, analytics, or another service.
- **URL, text case, word counter, age, unit, JWT and CSV/JSON tools:** URL encoding/decoding, Unicode-aware case conversion, grapheme/word counting, calendar date math, unit conversion, JWT decoding, and CSV/JSON conversion all run in memory with bounded inputs. JWT decoding never fetches keys or treats decoded claims as trusted; optional HMAC verification uses a secret held only in component memory and local Web Crypto. Pasted text, URLs, tokens, dates, and tabular data are not uploaded, logged, stored, or sent to analytics.
- **Image rotation and palette extraction:** selected JPG/PNG/WebP images are decoded locally through the shared 25 MiB raster pipeline, transformed or downsampled for color sampling in browser memory, and released when finished. Rotated/flipped downloads are real locally re-encoded canvas Blobs; palette extraction ignores mostly transparent pixels and discards the image. Nothing is uploaded.
- **CSS gradient generator:** gradient types, colors, stops, and copied CSS stay in component memory; the custom color picker is local and no design data is persisted or transmitted.
- **New developer and text tools:** regex testing, URL parsing, slug generation, line operations, HTML entity encoding, number-base conversion, cron parsing, HMAC computation, CSS shadow/radius generation, color schemes, and color-blindness simulation run entirely in component memory. Inputs, secrets, matching groups, generated CSS, and colors are never uploaded, logged, or sent to analytics.
- **New image tools:** watermarking, region blur/pixelate, collage assembly, and image-to-PDF use local canvas and in-memory byte encoding through the shared 25 MiB raster pipeline. SVG-to-PNG sanitizes markup locally and rasterizes it without fetching external resources. Barcode generation builds SVG/PNG locally; date-difference and loan calculations run in memory. No input or output leaves the browser.
- **Custom controls:** color, date-time, and select pickers are rendered by the site itself with no native browser/OS picker popup, iframe, or third-party service. Picker state stays in component memory and does not track or persist selections beyond the tool's normal inputs.
- **PDF, Markdown and time zone tools:** PDF files are parsed and rewritten locally with `pdf-lib` in browser memory; encrypted PDFs are rejected and nothing is uploaded. Markdown rendering uses local `marked` plus DOMPurify in the browser; raw HTML is escaped, dangerous links are rejected, remote images stay inert links by default, and exports are generated locally. Time zone conversion and meeting planning use the browser's built-in `Intl` data, explicitly report DST gaps/folds, and never call a timezone API.
- **Other tools:** MD5 hashing, cropping, resizing, favicon generation, Base64 encoding/decoding, and screen measurements run locally too. Tool inputs and settings live in component memory and disappear on navigation or refresh.
- **Appearance preference:** stored as `epixtools-theme` in `localStorage` with a value of `light`, `dark`, or `system`.
- **Analytics notice acknowledgement:** when you press **Agree**, `localStorage['epixtools-analytics-notice']` is set to `acknowledged` so the notice stays hidden on later visits. This value is never consulted before loading analytics. The retired `epixtools-analytics-consent` key is ignored and removed when a page mounts. If storage is blocked, the theme still toggles for the current page, the notice returns on the next visit, and analytics still loads.

## What touches the network

The site is static. Opening a page fetches its HTML, styles, JavaScript, fonts, and icons from `epixtools.com` (or your local preview server during development).

The **YouTube Thumbnail Downloader** is the only tool that requests third-party data. When you submit a link, the browser loads candidate thumbnail images directly from YouTube's public image CDN (`i.ytimg.com`). That request exposes your IP address and browser headers to YouTube under its privacy policy, as any image embed would. EpixTools never sees the request. No video pages, audio, or video streams are fetched. Other tools make no third-party requests.

Google Analytics is the only other third-party browser request; it is described next.

## Always-on Google Analytics

When analytics is enabled (the default in production), EpixTools uses Google Tag Manager to load Google Analytics automatically so the owner can understand which pages and tools are visited and how people find the site.

- **Always on, with no opt-out control.** On page load, the site pushes the standard `gtm.start` event to `window.dataLayer` and adds one async script from `https://www.googletagmanager.com/gtm.js?id=GTM-NH2ZN8H6` (or the validated container configured at build time). Google Tag Manager then runs the published Google Analytics tag. Loading does not wait for a click or depend on stored values. The notice is informational: its only action is **Agree**, which hides it and records acknowledgement. Closing it, clearing storage, or previously choosing “Essential only” does not stop Google Analytics. There is no footer privacy settings control. If you do not agree to this use, do not use the site.
- **Directory searches stay private.** A shared `?q=` free-text term is captured into module memory and removed from the address by an inline module boot script before hydration, history listeners, or Google can observe it. The hero search passes its term through session history state instead of a GET `q` request, so searching from the home page does not put the term in a request URL. A shared `?q=` link still reaches the static host as the initial document request before the browser can scrub it, so static access logs may contain that initial query; Google Analytics receives only the cleaned address because capture runs before GTM. The Tools directory restores the captured term into its search field and keeps later free-text terms only in component memory, never in the address or URL history. Category and preset tag filters may remain in the URL. Every page also carries a `no-referrer` policy, so a search-bearing directory URL cannot pass its path or query through `document.referrer`/`Referer`; Google can still see the referring site when you arrive from an external site whose own policy sends it.
- **What Google may receive.** Pages viewed (with free-text directory search terms removed), referring site, approximate location derived from IP address, device and browser details, and interactions such as clicks. Google Analytics may set first-party cookies such as `_ga` and `_ga_*` (Google may also use `_gid`, `_gat*`, `_gcl_*`, `_gac_*`, or legacy `__utm*` names). Google processes analytics data under its own privacy policy and may process it in the United States and other countries. EpixTools receives aggregate reports, not your tool inputs.
- **What is never sent to analytics.** Files you select, images, camera frames, decoded QR content, QR text or Wi-Fi details, favicon sources, Base64 text or files, MD5 or SHA input text and files, screen measurements, generated passwords or passphrases, generated UUIDs, timestamps, URLs, text-case or counter input, dates, unit values, JWT tokens or decoded claims, CSV/JSON input or output, image palettes, gradient colors or CSS, text-diff inputs, JSON input or output, EXIF/GPS fields, color or contrast input, free-text directory search terms, and other tool inputs are not passed to analytics code. The GTM container must not add tags that read them.
- **Load failures stay contained.** The loader validates the container ID and sanitizes the address before injecting Google. If GTM fails to load, its script and pending `dataLayer` start marker are removed so the page continues normally. If the address cannot be parsed or history sanitization fails, the loader refuses to inject Google rather than expose a query parameter. A shared `?q=` link still reaches the static host as the initial document request; the query is scrubbed before GTM runs.

The owner must configure and publish the GA4 tag with its real `G-...` measurement ID in Google Tag Manager before reports contain data. Production builds enable the default container; development builds keep analytics off unless explicitly turned on. A build with `PUBLIC_ANALYTICS_ENABLED=false` renders no analytics notice or loader and never loads Google.

## What EpixTools does not do

- No accounts, ads, advertising identifiers, or remarketing pixels
- No session replay or error reporting beacons
- No analytics beyond the always-on Google Analytics integration described above; no other trackers
- No uploads, cloud storage, or server-side processing of tool inputs
- No selling of personal data; analytics reports are used only to understand site usage

## Children's privacy

EpixTools is not directed at children under 13 (or the minimum age required in your jurisdiction), and we do not knowingly collect their personal information. Tool content stays on the device.

## Contact

Questions about privacy can be sent to the address shown on the site's Contact page (`contact@epixtools.com` by default, configured in `src/config/site.ts`).

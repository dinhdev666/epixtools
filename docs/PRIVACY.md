# Privacy

EpixTools is built so that your files, tool inputs, and free-text directory searches stay out of analytics. Analytics is optional, off until you explicitly allow it, and never receives those inputs.

## What stays on the device

- **QR codes:** the text, URL, or Wi-Fi details you type are encoded into a QR matrix locally. Export happens on the device with the Canvas API or an SVG blob.
- **Image compression:** files are decoded, resized, and re-encoded in browser memory. They are never uploaded. Downloads and ZIP archives are assembled locally.
- **QR scanning:** images are decoded locally with `jsqr`. Camera access starts only when you press the camera button, frames are processed in memory and never uploaded or stored, and all tracks stop when scanning ends, you switch source, or you leave the page.
- **Other tools:** MD5 hashing, cropping, resizing, favicon generation, Base64 encoding/decoding, and screen measurements run locally too. Tool inputs and settings live in component memory and disappear on navigation or refresh.
- **Appearance preference:** stored as `epixtools-theme` in `localStorage` with a value of `light`, `dark`, or `system`.
- **Analytics choice:** if you choose an option, it is stored as `epixtools-analytics-consent` in `localStorage` with the value `granted` or `denied`. Nothing is written there before you choose. If storage is blocked, the theme still toggles for the current page and an explicit analytics grant applies only to that page view.

## What touches the network

The site is static. Opening a page fetches its HTML, styles, JavaScript, fonts, and icons from `epixtools.com` (or your local preview server during development).

The **YouTube Thumbnail Downloader** is the only tool that requests third-party data. When you submit a link, the browser loads candidate thumbnail images directly from YouTube's public image CDN (`i.ytimg.com`). That request exposes your IP address and browser headers to YouTube under its privacy policy, as any image embed would. EpixTools never sees the request. No video pages, audio, or video streams are fetched. Other tools make no third-party requests.

Optional analytics is the only other third-party browser request; it is described next.

## Analytics you choose to allow

When optional analytics is enabled (the default in production), EpixTools uses Google Tag Manager to load Google Analytics so the owner can understand which pages and tools are visited and how people find the site.

- **Off by default.** On a first visit, a banner offers **Allow analytics** and **Essential only**. Ignoring or closing the banner, choosing Essential only, storing an invalid value, or having blocked browser storage never requests GTM or Google Analytics. Only an explicit **Allow** can load it. Without a grant, no Google script runs and no `dataLayer` is created. If storage is blocked and you still click Allow, that grant applies only to the current page view: it is not persisted, and the next page asks again.
- **Only an explicit Allow loads it.** The site pushes the standard `gtm.start` event to `window.dataLayer` and adds one async script from `https://www.googletagmanager.com/gtm.js?id=GTM-NH2ZN8H6` (or the validated container configured at build time). Google Tag Manager then runs the published Google Analytics tag. No iframe or noscript fallback contacts Google before consent.
- **Directory searches stay private.** The Tools directory normally keeps a free-text `q` search term in the address so the filtered URL can be shared. Before GTM is injected, EpixTools removes any `q` parameter from the page address. While analytics is allowed, new free-text search terms typed in the Tools directory remain in component memory and are not written to the address or URL history. A header quick-search “See all” link can navigate to `/tools/?q=…`, but that destination removes `q` before GTM is injected and the directory then keeps the term in memory. If analytics was already allowed when you open a shared link, removal can happen before the directory reads the address, so the free-text term is not restored; category and tag filters are preset IDs, not free text, and may remain. Search still works locally, and granting mid-search keeps your current query and results on screen. Every page also carries a `no-referrer` policy, so navigating away from a search-bearing directory URL cannot pass that URL to analytics or another site through `document.referrer`/`Referer`; Google can still see the referring site when you arrive from an external site whose own policy sends it.
- **What Google may receive.** Pages viewed (with free-text directory search terms removed), referring site, approximate location derived from IP address, device and browser details, and interactions such as clicks. Google Analytics may set first-party cookies such as `_ga` and `_ga_*` (Google may also use `_gid`, `_gat*`, `_gcl_*`, `_gac_*`, or legacy `__utm*` names). Google processes analytics data under its own privacy policy and may process it outside Vietnam. EpixTools receives aggregate reports, not your tool inputs.
- **What is never sent to analytics.** Files you select, images, camera frames, decoded QR content, QR text or Wi-Fi details, favicon sources, Base64 text or files, MD5 input text, screen measurements, free-text directory search terms, and other tool inputs are not passed to analytics code. The GTM container must not add tags that read them.
- **Failures are reported.** If the GTM script cannot load (for example, due to a network or content-blocker failure), or the page address cannot be sanitized before injection, the failed script and its pending `dataLayer` start marker are removed. The banner reopens with an error status and offers **Try again** or **Turn off analytics**, without forgetting your saved choice. Status never claims Google Analytics is running; an allowed status only records your permission.
- **Change or withdraw.** When optional analytics is available, choose **Privacy settings** in any footer to see status and change your choice. **Turn off analytics** stores `denied`, removes this page's GTM loader, clears readable first-party Google Analytics cookies on the site (host-only and applicable domain scopes), and reloads into a document that cannot load Google again. Other already-open EpixTools tabs receive the storage change and stop the same way. Pages restored from the browser's back-forward cache re-check stored consent and reload immediately if it is no longer granted. An HttpOnly cookie cannot be erased from JavaScript; after withdrawal it is not used by Google from EpixTools until you allow analytics again. Allowing again may start a fresh Google Analytics session/client identifier.

The owner must configure and publish the GA4 tag with its real `G-...` measurement ID in Google Tag Manager before reports contain data. Production builds enable the default container; development builds keep analytics off unless explicitly turned on. A build with `PUBLIC_ANALYTICS_ENABLED=false` renders no analytics UI or footer Privacy settings control and never loads Google; the paragraphs above describe the enabled configuration.

## What EpixTools does not do

- No accounts, ads, advertising identifiers, or remarketing pixels
- No session replay or error reporting beacons
- No analytics before explicit opt-in; no other trackers
- No uploads, cloud storage, or server-side processing of tool inputs
- No selling of personal data; analytics reports are used only to understand site usage

## Children's privacy

EpixTools is not directed at children, and we do not knowingly collect their personal information. Do not allow analytics on a child's behalf. Tool content stays on the device.

## Contact

Questions about privacy can be sent to the address shown on the site's Contact page (`contact@epixtools.com` by default, configured in `src/config/site.ts`).

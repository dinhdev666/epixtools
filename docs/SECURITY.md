# Security policy

EpixTools is a static site with no backend and no user accounts. The most valuable things to protect are visitors' local data and the integrity of the deployed site.

## Supported versions

Only the latest deployed version at `epixtools.com` receives fixes.

## Report a vulnerability

Please report suspected vulnerabilities privately to the repository owner (Phạm Văn Định) through GitHub's private vulnerability reporting on `dinhdev666/epixtools` rather than in a public issue. Include the affected page, reproduction steps, impact, and any suggested fix. You should receive a response as soon as practical.

## Scope and design controls

- **Client-only processing:** QR payloads and uploaded images never leave the browser. There is no server API to attack.
- **QR rendering:** colors are strictly validated hex values; content is encoded by the `qrcode` library. Logos must be base64 PNG/JPEG/WebP data URLs under 2 MB. SVG exports escape content and do not embed remote resources.
- **Compression:** output filenames strip control characters and path separators; duplicates are deduplicated. Decoding failures are contained per file. No archive is extracted on a server.
- **YouTube tool:** input is parsed against an allowlist of YouTube hosts and an 11-character ID pattern; thumbnail URLs are built from that ID and fixed filenames on `i.ytimg.com`. Nothing else is fetched.
- **Optional analytics:** production builds can load GTM container `GTM-NH2ZN8H6`, but only after `localStorage['epixtools-analytics-consent'] === 'granted'`. The ID is normalized and must match `GTM-[A-Z0-9]{4,20}` before the loader URL is created. Missing, invalid, or unreadable consent leaves Google entirely unloaded unless the visitor explicitly clicks Allow; a blocked-storage grant is memory-only for that page view. Before injecting GTM, the loader strips any free-text `q` query parameter from the current address so directory searches do not reach page views or history listeners; the directory keeps later free-text terms out of the URL while granted. `BaseLayout` also emits `<meta name="referrer" content="no-referrer">` on every page so a search-bearing URL cannot reach a later page's `document.referrer`/GA `page_referrer` after navigation. Sanitization failure reports the loader error instead of injecting with a leaky URL; failed scripts remove themselves and their pending `dataLayer` marker so Retry starts clean. Withdrawal stores `denied` (or removes the stored grant if writing fails), removes the loader, clears readable first-party Google Analytics cookies, and reloads. Same-origin open tabs and bfcache restores reconcile with storage and reload if a prior grant is no longer present. No GA4 API secret, measurement ID, or other credential belongs in this repository; the container's published tags control what runs after consent. Treat GTM publish access as production code execution: enable 2FA on the Google account, limit and review access, audit tags/triggers/variables before publishing, and never read files, text, tool inputs, directory search terms, or form values in custom analytics code.
- **Dependencies:** pinned in `pnpm-lock.yaml`; CI runs lint, typecheck, tests, and build on changes.
- **Headers and third parties:** GitHub Pages controls response headers. Apart from the consent-gated Google Tag Manager loader, the site ships no third-party runtime scripts. Without a grant it sets no cookies; when allowed, Google Analytics can set the cookies listed in [PRIVACY.md](PRIVACY.md). No Content-Security-Policy is set in this repository, so the GTM allowlist is enforced by the application code, not a browser policy.

## Out of scope

- Denial of service against GitHub Pages or YouTube's CDN
- Issues in browsers or third-party services themselves
- Misconfiguration or unauthorized changes inside the owner's Google Tag Manager or Analytics accounts
- Social engineering or physical access
- Reports based only on automated scanner output without a practical impact

## Safe harbor

Good-faith research that respects visitors' data and avoids service disruption is welcome. Do not access other people's devices or data, and give reasonable time to fix an issue before disclosure.

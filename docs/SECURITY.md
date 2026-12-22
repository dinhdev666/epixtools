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
- **Dependencies:** pinned in `pnpm-lock.yaml`; CI runs lint, typecheck, tests, and build on changes.
- **Headers:** GitHub Pages controls response headers. The site ships no third-party scripts and has no cookies.

## Out of scope

- Denial of service against GitHub Pages or YouTube's CDN
- Issues in browsers or third-party services themselves
- Social engineering or physical access
- Reports based only on automated scanner output without a practical impact

## Safe harbor

Good-faith research that respects visitors' data and avoids service disruption is welcome. Do not access other people's devices or data, and give reasonable time to fix an issue before disclosure.

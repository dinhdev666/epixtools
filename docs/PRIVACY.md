# Privacy

EpixTools is built so that ordinary tool use sends nothing to EpixTools.

## What stays on the device

- **QR codes:** the text, URL, or Wi-Fi details you type are encoded into a QR matrix locally. Export happens on the device with the Canvas API or an SVG blob.
- **Image compression:** files are decoded, resized, and re-encoded in browser memory. They are never uploaded. Downloads and ZIP archives are assembled locally.
- **Settings:** tool settings live in component memory and disappear on navigation.
- **Appearance preference:** stored as `epixtools-theme` in `localStorage` with a value of `light`, `dark`, or `system`. Nothing else is persisted. If storage is blocked, the theme still toggles for the current page.

## What touches the network

The site is static. Opening a page fetches its HTML, styles, JavaScript, fonts, and icons from `epixtools.com` (or your local preview server during development).

The **YouTube Thumbnail Downloader** is the only tool that requests third-party data. When you submit a link, the browser loads candidate thumbnail images directly from YouTube's public image CDN (`i.ytimg.com`). That request exposes your IP address and browser headers to YouTube under its privacy policy, as any image embed would. EpixTools never sees the request. No video pages, audio, or video streams are fetched. Other tools make no third-party requests.

## What EpixTools does not do

- No accounts, cookies, or advertising identifiers
- No analytics, session replay, or error reporting beacons
- No uploads, cloud storage, or server-side processing
- No selling or sharing of personal data

## Children's privacy

EpixTools does not knowingly collect personal information from anyone. Tool content stays on the device.

## Contact

Questions about privacy can be raised through the project's GitHub issue tracker at `github.com/dinhdev666/epixtools`.

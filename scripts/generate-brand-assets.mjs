/**
 * Regenerate raster brand assets (Open Graph image, app icons) from source HTML/SVG.
 * Usage: node scripts/generate-brand-assets.mjs
 */
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import QRCode from 'qrcode';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const publicDir = path.join(root, 'public');
const fontPath = path.join(
  root,
  'node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2',
);

const favicon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <defs>
    <linearGradient id="bg" x1="6" y1="2" x2="58" y2="62" gradientUnits="userSpaceOnUse">
      <stop stop-color="#1b4d3f"/>
      <stop offset=".55" stop-color="#102e25"/>
      <stop offset="1" stop-color="#0a1d18"/>
    </linearGradient>
    <radialGradient id="glow" cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(12 8) rotate(46) scale(46)">
      <stop stop-color="#79e0c4" stop-opacity=".42"/>
      <stop offset="1" stop-color="#79e0c4" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="warm" cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(58 58) rotate(-140) scale(40)">
      <stop stop-color="#ff9a70" stop-opacity=".36"/>
      <stop offset="1" stop-color="#ff9a70" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="64" height="64" rx="17" fill="url(#bg)"/>
  <rect width="64" height="64" rx="17" fill="url(#glow)"/>
  <rect width="64" height="64" rx="17" fill="url(#warm)"/>
  <rect x="1" y="1" width="62" height="62" rx="16" fill="none" stroke="#fff" stroke-opacity=".24" stroke-width="1.4"/>
  <rect x="15" y="15.6" width="34" height="8.2" rx="4.1" fill="#f8fbf6"/>
  <rect x="15" y="27.9" width="24" height="8.2" rx="4.1" fill="#f8fbf6" fill-opacity=".82"/>
  <rect x="15" y="40.2" width="34" height="8.2" rx="4.1" fill="#ff936a"/>
</svg>
`;

await writeFile(path.join(publicDir, 'favicon.svg'), favicon, 'utf8');

const fontData = (await readFile(fontPath)).toString('base64');
const qrSvg = await QRCode.toString('https://epixtools.com', {
  type: 'svg',
  errorCorrectionLevel: 'H',
  margin: 0,
  color: { dark: '#10271f', light: '#ffffff' },
});

const ogHtml = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<style>
@font-face{font-family:'Inter';src:url(data:font/woff2;base64,${fontData}) format('woff2');font-weight:100 900;font-style:normal;font-display:block}
*{box-sizing:border-box}
html,body{margin:0;width:1200px;height:630px;overflow:hidden}
body{position:relative;font-family:'Inter',sans-serif;color:#11231e;background:#eef1e8;-webkit-font-smoothing:antialiased;text-rendering:geometricPrecision}
.ground{position:absolute;inset:0;background:
  radial-gradient(540px 480px at -2% -12%, rgba(96,196,166,.76), transparent 68%),
  radial-gradient(560px 470px at 104% -10%, rgba(255,168,112,.8), transparent 68%),
  radial-gradient(560px 500px at 94% 108%, rgba(128,170,230,.46), transparent 70%),
  radial-gradient(430px 390px at 2% 110%, rgba(250,207,122,.38), transparent 72%),
  linear-gradient(135deg,#f8f5ec 0%,#edf2e9 50%,#f6eee4 100%)}
.grain{position:absolute;inset:0;opacity:.3;background-image:radial-gradient(rgba(16,39,31,.22) .6px, transparent .8px);background-size:5px 5px;mix-blend-mode:soft-light}
.frame{position:relative;width:1200px;height:630px;padding:34px 60px 38px;display:flex;justify-content:space-between}
.copy{position:relative;z-index:2;width:664px;display:flex;flex-direction:column}
.brand{display:flex;align-items:center;gap:12px}
.brand .mark{width:42px;height:42px;border-radius:13px;background:linear-gradient(145deg,#1d5345,#0b241d);box-shadow:inset 0 1px 0 rgba(255,255,255,.26),0 8px 18px -8px rgba(10,42,32,.52);display:flex;align-items:center;justify-content:center}
.brand .word{font-size:27px;font-weight:720;letter-spacing:-.035em;color:#10241f}
.brand .word em{font-style:normal;color:#b94a21}
.kicker{align-self:flex-start;display:inline-flex;align-items:center;gap:10px;margin-top:36px;padding:8px 15px 8px 12px;border-radius:999px;background:rgba(255,255,255,.52);border:1px solid rgba(255,255,255,.84);box-shadow:0 8px 22px -14px rgba(16,42,34,.32),inset 0 1px 0 rgba(255,255,255,.82);font-size:13.5px;font-weight:670;letter-spacing:.11em;text-transform:uppercase;color:#284b41}
.kicker .dot{width:8px;height:8px;border-radius:50%;background:#d95627;box-shadow:0 0 0 4px rgba(217,86,39,.14)}
h1{margin:20px 0 0;font-size:94px;line-height:.97;font-weight:800;letter-spacing:-.058em;color:#0e211c}
h1 span{display:block;white-space:nowrap}
h1 .accent{color:#c3491f;padding-bottom:.07em;margin-bottom:-.07em}
.sub{margin:22px 0 0;max-width:594px;font-size:24px;line-height:1.42;letter-spacing:-.018em;font-weight:450;color:#2e4b42}
.sub strong{font-weight:660;color:#14372d}
.foot{margin-top:auto;display:flex;align-items:center;gap:14px;font-size:16.5px;font-weight:570;letter-spacing:-.01em;color:#36574d}
.domain{display:inline-flex;align-items:center;gap:9px;font-weight:700;color:#12352b}
.domain i{display:block;width:8px;height:8px;border-radius:50%;background:#0e8c6d;box-shadow:0 0 0 4px rgba(14,140,109,.14)}
.sep{width:4px;height:4px;border-radius:50%;background:rgba(17,35,30,.32)}
.tray{position:relative;z-index:2;flex:none;width:398px;height:558px}
.glass{background:rgba(255,255,255,.58);border:1px solid rgba(255,255,255,.86);box-shadow:inset 0 1px 0 rgba(255,255,255,.92),0 32px 64px -30px rgba(17,49,40,.44),0 8px 20px -12px rgba(17,49,40,.18);backdrop-filter:blur(24px)}
.qr-card{position:absolute;z-index:2;top:132px;left:0;width:296px;padding:21px 22px;border-radius:31px;transform:rotate(-1.2deg)}
.qr-head{display:flex;align-items:center;justify-content:space-between;height:22px}
.qr-live{display:inline-flex;align-items:center;gap:8px;font-size:15px;font-weight:660;letter-spacing:-.012em;color:#1c3d33}
.qr-live i{width:8px;height:8px;border-radius:50%;background:#129474;box-shadow:0 0 0 4px rgba(18,148,116,.14)}
.qr-format{font-size:11px;font-weight:680;letter-spacing:.075em;color:#4a6a60}
.qr-paper{margin-top:13px;padding:19px;border-radius:23px;background:#fff;box-shadow:0 18px 30px -19px rgba(8,35,28,.42),inset 0 0 0 1px rgba(16,39,31,.07)}
.qr-paper svg{display:block;width:100%;height:auto}
.qr-foot{display:flex;align-items:center;justify-content:space-between;margin-top:13px;height:18px;font-size:12.5px;font-weight:570;letter-spacing:-.005em;color:#3a5a50}
.qr-foot span:last-child{font-weight:660;color:#9c3f1d}
.thumb-card{position:absolute;z-index:1;top:-22px;right:-4px;width:172px;padding:9px 9px 10px;border-radius:23px;transform:rotate(3.2deg);background:rgba(255,255,255,.66)}
.thumb-art{position:relative;height:88px;border-radius:15px;overflow:hidden;background:radial-gradient(circle at 69% 39%,#ffbb7c 0 13px,rgba(255,163,98,.42) 14px,transparent 31px),linear-gradient(158deg,#102e2b 0%,#165146 42%,#2a8c77 68%,#0e332d 100%)}
.thumb-art::before{content:'';position:absolute;left:-22px;bottom:-46px;width:172px;height:88px;border-radius:50%;background:#0a2a24;transform:rotate(-9deg);box-shadow:0 -1px 0 rgba(255,214,176,.24)}
.thumb-art::after{content:'';position:absolute;right:-30px;bottom:-48px;width:154px;height:84px;border-radius:50%;background:#134339;transform:rotate(11deg)}
.thumb-art b{position:absolute;z-index:2;left:9px;top:9px;padding:3px 7px;border-radius:999px;background:rgba(8,29,24,.5);border:1px solid rgba(255,255,255,.2);font-size:9.5px;font-weight:700;letter-spacing:.07em;color:#f4fbf5}
.thumb-label{display:flex;align-items:center;justify-content:space-between;margin-top:8px;padding:0 3px;height:18px}
.thumb-label span:first-child{font-size:11.8px;font-weight:660;letter-spacing:-.025em;color:#183d32;white-space:nowrap}
.thumb-label span:last-child{padding:2px 6px;border-radius:6px;background:rgba(13,132,103,.11);font-size:10px;font-weight:720;letter-spacing:.04em;color:#0b6e58}
.compress-card{position:absolute;z-index:3;left:-16px;bottom:-6px;width:268px;padding:12px 15px 12px 12px;border-radius:24px;display:flex;align-items:center;gap:12px;transform:rotate(-3.2deg);background:rgba(255,255,255,.72)}
.pair{display:flex;align-items:center;gap:6px;flex:none}
.mini{width:44px;height:48px;border-radius:12px;box-shadow:inset 0 0 0 1px rgba(255,255,255,.3),0 5px 10px -6px rgba(8,35,28,.42);background:radial-gradient(circle at 70% 31%,#ffc78b 0 5px,transparent 6px),linear-gradient(152deg,#123630 0%,#25816e 56%,#f1ad75 100%)}
.mini.after{background:radial-gradient(circle at 70% 31%,#ffe0b8 0 5px,transparent 6px),linear-gradient(152deg,#0e302a 0%,#1f9a80 56%,#ffbd85 100%)}
.pair svg{flex:none;color:#547368}
.compress-meta{min-width:0;display:flex;flex-direction:column;gap:5px}
.compress-meta .name{font-size:13px;font-weight:670;letter-spacing:-.02em;color:#153a30;white-space:nowrap}
.compress-meta .save{display:flex;align-items:center;gap:6px;font-size:11px;font-weight:570;color:#48685d;white-space:nowrap}
.compress-meta .save b{padding:2px 6px;border-radius:6px;background:rgba(13,110,81,.11);font-weight:720;color:#0b6e55}
</style>
</head>
<body>
<div class="ground"></div><div class="grain"></div>
<div class="frame">
  <div class="copy">
    <div class="brand">
      <span class="mark"><svg width="30" height="30" viewBox="0 0 36 36" aria-hidden="true"><rect x="9" y="9.4" width="18" height="4.2" rx="2.1" fill="#f8fbf6"/><rect x="9" y="15.85" width="13" height="4.2" rx="2.1" fill="#f8fbf6" opacity=".8"/><rect x="9" y="22.3" width="18" height="4.2" rx="2.1" fill="#ff8b61"/></svg></span>
      <span class="word">Epix<em>Tools</em></span>
    </div>
    <div class="kicker"><span class="dot"></span>Free forever · Zero uploads</div>
    <h1><span>Small tools.</span><span class="accent">Zero uploads.</span></h1>
    <p class="sub"><strong>QR codes, image compression and YouTube thumbnails.</strong> Free, private, right in your browser.</p>
    <div class="foot"><span class="domain"><i></i>epixtools.com</span><span class="sep"></span><span>30 languages</span><span class="sep"></span><span>Runs on your device</span></div>
  </div>
  <div class="tray" aria-hidden="true">
    <div class="thumb-card glass">
      <div class="thumb-art"><b>HD</b></div>
      <div class="thumb-label"><span>YouTube Thumbnail</span><span>720p</span></div>
    </div>
    <div class="qr-card glass">
      <div class="qr-head"><span class="qr-live"><i></i>Live QR preview</span><span class="qr-format">PNG · SVG</span></div>
      <div class="qr-paper">${qrSvg}</div>
      <div class="qr-foot"><span>Scan to visit epixtools.com</span><span>Free</span></div>
    </div>
    <div class="compress-card glass">
      <div class="pair">
        <span class="mini"></span>
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14"/><path d="m13 6 6 6-6 6"/></svg>
        <span class="mini after"></span>
      </div>
      <div class="compress-meta">
        <span class="name">Image Compressor</span>
        <span class="save"><b>−78%</b>3.2 MB → 0.7 MB</span>
      </div>
    </div>
  </div>
</div>
</body>
</html>`;

const iconHtml = (size) => `<!doctype html>
<html><head><style>
*{box-sizing:border-box}html,body{margin:0;width:${size}px;height:${size}px;overflow:hidden;background:#0b201a}
svg{display:block;width:${size}px;height:${size}px}
</style></head><body>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 180 180">
  <defs>
    <linearGradient id="bg" x1="16" y1="6" x2="166" y2="176" gradientUnits="userSpaceOnUse">
      <stop stop-color="#1c5142"/><stop offset=".52" stop-color="#102f26"/><stop offset="1" stop-color="#091c17"/>
    </linearGradient>
    <radialGradient id="mint" cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(18 12) rotate(44) scale(146)">
      <stop stop-color="#7de3c7" stop-opacity=".46"/><stop offset="1" stop-color="#7de3c7" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="warm" cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(168 166) rotate(-140) scale(124)">
      <stop stop-color="#ff9b70" stop-opacity=".42"/><stop offset="1" stop-color="#ff9b70" stop-opacity="0"/>
    </radialGradient>
    <filter id="shadow" x="-20%" y="-20%" width="140%" height="150%">
      <feDropShadow dx="0" dy="5" stdDeviation="5" flood-color="#04110d" flood-opacity=".38"/>
    </filter>
  </defs>
  <rect width="180" height="180" fill="url(#bg)"/>
  <rect width="180" height="180" fill="url(#mint)"/>
  <rect width="180" height="180" fill="url(#warm)"/>
  <rect x="2" y="2" width="176" height="176" rx="0" fill="none" stroke="#fff" stroke-opacity=".16" stroke-width="2.4"/>
  <g filter="url(#shadow)">
    <rect x="42.6" y="43.8" width="97.2" height="22.7" rx="11.3" fill="#f8fbf6"/>
    <rect x="42.6" y="78.7" width="70.2" height="22.7" rx="11.3" fill="#f8fbf6" fill-opacity=".82"/>
    <rect x="42.6" y="113.5" width="97.2" height="22.7" rx="11.3" fill="#ff936a"/>
  </g>
</svg>
</body></html>`;

const browser = await chromium.launch({ channel: 'chrome' });
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
  await page.setContent(ogHtml, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: path.join(publicDir, 'og-image.png'), type: 'png' });

  for (const [name, size] of [
    ['apple-touch-icon.png', 180],
    ['icon-192.png', 192],
    ['icon-512.png', 512],
  ]) {
    const iconPage = await browser.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 });
    await iconPage.setContent(iconHtml(size), { waitUntil: 'load' });
    await iconPage.screenshot({ path: path.join(publicDir, name), type: 'png' });
    await iconPage.close();
  }
} finally {
  await browser.close();
}

console.log('Generated public/og-image.png, apple-touch-icon.png, icon-192.png, icon-512.png, favicon.svg');

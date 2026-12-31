#!/usr/bin/env node
/**
 * Fast catalog sanity check that does not need a bundler.
 * Usage: node scripts/validate-locales.mjs [locale ...]
 */
import { existsSync, readdirSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const localeDir = path.join(root, 'src/i18n/locales');
const { default: en } = await import(pathToFileURL(path.join(root, 'src/i18n/en.ts')).href);
const sourceKeys = Object.keys(en);

const requested = process.argv.slice(2);
const files = requested.length
  ? requested.map((name) => `${name}.ts`)
  : existsSync(localeDir)
    ? readdirSync(localeDir).filter((name) => name.endsWith('.ts')).sort()
    : [];

const placeholders = (value) =>
  [...String(value).matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort().join(',');

// Brand and technical tokens that must stay verbatim wherever English uses them.
const PROTECTED_TOKENS = [
  'EpixTools',
  'Google Analytics',
  'Google Tag Manager',
  'YouTube',
  'Wi-Fi',
  'JWT',
  'UUID',
  'MD5',
  'EXIF',
  'WCAG',
  'CSV',
  'ZIP',
  'ICO',
  'AES',
  'PPI',
  'HD',
  'GUID',
  'SSID',
  'WPA2',
  'Argon2',
  'bcrypt',
  'scrypt',
  'localStorage',
  'Math.random',
  'crypto.getRandomValues',
  'XMLHttpRequest',
  'epixtools.com',
  'epixtools-theme',
  'epixtools-analytics-notice',
];

// Format and tag labels whose token should not be translated away.
const PROTECTED_LABELS = {
  'tag.png': /PNG/,
  'tag.svg': /SVG/,
  'tag.webp': /WebP/i,
  'tag.jpeg': /JPEG/,
  'tag.json': /JSON/,
  'tag.csv': /CSV/,
  'tag.exif': /EXIF/,
  'tag.wcag': /WCAG/,
  'tag.jwt': /JWT/,
  'tag.uuid': /UUID/,
  'tag.md5': /MD5/,
  'tag.base64': /Base64/,
  'tag.ico': /ICO/,
  'tag.gps': /GPS/,
  'tag.hsl': /HSL/,
  'tag.rgb': /RGB/,
  'tag.hex': /HEX/,
  'tag.css': /CSS/,
  'tag.url': /URL/,
  'tag.wifi': /Wi-Fi/,
  'tag.youtube': /YouTube/,
  'tag.sha256': /SHA-256/,
  'tag.sha512': /SHA-512/,
  'sha.algorithmSha256': /SHA-256/,
  'sha.algorithmSha512': /SHA-512/,
  'qr.downloadPng': /PNG/,
  'qr.downloadSvg': /SVG/,
  'compress.formatPng': /PNG/,
  'compress.formatJpeg': /JPEG/,
  'compress.formatWebp': /WebP/i,
};

// Non-failing heuristic: long English prose copied verbatim into a translation.
const QUALITY_MIN_LENGTH = 40;
const QUALITY_MIN_WORDS = 4;
const QUALITY_ALLOWLIST = [
  ...PROTECTED_TOKENS,
  'PNG',
  'SVG',
  'WebP',
  'JPEG',
  'JPG',
  'JSON',
  'Base64',
  'HEX',
  'RGB',
  'HSL',
  'SHA-256',
  'SHA-512',
  'UTC',
  'GPS',
  'DPI',
  'PPI',
  'URL',
  'HTML',
  'CSS',
  'PDF',
  'ISO',
  'Unicode',
  'ASCII',
  'UTF-8',
  'YYYY-MM-DD',
  'sRGB',
  'WEP',
  'WPA',
  'WPA3',
  'HMAC',
  'EAN-13',
  'CRLF',
  'API',
  'px',
  'mm',
  'MB',
  'KB',
  'GB',
  'KiB',
  'MiB',
  'GiB',
];
const QUALITY_ALLOWLIST_RE = /^<|https?:\/\//;

const englishProseWordCount = (value) => {
  let text = value.replace(/\{[^}]*\}/g, ' ');
  for (const token of QUALITY_ALLOWLIST) text = text.replaceAll(token, ' ');
  return (text.match(/[A-Za-z]{2,}/g) ?? []).length;
};

const isLongEnglishProse = (key) => {
  const value = en[key];
  if (typeof value !== 'string' || value.length < QUALITY_MIN_LENGTH || !value.includes(' ')) return false;
  if (QUALITY_ALLOWLIST_RE.test(value)) return false;
  return englishProseWordCount(value) >= QUALITY_MIN_WORDS;
};

let failed = false;
const report = [];
for (const file of files) {
  const code = path.basename(file, '.ts');
  const fullPath = path.join(localeDir, `${code}.ts`);
  if (!existsSync(fullPath)) {
    console.error(`✗ ${code}: file not found`);
    failed = true;
    continue;
  }
  let catalog;
  try {
    ({ default: catalog } = await import(`${pathToFileURL(fullPath).href}?t=${Date.now()}`));
  } catch (error) {
    console.error(`✗ ${code}: could not import (${error.message})`);
    failed = true;
    continue;
  }
  const issues = [];
  const keys = Object.keys(catalog);
  const missing = sourceKeys.filter((key) => !(key in catalog));
  const extra = keys.filter((key) => !(key in en));
  if (missing.length) issues.push(`missing ${missing.length}: ${missing.join(', ')}`);
  if (extra.length) issues.push(`extra ${extra.length}: ${extra.join(', ')}`);
  const orderIndex = sourceKeys.findIndex((key, index) => keys[index] !== key);
  if (orderIndex !== -1) {
    issues.push(
      `key order differs from en at index ${orderIndex}: expected ${sourceKeys[orderIndex]}, got ${keys[orderIndex] ?? '(end)'}`,
    );
  }
  for (const key of sourceKeys) {
    if (!(key in catalog)) continue;
    if (typeof catalog[key] !== 'string' || !catalog[key].trim()) {
      issues.push(`empty/non-string: ${key}`);
      continue;
    }
    if (placeholders(catalog[key]) !== placeholders(en[key])) {
      issues.push(`placeholders ${key}: expected {${placeholders(en[key])}}, got {${placeholders(catalog[key])}}`);
    }
    for (const token of PROTECTED_TOKENS) {
      if (en[key].includes(token) && !catalog[key].includes(token)) {
        issues.push(`protected token ${token} missing: ${key}`);
      }
    }
  }
  for (const [key, pattern] of Object.entries(PROTECTED_LABELS)) {
    if (!pattern.test(catalog[key] ?? '')) {
      issues.push(`protected label ${key}: expected ${pattern.source}, got ${JSON.stringify(catalog[key])}`);
    }
  }
  if (issues.length) {
    failed = true;
    console.error(`✗ ${code} (${issues.length} issue${issues.length === 1 ? '' : 's'})`);
    for (const issue of issues.slice(0, 20)) console.error(`  - ${issue}`);
    if (issues.length > 20) console.error(`  …and ${issues.length - 20} more`);
  } else {
    console.log(`✓ ${code}: ${keys.length} keys, order and placeholders match, protected tokens intact`);
  }
  if (code !== 'en') {
    const identicalProse = sourceKeys.filter(
      (key) => catalog[key] === en[key] && isLongEnglishProse(key),
    );
    if (identicalProse.length) {
      report.push(
        `ℹ ${code}: ${identicalProse.length} long strings identical to English, review manually: ${identicalProse.slice(0, 4).join(', ')}${identicalProse.length > 4 ? ', …' : ''}`,
      );
    }
  }
}

if (report.length) {
  console.log('\nTranslation quality report (heuristic, non-failing):');
  for (const line of report) console.log(line);
}

if (!files.length) {
  console.error('No locale files found.');
  process.exit(1);
}
process.exit(failed ? 1 : 0);

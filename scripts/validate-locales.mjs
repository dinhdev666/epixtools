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
const sourceKeys = Object.keys(en).sort();

const requested = process.argv.slice(2);
const files = requested.length
  ? requested.map((name) => `${name}.ts`)
  : existsSync(localeDir)
    ? readdirSync(localeDir).filter((name) => name.endsWith('.ts')).sort()
    : [];

const placeholders = (value) =>
  [...String(value).matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort().join(',');

let failed = false;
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
  const keys = Object.keys(catalog).sort();
  const missing = sourceKeys.filter((key) => !(key in catalog));
  const extra = keys.filter((key) => !(key in en));
  if (missing.length) issues.push(`missing ${missing.length}: ${missing.join(', ')}`);
  if (extra.length) issues.push(`extra ${extra.length}: ${extra.join(', ')}`);
  for (const key of sourceKeys) {
    if (!(key in catalog)) continue;
    if (typeof catalog[key] !== 'string' || !catalog[key].trim()) {
      issues.push(`empty/non-string: ${key}`);
      continue;
    }
    if (placeholders(catalog[key]) !== placeholders(en[key])) {
      issues.push(`placeholders ${key}: expected {${placeholders(en[key])}}, got {${placeholders(catalog[key])}}`);
    }
  }
  if (issues.length) {
    failed = true;
    console.error(`✗ ${code} (${issues.length} issue${issues.length === 1 ? '' : 's'})`);
    for (const issue of issues.slice(0, 20)) console.error(`  - ${issue}`);
    if (issues.length > 20) console.error(`  …and ${issues.length - 20} more`);
  } else {
    console.log(`✓ ${code}: ${keys.length} keys, placeholders match`);
  }
}

if (!files.length) {
  console.error('No locale files found.');
  process.exit(1);
}
process.exit(failed ? 1 : 0);

import type { TranslationKey } from '@/i18n/en';
import type { ToolRouteKey } from './routes';
import type { ToolMetaSuffix } from './tools/catalog';

export const TOOL_FAQ_COUNTS: Record<ToolRouteKey, number> = {
  qr: 3,
  compress: 3,
  youtube: 4,
  md5: 3,
  crop: 3,
  resize: 3,
  dpi: 3,
  qrscan: 3,
  favicon: 3,
  base64: 3,
  convert: 3,
  password: 3,
  json: 3,
  exif: 3,
  color: 3,
  contrast: 3,
  uuid: 3,
  timestamp: 3,
  sha: 3,
  diff: 3,
  url: 3,
  case: 3,
  counter: 3,
  age: 3,
  unit: 3,
  jwt: 3,
  csv: 3,
  rotate: 3,
  palette: 3,
  gradient: 3,
};

export const TOOL_TIP_COUNTS: Record<ToolRouteKey, number> = {
  qr: 4,
  compress: 4,
  youtube: 3,
  md5: 3,
  crop: 4,
  resize: 4,
  dpi: 4,
  qrscan: 4,
  favicon: 4,
  base64: 4,
  convert: 4,
  password: 4,
  json: 4,
  exif: 4,
  color: 4,
  contrast: 4,
  uuid: 4,
  timestamp: 4,
  sha: 4,
  diff: 4,
  url: 4,
  case: 4,
  counter: 4,
  age: 4,
  unit: 4,
  jwt: 4,
  csv: 4,
  rotate: 4,
  palette: 4,
  gradient: 4,
};

export function toolKey(route: ToolRouteKey, suffix: ToolMetaSuffix): TranslationKey {
  return `tool.${route}.${suffix}` as TranslationKey;
}

export function featureKey(route: ToolRouteKey, suffix: string): TranslationKey {
  return `${route}.${suffix}` as TranslationKey;
}

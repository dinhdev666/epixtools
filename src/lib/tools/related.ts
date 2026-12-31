import { TOOLS, getToolById } from './registry';
import type { ToolRouteKey } from './registry';

const RELATED_PAIRS: Partial<Record<ToolRouteKey, readonly ToolRouteKey[]>> = {
  qr: ['qrscan', 'barcode', 'password'],
  qrscan: ['qr', 'barcode', 'compress'],
  compress: ['convert', 'resize', 'crop'],
  crop: ['resize', 'rotate', 'compress'],
  resize: ['crop', 'compress', 'convert'],
  convert: ['compress', 'resize', 'palette'],
  exif: ['convert', 'compress', 'palette'],
  palette: ['color', 'gradient', 'scheme'],
  gradient: ['scheme', 'palette', 'color'],
  color: ['contrast', 'palette', 'scheme'],
  contrast: ['color', 'colorblind', 'scheme'],
  password: ['uuid', 'qr', 'hmac'],
  uuid: ['password', 'hmac', 'md5'],
  sha: ['md5', 'hmac', 'base64'],
  md5: ['sha', 'hmac', 'base64'],
  hmac: ['sha', 'md5', 'jwt'],
  jwt: ['hmac', 'sha', 'base64'],
  base64: ['url', 'csv', 'json'],
  json: ['csv', 'base64', 'markdown'],
  csv: ['json', 'lines', 'markdown'],
  markdown: ['json', 'csv', 'entity'],
  entity: ['url', 'base64', 'json'],
  url: ['urlparse', 'base64', 'markdown'],
  urlparse: ['url', 'markdown', 'entity'],
  slug: ['case', 'url', 'lines'],
  case: ['slug', 'counter', 'diff'],
  counter: ['case', 'lines', 'diff'],
  lines: ['diff', 'csv', 'slug'],
  regex: ['diff', 'lines', 'markdown'],
  age: ['datediff', 'timestamp', 'timezone'],
  datediff: ['age', 'timestamp', 'timezone'],
  timestamp: ['datediff', 'timezone', 'cron'],
  timezone: ['timestamp', 'datediff', 'cron'],
  cron: ['timestamp', 'datediff', 'timezone'],
  loan: ['unit', 'datediff', 'timezone'],
  unit: ['loan', 'age', 'datediff'],
  dpi: ['resize', 'compress', 'imgpdf'],
  favicon: ['resize', 'convert', 'svgpng'],
  svgpng: ['convert', 'resize', 'imgpdf'],
  imgpdf: ['pdf', 'compress', 'collage'],
  pdf: ['imgpdf', 'compress', 'collage'],
  watermark: ['blur', 'compress', 'collage'],
  blur: ['watermark', 'compress', 'crop'],
  collage: ['imgpdf', 'compress', 'watermark'],
  rotate: ['crop', 'resize', 'convert'],
  barcode: ['qr', 'svgpng', 'imgpdf'],
  youtube: ['compress', 'convert', 'imgpdf'],
  base: ['entity', 'url', 'csv'],
  scheme: ['gradient', 'palette', 'color'],
  colorblind: ['contrast', 'color', 'scheme'],
  shadow: ['radius', 'gradient', 'scheme'],
  radius: ['shadow', 'gradient', 'scheme'],
};

/** Pick three deterministic, non-self related tools, preferring curated pairs then shared tags. */
export function getRelatedTools(route: ToolRouteKey): ToolRouteKey[] {
  const current = getToolById(route);
  const preferred = RELATED_PAIRS[route] ?? [];
  const scored = TOOLS.filter((tool) => tool.id !== route)
    .map((tool) => {
      const explicitIndex = preferred.indexOf(tool.id);
      const sharedTags = tool.tags.filter((tag) => current.tags.includes(tag)).length;
      const sameCategory = tool.category === current.category ? 1 : 0;
      return {
        id: tool.id,
        score: (explicitIndex === -1 ? 0 : 10_000 - explicitIndex * 10) + sharedTags * 2 + sameCategory,
      };
    })
    .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
  return scored.slice(0, 3).map((item) => item.id);
}

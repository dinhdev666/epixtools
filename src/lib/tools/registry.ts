/**
 * Single source of truth for the tool catalog.
 * Adding a tool should start here; navigation, discovery, footer and routing
 * derive from this list instead of hard-coding tools in each component.
 */
export const TOOL_IDS = [
  'qr',
  'compress',
  'youtube',
  'md5',
  'crop',
  'resize',
  'dpi',
  'qrscan',
  'favicon',
  'base64',
  'convert',
  'password',
  'json',
  'exif',
  'color',
  'contrast',
  'uuid',
  'timestamp',
  'sha',
  'diff',
] as const;
export type ToolRouteKey = (typeof TOOL_IDS)[number];

export const TOOL_SLUGS = [
  'qr-code',
  'compress-image',
  'youtube-thumbnail',
  'md5-hash',
  'crop-image',
  'resize-image',
  'screen-dpi',
  'qr-code-scanner',
  'favicon-generator',
  'base64-encoder',
  'image-converter',
  'password-generator',
  'json-formatter',
  'exif-viewer',
  'color-converter',
  'color-contrast-checker',
  'uuid-generator',
  'unix-timestamp-converter',
  'sha-hash-generator',
  'text-diff',
] as const;
export type ToolSlug = (typeof TOOL_SLUGS)[number];

export const TOOL_CATEGORIES = ['generators', 'images', 'media', 'developer', 'display'] as const;
export type ToolCategoryId = (typeof TOOL_CATEGORIES)[number];

export const TOOL_TAG_IDS = [
  'qr',
  'wifi',
  'png',
  'svg',
  'image',
  'compress',
  'optimize',
  'webp',
  'batch',
  'youtube',
  'thumbnail',
  'video',
  'download',
  'md5',
  'hash',
  'checksum',
  'security',
  'file',
  'crop',
  'photo',
  'aspect-ratio',
  'resize',
  'dimensions',
  'scale',
  'screen',
  'dpi',
  'ppi',
  'monitor',
  'scan',
  'camera',
  'decode',
  'favicon',
  'icon',
  'ico',
  'base64',
  'encode',
  'text',
  'convert',
  'jpeg',
  'password',
  'random',
  'generator',
  'json',
  'formatter',
  'validator',
  'minify',
  'exif',
  'metadata',
  'gps',
  'color',
  'hex',
  'rgb',
  'hsl',
  'contrast',
  'wcag',
  'accessibility',
  'uuid',
  'guid',
  'timestamp',
  'unix',
  'date',
  'time',
  'sha256',
  'sha512',
  'diff',
  'compare',
  'changes',
] as const;
export type ToolTagId = (typeof TOOL_TAG_IDS)[number];

export const TOOL_ICON_NAMES = [
  'qr',
  'compress',
  'youtube',
  'md5',
  'crop',
  'resize',
  'screen',
  'scan',
  'favicon',
  'base64',
  'convert',
  'password',
  'json',
  'exif',
  'color',
  'contrast',
  'uuid',
  'timestamp',
  'sha',
  'diff',
] as const;
export type ToolIcon = (typeof TOOL_ICON_NAMES)[number];

export type ToolTier = 'bento' | 'compact';

export interface ToolDefinition {
  id: ToolRouteKey;
  slug: ToolSlug;
  path: string;
  category: ToolCategoryId;
  tags: readonly ToolTagId[];
  icon: ToolIcon;
  featured: boolean;
  isNew: boolean;
  tier: ToolTier;
}

export const TOOLS = [
  {
    id: 'qr',
    slug: 'qr-code',
    path: '/tools/qr-code/',
    category: 'generators',
    tags: ['qr', 'wifi', 'png', 'svg'],
    icon: 'qr',
    featured: true,
    isNew: false,
    tier: 'bento',
  },
  {
    id: 'compress',
    slug: 'compress-image',
    path: '/tools/compress-image/',
    category: 'images',
    tags: ['image', 'compress', 'optimize', 'webp', 'batch'],
    icon: 'compress',
    featured: true,
    isNew: false,
    tier: 'bento',
  },
  {
    id: 'youtube',
    slug: 'youtube-thumbnail',
    path: '/tools/youtube-thumbnail/',
    category: 'media',
    tags: ['youtube', 'thumbnail', 'video', 'download'],
    icon: 'youtube',
    featured: true,
    isNew: false,
    tier: 'bento',
  },
  {
    id: 'md5',
    slug: 'md5-hash',
    path: '/tools/md5-hash/',
    category: 'developer',
    tags: ['md5', 'hash', 'checksum', 'security', 'file'],
    icon: 'md5',
    featured: false,
    isNew: false,
    tier: 'compact',
  },
  {
    id: 'crop',
    slug: 'crop-image',
    path: '/tools/crop-image/',
    category: 'images',
    tags: ['image', 'crop', 'photo', 'aspect-ratio'],
    icon: 'crop',
    featured: false,
    isNew: false,
    tier: 'compact',
  },
  {
    id: 'resize',
    slug: 'resize-image',
    path: '/tools/resize-image/',
    category: 'images',
    tags: ['image', 'resize', 'dimensions', 'scale'],
    icon: 'resize',
    featured: false,
    isNew: false,
    tier: 'compact',
  },
  {
    id: 'dpi',
    slug: 'screen-dpi',
    path: '/tools/screen-dpi/',
    category: 'display',
    tags: ['screen', 'dpi', 'ppi', 'monitor'],
    icon: 'screen',
    featured: false,
    isNew: false,
    tier: 'compact',
  },
  {
    id: 'qrscan',
    slug: 'qr-code-scanner',
    path: '/tools/qr-code-scanner/',
    category: 'images',
    tags: ['qr', 'scan', 'camera', 'decode'],
    icon: 'scan',
    featured: false,
    isNew: false,
    tier: 'compact',
  },
  {
    id: 'favicon',
    slug: 'favicon-generator',
    path: '/tools/favicon-generator/',
    category: 'images',
    tags: ['favicon', 'icon', 'ico', 'png', 'image'],
    icon: 'favicon',
    featured: false,
    isNew: false,
    tier: 'compact',
  },
  {
    id: 'base64',
    slug: 'base64-encoder',
    path: '/tools/base64-encoder/',
    category: 'developer',
    tags: ['base64', 'encode', 'decode', 'text', 'file'],
    icon: 'base64',
    featured: false,
    isNew: false,
    tier: 'compact',
  },
  {
    id: 'convert',
    slug: 'image-converter',
    path: '/tools/image-converter/',
    category: 'images',
    tags: ['image', 'convert', 'png', 'webp', 'jpeg'],
    icon: 'convert',
    featured: false,
    isNew: false,
    tier: 'compact',
  },
  {
    id: 'password',
    slug: 'password-generator',
    path: '/tools/password-generator/',
    category: 'generators',
    tags: ['password', 'security', 'random', 'generator'],
    icon: 'password',
    featured: false,
    isNew: false,
    tier: 'compact',
  },
  {
    id: 'json',
    slug: 'json-formatter',
    path: '/tools/json-formatter/',
    category: 'developer',
    tags: ['json', 'formatter', 'validator', 'minify'],
    icon: 'json',
    featured: false,
    isNew: false,
    tier: 'compact',
  },
  {
    id: 'exif',
    slug: 'exif-viewer',
    path: '/tools/exif-viewer/',
    category: 'images',
    tags: ['exif', 'metadata', 'gps', 'photo'],
    icon: 'exif',
    featured: false,
    isNew: false,
    tier: 'compact',
  },
  {
    id: 'color',
    slug: 'color-converter',
    path: '/tools/color-converter/',
    category: 'developer',
    tags: ['color', 'hex', 'rgb', 'hsl'],
    icon: 'color',
    featured: false,
    isNew: false,
    tier: 'compact',
  },
  {
    id: 'contrast',
    slug: 'color-contrast-checker',
    path: '/tools/color-contrast-checker/',
    category: 'developer',
    tags: ['contrast', 'wcag', 'accessibility', 'color'],
    icon: 'contrast',
    featured: false,
    isNew: true,
    tier: 'compact',
  },
  {
    id: 'uuid',
    slug: 'uuid-generator',
    path: '/tools/uuid-generator/',
    category: 'generators',
    tags: ['uuid', 'guid', 'random', 'generator'],
    icon: 'uuid',
    featured: false,
    isNew: true,
    tier: 'compact',
  },
  {
    id: 'timestamp',
    slug: 'unix-timestamp-converter',
    path: '/tools/unix-timestamp-converter/',
    category: 'developer',
    tags: ['timestamp', 'unix', 'date', 'time'],
    icon: 'timestamp',
    featured: false,
    isNew: true,
    tier: 'compact',
  },
  {
    id: 'sha',
    slug: 'sha-hash-generator',
    path: '/tools/sha-hash-generator/',
    category: 'developer',
    tags: ['sha256', 'sha512', 'hash', 'checksum', 'security', 'file'],
    icon: 'sha',
    featured: false,
    isNew: true,
    tier: 'compact',
  },
  {
    id: 'diff',
    slug: 'text-diff',
    path: '/tools/text-diff/',
    category: 'developer',
    tags: ['diff', 'compare', 'text', 'changes'],
    icon: 'diff',
    featured: false,
    isNew: true,
    tier: 'compact',
  },
] as const satisfies readonly ToolDefinition[];

const toolById = new Map<string, ToolDefinition>(TOOLS.map((tool) => [tool.id, tool]));
const toolBySlug = new Map<string, ToolDefinition>(TOOLS.map((tool) => [tool.slug, tool]));

export function isToolId(value: string): value is ToolRouteKey {
  return toolById.has(value);
}

export function isToolSlug(value: string): value is ToolSlug {
  return toolBySlug.has(value);
}

export function getToolById(id: ToolRouteKey): ToolDefinition {
  return toolById.get(id)!;
}

export function getToolBySlug(slug: ToolSlug): ToolDefinition {
  return toolBySlug.get(slug)!;
}

export function getToolRoute(slug: ToolSlug): ToolRouteKey {
  return getToolBySlug(slug).id;
}

export function getToolSlug(route: ToolRouteKey): ToolSlug {
  return getToolById(route).slug;
}

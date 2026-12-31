import { Marked, type RendererObject } from 'marked';

export const MARKDOWN_MAX_CHARS = 200_000;

const MAX_DATA_IMAGE_CHARS = 2_000_000;

const SAFE_DATA_IMAGE = /^data:image\/(?:png|jpe?g|gif|webp|avif);base64,[a-z0-9+/]+={0,2}$/i;
const REMOTE_IMAGE = /^(?:https?:)?\/\//i;
const URL_SCHEME = /^([a-z][a-z0-9+.-]*):/i;
const ALLOWED_LINK_SCHEMES = new Set(['http', 'https', 'mailto', 'tel']);

const HTML_ENTITIES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

const TEXT_ENTITIES: Record<string, string> = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
};

export type MarkdownErrorCode = 'too-large' | 'invalid-input';

export class MarkdownError extends Error {
  readonly code: MarkdownErrorCode;

  constructor(code: MarkdownErrorCode, message?: string) {
    super(message ?? `Markdown rendering failed: ${code}`);
    this.name = 'MarkdownError';
    this.code = code;
  }
}

/** Browser-only sanitizer, e.g. a DOMPurify instance. The pure renderer does not import DOMPurify. */
export interface MarkdownSanitizer {
  sanitize(dirty: string): string;
}

export interface MarkdownRenderOptions {
  /** Defaults to MARKDOWN_MAX_CHARS. */
  maxChars?: number;
  /** Remote images stay inert placeholders unless explicitly enabled. */
  allowRemoteImages?: boolean;
  /** Optional DOMPurify (or compatible) pass over the final HTML. */
  sanitizer?: MarkdownSanitizer;
}

export interface MarkdownRenderResult {
  html: string;
  plainText: string;
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => HTML_ENTITIES[char] ?? char);
}

function decodeHtmlEntities(value: string): string {
  return value.replace(/&(?:amp|lt|gt|quot|#39);/g, (entity) => TEXT_ENTITIES[entity] ?? entity);
}

function cleanUrl(value: string): string {
  // Browsers ignore ASCII control characters in URLs; strip them before checking the scheme.
  let cleaned = '';
  for (const char of value) {
    const code = char.charCodeAt(0);
    if (code > 0x1f && code !== 0x7f) cleaned += char;
  }
  return cleaned.trim();
}

interface SafeLink {
  href: string;
  external: boolean;
}

function safeLink(raw: string): SafeLink | null {
  const href = cleanUrl(raw);
  if (href === '') return null;
  if (href.startsWith('//')) {
    const external = `https:${href}`;
    try {
      const url = new URL(external);
      return url.protocol === 'https:' ? { href: external, external: true } : null;
    } catch {
      return null;
    }
  }
  const scheme = URL_SCHEME.exec(href)?.[1]?.toLowerCase();
  if (scheme === undefined) return { href, external: false };
  if (!ALLOWED_LINK_SCHEMES.has(scheme)) return null;
  try {
    new URL(href);
  } catch {
    return null;
  }
  return { href, external: scheme === 'http' || scheme === 'https' };
}

function renderImageToken(href: string, title: string | null | undefined, alt: string, allowRemoteImages: boolean): string {
  const src = cleanUrl(href);
  const safeAlt = escapeHtml(alt);
  const titleAttr = title ? ` title="${escapeHtml(title)}"` : '';
  if (src.length <= MAX_DATA_IMAGE_CHARS && SAFE_DATA_IMAGE.test(src)) {
    return `<img src="${escapeHtml(src)}" alt="${safeAlt}"${titleAttr}>`;
  }
  const remote = REMOTE_IMAGE.test(src);
  const link = remote ? safeLink(src) : null;
  if (remote && allowRemoteImages && link?.external) {
    return `<img src="${escapeHtml(link.href)}" alt="${safeAlt}"${titleAttr} loading="lazy" referrerpolicy="no-referrer">`;
  }
  const fallback = safeAlt !== '' ? safeAlt : escapeHtml(src) !== '' ? escapeHtml(src) : 'image';
  if (link?.external) {
    return `<a class="markdown-image-blocked" href="${escapeHtml(link.href)}" rel="noopener noreferrer" target="_blank"${titleAttr}>${fallback}</a>`;
  }
  return `<span class="markdown-image-blocked">${fallback}</span>`;
}

function createRenderer(allowRemoteImages: boolean): RendererObject {
  return {
    html({ text }) {
      return escapeHtml(text);
    },
    link({ href, title, text, tokens, autolink }) {
      const label = autolink
        ? escapeHtml(text)
        : tokens
          ? this.parser.parseInline(tokens)
          : escapeHtml(text);
      const link = safeLink(href);
      if (!link) return `<span class="markdown-link-blocked">${label}</span>`;
      const titleAttr = title ? ` title="${escapeHtml(title)}"` : '';
      const target = link.external ? ' target="_blank"' : '';
      return `<a href="${escapeHtml(link.href)}" rel="noopener noreferrer"${target}${titleAttr}>${label}</a>`;
    },
    image({ href, title, text, tokens }) {
      const alt = tokens ? this.parser.parseInline(tokens, this.parser.textRenderer) : text;
      return renderImageToken(href, title, alt, allowRemoteImages);
    },
  };
}

function htmlToPlainText(html: string): string {
  return decodeHtmlEntities(
    html
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(?:p|div|h[1-6]|li|blockquote|pre|tr|table|ul|ol|dl|dt|dd)>/gi, '\n')
      .replace(/<hr\s*\/?>/gi, '\n')
      .replace(/<[^>]*>/g, ''),
  )
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function renderMarkdown(source: string, options: MarkdownRenderOptions = {}): MarkdownRenderResult {
  if (typeof source !== 'string') throw new MarkdownError('invalid-input', 'Markdown input must be a string.');
  const limit = options.maxChars ?? MARKDOWN_MAX_CHARS;
  if (source.length > limit) {
    throw new MarkdownError('too-large', `Markdown input exceeds ${limit} characters.`);
  }
  if (source.trim() === '') return { html: '', plainText: '' };
  const engine = new Marked({
    gfm: true,
    breaks: false,
    async: false,
    renderer: createRenderer(options.allowRemoteImages === true),
  });
  const rendered = engine.parse(source.replace(/\r\n?/g, '\n'), { async: false });
  const html = options.sanitizer ? options.sanitizer.sanitize(rendered) : rendered;
  return { html, plainText: htmlToPlainText(html) };
}

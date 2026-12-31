/**
 * Pure SVG sanitizer and dimension math for the SVG → PNG converter.
 * The sanitizer never touches the DOM: it tokenizes the XML, keeps only an
 * allowlist of inert drawing elements, strips event handlers / scripts /
 * foreignObject / external references, and re-serializes escaped markup.
 */

export const MAX_SVG_BYTES = 5 * 1024 * 1024;
export const MIN_OUTPUT_WIDTH = 16;
export const MAX_OUTPUT_WIDTH = 4096;
export const MAX_OUTPUT_HEIGHT = 8192;

export type SvgPngErrorCode =
  | 'empty'
  | 'too-large'
  | 'not-svg'
  | 'malformed'
  | 'size'
  | 'color'
  | 'decode'
  | 'encode';

export class SvgPngError extends Error {
  readonly code: SvgPngErrorCode;

  constructor(code: SvgPngErrorCode, message: string) {
    super(message);
    this.name = 'SvgPngError';
    this.code = code;
  }
}

function fail(code: SvgPngErrorCode, message: string): never {
  throw new SvgPngError(code, message);
}

/** Vector shapes, paint servers, text and filter primitives; nothing executable. */
const ALLOWED_ELEMENTS = new Set([
  'svg', 'g', 'defs', 'symbol', 'use', 'path', 'rect', 'circle', 'ellipse', 'line',
  'polyline', 'polygon', 'text', 'tspan', 'textPath', 'title', 'desc', 'style',
  'clipPath', 'mask', 'marker', 'pattern', 'linearGradient', 'radialGradient', 'stop',
  'filter', 'feBlend', 'feColorMatrix', 'feComponentTransfer', 'feComposite',
  'feConvolveMatrix', 'feDiffuseLighting', 'feDisplacementMap', 'feDistantLight',
  'feDropShadow', 'feFlood', 'feFuncA', 'feFuncB', 'feFuncG', 'feFuncR',
  'feGaussianBlur', 'feMerge', 'feMergeNode', 'feMorphology', 'feOffset',
  'fePointLight', 'feSpecularLighting', 'feSpotLight', 'feTile', 'feTurbulence',
]);

/** Elements whose text content should be kept verbatim (style is cleaned separately). */
const TEXT_ELEMENTS = new Set(['text', 'tspan', 'textPath', 'title', 'desc', 'style']);

const URL_ATTRIBUTES = new Set([
  'href', 'xlink:href', 'src', 'action', 'formaction', 'poster', 'data', 'background',
]);

/** Inert SVG attributes kept after sanitization; anything else is dropped. */
const ALLOWED_ATTRIBUTES = new Set([
  'id', 'class', 'style', 'lang', 'tabindex', 'role', 'focusable', 'version',
  'xmlns', 'xml:lang', 'xml:space', 'href', 'xlink:href',
  'x', 'y', 'x1', 'y1', 'x2', 'y2', 'cx', 'cy', 'r', 'rx', 'ry', 'width', 'height',
  'd', 'points', 'pathlength', 'viewbox', 'preserveaspectratio', 'transform',
  'transform-origin', 'rotate', 'textlength', 'lengthadjust', 'dx', 'dy', 'startoffset',
  'method', 'spacing', 'side',
  'alignment-baseline', 'baseline-shift', 'clip', 'clip-path', 'clip-rule', 'color',
  'color-interpolation', 'color-interpolation-filters', 'color-rendering', 'cursor',
  'direction', 'display', 'dominant-baseline', 'fill', 'fill-opacity', 'fill-rule',
  'filter', 'flood-color', 'flood-opacity', 'font-family', 'font-size', 'font-size-adjust',
  'font-stretch', 'font-style', 'font-variant', 'font-weight', 'image-rendering',
  'isolation', 'letter-spacing', 'lighting-color', 'marker-end', 'marker-mid',
  'marker-start', 'mask', 'mask-type', 'mix-blend-mode', 'opacity', 'overflow',
  'paint-order', 'pointer-events', 'shape-rendering', 'stop-color', 'stop-opacity',
  'stroke', 'stroke-dasharray', 'stroke-dashoffset', 'stroke-linecap', 'stroke-linejoin',
  'stroke-miterlimit', 'stroke-opacity', 'stroke-width', 'text-anchor', 'text-decoration',
  'text-rendering', 'unicode-bidi', 'vector-effect', 'visibility', 'word-spacing',
  'writing-mode',
  'fx', 'fy', 'fr', 'offset', 'gradientunits', 'gradienttransform', 'spreadmethod',
  'patternunits', 'patterncontentunits', 'patterntransform', 'clippathunits', 'maskunits',
  'maskcontentunits', 'markerwidth', 'markerheight', 'markerunits', 'refx', 'refy', 'orient',
  'filterunits', 'primitiveunits', 'xchannelselector', 'ychannelselector', 'stddeviation',
  'in', 'in2', 'result', 'mode', 'type', 'values', 'tablevalues', 'slope', 'intercept',
  'amplitude', 'exponent', 'targetx', 'targety', 'edgemode', 'kernelmatrix',
  'kernelunitlength', 'order', 'divisor', 'bias', 'scale', 'seed', 'numoctaves',
  'stitchtiles', 'basefrequency', 'radius', 'k1', 'k2', 'k3', 'k4', 'surfacescale',
  'diffuseconstant', 'specularconstant', 'specularexponent', 'limitingconeangle',
  'pointsatx', 'pointsaty', 'pointsatz', 'z', 'azimuth', 'elevation',
]);

function isAllowedAttribute(lower: string): boolean {
  return (
    ALLOWED_ATTRIBUTES.has(lower) ||
    lower.startsWith('aria-') ||
    lower.startsWith('data-') ||
    lower.startsWith('xmlns:')
  );
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function decodeXmlEntities(value: string): string {
  return value.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (_match, body: string) => {
    const lower = body.toLowerCase();
    if (lower === 'amp') return '&';
    if (lower === 'lt') return '<';
    if (lower === 'gt') return '>';
    if (lower === 'quot') return '"';
    if (lower === 'apos') return "'";
    const code = lower.startsWith('#x')
      ? Number.parseInt(lower.slice(2), 16)
      : Number.parseInt(lower.slice(1), 10);
    if (!Number.isFinite(code) || code <= 0 || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) {
      return '';
    }
    try {
      return String.fromCodePoint(code);
    } catch {
      return '';
    }
  });
}

/** Remove CSS constructs that could import or fetch anything outside the document. */
function sanitizeCss(input: string): string {
  let css = input.replace(/\/\*[\s\S]*?\*\//g, '');
  // Backslash escapes can hide url(/@import tokens from the checks below.
  if (css.includes('\\')) return '';
  css = css.replace(/@import[^;]*;?/gi, '');
  css = css.replace(/expression\s*\([^)]*\)/gi, '');
  css = css.replace(/(?:behavior|-moz-binding)\s*:[^;}]*;?/gi, '');
  css = css.replace(
    /url\s*\(\s*(['"]?)(.*?)\1\s*\)/gi,
    (match: string, _quote: string, target: string) =>
      /^#[^\s"')]+$/.test(target.trim()) ? match : 'none',
  );
  if (
    /javascript\s*:|vbscript\s*:|@import|expression\s*\(|behavior\s*:|-moz-binding|image-set\s*\(|image\s*\(|cross-fade\s*\(/i.test(css)
  ) {
    return '';
  }
  return css.trim();
}

interface RawAttribute {
  name: string;
  value: string;
}

function parseAttributes(text: string): RawAttribute[] {
  const attributes: RawAttribute[] = [];
  const pattern = /([^\s"'=<>\x60/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>\x60]+)))?/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(text)) !== null) {
    attributes.push({
      name: match[1]!,
      value: match[2] ?? match[3] ?? match[4] ?? '',
    });
  }
  return attributes;
}

function isSafeAttributeValue(decoded: string): boolean {
  // CSS escapes (e.g. u\72l(...)) are decoded by the browser; reject them outright.
  if (decoded.includes('\\')) return false;
  const compact = Array.from(decoded)
    .filter((char) => char.charCodeAt(0) > 0x20)
    .join('')
    .toLowerCase();
  if (compact.includes('javascript:') || compact.includes('vbscript:')) return false;
  if (/data\s*:\s*text\/html/i.test(decoded)) return false;
  if (
    /@import|expression\s*\(|-moz-binding|behavior\s*:|image-set\s*\(|image\s*\(|cross-fade\s*\(/i.test(
      decoded,
    )
  ) {
    return false;
  }
  if (/url\s*\(/i.test(decoded)) {
    // Every url(...) reference must stay inside this document.
    const withoutLocal = decoded.replace(/url\s*\(\s*(['"]?)#[^)]*\)/gi, '');
    if (/url\s*\(/i.test(withoutLocal)) return false;
  }
  return true;
}

function sanitizeAttributes(
  attributes: RawAttribute[],
  onRemoved: (count: number) => void,
): string[] {
  const output: string[] = [];
  let removed = 0;
  for (const attribute of attributes) {
    const lower = attribute.name.toLowerCase();
    if (lower.startsWith('on') || lower === 'xml:base' || lower === 'srcdoc') {
      removed += 1;
      continue;
    }
    if (!isAllowedAttribute(lower)) {
      removed += 1;
      continue;
    }
    if (URL_ATTRIBUTES.has(lower)) {
      const decoded = decodeXmlEntities(attribute.value).trim();
      if (lower === 'href' || lower === 'xlink:href') {
        if (!/^#[^\s"'<>]*$/.test(decoded)) {
          removed += 1;
          continue;
        }
        output.push(`${attribute.name}="${escapeXml(decoded)}"`);
      } else {
        removed += 1;
      }
      continue;
    }
    const decoded = decodeXmlEntities(attribute.value);
    if (lower === 'style') {
      const cleaned = sanitizeCss(decoded);
      if (cleaned.length === 0) {
        if (decoded.trim().length > 0) removed += 1;
        continue;
      }
      if (cleaned !== decoded.trim()) removed += 1;
      output.push(`${attribute.name}="${escapeXml(cleaned)}"`);
      continue;
    }
    if (!isSafeAttributeValue(decoded)) {
      removed += 1;
      continue;
    }
    output.push(`${attribute.name}="${escapeXml(decoded)}"`);
  }
  onRemoved(removed);
  return output;
}

export interface SanitizedSvg {
  svg: string;
  removedElements: string[];
  removedAttributes: number;
}

function findTagEnd(source: string, from: number): number {
  let quote: string | null = null;
  for (let index = from; index < source.length; index += 1) {
    const char = source[index];
    if (quote) {
      if (char === quote) quote = null;
    } else if (char === '"' || char === "'") {
      quote = char;
    } else if (char === '>') {
      return index;
    }
  }
  return -1;
}

function lastElement(stack: readonly string[]): string {
  return stack[stack.length - 1] ?? '';
}

/**
 * Sanitize untrusted SVG markup into a self-contained, inert SVG document.
 * Unknown elements (script, foreignObject, image, a, animations…) are dropped
 * together with their subtrees; event handlers and non-local URLs are removed.
 */
export function sanitizeSvg(input: string): SanitizedSvg {
  if (typeof input !== 'string' || input.trim().length === 0) {
    fail('empty', 'SVG source is empty.');
  }
  if (new TextEncoder().encode(input).length > MAX_SVG_BYTES) {
    fail('too-large', 'SVG source is larger than 5 MB.');
  }
  const source = input.replace(/^\uFEFF/, '');
  const output: string[] = [];
  const stack: string[] = [];
  const removed = new Set<string>();
  let removedAttributes = 0;
  let skipDepth = 0;
  let rootSeen = false;
  let rootClosed = false;
  let index = 0;

  const emitText = (text: string) => {
    if (skipDepth > 0) return;
    const parent = lastElement(stack);
    if (parent === 'style') {
      const css = sanitizeCss(text);
      if (css.length > 0) output.push(escapeXml(css));
      return;
    }
    if (TEXT_ELEMENTS.has(parent)) output.push(text);
  };

  while (index < source.length) {
    const lt = source.indexOf('<', index);
    if (lt < 0) {
      emitText(source.slice(index));
      break;
    }
    if (lt > index) emitText(source.slice(index, lt));

    if (source.startsWith('<!--', lt)) {
      const end = source.indexOf('-->', lt + 4);
      if (end < 0) fail('malformed', 'Unterminated XML comment.');
      index = end + 3;
      continue;
    }
    if (source.startsWith('<![CDATA[', lt)) {
      const end = source.indexOf(']]>', lt + 9);
      if (end < 0) fail('malformed', 'Unterminated CDATA section.');
      emitText(escapeXml(source.slice(lt + 9, end)));
      index = end + 3;
      continue;
    }
    if (source.startsWith('<?', lt)) {
      const end = source.indexOf('?>', lt + 2);
      if (end < 0) fail('malformed', 'Unterminated processing instruction.');
      index = end + 2;
      continue;
    }
    if (source.startsWith('<!', lt)) {
      // DOCTYPE / ENTITY declarations are discarded so nothing can expand or fetch.
      const end = findTagEnd(source, lt + 2);
      if (end < 0) fail('malformed', 'Unterminated declaration.');
      index = end + 1;
      continue;
    }

    const end = findTagEnd(source, lt + 1);
    if (end < 0) fail('malformed', 'Unterminated tag.');
    const rawTag = source.slice(lt + 1, end);
    index = end + 1;

    if (rawTag.startsWith('/')) {
      const name = rawTag.slice(1).trim();
      if (skipDepth > 0) {
        skipDepth -= 1;
        continue;
      }
      if (stack.length === 0) fail('malformed', 'Unexpected closing tag.');
      if (stack[stack.length - 1] !== name) fail('malformed', 'Mismatched closing tag.');
      stack.pop();
      output.push(`</${name}>`);
      if (stack.length === 0) rootClosed = true;
      continue;
    }

    const selfClosing = /\/\s*$/.test(rawTag);
    const body = selfClosing ? rawTag.replace(/\/\s*$/, '') : rawTag;
    const nameMatch = /^([A-Za-z_][\w:.-]*)/.exec(body);
    if (!nameMatch) fail('malformed', 'Invalid tag.');
    const name = nameMatch[1]!;

    if (skipDepth > 0) {
      if (!selfClosing) skipDepth += 1;
      continue;
    }
    if (!ALLOWED_ELEMENTS.has(name)) {
      removed.add(name.toLowerCase());
      if (!selfClosing) skipDepth = 1;
      continue;
    }
    if (stack.length === 0) {
      if (rootSeen) fail('malformed', 'Multiple root elements.');
      if (name !== 'svg') fail('not-svg', 'The root element must be <svg>.');
      rootSeen = true;
    }
    if (rootClosed) fail('malformed', 'Content after the root element.');

    const attributes = sanitizeAttributes(
      parseAttributes(body.slice(name.length)),
      (count) => {
        removedAttributes += count;
      },
    );
    output.push(`<${name}${attributes.map((attr) => ` ${attr}`).join('')}${selfClosing ? '/' : ''}>`);
    if (!selfClosing) {
      stack.push(name);
    } else if (stack.length === 0) {
      rootClosed = true;
    }
  }

  if (!rootSeen) fail('not-svg', 'No <svg> root element found.');
  if (skipDepth > 0 || stack.length > 0) fail('malformed', 'Unclosed element in SVG.');
  return {
    svg: output.join(''),
    removedElements: [...removed],
    removedAttributes,
  };
}

const LENGTH_PATTERN = /^([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)(px|pt|pc|mm|cm|in)?$/i;

const UNIT_FACTORS: Record<string, number> = {
  px: 1,
  pt: 96 / 72,
  pc: 16,
  mm: 96 / 25.4,
  cm: 96 / 2.54,
  in: 96,
};

/** Parse an absolute SVG length into CSS pixels; percentages and junk return null. */
export function parseSvgLength(value: string): number | null {
  if (typeof value !== 'string') return null;
  const match = LENGTH_PATTERN.exec(value.trim());
  if (!match) return null;
  const amount = Number(match[1]);
  const unit = (match[2] ?? 'px').toLowerCase();
  const factor = UNIT_FACTORS[unit];
  if (!factor || !Number.isFinite(amount) || amount <= 0) return null;
  const pixels = amount * factor;
  return Number.isFinite(pixels) && pixels > 0 ? pixels : null;
}

export type DimensionSource = 'attributes' | 'viewBox' | 'default';

export interface SvgDimensions {
  width: number;
  height: number;
  aspectRatio: number;
  viewBox: readonly [number, number, number, number] | null;
  source: DimensionSource;
}

export const SVG_DEFAULT_WIDTH = 300;
export const SVG_DEFAULT_HEIGHT = 150;

function readRootSvgAttributes(source: string): Map<string, string> {
  const map = new Map<string, string>();
  const match = /<svg(?=[\s/>])/i.exec(source);
  if (!match) return map;
  const start = match.index + match[0].length;
  const end = findTagEnd(source, start);
  if (end < 0) return map;
  const body = source.slice(start, end).replace(/\/\s*$/, '');
  const parsed = parseAttributes(body);
  for (const attribute of parsed) map.set(attribute.name, decodeXmlEntities(attribute.value).trim());
  return map;
}

function parseViewBox(value: string | undefined): readonly [number, number, number, number] | null {
  if (!value) return null;
  const parts = value.trim().split(/[\s,]+/).map(Number);
  if (parts.length !== 4 || parts.some((part) => !Number.isFinite(part))) return null;
  const [minX, minY, width, height] = parts as [number, number, number, number];
  if (width <= 0 || height <= 0) return null;
  return [minX, minY, width, height];
}

/** Read intrinsic SVG dimensions from width/height, falling back to viewBox then 300×150. */
export function parseSvgDimensions(svg: string): SvgDimensions {
  if (typeof svg !== 'string' || svg.trim().length === 0) {
    fail('empty', 'SVG source is empty.');
  }
  const attributes = readRootSvgAttributes(svg);
  const viewBox = parseViewBox(attributes.get('viewBox'));
  const width = parseSvgLength(attributes.get('width') ?? '');
  const height = parseSvgLength(attributes.get('height') ?? '');

  if (width !== null && height !== null) {
    return {
      width,
      height,
      aspectRatio: width / height,
      viewBox,
      source: 'attributes',
    };
  }
  if (viewBox) {
    return {
      width: viewBox[2],
      height: viewBox[3],
      aspectRatio: viewBox[2] / viewBox[3],
      viewBox,
      source: 'viewBox',
    };
  }
  return {
    width: SVG_DEFAULT_WIDTH,
    height: SVG_DEFAULT_HEIGHT,
    aspectRatio: SVG_DEFAULT_WIDTH / SVG_DEFAULT_HEIGHT,
    viewBox: null,
    source: 'default',
  };
}

export interface OutputDimensions {
  width: number;
  height: number;
}

/** Scale an SVG to the chosen pixel width while preserving its aspect ratio. */
export function computeTargetDimensions(
  natural: { width: number; height: number },
  targetWidth: number,
): OutputDimensions {
  if (
    !Number.isFinite(natural.width) ||
    !Number.isFinite(natural.height) ||
    natural.width <= 0 ||
    natural.height <= 0
  ) {
    fail('size', 'SVG dimensions must be positive numbers.');
  }
  if (
    !Number.isInteger(targetWidth) ||
    targetWidth < MIN_OUTPUT_WIDTH ||
    targetWidth > MAX_OUTPUT_WIDTH
  ) {
    fail('size', 'Output width must be a whole number between 16 and 4096 pixels.');
  }
  const height = Math.max(1, Math.round((targetWidth * natural.height) / natural.width));
  if (height > MAX_OUTPUT_HEIGHT) {
    fail('size', 'Output height is too large. Pick a smaller width.');
  }
  return { width: targetWidth, height };
}

/** Accept transparent (null) or a valid hex background color. */
export function normalizePngBackground(input: string | null): string | null {
  if (input === null) return null;
  if (typeof input !== 'string') fail('color', 'Background must be a hex color.');
  const match = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(input.trim());
  if (!match) fail('color', 'Background must be a hex color.');
  const raw = match[1]!.toLowerCase();
  const full =
    raw.length === 3
      ? raw
          .split('')
          .map((channel) => channel + channel)
          .join('')
      : raw;
  return `#${full}`;
}

/** Validate an uploaded file before reading it as text. */
export function validateSvgFile(file: Pick<File, 'name' | 'type' | 'size'>): 'ok' | 'type' | 'size' {
  const type = (file.type || '').toLowerCase().split(';')[0]!.trim();
  const isSvg = type
    ? type === 'image/svg+xml'
    : file.name.toLowerCase().endsWith('.svg');
  if (!isSvg) return 'type';
  if (file.size > MAX_SVG_BYTES) return 'size';
  return 'ok';
}

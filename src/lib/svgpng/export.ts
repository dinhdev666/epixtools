import {
  SvgPngError,
  computeTargetDimensions,
  normalizePngBackground,
  parseSvgDimensions,
  sanitizeSvg,
} from './svgpng';

export const SVGPNG_FILENAME = 'epixtools-svg-to-png.png';

export interface RasterizeOptions {
  /** Already sanitized SVG markup. */
  svg: string;
  width: number;
  /** Hex background color, or null for a transparent PNG. */
  background: string | null;
}

export interface RasterizedSvg {
  blob: Blob;
  width: number;
  height: number;
  svg: string;
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.decoding = 'async';
    image.onload = () => resolve(image);
    image.onerror = () => reject(new SvgPngError('decode', 'The SVG could not be rendered.'));
    image.src = url;
  });
}

function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    try {
      canvas.toBlob((blob) => {
        if (blob && blob.type === 'image/png') resolve(blob);
        else reject(new SvgPngError('encode', 'PNG encoding returned no data.'));
      }, 'image/png');
    } catch {
      reject(new SvgPngError('encode', 'PNG encoding failed.'));
    }
  });
}

/**
 * Sanitize and rasterize locally. The sanitized SVG is loaded through a short-lived
 * blob: URL in an <img> (scripts never run in image context) and drawn to canvas.
 */
export async function rasterizeSvgToPng(
  source: string,
  options: Omit<RasterizeOptions, 'svg'>,
): Promise<RasterizedSvg> {
  const sanitized = sanitizeSvg(source).svg;
  const natural = parseSvgDimensions(sanitized);
  const target = computeTargetDimensions(natural, options.width);
  const background = normalizePngBackground(options.background);

  const svgBlob = new Blob([sanitized], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(svgBlob);
  try {
    const image = await loadImage(url);
    const canvas = document.createElement('canvas');
    canvas.width = target.width;
    canvas.height = target.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new SvgPngError('encode', 'Canvas 2D is not available.');
    if (background !== null) {
      ctx.fillStyle = background;
      ctx.fillRect(0, 0, target.width, target.height);
    }
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(image, 0, 0, target.width, target.height);
    const blob = await canvasToPngBlob(canvas);
    return { blob, width: target.width, height: target.height, svg: sanitized };
  } finally {
    URL.revokeObjectURL(url);
  }
}

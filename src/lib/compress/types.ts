export type OutputFormat = 'webp' | 'jpeg' | 'png';

export interface CompressSettings {
  quality: number;
  /** null keeps the original width. */
  maxWidth: number | null;
  format: OutputFormat;
}

export type CompressErrorCode = 'decode' | 'encode' | 'format' | 'generic';

export class CompressError extends Error {
  readonly code: CompressErrorCode;

  constructor(code: CompressErrorCode, message: string) {
    super(message);
    this.name = 'CompressError';
    this.code = code;
  }
}

export interface CompressResult {
  blob: Blob;
  filename: string;
  format: OutputFormat;
  mimeType: string;
  width: number;
  height: number;
  originalWidth: number;
  originalHeight: number;
  originalBytes: number;
  outputBytes: number;
  savedBytes: number;
  savedRatio: number;
  savedPercent: number;
  keptOriginal: boolean;
}

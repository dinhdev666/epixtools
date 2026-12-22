export const MAX_IMAGES = 20;
export const MAX_FILE_BYTES = 25 * 1024 * 1024;

export const ACCEPTED_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
const ACCEPTED_EXTENSIONS = new Set(['jpg', 'jpeg', 'png', 'webp']);

export interface FileLike {
  name: string;
  type: string;
  size: number;
}

export type RejectReason = 'type' | 'size' | 'limit';

export interface ValidationResult<T extends FileLike> {
  accepted: T[];
  rejected: Array<{ file: T; reason: RejectReason }>;
}

export function isAcceptedImage(file: Pick<FileLike, 'name' | 'type'>): boolean {
  const type = (file.type || '').toLowerCase();
  if (type) {
    return (ACCEPTED_MIME_TYPES as readonly string[]).includes(type);
  }
  // Some drag sources omit the MIME type; only then consult the extension.
  const extension = file.name.toLowerCase().split('.').pop() ?? '';
  return ACCEPTED_EXTENSIONS.has(extension);
}

/**
 * Validate a new drop/pick against the current batch.
 * Priority per file: unsupported type, oversized file, then batch capacity.
 */
export function validateIncomingFiles<T extends FileLike>(
  existingCount: number,
  incoming: readonly T[],
  maxImages = MAX_IMAGES,
  maxBytes = MAX_FILE_BYTES,
): ValidationResult<T> {
  const accepted: T[] = [];
  const rejected: Array<{ file: T; reason: RejectReason }> = [];

  for (const file of incoming) {
    if (!isAcceptedImage(file)) {
      rejected.push({ file, reason: 'type' });
    } else if (file.size > maxBytes) {
      rejected.push({ file, reason: 'size' });
    } else if (existingCount + accepted.length >= maxImages) {
      rejected.push({ file, reason: 'limit' });
    } else {
      accepted.push(file);
    }
  }
  return { accepted, rejected };
}

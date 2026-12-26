import { describe, expect, it } from 'vitest';
import {
  CONVERT_QUALITY_MAX,
  CONVERT_QUALITY_MIN,
  ConvertError,
  clampConvertQuality,
  convertFilename,
  convertImageFile,
  defaultConvertTarget,
} from '@/lib/convert/convert';
import { detectImageFormat } from '@/lib/image/format';
import { MAX_RASTER_BYTES } from '@/lib/image/io';

function fakeFile(name: string, type: string, size = 32): File {
  return { name, type, size } as File;
}

describe('raster format detection', () => {
  it('detects JPG, PNG, and WebP from MIME types', () => {
    expect(detectImageFormat({ name: 'x.bin', type: 'image/jpeg' })).toBe('jpeg');
    expect(detectImageFormat({ name: 'x.bin', type: 'IMAGE/PNG' })).toBe('png');
    expect(detectImageFormat({ name: 'x.bin', type: 'image/webp' })).toBe('webp');
  });

  it('falls back to extensions only when MIME is empty', () => {
    expect(detectImageFormat({ name: 'photo.JPG', type: '' })).toBe('jpeg');
    expect(detectImageFormat({ name: 'photo.jpeg', type: '' })).toBe('jpeg');
    expect(detectImageFormat({ name: 'photo.png', type: '' })).toBe('png');
    expect(detectImageFormat({ name: 'photo.WebP', type: '' })).toBe('webp');
    expect(detectImageFormat({ name: 'photo.png', type: 'application/octet-stream' })).toBeNull();
    expect(detectImageFormat({ name: 'photo.gif', type: '' })).toBeNull();
    expect(detectImageFormat({ name: 'png', type: '' })).toBeNull();
  });
});

describe('conversion planning', () => {
  it('chooses WebP by default and PNG when the source is already WebP', () => {
    expect(defaultConvertTarget('jpeg')).toBe('webp');
    expect(defaultConvertTarget('png')).toBe('webp');
    expect(defaultConvertTarget('webp')).toBe('png');
  });

  it('builds safe descriptive output filenames', () => {
    expect(convertFilename('photo.png', 'jpeg')).toBe('photo-converted.jpg');
    expect(convertFilename('folder/sub\\my photo.PNG', 'webp')).toBe(
      'folder-sub-my photo-converted.webp',
    );
    expect(convertFilename('.hidden', 'png')).toBe('.hidden-converted.png');
    expect(convertFilename('bad\u0000name.jpg', 'png')).toBe('badname-converted.png');
    expect(convertFilename('', 'png')).toBe('image-converted.png');
  });

  it('clamps quality to whole numbers between 40 and 100', () => {
    expect(CONVERT_QUALITY_MIN).toBe(40);
    expect(CONVERT_QUALITY_MAX).toBe(100);
    expect(clampConvertQuality(39)).toBe(40);
    expect(clampConvertQuality(100)).toBe(100);
    expect(clampConvertQuality(250)).toBe(100);
    expect(clampConvertQuality(87.6)).toBe(88);
    expect(clampConvertQuality(Number.NaN)).toBe(90);
    expect(clampConvertQuality(Number.POSITIVE_INFINITY)).toBe(90);
  });
});

describe('conversion validation', () => {
  it('rejects wrong types, oversized files, same-format targets, and unknown targets', async () => {
    const cases: Array<[File, 'png' | 'jpeg' | 'webp' | 'gif', string]> = [
      [fakeFile('x.gif', 'image/gif'), 'png', 'type'],
      [fakeFile('x.png', 'image/png', MAX_RASTER_BYTES + 1), 'webp', 'size'],
      [fakeFile('x.png', 'image/png'), 'png', 'same'],
      [fakeFile('x.jpg', 'image/jpeg'), 'gif', 'invalid'],
    ];
    for (const [file, format, code] of cases) {
      await expect(convertImageFile(file, { format: format as 'png', quality: 90 })).rejects.toMatchObject({
        name: 'ConvertError',
        code,
      });
    }
  });

  it('maps decode failures to a specific ConvertError', async () => {
    await expect(
      convertImageFile(fakeFile('broken.png', 'image/png'), { format: 'webp', quality: 90 }),
    ).rejects.toMatchObject({ name: 'ConvertError', code: 'decode' });
    await expect(
      convertImageFile(fakeFile('broken.png', 'image/png'), { format: 'webp', quality: 90 }),
    ).rejects.toBeInstanceOf(ConvertError);
  });
});

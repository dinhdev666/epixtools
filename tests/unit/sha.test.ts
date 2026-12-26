import { createHash, randomBytes } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  MAX_SHA_FILE_BYTES,
  ShaError,
  hashBytes,
  hashFile,
  hashText,
} from '@/lib/sha/sha';

const nodeHash = (algorithm: 'sha256' | 'sha512', data: Uint8Array | string) =>
  createHash(algorithm).update(data).digest('hex');

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('SHA-256 and SHA-512 vectors', () => {
  it('matches NIST vectors for empty input and abc', async () => {
    expect(await hashText('', 'SHA-256')).toBe(
      'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    );
    expect(await hashText('abc', 'SHA-256')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
    expect(await hashText('', 'SHA-512')).toBe(
      'cf83e1357eefb8bdf1542850d66d8007d620e4050b5715dc83f4a921d36ce9ce47d0d13c5d85f2b0ff8318d2877eec2f63b931bd47417a81a538327af927da3e',
    );
    expect(await hashText('abc', 'SHA-512')).toBe(
      'ddaf35a193617abacc417349ae20413112e6fa4e89a97ea20a9eeee64b55d39a2192992a274fc1a836ba3c23a3feebbd454d4423643ce80e2a9ac94fa54ca49f',
    );
  });

  it('hashes UTF-8 text including astral and combining characters', async () => {
    const sample = 'Xin chào 🌏 — 日本語 — العربية — e\u0301';
    for (const algorithm of ['SHA-256', 'SHA-512'] as const) {
      const expected = nodeHash(algorithm === 'SHA-256' ? 'sha256' : 'sha512', Buffer.from(sample, 'utf8'));
      expect(await hashText(sample, algorithm)).toBe(expected);
    }
  });

  it('hashes arbitrary bytes and local files identically to Node crypto', async () => {
    const bytes = new Uint8Array(randomBytes(4097));
    for (const algorithm of ['SHA-256', 'SHA-512'] as const) {
      const expected = nodeHash(algorithm === 'SHA-256' ? 'sha256' : 'sha512', bytes);
      expect(await hashBytes(bytes, algorithm)).toBe(expected);
      const file = new File([bytes], 'sample.bin', { type: 'application/octet-stream' });
      expect(await hashFile(file, algorithm)).toBe(expected);
    }
    const empty = new File([], 'empty.txt', { type: 'text/plain' });
    expect(await hashFile(empty, 'SHA-256')).toBe(
      'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    );
  });
});

describe('SHA error handling', () => {
  it('returns lowercase 64/128-character hexadecimal digests', async () => {
    expect(await hashText('length check', 'SHA-256')).toMatch(/^[0-9a-f]{64}$/);
    expect(await hashText('length check', 'SHA-512')).toMatch(/^[0-9a-f]{128}$/);
  });

  it('rejects oversized, unreadable, invalid-algorithm, and crypto-less inputs', async () => {
    const huge = { size: MAX_SHA_FILE_BYTES + 1, arrayBuffer: async () => new ArrayBuffer(0) } as File;
    await expect(hashFile(huge, 'SHA-256')).rejects.toMatchObject({ name: 'ShaError', code: 'size' });
    const broken = {
      size: 10,
      arrayBuffer: async () => {
        throw new Error('disk failed');
      },
    } as unknown as File;
    await expect(hashFile(broken, 'SHA-256')).rejects.toMatchObject({ name: 'ShaError', code: 'read' });
    await expect(hashBytes(new Uint8Array(), 'SHA-1' as never)).rejects.toMatchObject({
      name: 'ShaError',
      code: 'invalid',
    });
    await expect(hashBytes(new Uint8Array(), 'SHA-1' as never)).rejects.toBeInstanceOf(ShaError);
    vi.stubGlobal('crypto', undefined);
    await expect(hashText('abc', 'SHA-256')).rejects.toMatchObject({ name: 'ShaError', code: 'crypto' });
  });
});

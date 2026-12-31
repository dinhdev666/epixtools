import { createHash, randomBytes } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  MAX_SHA_FILE_BYTES,
  SHA_ALGORITHMS,
  ShaError,
  hashBytes,
  hashFile,
  hashText,
  shaDigestMatches,
} from '@/lib/sha/sha';

const nodeHash = (algorithm: 'sha1' | 'sha256' | 'sha384' | 'sha512', data: Uint8Array | string) =>
  createHash(algorithm).update(data).digest('hex');

const NODE_NAMES = {
  'SHA-1': 'sha1',
  'SHA-256': 'sha256',
  'SHA-384': 'sha384',
  'SHA-512': 'sha512',
} as const;

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('SHA vectors', () => {
  it('exposes SHA-1, SHA-256, SHA-384, and SHA-512 in the algorithm allowlist', () => {
    expect(SHA_ALGORITHMS).toEqual(['SHA-1', 'SHA-256', 'SHA-384', 'SHA-512']);
  });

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
    expect(await hashText('', 'SHA-384')).toBe(
      '38b060a751ac96384cd9327eb1b1e36a21fdb71114be07434c0cc7bf63f6e1da274edebfe76f65fbd51ad2f14898b95b',
    );
    expect(await hashText('abc', 'SHA-384')).toBe(
      'cb00753f45a35e8bb5a03d699ac65007272c32ab0eded1631a8b605a43ff5bed8086072ba1e7cc2358baeca134c825a7',
    );
    expect(await hashText('', 'SHA-1')).toBe('da39a3ee5e6b4b0d3255bfef95601890afd80709');
    expect(await hashText('abc', 'SHA-1')).toBe('a9993e364706816aba3e25717850c26c9cd0d89d');
  });

  it('hashes UTF-8 text including astral and combining characters', async () => {
    const sample = 'Xin chào 🌏 — 日本語 — العربية — e\u0301';
    for (const algorithm of SHA_ALGORITHMS) {
      const expected = nodeHash(NODE_NAMES[algorithm], Buffer.from(sample, 'utf8'));
      expect(await hashText(sample, algorithm)).toBe(expected);
    }
  });

  it('hashes arbitrary bytes and local files identically to Node crypto', async () => {
    const bytes = new Uint8Array(randomBytes(4097));
    for (const algorithm of SHA_ALGORITHMS) {
      const expected = nodeHash(NODE_NAMES[algorithm], bytes);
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
    expect(await hashText('length check', 'SHA-1')).toMatch(/^[0-9a-f]{40}$/);
    expect(await hashText('length check', 'SHA-256')).toMatch(/^[0-9a-f]{64}$/);
    expect(await hashText('length check', 'SHA-384')).toMatch(/^[0-9a-f]{96}$/);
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
    await expect(hashBytes(new Uint8Array(), 'MD5' as never)).rejects.toMatchObject({
      name: 'ShaError',
      code: 'invalid',
    });
    await expect(hashBytes(new Uint8Array(), 'MD5' as never)).rejects.toBeInstanceOf(ShaError);
    await expect(hashText('abc', 'SHA-224' as never)).rejects.toMatchObject({
      name: 'ShaError',
      code: 'invalid',
    });
    await expect(hashFile(new File(['abc'], 'a.txt'), 'md5' as never)).rejects.toMatchObject({
      name: 'ShaError',
      code: 'invalid',
    });
    vi.stubGlobal('crypto', undefined);
    await expect(hashText('abc', 'SHA-256')).rejects.toMatchObject({ name: 'ShaError', code: 'crypto' });
  });
});

describe('shaDigestMatches', () => {
  const digest = 'a9993e364706816aba3e25717850c26c9cd0d89d';

  it('compares digests case-insensitively and ignores outer whitespace', () => {
    expect(shaDigestMatches(digest, digest)).toBe(true);
    expect(shaDigestMatches(digest, digest.toUpperCase())).toBe(true);
    expect(shaDigestMatches(digest.toUpperCase(), digest)).toBe(true);
    expect(shaDigestMatches(digest, `  ${digest.toUpperCase()} \n`)).toBe(true);
    expect(shaDigestMatches(` ${digest} `, digest)).toBe(true);
  });

  it('returns false for empty, mismatched, truncated, and embedded-whitespace expectations', () => {
    expect(shaDigestMatches(digest, '')).toBe(false);
    expect(shaDigestMatches(digest, '   ')).toBe(false);
    expect(shaDigestMatches(digest, digest.slice(0, -1))).toBe(false);
    expect(shaDigestMatches(digest, `${digest.slice(0, 20)} ${digest.slice(20)}`)).toBe(false);
    expect(shaDigestMatches(digest, digest.replace('a', 'b'))).toBe(false);
  });
});

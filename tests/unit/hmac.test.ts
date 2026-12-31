import { createHmac } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  HMAC_ALGORITHMS,
  HmacError,
  MAX_HMAC_FILE_BYTES,
  hmacBytes,
  hmacFile,
  hmacText,
  type HmacAlgorithm,
} from '@/lib/hmac/hmac';

const NODE_NAMES: Record<HmacAlgorithm, string> = {
  'SHA-256': 'sha256',
  'SHA-384': 'sha384',
  'SHA-512': 'sha512',
};

function nodeHmac(key: Uint8Array | string, data: Uint8Array | string, algorithm: HmacAlgorithm): string {
  return createHmac(NODE_NAMES[algorithm], key).update(data).digest('hex');
}

// RFC 4231 test vectors (HMAC-SHA-256/384/512).
const CASE_1_KEY = new Uint8Array(20).fill(0x0b);
const CASE_1_DATA = 'Hi There';
const CASE_2 = { key: 'Jefe', data: 'what do ya want for nothing?' };
const CASE_3_KEY = new Uint8Array(20).fill(0xaa);
const CASE_3_DATA = new Uint8Array(50).fill(0xdd);
const CASE_6_KEY = new Uint8Array(131).fill(0xaa);
const CASE_6_DATA = 'Test Using Larger Than Block-Size Key - Hash Key First';

const RFC_4231: Record<HmacAlgorithm, { case1: string; case2: string; case3: string; case6: string }> = {
  'SHA-256': {
    case1: 'b0344c61d8db38535ca8afceaf0bf12b881dc200c9833da726e9376c2e32cff7',
    case2: '5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843',
    case3: '773ea91e36800e46854db8ebd09181a72959098b3ef8c122d9635514ced565fe',
    case6: '60e431591ee0b67f0d8a26aacbf5b77f8e0bc6213728c5140546040f0ee37f54',
  },
  'SHA-384': {
    case1:
      'afd03944d84895626b0825f4ab46907f15f9dadbe4101ec682aa034c7cebc59cfaea9ea9076ede7f4af152e8b2fa9cb6',
    case2:
      'af45d2e376484031617f78d2b58a6b1b9c7ef464f5a01b47e42ec3736322445e8e2240ca5e69e2c78b3239ecfab21649',
    case3:
      '88062608d3e6ad8a0aa2ace014c8a86f0aa635d947ac9febe83ef4e55966144b2a5ab39dc13814b94e3ab6e101a34f27',
    case6:
      '4ece084485813e9088d2c63a041bc5b44f9ef1012a2b588f3cd11f05033ac4c60c2ef6ab4030fe8296248df163f44952',
  },
  'SHA-512': {
    case1:
      '87aa7cdea5ef619d4ff0b4241a1d6cb02379f4e2ce4ec2787ad0b30545e17cdedaa833b7d6b8a702038b274eaea3f4e4be9d914eeb61f1702e696c203a126854',
    case2:
      '164b7a7bfcf819e2e395fbe73b56e0a387bd64222e831fd610270cd7ea2505549758bf75c05a994a6d034f65f8f0e6fdcaeab1a34d4a6b4b636e070a38bce737',
    case3:
      'fa73b0089d56a284efb0f0756c890be9b1b5dbdd8ee81a3655f83e33b2279d39bf3e848279a722c806b485a47e67c807b946a337bee8942674278859e13292fb',
    case6:
      '80b24263c7c1a3ebb71493c1dd7be8b49b46d1f41b4aeec1121b013783f8f3526b56d037e05f2598bd0fd2215d6a1e5295e64f73f63f0aec8b915a985d786598',
  },
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('HMAC RFC 4231 vectors', () => {
  it('matches the published vectors for all three algorithms', async () => {
    expect(HMAC_ALGORITHMS).toEqual(['SHA-256', 'SHA-384', 'SHA-512']);
    for (const algorithm of HMAC_ALGORITHMS) {
      const expected = RFC_4231[algorithm];
      const toHex = (bytes: Uint8Array) =>
        Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
      expect(toHex(await hmacBytes(CASE_1_KEY, new TextEncoder().encode(CASE_1_DATA), algorithm))).toBe(
        expected.case1,
      );
      expect((await hmacText(CASE_2.key, CASE_2.data, algorithm)).hex).toBe(expected.case2);
      expect(toHex(await hmacBytes(CASE_3_KEY, CASE_3_DATA, algorithm))).toBe(expected.case3);
      expect(
        toHex(await hmacBytes(CASE_6_KEY, new TextEncoder().encode(CASE_6_DATA), algorithm)),
      ).toBe(expected.case6);
    }
  });

  it('returns lowercase hex and standard Base64 of the same signature', async () => {
    const result = await hmacText(CASE_2.key, CASE_2.data, 'SHA-256');
    expect(result.algorithm).toBe('SHA-256');
    expect(result.hex).toBe(RFC_4231['SHA-256'].case2);
    expect(result.hex).toMatch(/^[0-9a-f]{64}$/);
    expect(result.base64).toBe('W9zBRr9gdU5qBCQmCJV1x1oAPwidJzmDnexYuWTsOEM=');
    for (const algorithm of HMAC_ALGORITHMS) {
      const output = await hmacText(CASE_2.key, CASE_2.data, algorithm);
      expect(Buffer.from(output.hex, 'hex').toString('base64')).toBe(output.base64);
      expect(output.hex).toBe(nodeHmac(CASE_2.key, CASE_2.data, algorithm));
    }
  });

  it('handles UTF-8 text including Vietnamese, CJK and emoji', async () => {
    const message = 'Xin chào 🌏 — 日本語 — العربية — e\u0301';
    for (const algorithm of HMAC_ALGORITHMS) {
      expect((await hmacText('bí-mật-🔑', message, algorithm)).hex).toBe(
        nodeHmac(Buffer.from('bí-mật-🔑', 'utf8'), Buffer.from(message, 'utf8'), algorithm),
      );
    }
    expect((await hmacText('k', '', 'SHA-256')).hex).toBe(nodeHmac('k', '', 'SHA-256'));
  });
});

describe('HMAC file input', () => {
  it('hashes local file bytes identically to text and Node crypto', async () => {
    const bytes = new TextEncoder().encode('file payload 🗂️');
    const file = new File([bytes], 'payload.bin', { type: 'application/octet-stream' });
    for (const algorithm of HMAC_ALGORITHMS) {
      const output = await hmacFile('secret', file, algorithm);
      expect(output.hex).toBe(nodeHmac('secret', bytes, algorithm));
    }
    const empty = new File([], 'empty.txt', { type: 'text/plain' });
    expect((await hmacFile('secret', empty, 'SHA-256')).hex).toBe(nodeHmac('secret', '', 'SHA-256'));
  });

  it('rejects oversized or unreadable files, empty secrets and bad algorithms', async () => {
    const huge = { size: MAX_HMAC_FILE_BYTES + 1, arrayBuffer: async () => new ArrayBuffer(0) };
    await expect(hmacFile('secret', huge, 'SHA-256')).rejects.toMatchObject({ name: 'HmacError', code: 'size' });
    const broken = {
      size: 10,
      arrayBuffer: async () => {
        throw new Error('disk failed');
      },
    };
    await expect(hmacFile('secret', broken, 'SHA-256')).rejects.toMatchObject({ code: 'read' });
    await expect(hmacText('', 'message', 'SHA-256')).rejects.toMatchObject({ code: 'secret' });
    await expect(hmacFile('', new File([], 'empty.txt'), 'SHA-256')).rejects.toMatchObject({ code: 'secret' });
    await expect(hmacText('secret', 'message', 'SHA-1' as never)).rejects.toMatchObject({ code: 'algorithm' });
    await expect(hmacBytes(new Uint8Array(1), new Uint8Array(1), 'MD5' as never)).rejects.toBeInstanceOf(
      HmacError,
    );
  });

  it('fails with a crypto error when Web Crypto subtle is unavailable', async () => {
    vi.stubGlobal('crypto', undefined);
    await expect(hmacText('secret', 'message', 'SHA-256')).rejects.toMatchObject({ code: 'crypto' });
    vi.stubGlobal('crypto', { subtle: {} });
    await expect(hmacText('secret', 'message', 'SHA-512')).rejects.toMatchObject({ code: 'crypto' });
  });
});

import { describe, expect, it } from 'vitest';
import {
  Base64Error,
  MAX_BASE64_FILE_BYTES,
  base64ToBytes,
  bytesToBase64,
  decodeBase64ToUtf8,
  decodedFilename,
  encodeUtf8ToBase64,
  encodedFilename,
  sanitizeDecodedName,
} from '@/lib/base64/base64';

/** Deterministic pseudo-random bytes so a failing case is always reproducible. */
function seededBytes(length: number, seed: number): Uint8Array {
  let state = seed >>> 0;
  const bytes = new Uint8Array(length);
  for (let index = 0; index < length; index += 1) {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = state;
    mixed = Math.imul(mixed ^ (mixed >>> 15), mixed | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    bytes[index] = ((mixed ^ (mixed >>> 14)) >>> 0) & 0xff;
  }
  return bytes;
}

function nodeBase64(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString('base64');
}

function expectBase64Error(
  callback: () => unknown,
  code: 'invalid' | 'utf8' | 'size',
): Base64Error {
  let caught: unknown;
  try {
    callback();
  } catch (error) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(Base64Error);
  expect(caught).toBeInstanceOf(Error);
  const error = caught as Base64Error;
  expect(error.code).toBe(code);
  return error;
}

describe('UTF-8 text encoding', () => {
  it('matches Node Buffer for known Base64 vectors', () => {
    const vectors: ReadonlyArray<readonly [string, string]> = [
      ['', ''],
      ['f', 'Zg=='],
      ['fo', 'Zm8='],
      ['foo', 'Zm9v'],
      ['foob', 'Zm9vYg=='],
      ['fooba', 'Zm9vYmE='],
      ['foobar', 'Zm9vYmFy'],
      ['Hello, world!', 'SGVsbG8sIHdvcmxkIQ=='],
    ];
    for (const [plain, encoded] of vectors) {
      expect(encodeUtf8ToBase64(plain)).toBe(encoded);
      expect(encodeUtf8ToBase64(plain)).toBe(Buffer.from(plain, 'utf8').toString('base64'));
      expect(decodeBase64ToUtf8(encoded)).toBe(plain);
    }
  });

  it('round-trips Unicode, emoji, CJK, combining marks and controls', () => {
    const samples = [
      'Xin chào 🌏 — 日本語 — العربية — e\u0301 — 🔐',
      '👩‍👩‍👧‍👦 family emoji with ZWJ',
      ' combining marks: a\u0300\u0301\u0302\u0303',
      'controls: \u0000\u0001\t\r\n end',
      'zero width: \u200b\u200d',
      'math: ∑ f(x) = ∫₀¹ x² dx ≤ ∞',
      '',
      ' ',
    ];
    for (const sample of samples) {
      const encoded = encodeUtf8ToBase64(sample);
      expect(encoded).toBe(Buffer.from(sample, 'utf8').toString('base64'));
      expect(decodeBase64ToUtf8(encoded)).toBe(sample);
      expect(decodeBase64ToUtf8(encoded.replace(/=+$/, ''))).toBe(sample);
    }
  });

  it('encodes empty and whitespace-only text as empty output', () => {
    expect(encodeUtf8ToBase64('')).toBe('');
    expect(decodeBase64ToUtf8('')).toBe('');
    expect(decodeBase64ToUtf8(' \t\r\n\f \n')).toBe('');
  });
});

describe('text decoding leniency', () => {
  it('accepts URL-safe characters for both bytes and UTF-8 text', () => {
    const bytes = new Uint8Array([0xfb, 0xff, 0xbf, 0x00, 0x3e, 0x3f]);
    const standard = nodeBase64(bytes);
    expect(standard).toContain('+');
    expect(standard).toContain('/');
    const urlSafe = standard.replace(/\+/g, '-').replace(/\//g, '_');
    expect(Array.from(base64ToBytes(urlSafe))).toEqual(Array.from(bytes));
    expect(Array.from(base64ToBytes(urlSafe.replace(/=+$/, '')))).toEqual(Array.from(bytes));
    expect(Array.from(base64ToBytes(standard))).toEqual(Array.from(bytes));

    // These samples use both '+' and '/' in standard Base64, so the URL-safe
    // swap is exercised for both characters.
    for (const sample of ['??>??', '???>']) {
      const textBytes = new TextEncoder().encode(sample);
      const textStandard = nodeBase64(textBytes);
      const textUrlSafe = textStandard.replace(/\+/g, '-').replace(/\//g, '_');
      expect(textStandard).toMatch(/[+/]/);
      expect(textStandard).not.toBe(textUrlSafe);
      expect(decodeBase64ToUtf8(textStandard)).toBe(sample);
      expect(decodeBase64ToUtf8(textUrlSafe)).toBe(sample);
      expect(decodeBase64ToUtf8(textUrlSafe.replace(/=+$/, ''))).toBe(sample);
    }
  });

  it('ignores ASCII whitespace everywhere, including inside padding', () => {
    expect(decodeBase64ToUtf8('SGVs\nbG8g\t d29y bGQh')).toBe('Hello world!');
    expect(decodeBase64ToUtf8('\fSGVsbG8=\r\n')).toBe('Hello');
    expect(decodeBase64ToUtf8('T Q = =')).toBe('M');
    expect(Array.from(base64ToBytes(' - _ 8 '))).toEqual([0xfb, 0xff]);
  });

  it('tolerates omitted padding when the data length is 2 or 3 mod 4', () => {
    expect(decodeBase64ToUtf8('Zg')).toBe('f');
    expect(decodeBase64ToUtf8('Zm8')).toBe('fo');
    expect(decodeBase64ToUtf8('Zm9v')).toBe('foo');
    expect(decodeBase64ToUtf8('Zm9vYg')).toBe('foob');
    expect(decodeBase64ToUtf8('Zm9vYmE')).toBe('fooba');
    expect(decodeBase64ToUtf8('Zm9vYmFy')).toBe('foobar');
    expect(Array.from(base64ToBytes('-_8'))).toEqual([0xfb, 0xff]);
  });

  it('rejects non-whitespace odd characters, not just non-ASCII ones', () => {
    for (const bad of [
      'TQ\u00a0==',
      'TQ\v==',
      'SGVsbG8*',
      'SGVsbG8=!',
      'é',
      'SGVsbG8_=',
      'SGVsbG8.',
      'SGVsbG8,',
    ]) {
      expectBase64Error(() => decodeBase64ToUtf8(bad), 'invalid');
    }
    expectBase64Error(() => decodeBase64ToUtf8('SGVsbG8_='), 'invalid');
    expectBase64Error(() => base64ToBytes('SGVs.bG8='), 'invalid');
  });

  it('rejects data lengths congruent to 1 mod 4', () => {
    for (const bad of ['A', 'AAAAA', 'SGVsbG8hA', 'AAAAAAAAA']) {
      expectBase64Error(() => decodeBase64ToUtf8(bad), 'invalid');
    }
    expectBase64Error(() => base64ToBytes('A'), 'invalid');
    expectBase64Error(() => base64ToBytes('AAAAA'), 'invalid');
  });

  it('rejects malformed or misplaced padding', () => {
    for (const bad of [
      'TQ=',
      'TWE==',
      'TQ===',
      'TQ====',
      '====',
      '=',
      '==',
      'TQ=A',
      'TQ==A',
      'T=Q=',
      'TQ==AAAA',
      'AAAA=',
      'AAAA==',
      'AAAA===',
      'TWE=AAAA',
    ]) {
      expectBase64Error(() => base64ToBytes(bad), 'invalid');
      expectBase64Error(() => decodeBase64ToUtf8(bad), 'invalid');
    }
  });

  it('reports invalid UTF-8 separately from invalid Base64', () => {
    const invalidSequences: number[][] = [
      [0xff],
      [0xfe, 0xff],
      [0x80],
      [0xc3, 0x28],
      [0xe2, 0x28, 0xa1],
      [0xf0, 0x28, 0x8c, 0xbc],
      [0xed, 0xa0, 0x80],
    ];
    for (const sequence of invalidSequences) {
      const encoded = nodeBase64(new Uint8Array(sequence));
      const error = expectBase64Error(() => decodeBase64ToUtf8(encoded), 'utf8');
      expect(error.message).not.toBe('');
      // Byte decoding still succeeds for binary payloads.
      expect(Array.from(base64ToBytes(encoded))).toEqual(sequence);
    }
  });
});

describe('binary encoding and decoding', () => {
  it('matches Node Buffer for all remainder lengths and larger payloads', () => {
    const lengths = [
      0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 15, 16, 17, 31, 63, 64, 65, 255, 256, 257, 1023, 1024, 1025,
      8191, 8192, 8193, 65535, 65537,
    ];
    for (const length of lengths) {
      const bytes = seededBytes(length, length + 17);
      const actual = bytesToBase64(bytes);
      const expected = nodeBase64(bytes);
      expect(actual, `length ${length}`).toBe(expected);
      const decoded = base64ToBytes(expected);
      expect(decoded, `length ${length}`).toBeInstanceOf(Uint8Array);
      expect(decoded.byteLength).toBe(length);
      expect(Array.from(decoded)).toEqual(Array.from(bytes));
    }
  });

  it('handles large byte arrays without spread or stack overflow', () => {
    const bytes = seededBytes(1_500_000, 99);
    const actual = bytesToBase64(bytes);
    const expected = nodeBase64(bytes);
    expect(actual).toBe(expected);
    expect(actual.length).toBe(Math.ceil(bytes.byteLength / 3) * 4);
    const decoded = base64ToBytes(expected);
    expect(decoded.byteLength).toBe(bytes.byteLength);
    expect(decoded[0]).toBe(bytes[0]);
    expect(decoded[bytes.byteLength - 1]).toBe(bytes[bytes.byteLength - 1]);
    expect(Buffer.compare(Buffer.from(decoded), Buffer.from(bytes))).toBe(0);
  });

  it('does not mutate or retain the input bytes', () => {
    const bytes = seededBytes(10, 3);
    const snapshot = Array.from(bytes);
    const encoded = bytesToBase64(bytes);
    expect(Array.from(bytes)).toEqual(snapshot);
    bytes[0] = (bytes[0]! + 1) & 0xff;
    expect(bytesToBase64(new Uint8Array(snapshot))).toBe(encoded);
  });

  it('enforces maxBytes against the decoded length before allocating output', () => {
    expect(base64ToBytes('QUJD', { maxBytes: 3 })).toEqual(new Uint8Array([65, 66, 67]));
    expectBase64Error(() => base64ToBytes('QUJD', { maxBytes: 2 }), 'size');
    expect(base64ToBytes('TQ==', { maxBytes: 1 })).toEqual(new Uint8Array([77]));
    expectBase64Error(() => base64ToBytes('TQ==', { maxBytes: 0 }), 'size');
    expect(base64ToBytes('TQ', { maxBytes: 1 })).toEqual(new Uint8Array([77]));
    expect(base64ToBytes('TWE', { maxBytes: 2 })).toEqual(new Uint8Array([77, 97]));
    expect(base64ToBytes('', { maxBytes: 0 })).toEqual(new Uint8Array(0));
    expect(base64ToBytes(' \n\t', { maxBytes: 0 })).toEqual(new Uint8Array(0));
    // The size guard counts decoded bytes, not Base64 characters.
    const encoded = nodeBase64(seededBytes(1000, 5));
    expectBase64Error(
      () => base64ToBytes(encoded.replace(/(.{4})/g, '$1\n'), { maxBytes: 999 }),
      'size',
    );
    expect(base64ToBytes(encoded, { maxBytes: 1000 }).byteLength).toBe(1000);
  });
});

describe('Base64Error and limit exports', () => {
  it('exposes a 25 MiB file limit', () => {
    expect(MAX_BASE64_FILE_BYTES).toBe(25 * 1024 * 1024);
  });

  it('constructs typed errors that remain Error instances', () => {
    const error = new Base64Error('size');
    expect(error).toBeInstanceOf(Error);
    expect(error).toBeInstanceOf(Base64Error);
    expect(error.code).toBe('size');
    expect(error.name).toBe('Base64Error');
    expect(error.message.length).toBeGreaterThan(0);
  });
});

describe('filename helpers', () => {
  it('derives encoded .txt names and sanitizes the original', () => {
    expect(encodedFilename('report.pdf')).toBe('report.pdf.base64.txt');
    expect(encodedFilename('archive.tar.gz')).toBe('archive.tar.gz.base64.txt');
    expect(encodedFilename('../../etc/passwd')).toBe('etcpasswd.base64.txt');
    expect(encodedFilename('..\\..\\secret\\keys.txt')).toBe('secretkeys.txt.base64.txt');
    expect(encodedFilename('bad\u0000name.txt')).toBe('badname.txt.base64.txt');
    const fallback = encodedFilename('   ');
    expect(fallback).toBe('decoded.bin.base64.txt');
  });

  it('strips Base64 text suffixes to recover the decoded name', () => {
    expect(decodedFilename('report.pdf.base64.txt')).toBe('report.pdf');
    expect(decodedFilename('report.pdf.b64')).toBe('report.pdf');
    expect(decodedFilename('report.pdf.base64')).toBe('report.pdf');
    expect(decodedFilename('report.pdf.txt')).toBe('report.pdf');
    expect(decodedFilename('photo.JPG.BASE64.TXT')).toBe('photo.JPG');
    expect(decodedFilename('payload.B64')).toBe('payload');
    expect(decodedFilename('notes.txt')).toBe('notes');
    expect(decodedFilename('no-suffix')).toBe('no-suffix');
    expect(decodedFilename('data.b64.txt.txt')).toBe('data');
  });

  it('round-trips encoded names for safe originals', () => {
    for (const original of ['report.pdf', 'notes', 'photo.jpg', 'archive-2026.tar', 'résumé.docx']) {
      expect(decodedFilename(encodedFilename(original))).toBe(original);
    }
  });

  it('falls back to decoded.bin when stripping or sanitizing leaves nothing safe', () => {
    for (const input of ['', '   ', '.b64', '.base64', '.txt', '..', '.', '///', '\\', '\u0000\u0007']) {
      expect(decodedFilename(input)).toBe('decoded.bin');
    }
    expect(decodedFilename('../../.b64')).toBe('decoded.bin');
    expect(encodedFilename('')).toBe('decoded.bin.base64.txt');
  });

  it('sanitizes decoded file names without control characters, paths or traversal', () => {
    expect(sanitizeDecodedName('report.pdf')).toBe('report.pdf');
    expect(sanitizeDecodedName('  report final.pdf  ')).toBe('report final.pdf');
    expect(sanitizeDecodedName('résumé.pdf')).toBe('résumé.pdf');
    expect(sanitizeDecodedName('日本語.pdf')).toBe('日本語.pdf');
    expect(sanitizeDecodedName('\u0000bad\u0007\u001bname\u007f.txt')).toBe('badname.txt');
    expect(sanitizeDecodedName('a<b>c:d"e|f?g*.txt')).toBe('abcdefg.txt');
    expect(sanitizeDecodedName('evil.exe.txt')).toBe('evil-exe.txt');
    expect(sanitizeDecodedName('archive.tar.gz')).toBe('archive-tar.gz');
    expect(sanitizeDecodedName('photo.JPG')).toBe('photo.JPG');
    expect(sanitizeDecodedName('README')).toBe('README');
    expect(sanitizeDecodedName('file.')).toBe('file');
    expect(sanitizeDecodedName('file..txt')).toBe('file.txt');
    expect(sanitizeDecodedName('.env')).toBe('env');
    expect(sanitizeDecodedName('file.bad ext')).toBe('file-bad ext');
    expect(sanitizeDecodedName('file.abcdefghijklm')).toBe('file-abcdefghijklm');
  });

  it('removes every path separator and traversal pattern', () => {
    expect(sanitizeDecodedName('../../etc/passwd')).toBe('etcpasswd');
    expect(sanitizeDecodedName('..\\..\\windows\\evil.exe')).toBe('windowsevil.exe');
    expect(sanitizeDecodedName('a/b/c.txt')).toBe('abc.txt');
    expect(sanitizeDecodedName('foo/../bar')).toBe('foo.bar');
    for (const input of ['../../etc/passwd', '..\\..\\windows\\evil.exe', 'C:\\Users\\me\\.ssh\\id_rsa']) {
      const safe = sanitizeDecodedName(input);
      expect(safe).not.toMatch(/[\\/]/);
      expect(safe).not.toContain('..');
      const hasControl = Array.from(safe).some((character) => {
        const code = character.charCodeAt(0);
        return code <= 0x1f || code === 0x7f;
      });
      expect(hasControl).toBe(false);
      expect(safe.split('.')).toHaveLength(safe.includes('.') ? 2 : 1);
    }
  });

  it('never returns an empty or dot-only filename', () => {
    for (const input of ['', '   ', '.', '..', '...', '....', '/', '\\', '\u0000', ' . . . ']) {
      expect(sanitizeDecodedName(input)).toBe('decoded.bin');
    }
  });
});

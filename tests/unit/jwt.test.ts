import { createHmac } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  JWT_HMAC_ALGORITHMS,
  JWT_MAX_LENGTH,
  JWT_TIME_CLAIMS,
  JwtError,
  JwtVerifyError,
  decodeJwt,
  readNumericDate,
  timeClaimStatus,
  verifyJwtSignature,
  type DecodedJwt,
  type JwtErrorCode,
  type JwtVerifyErrorCode,
  type JwtTimeClaim,
} from '@/lib/jwt/jwt';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const encode = (value: unknown): string =>
  Buffer.from(JSON.stringify(value), 'utf8').toString('base64url');
const encodeText = (text: string): string => Buffer.from(text, 'utf8').toString('base64url');
const tokenFor = (header: unknown, payload: unknown, signature = 'signature'): string =>
  `${encode(header)}.${encode(payload)}.${signature}`;

function expectJwtError(run: () => unknown, code: JwtErrorCode): void {
  let caught: unknown;
  try {
    run();
  } catch (error) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(JwtError);
  expect(caught).toBeInstanceOf(Error);
  const jwtError = caught as JwtError;
  expect(jwtError.code).toBe(code);
  expect(jwtError.name).toBe('JwtError');
  expect(jwtError.message.length).toBeGreaterThan(0);
}

async function expectVerifyError(
  run: () => Promise<unknown>,
  code: JwtVerifyErrorCode,
): Promise<void> {
  let caught: unknown;
  try {
    await run();
  } catch (error) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(JwtVerifyError);
  expect(caught).toBeInstanceOf(Error);
  const verifyError = caught as JwtVerifyError;
  expect(verifyError.code).toBe(code);
  expect(verifyError.name).toBe('JwtVerifyError');
  expect(verifyError.message.length).toBeGreaterThan(0);
}

const HEADER = { alg: 'HS256', typ: 'JWT' };
const PAYLOAD = {
  sub: '1234567890',
  name: 'Nguyễn Văn Ánh',
  admin: true,
  exp: 1_700_000_000,
  iat: 1_699_999_000,
};
const SIGNATURE = 'SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c';

describe('JWT constants and errors', () => {
  it('exposes the input bound and time claim list', () => {
    expect(JWT_MAX_LENGTH).toBe(50_000);
    expect(JWT_TIME_CLAIMS).toEqual(['exp', 'iat', 'nbf']);
  });

  it('builds typed errors for every code with default and custom messages', () => {
    const codes: readonly JwtErrorCode[] = [
      'empty',
      'too-large',
      'format',
      'base64',
      'utf8',
      'json',
      'header',
      'payload',
    ];
    for (const code of codes) {
      const error = new JwtError(code);
      expect(error).toBeInstanceOf(Error);
      expect(error.name).toBe('JwtError');
      expect(error.code).toBe(code);
      expect(error.message.length).toBeGreaterThan(0);
    }
    expect(new JwtError('payload', 'custom message').message).toBe('custom message');
  });
});

describe('decodeJwt', () => {
  it('decodes header, payload, pretty JSON, and keeps the raw signature', () => {
    const token = tokenFor(HEADER, PAYLOAD, SIGNATURE);
    const decoded: DecodedJwt = decodeJwt(token);
    expect(decoded.header).toEqual(HEADER);
    expect(decoded.payload).toEqual(PAYLOAD);
    expect(decoded.signature).toBe(SIGNATURE);
    expect(decoded.headerJson).toBe(JSON.stringify(HEADER, null, 2));
    expect(decoded.payloadJson).toBe(JSON.stringify(PAYLOAD, null, 2));
    expect(decoded.headerJson).toContain('\n  "alg": "HS256"');
    expect(decoded.payloadJson).toContain('\n  "name": "Nguyễn Văn Ánh"');
  });

  it('accepts an optional case-insensitive Bearer prefix and surrounding whitespace', () => {
    const token = tokenFor(HEADER, PAYLOAD, SIGNATURE);
    for (const prefix of ['Bearer ', 'bearer ', 'BEARER ', 'BeArEr ']) {
      const decoded = decodeJwt(`${prefix}${token}`);
      expect(decoded.header).toEqual(HEADER);
      expect(decoded.payload).toEqual(PAYLOAD);
      expect(decoded.signature).toBe(SIGNATURE);
    }
    expect(decodeJwt(`  \n Bearer   ${token} \t\n`).signature).toBe(SIGNATURE);
  });

  it('decodes URL-safe segments and unicode claims without modification', () => {
    const header = { alg: 'HS256', typ: 'JWT', kid: '??>' };
    const payload = { sub: '??>', name: 'Trần Thị Bích Ngọc 👋', note: 'xin chào' };
    const token = tokenFor(header, payload);
    const segments = token.split('.');
    expect(segments[0]).toMatch(/[_-]/);
    expect(segments[1]).toMatch(/[_-]/);
    const decoded = decodeJwt(token);
    expect(decoded.header).toEqual(header);
    expect(decoded.payload).toEqual(payload);
  });

  it('accepts an unsecured JWT with an empty signature and keeps any signature shape raw', () => {
    const unsecured = `${encode({ alg: 'none' })}.${encode(PAYLOAD)}.`;
    expect(decodeJwt(unsecured).signature).toBe('');
    expect(decodeJwt(tokenFor(HEADER, PAYLOAD, 'a')).signature).toBe('a');
    expect(decodeJwt(tokenFor(HEADER, PAYLOAD, 'sig_AbC-123')).signature).toBe('sig_AbC-123');
  });

  it('rejects empty input after trimming', () => {
    for (const raw of ['', '   ', '\n\t\r ']) {
      expectJwtError(() => decodeJwt(raw), 'empty');
    }
  });

  it('rejects tokens that are not exactly three non-empty header and payload segments', () => {
    const header = encode(HEADER);
    const payload = encode(PAYLOAD);
    const invalid = [
      'abc',
      `${header}.${payload}`,
      `${header}.${payload}.sig.extra`,
      `${header}.${payload}.sig.`,
      `${header}..sig`,
      `.${payload}.sig`,
      '.',
      '..',
    ];
    for (const raw of invalid) {
      expectJwtError(() => decodeJwt(raw), 'format');
    }
  });

  it('rejects non-base64url characters in every segment', () => {
    const header = encode(HEADER);
    const payload = encode(PAYLOAD);
    const invalid = [
      `${header}=.${payload}.sig`,
      `${header}.${payload}=.sig`,
      `${header}.${payload}.sig=`,
      `${header}+.${payload}.sig`,
      `${header}.${payload}+.sig`,
      `${header}.${payload}.sig+`,
      `${header}.${payload}.si g`,
      `${header}.${payload}.sig!`,
      `${header}.${payload}.é`,
      `Béarer.${payload}.sig`,
    ];
    for (const raw of invalid) {
      expectJwtError(() => decodeJwt(raw), 'format');
    }
  });

  it('reports base64 failures for header or payload segments of impossible length', () => {
    const header = encode(HEADER);
    const payload = encode(PAYLOAD);
    expectJwtError(() => decodeJwt(`a.${payload}.sig`), 'base64');
    expectJwtError(() => decodeJwt(`${header}.a.sig`), 'base64');
    expectJwtError(() => decodeJwt('aaaaa.aaaaa.sig'), 'base64');
  });

  it('reports invalid UTF-8 in the header or payload', () => {
    const header = encode(HEADER);
    const payload = encode(PAYLOAD);
    expect(Buffer.from([0xff]).toString('base64url')).toBe('_w');
    expectJwtError(() => decodeJwt(`_w.${payload}.sig`), 'utf8');
    expectJwtError(() => decodeJwt(`${header}._w.sig`), 'utf8');
    const invalidSequence = Buffer.from([0xc3, 0x28]).toString('base64url');
    expectJwtError(() => decodeJwt(`${header}.${invalidSequence}.sig`), 'utf8');
  });

  it('reports non-JSON header or payload content', () => {
    const header = encode(HEADER);
    const payload = encode(PAYLOAD);
    expectJwtError(() => decodeJwt(`${encodeText('not json')}.${payload}.sig`), 'json');
    expectJwtError(() => decodeJwt(`${header}.${encodeText('{bad}')}.sig`), 'json');
    expectJwtError(() => decodeJwt(`${encodeText('{"a":1,}')}.${payload}.sig`), 'json');
    expectJwtError(() => decodeJwt(`${header}.${encodeText('   ')}.sig`), 'json');
  });

  it('requires a non-null plain object for the header', () => {
    const payload = encode(PAYLOAD);
    for (const header of [[], ['alg'], 'HS256', 42, true, null]) {
      expectJwtError(() => decodeJwt(`${encode(header)}.${payload}.sig`), 'header');
    }
  });

  it('requires a non-null plain object for the payload', () => {
    const header = encode(HEADER);
    for (const payload of [[], ['sub'], 'payload', 7, false, null]) {
      expectJwtError(() => decodeJwt(`${header}.${encode(payload)}.sig`), 'payload');
    }
  });

  it('accepts exactly the maximum length and rejects one character more', () => {
    const prefix = `${encode({ alg: 'none' })}.`;
    const suffix = '.sig';
    let token = '';
    let payloadSize = 0;
    for (let size = 1; size < 60_000; size += 1) {
      const candidate = `${prefix}${encode({ d: 'a'.repeat(size) })}${suffix}`;
      if (candidate.length >= JWT_MAX_LENGTH) {
        token = candidate;
        payloadSize = size;
        break;
      }
    }
    expect(token).toHaveLength(JWT_MAX_LENGTH);
    expect(decodeJwt(`  ${token}\n`).payload).toEqual({ d: 'a'.repeat(payloadSize) });
    expectJwtError(() => decodeJwt(`${token}a`), 'too-large');
    expectJwtError(() => decodeJwt(` ${token}a `), 'too-large');
    expectJwtError(() => decodeJwt(`Bearer ${token}a`), 'too-large');
    expectJwtError(() => decodeJwt('a'.repeat(JWT_MAX_LENGTH + 1)), 'too-large');
  });
});

describe('verifyJwtSignature', () => {
  const HS256_SECRET = 'your-256-bit-secret';
  const HS256_TOKEN =
    'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkpvaG4gRG9lIiwiaWF0IjoxNTE2MjM5MDIyfQ.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c';

  function signed(
    header: Record<string, unknown>,
    payload: Record<string, unknown>,
    secret: string | Uint8Array,
    hash: 'sha256' | 'sha384' | 'sha512',
  ): string {
    const input = `${encode(header)}.${encode(payload)}`;
    const signature = createHmac(hash, secret).update(input).digest('base64url');
    return `${input}.${signature}`;
  }

  it('exposes only the HS256/HS384/HS512 allowlist and typed errors', () => {
    expect(JWT_HMAC_ALGORITHMS).toEqual(['HS256', 'HS384', 'HS512']);
    const codes: readonly JwtVerifyErrorCode[] = [
      'invalid-algorithm',
      'algorithm-mismatch',
      'invalid-secret',
      'crypto',
    ];
    for (const code of codes) {
      const error = new JwtVerifyError(code);
      expect(error).toBeInstanceOf(Error);
      expect(error.name).toBe('JwtVerifyError');
      expect(error.code).toBe(code);
      expect(error.message.length).toBeGreaterThan(0);
    }
    expect(new JwtVerifyError('crypto', 'custom message').message).toBe('custom message');
  });

  it('verifies the jwt.io HS256 vector and tolerates Bearer prefixes', async () => {
    expect(await verifyJwtSignature(HS256_TOKEN, HS256_SECRET)).toEqual({
      status: 'verified',
      algorithm: 'HS256',
    });
    for (const wrapped of [
      `Bearer ${HS256_TOKEN}`,
      `bearer   ${HS256_TOKEN}`,
      `  \n BEARER ${HS256_TOKEN} \t`,
    ]) {
      expect(await verifyJwtSignature(wrapped, HS256_SECRET)).toEqual({
        status: 'verified',
        algorithm: 'HS256',
      });
    }
  });

  it('verifies HS256, HS384, and HS512 tokens signed with Node crypto', async () => {
    const algorithms = [
      ['HS256', 'sha256'],
      ['HS384', 'sha384'],
      ['HS512', 'sha512'],
    ] as const;
    for (const [alg, hash] of algorithms) {
      const token = signed({ alg, typ: 'JWT' }, PAYLOAD, HS256_SECRET, hash);
      expect(await verifyJwtSignature(token, HS256_SECRET)).toEqual({
        status: 'verified',
        algorithm: alg,
      });
      expect(
        await verifyJwtSignature(token, HS256_SECRET, { algorithm: alg }),
      ).toEqual({ status: 'verified', algorithm: alg });
    }
  });

  it('accepts UTF-8 string and raw byte secrets without mutating caller bytes', async () => {
    const secretText = 'mật-khẩu-🔑';
    const textToken = signed(HEADER, PAYLOAD, secretText, 'sha256');
    expect((await verifyJwtSignature(textToken, secretText)).status).toBe('verified');
    expect(
      (await verifyJwtSignature(textToken, new TextEncoder().encode(secretText))).status,
    ).toBe('verified');
    expect(
      (await verifyJwtSignature(textToken, new TextEncoder().encode(`${secretText}x`))).status,
    ).toBe('invalid');

    const rawSecret = Uint8Array.from([0, 255, 1, 2, 128]);
    const rawCopy = rawSecret.slice();
    const rawToken = signed(HEADER, PAYLOAD, rawSecret, 'sha256');
    expect((await verifyJwtSignature(rawToken, rawSecret)).status).toBe('verified');
    expect(rawSecret).toEqual(rawCopy);
  });

  it('returns invalid for tampered payloads, wrong secrets, and malformed signatures', async () => {
    const token = signed(HEADER, PAYLOAD, HS256_SECRET, 'sha256');
    const [headerSegment, payloadSegment, signature] = token.split('.') as [
      string,
      string,
      string,
    ];
    const tamperedPayload = encode({ ...PAYLOAD, admin: false });
    const tamperedHeader = encode({ ...HEADER, typ: 'JWS' });
    const invalidTokens = [
      `${headerSegment}.${tamperedPayload}.${signature}`,
      `${tamperedHeader}.${payloadSegment}.${signature}`,
      `${headerSegment}.${payloadSegment}.${signature.slice(0, -2)}`,
      `${headerSegment}.${payloadSegment}.`,
      `${headerSegment}.${payloadSegment}.A`,
      `${headerSegment}.${payloadSegment}.${'A'.repeat(43)}`,
    ];
    for (const invalid of invalidTokens) {
      expect(await verifyJwtSignature(invalid, HS256_SECRET)).toEqual({
        status: 'invalid',
        algorithm: 'HS256',
      });
    }
    expect((await verifyJwtSignature(token, `${HS256_SECRET}x`)).status).toBe('invalid');

    const hs512Signature = signed({ alg: 'HS512' }, PAYLOAD, HS256_SECRET, 'sha512').split('.')[2]!;
    expect(
      await verifyJwtSignature(
        `${headerSegment}.${payloadSegment}.${hs512Signature}`,
        HS256_SECRET,
      ),
    ).toEqual({ status: 'invalid', algorithm: 'HS256' });
  });

  it('rejects none, asymmetric, lowercase, missing, and non-string header algorithms', async () => {
    const payloadSegment = encode(PAYLOAD);
    const invalidHeaders: Record<string, unknown>[] = [
      { alg: 'none' },
      { alg: 'none', typ: 'JWT' },
      { alg: 'RS256' },
      { alg: 'ES256' },
      { alg: 'hs256' },
      { alg: 'HS257' },
      { typ: 'JWT' },
      { alg: null },
      { alg: 256 },
      { alg: { name: 'HS256' } },
    ];
    for (const header of invalidHeaders) {
      const token = `${encode(header)}.${payloadSegment}.${SIGNATURE}`;
      await expectVerifyError(
        () => verifyJwtSignature(token, HS256_SECRET),
        'invalid-algorithm',
      );
    }
    await expectVerifyError(
      () => verifyJwtSignature(`${encode({ alg: 'none' })}.${payloadSegment}.`, HS256_SECRET),
      'invalid-algorithm',
    );
  });

  it('enforces the optional expected algorithm allowlist', async () => {
    await expectVerifyError(
      () => verifyJwtSignature(HS256_TOKEN, HS256_SECRET, { algorithm: 'HS512' }),
      'algorithm-mismatch',
    );
    await expectVerifyError(
      () => verifyJwtSignature(HS256_TOKEN, HS256_SECRET, { algorithm: 'none' as never }),
      'invalid-algorithm',
    );
    expect(
      await verifyJwtSignature(HS256_TOKEN, HS256_SECRET, { algorithm: 'HS256' }),
    ).toEqual({ status: 'verified', algorithm: 'HS256' });
  });

  it('rejects empty or invalid secrets with typed errors', async () => {
    for (const secret of ['', new Uint8Array(0), null as never, 42 as never]) {
      await expectVerifyError(
        () => verifyJwtSignature(HS256_TOKEN, secret),
        'invalid-secret',
      );
    }
  });

  it('keeps decode errors unchanged before verifying', async () => {
    await expect(verifyJwtSignature('', HS256_SECRET)).rejects.toMatchObject({
      name: 'JwtError',
      code: 'empty',
    });
    await expect(verifyJwtSignature('abc', HS256_SECRET)).rejects.toMatchObject({
      name: 'JwtError',
      code: 'format',
    });
    await expect(verifyJwtSignature('a.b.c', HS256_SECRET)).rejects.toMatchObject({
      name: 'JwtError',
      code: 'base64',
    });
  });

  it('reports missing Web Crypto as a typed crypto error', async () => {
    vi.stubGlobal('crypto', undefined);
    await expectVerifyError(
      () => verifyJwtSignature(HS256_TOKEN, HS256_SECRET),
      'crypto',
    );
  });

  it('never logs, stores, or leaks the secret in errors', async () => {
    const secret = 'never-log-or-store-this-secret';
    const token = signed(HEADER, PAYLOAD, secret, 'sha256');
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((method) =>
      vi.spyOn(console, method).mockImplementation(() => {}),
    );
    const setItem = vi.fn();
    vi.stubGlobal('localStorage', { setItem, getItem: vi.fn(), removeItem: vi.fn() });
    vi.stubGlobal('sessionStorage', { setItem, getItem: vi.fn(), removeItem: vi.fn() });

    expect((await verifyJwtSignature(token, secret)).status).toBe('verified');
    expect((await verifyJwtSignature(token, `${secret}x`)).status).toBe('invalid');
    let caught: unknown;
    try {
      await verifyJwtSignature(token, secret, { algorithm: 'HS512' });
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(JwtVerifyError);
    expect((caught as JwtVerifyError).message).not.toContain(secret);
    for (const spy of spies) expect(spy).not.toHaveBeenCalled();
    expect(setItem).not.toHaveBeenCalled();
  });
});

describe('readNumericDate', () => {
  it('reads finite numeric seconds for exp, iat, and nbf', () => {
    const claims: Record<string, unknown> = {
      exp: 1_700_000_000,
      iat: 0,
      nbf: -1.5,
    };
    const exp: JwtTimeClaim = 'exp';
    expect(readNumericDate(claims, exp)).toBe(1_700_000_000);
    expect(readNumericDate(claims, 'iat')).toBe(0);
    expect(readNumericDate(claims, 'nbf')).toBe(-1.5);
  });

  it('accepts any finite number including negative and fractional seconds', () => {
    for (const claim of JWT_TIME_CLAIMS) {
      expect(readNumericDate({ [claim]: -42.25 }, claim)).toBe(-42.25);
      expect(readNumericDate({ [claim]: 0 }, claim)).toBe(0);
    }
  });

  it('returns null for missing claims', () => {
    for (const claim of JWT_TIME_CLAIMS) {
      expect(readNumericDate({}, claim)).toBeNull();
    }
    expect(readNumericDate({ sub: 'user' }, 'exp')).toBeNull();
  });

  it('returns null for numeric strings, non-finite numbers, and other value types', () => {
    const invalid: readonly unknown[] = [
      '1700000000',
      '',
      null,
      true,
      false,
      {},
      [],
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.NEGATIVE_INFINITY,
    ];
    for (const value of invalid) {
      for (const claim of JWT_TIME_CLAIMS) {
        expect(readNumericDate({ [claim]: value }, claim)).toBeNull();
      }
    }
  });
});

describe('timeClaimStatus', () => {
  it('marks exp as valid before its second and expired at and after it', () => {
    const seconds = 1_700_000_000;
    expect(timeClaimStatus('exp', seconds, seconds * 1000 - 1)).toBe('valid');
    expect(timeClaimStatus('exp', seconds, seconds * 1000)).toBe('expired');
    expect(timeClaimStatus('exp', seconds, seconds * 1000 + 1)).toBe('expired');
  });

  it('marks nbf as not yet valid before its second and active at and after it', () => {
    const seconds = 1_700_000_000;
    expect(timeClaimStatus('nbf', seconds, seconds * 1000 - 1)).toBe('notYetValid');
    expect(timeClaimStatus('nbf', seconds, seconds * 1000)).toBe('active');
    expect(timeClaimStatus('nbf', seconds, seconds * 1000 + 1)).toBe('active');
  });

  it('has no status for iat', () => {
    expect(timeClaimStatus('iat', 1_700_000_000, 1_700_000_000_000)).toBeNull();
  });
});

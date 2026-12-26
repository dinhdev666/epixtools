import { describe, expect, it } from 'vitest';
import {
  JWT_MAX_LENGTH,
  JWT_TIME_CLAIMS,
  JwtError,
  decodeJwt,
  readNumericDate,
  type DecodedJwt,
  type JwtErrorCode,
  type JwtTimeClaim,
} from '@/lib/jwt/jwt';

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

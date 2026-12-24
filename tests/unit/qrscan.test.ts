import { describe, expect, it } from 'vitest';
import { buildWifiPayload } from '@/lib/qr/payload';
import { CAMERA_CONSTRAINTS, classifyCameraError, stopMediaStream } from '@/lib/qrscan/camera';
import { fitDecodeDimensions } from '@/lib/qrscan/decode';
import { classifyQrPayload, parseWifiPayload } from '@/lib/qrscan/payload';

describe('parseWifiPayload', () => {
  it('round-trips a standard WPA payload built by the generator', () => {
    const raw = buildWifiPayload({
      ssid: 'HomeNet',
      password: 's3cret',
      security: 'WPA',
      hidden: false,
    });
    expect(parseWifiPayload(raw)).toEqual({
      ssid: 'HomeNet',
      password: 's3cret',
      security: 'WPA',
      hidden: false,
    });
  });

  it('round-trips reserved characters escaped in SSID and password', () => {
    const ssid = 'Cafe;Home, "Guest":\\';
    const password = 'p;a,s:s"w\\d';
    const raw = buildWifiPayload({ ssid, password, security: 'WPA', hidden: true });
    expect(raw).toBe('WIFI:T:WPA;S:Cafe\\;Home\\, \\"Guest\\"\\:\\\\;P:p\\;a\\,s\\:s\\"w\\\\d;H:true;;');
    expect(parseWifiPayload(raw)).toEqual({
      ssid,
      password,
      security: 'WPA',
      hidden: true,
    });
  });

  it('round-trips a hidden WEP network', () => {
    const raw = buildWifiPayload({
      ssid: 'BackRoom',
      password: '12345',
      security: 'WEP',
      hidden: true,
    });
    expect(parseWifiPayload(raw)).toEqual({
      ssid: 'BackRoom',
      password: '12345',
      security: 'WEP',
      hidden: true,
    });
  });

  it('round-trips an open network without a password', () => {
    const raw = buildWifiPayload({
      ssid: 'Cafe Guest',
      password: 'ignored',
      security: 'nopass',
      hidden: false,
    });
    expect(raw).toBe('WIFI:T:nopass;S:Cafe Guest;;');
    expect(parseWifiPayload(raw)).toEqual({
      ssid: 'Cafe Guest',
      password: '',
      security: 'nopass',
      hidden: false,
    });
  });

  it('round-trips unicode names and passwords without alteration', () => {
    const raw = buildWifiPayload({
      ssid: 'Nhà Mạng',
      password: 'mật khẩu',
      security: 'WPA',
      hidden: false,
    });
    expect(parseWifiPayload(raw)).toEqual({
      ssid: 'Nhà Mạng',
      password: 'mật khẩu',
      security: 'WPA',
      hidden: false,
    });
  });

  it('accepts fields in any order and treats a missing password as empty', () => {
    expect(parseWifiPayload('WIFI:S:OnlyName;T:WPA;;')).toEqual({
      ssid: 'OnlyName',
      password: '',
      security: 'WPA',
      hidden: false,
    });
    expect(parseWifiPayload('WIFI:H:true;P:secret;S:Reordered;T:WEP;;')).toEqual({
      ssid: 'Reordered',
      password: 'secret',
      security: 'WEP',
      hidden: true,
    });
  });

  it('normalizes security case and maps WPA2/WPA3 variants to WPA', () => {
    const cases: Array<[string, 'WPA' | 'WEP' | 'nopass' | 'unknown']> = [
      ['wpa', 'WPA'],
      ['Wpa2', 'WPA'],
      ['WPA3', 'WPA'],
      ['WPA2/WPA3', 'WPA'],
      ['wep', 'WEP'],
      ['NOPASS', 'nopass'],
      ['OWE', 'unknown'],
      ['something-else', 'unknown'],
    ];
    for (const [type, expected] of cases) {
      expect(parseWifiPayload(`WIFI:T:${type};S:Office;P:pass;;`)?.security).toBe(expected);
    }
  });

  it('marks hidden only when H is exactly true, case-insensitively', () => {
    expect(parseWifiPayload('WIFI:T:WPA;S:Office;P:pass;H:false;;')?.hidden).toBe(false);
    expect(parseWifiPayload('WIFI:T:WPA;S:Office;P:pass;H:yes;;')?.hidden).toBe(false);
    expect(parseWifiPayload('WIFI:T:WPA;S:Office;P:pass;H:TRUE;;')?.hidden).toBe(true);
  });

  it('treats a missing or empty T as unknown rather than guessing', () => {
    expect(parseWifiPayload('WIFI:S:Office;P:pass;;')).toEqual({
      ssid: 'Office',
      password: 'pass',
      security: 'unknown',
      hidden: false,
    });
    expect(parseWifiPayload('WIFI:T:;S:Office;;')?.security).toBe('unknown');
  });

  it('ignores valid unknown fields for forward compatibility', () => {
    expect(parseWifiPayload('WIFI:T:WPA;S:Office;P:pass;E:ignored;H:false;;')).toEqual({
      ssid: 'Office',
      password: 'pass',
      security: 'WPA',
      hidden: false,
    });
  });

  it('returns null for non-WIFI or malformed payloads', () => {
    const malformed = [
      '',
      'hello world',
      'https://example.com',
      ' WIFI:T:WPA;S:Office;P:pass;;',
      'WIFI:',
      'WIFI:not-a-field',
      'WIFI:T:WPA;P:pass;;',
      'WIFI:T:WPA;S:;P:pass;;',
      'WIFI:T:WPA;S:Office',
      'WIFI:T:WPA;S:Office;P:pass',
      'WIFI:T:WPA;S:Office;P:pass\\',
      'WIFI:T:WPA;S:Office;broken;;',
      'WIFI:;S:Office;;',
    ];
    for (const raw of malformed) {
      expect(parseWifiPayload(raw), raw).toBeNull();
    }
  });

  it('keeps an unescaped colon inside values and unescapes every reserved character', () => {
    expect(parseWifiPayload('WIFI:T:WPA;S:Office;P:http://192.168.1.1:8080;;')).toEqual({
      ssid: 'Office',
      password: 'http://192.168.1.1:8080',
      security: 'WPA',
      hidden: false,
    });
    expect(parseWifiPayload('WIFI:T:WPA;S:a\\;b\\,c\\:d\\"e\\\\f;P:x;;')?.ssid).toBe(
      'a;b,c:d"e\\f',
    );
  });
});

describe('classifyQrPayload', () => {
  it('classifies safe http and https URLs and returns the parsed href', () => {
    const raw = 'https://example.com/path?q=1#top';
    expect(classifyQrPayload(raw)).toEqual({
      kind: 'url',
      raw,
      url: 'https://example.com/path?q=1#top',
    });
    expect(classifyQrPayload('http://example.com')).toEqual({
      kind: 'url',
      raw: 'http://example.com',
      url: 'http://example.com/',
    });
    expect(classifyQrPayload('HTTPS://Example.COM/Path')).toEqual({
      kind: 'url',
      raw: 'HTTPS://Example.COM/Path',
      url: 'https://example.com/Path',
    });
  });

  it('trims surrounding whitespace for the href while preserving raw exactly', () => {
    const raw = '  https://example.com/scan?x=1  ';
    expect(classifyQrPayload(raw)).toEqual({
      kind: 'url',
      raw,
      url: 'https://example.com/scan?x=1',
    });
  });

  it.each([
    'javascript:alert(1)',
    'JAVASCRIPT:alert(1)',
    ' javascript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'vbscript:msgbox(1)',
    'file:///etc/passwd',
    'blob:https://example.com/1234',
    'ftp://example.com/file.txt',
    '//example.com/path',
    'http://',
    'https://exa mple.com',
    'java\tscript:alert(1)',
    'https://example.com/\nnext-line',
    'https://example.com/\u0000null',
  ])('never classifies %j as a URL', (raw) => {
    const result = classifyQrPayload(raw);
    expect(result.kind).toBe('text');
    expect(result.raw).toBe(raw);
    expect(result.url).toBeUndefined();
    expect('url' in result).toBe(false);
  });

  it('classifies mailto and plain email addresses without inventing a URL', () => {
    expect(classifyQrPayload('mailto:hello@example.com?subject=Hi%20there')).toEqual({
      kind: 'email',
      raw: 'mailto:hello@example.com?subject=Hi%20there',
      email: 'hello@example.com',
    });
    expect(classifyQrPayload('MAILTO:Hello@Example.com')).toEqual({
      kind: 'email',
      raw: 'MAILTO:Hello@Example.com',
      email: 'Hello@Example.com',
    });
    expect(classifyQrPayload('hello@example.com')).toEqual({
      kind: 'email',
      raw: 'hello@example.com',
      email: 'hello@example.com',
    });
    expect(classifyQrPayload('mailto:')).toEqual({ kind: 'text', raw: 'mailto:' });
  });

  it('classifies tel and sms payloads with their phone target', () => {
    expect(classifyQrPayload('tel:+1-555-0100')).toEqual({
      kind: 'phone',
      raw: 'tel:+1-555-0100',
      phone: '+1-555-0100',
    });
    expect(classifyQrPayload('TEL:+84901234567')).toEqual({
      kind: 'phone',
      raw: 'TEL:+84901234567',
      phone: '+84901234567',
    });
    expect(classifyQrPayload('sms:+15550100?body=Hi%20there')).toEqual({
      kind: 'sms',
      raw: 'sms:+15550100?body=Hi%20there',
      phone: '+15550100',
    });
    expect(classifyQrPayload('tel:')).toEqual({ kind: 'text', raw: 'tel:' });
    expect(classifyQrPayload('sms:?body=Hi')).toEqual({ kind: 'text', raw: 'sms:?body=Hi' });
  });

  it('classifies Wi-Fi payloads first and keeps their raw text', () => {
    const raw = buildWifiPayload({
      ssid: 'https://not-a-url',
      password: 'pass;word',
      security: 'WPA',
      hidden: true,
    });
    expect(classifyQrPayload(raw)).toEqual({
      kind: 'wifi',
      raw,
      wifi: {
        ssid: 'https://not-a-url',
        password: 'pass;word',
        security: 'WPA',
        hidden: true,
      },
    });
  });

  it('falls back to text for plain, empty, whitespace-only, and malformed WIFI content', () => {
    const samples = ['Hello, world! 👋', 'line one\nline two', '', '   \n\t ', 'WIFI:broken', 'WIFI:T:WPA;P:missing-ssid;;'];
    for (const raw of samples) {
      expect(classifyQrPayload(raw)).toEqual({ kind: 'text', raw });
    }
  });
});

describe('fitDecodeDimensions', () => {
  it('scales oversized landscape and portrait images to the 2048 default bound', () => {
    expect(fitDecodeDimensions(4000, 3000)).toEqual({ width: 2048, height: 1536, scale: 0.512 });
    expect(fitDecodeDimensions(3000, 4000)).toEqual({ width: 1536, height: 2048, scale: 0.512 });
    expect(fitDecodeDimensions(5000, 5000)).toEqual({ width: 2048, height: 2048, scale: 0.4096 });
  });

  it('honors a custom max side and repeats the exact scale', () => {
    expect(fitDecodeDimensions(1200, 800, 600)).toEqual({ width: 600, height: 400, scale: 0.5 });
    expect(fitDecodeDimensions(1024, 768, 1024)).toEqual({ width: 1024, height: 768, scale: 1 });
  });

  it('never upscales small images', () => {
    expect(fitDecodeDimensions(10, 20, 500)).toEqual({ width: 10, height: 20, scale: 1 });
    expect(fitDecodeDimensions(1, 1)).toEqual({ width: 1, height: 1, scale: 1 });
  });

  it('keeps the longest side at or under the bound for extreme aspect ratios and tiny bounds', () => {
    for (const [width, height, maxSide] of [
      [10000, 1, 2048],
      [1, 10000, 2048],
      [8000, 3, 1024],
      [3, 8000, 1024],
      [100, 100, 1],
      [100, 1, 10],
      [1, 100, 10],
      [999, 1, 100.5],
    ] as const) {
      const fitted = fitDecodeDimensions(width, height, maxSide);
      expect(fitted.width).toBeGreaterThanOrEqual(1);
      expect(fitted.height).toBeGreaterThanOrEqual(1);
      expect(fitted.width).toBeLessThanOrEqual(maxSide);
      expect(fitted.height).toBeLessThanOrEqual(maxSide);
      expect(fitted.scale).toBeGreaterThan(0);
      expect(fitted.scale).toBeLessThanOrEqual(1);
      expect(Number.isInteger(fitted.width)).toBe(true);
      expect(Number.isInteger(fitted.height)).toBe(true);
    }
    expect(fitDecodeDimensions(10000, 1, 2048)).toEqual({
      width: 2048,
      height: 1,
      scale: 0.2048,
    });
    expect(fitDecodeDimensions(1, 10000, 2048)).toEqual({
      width: 1,
      height: 2048,
      scale: 0.2048,
    });
    expect(fitDecodeDimensions(100, 100, 1)).toEqual({ width: 1, height: 1, scale: 0.01 });
  });

  it('preserves the aspect ratio within rounding for ordinary images', () => {
    for (const [width, height, maxSide] of [
      [4000, 3000, 2048],
      [3000, 4000, 2048],
      [1920, 1080, 1024],
      [1080, 1920, 1024],
      [777, 333, 500],
    ] as const) {
      const fitted = fitDecodeDimensions(width, height, maxSide);
      const original = width / height;
      const actual = fitted.width / fitted.height;
      expect(Math.abs(actual - original) / original).toBeLessThan(0.01);
      expect(Math.max(fitted.width, fitted.height)).toBeLessThanOrEqual(maxSide);
    }
  });

  it('throws RangeError for non-positive or non-finite inputs', () => {
    const invalid: Array<[number, number, number?]> = [
      [0, 100],
      [100, 0],
      [-1, 100],
      [100, -1],
      [Number.NaN, 100],
      [100, Number.NaN],
      [Number.POSITIVE_INFINITY, 100],
      [100, Number.POSITIVE_INFINITY],
      [100, 100, 0],
      [100, 100, -5],
      [100, 100, Number.NaN],
      [100, 100, Number.POSITIVE_INFINITY],
      [100, 100, 0.5],
    ];
    for (const [width, height, maxSide] of invalid) {
      expect(() => fitDecodeDimensions(width, height, maxSide), `${width}x${height}@${maxSide}`).toThrow(
        RangeError,
      );
    }
  });
});

describe('camera helpers', () => {
  it('requests the rear camera without audio', () => {
    expect(CAMERA_CONSTRAINTS).toEqual({ video: { facingMode: 'environment' }, audio: false });
  });

  it('maps media permission and device failures to distinct reasons', () => {
    expect(classifyCameraError({ name: 'NotAllowedError' })).toBe('denied');
    expect(classifyCameraError({ name: 'SecurityError' })).toBe('denied');
    expect(classifyCameraError({ name: 'NotFoundError' })).toBe('not-found');
    expect(classifyCameraError({ name: 'DevicesNotFoundError' })).toBe('not-found');
    expect(classifyCameraError({ name: 'NotReadableError' })).toBe('error');
    expect(classifyCameraError({ name: 'OverconstrainedError' })).toBe('error');
    expect(classifyCameraError(new Error('boom'))).toBe('error');
    expect(classifyCameraError(undefined)).toBe('error');
  });

  it('stops every stream track even when one stop throws', () => {
    const stopped: string[] = [];
    const stream = {
      getTracks: () => [
        { stop: () => stopped.push('video') },
        {
          stop: () => {
            stopped.push('throwing');
            throw new Error('already stopped');
          },
        },
        { stop: () => stopped.push('audio') },
      ],
    } as unknown as MediaStream;
    expect(() => stopMediaStream(stream)).not.toThrow();
    expect(stopped).toEqual(['video', 'throwing', 'audio']);
    expect(() => stopMediaStream(null)).not.toThrow();
    expect(() => stopMediaStream(undefined)).not.toThrow();
  });
});

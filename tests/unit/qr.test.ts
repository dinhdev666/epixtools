import { describe, expect, it } from 'vitest';
import {
  QR_PALETTES,
  contrastRatio,
  getReadableTextColor,
  normalizeHexColor,
} from '@/lib/qr/colors';
import { buildWifiPayload } from '@/lib/qr/payload';
import { alignmentCenters, alignmentPatternOrigins } from '@/lib/qr/patterns';
import {
  MAX_LOGO_BYTES,
  QrRenderError,
  createQrScene,
  isValidLogoDataUrl,
  renderQrSvg,
} from '@/lib/qr/render';

const LOGO =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

function render(overrides: Partial<Parameters<typeof renderQrSvg>[0]> = {}) {
  return renderQrSvg({
    content: 'https://epixtools.com',
    ...overrides,
  });
}

function logoOfByteLength(byteLength: number): string {
  const full = Math.floor(byteLength / 3);
  const remainder = byteLength % 3;
  const padding = remainder === 1 ? 'QQ==' : remainder === 2 ? 'QUI=' : '';
  return `data:image/png;base64,${'QUFB'.repeat(full)}${padding}`;
}

describe('QR palettes and contrast', () => {
  it('normalizes three- and six-digit hex colors', () => {
    expect(normalizeHexColor('#AbC')).toBe('#aabbcc');
    expect(normalizeHexColor('112233')).toBe('#112233');
    expect(normalizeHexColor(' #FFFFFF ')).toBe('#ffffff');
  });

  it('rejects malformed colors instead of passing them to SVG', () => {
    expect(normalizeHexColor('#12')).toBeNull();
    expect(normalizeHexColor('red')).toBeNull();
    expect(normalizeHexColor('#gggggg')).toBeNull();
    expect(normalizeHexColor('"><script>')).toBeNull();
  });

  it('computes WCAG contrast for black and white as 21:1', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 5);
    expect(contrastRatio('#ffffff', '#ffffff')).toBeCloseTo(1, 5);
    expect(contrastRatio('#777777', '#888888')).toBeLessThan(1.5);
    expect(contrastRatio('nope', '#fff')).toBe(1);
  });

  it('ships four readable palettes with distinct foregrounds', () => {
    expect(QR_PALETTES.map((palette) => palette.id)).toEqual([
      'ink',
      'forest',
      'ember',
      'ocean',
    ]);
    for (const palette of QR_PALETTES) {
      expect(contrastRatio(palette.foreground, palette.background)).toBeGreaterThanOrEqual(7);
    }
  });

  it('picks readable label ink for a swatch', () => {
    expect(getReadableTextColor('#ffffff')).toBe('#10241f');
    expect(getReadableTextColor('#10241f')).toBe('#ffffff');
  });
});

describe('Wi-Fi payload', () => {
  it('builds a standard WPA payload without the hidden flag', () => {
    expect(
      buildWifiPayload({ ssid: 'HomeNet', password: 's3cret', security: 'WPA', hidden: false }),
    ).toBe('WIFI:T:WPA;S:HomeNet;P:s3cret;;');
  });

  it('adds H:true for hidden networks and supports WEP', () => {
    expect(
      buildWifiPayload({ ssid: 'BackRoom', password: '12345', security: 'WEP', hidden: true }),
    ).toBe('WIFI:T:WEP;S:BackRoom;P:12345;H:true;;');
  });

  it('omits the password for open networks', () => {
    expect(
      buildWifiPayload({ ssid: 'Cafe Guest', password: 'ignored', security: 'nopass', hidden: false }),
    ).toBe('WIFI:T:nopass;S:Cafe Guest;;');
  });

  it('escapes reserved characters in SSID and password', () => {
    expect(
      buildWifiPayload({
        ssid: 'Cafe;Home, "Guest":\\',
        password: 'p;a,s:s"w\\d',
        security: 'WPA',
        hidden: false,
      }),
    ).toBe('WIFI:T:WPA;S:Cafe\\;Home\\, \\"Guest\\"\\:\\\\;P:p\\;a\\,s\\:s\\"w\\\\d;;');
  });

  it('encodes unicode names without alteration', () => {
    expect(
      buildWifiPayload({ ssid: 'Nhà Mạng', password: 'mật khẩu', security: 'WPA', hidden: false }),
    ).toBe('WIFI:T:WPA;S:Nhà Mạng;P:mật khẩu;;');
  });
});

describe('QR SVG renderer', () => {
  it('renders a real vector QR code with a four-module quiet zone', () => {
    const result = render();
    expect(result.svg).toMatch(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
    expect(result.moduleCount).toBeGreaterThanOrEqual(21);
    expect(result.totalModules).toBe(result.moduleCount + 8);
    expect(result.svg).toContain(`viewBox="0 0 ${result.totalModules} ${result.totalModules}"`);
    expect(result.svg).toContain('width="1024" height="1024"');
    expect(result.svg).toContain('<rect width="33" height="33" fill="#ffffff"/>');
    expect(result.foreground).toBe('#10241f');
    expect(result.background).toBe('#ffffff');
    expect(result.exportSize).toBe(1024);
    expect(result.hasLogo).toBe(false);
    expect(result.strongContrast).toBe(true);
    expect(result.matrix).toHaveLength(result.moduleCount * result.moduleCount);
  });

  it('keeps light modules empty and dark modules inked', () => {
    const result = render({ shape: 'square', foreground: '#123456', background: '#fedcba' });
    const darkCount = result.matrix.reduce((total, cell) => total + cell, 0);
    const rectCount = (result.svg.match(/<rect /g) ?? []).length;
    // Finder boxes replace their 33 dark cells with two dark rects + one light rect each.
    expect(rectCount).toBe(1 + (darkCount - 3 * 33) + 3 * 3);
    expect(darkCount).toBeGreaterThan(100);
    expect(darkCount).toBeLessThan(result.moduleCount * result.moduleCount);
    expect(result.svg).not.toContain('fill="#fedcba" x=');
  });

  it('changes the module geometry for rounded and dotted styles', () => {
    const square = render({ shape: 'square' });
    const rounded = render({ shape: 'rounded' });
    const dots = render({ shape: 'dots' });
    expect(square.svg).not.toContain('rx="0.28"');
    expect(rounded.svg).toContain('rx="0.28"');
    expect(dots.svg).toContain('<circle ');
    expect(dots.svg).not.toBe(rounded.svg);
    expect(rounded.moduleCount).toBe(square.moduleCount);
  });

  it('keeps finder and alignment targets solid for dotted symbols', () => {
    const dots = render({ shape: 'dots', content: 'https://epixtools.com/qr-test' });
    expect(dots.moduleCount).toBeGreaterThanOrEqual(25);
    // Rounded-square eyes for finders, plus a solid 5x5 alignment target, not loose rings.
    expect(dots.svg).toContain('width="7" height="7" rx="1.9"');
    expect(dots.svg).toContain('width="5" height="5" rx="1.4"');
    expect(dots.svg).not.toContain('r="3.5"');
    expect(dots.svg).toContain('r="0.45"');
  });

  it('places alignment patterns per spec, including the version 32 step', () => {
    expect(alignmentCenters(1)).toEqual([]);
    expect(alignmentCenters(2)).toEqual([6, 18]);
    expect(alignmentCenters(7)).toEqual([6, 22, 38]);
    expect(alignmentCenters(14)).toEqual([6, 26, 46, 66]);
    expect(alignmentCenters(32)).toEqual([6, 34, 60, 86, 112, 138]);
    expect(alignmentCenters(40)).toEqual([6, 30, 58, 86, 114, 142, 170]);
    expect(alignmentPatternOrigins(1, 21)).toEqual([]);
    expect(alignmentPatternOrigins(2, 25)).toEqual([{ row: 18, col: 18 }]);
    expect(alignmentPatternOrigins(7, 45)).toHaveLength(6);
  });

  it('honors export size and minimum quiet zone', () => {
    const result = render({ exportSize: 512, quietZone: 2 });
    expect(result.svg).toContain('width="512" height="512"');
    expect(result.totalModules).toBe(result.moduleCount + 4);
    expect(result.exportSize).toBe(512);
  });

  it('encodes longer content in a denser symbol', () => {
    const short = render({ content: 'hi' });
    const long = render({ content: 'https://epixtools.com/tools/qr-code/?ref=poster&campaign=launch' });
    expect(long.moduleCount).toBeGreaterThanOrEqual(short.moduleCount);
    expect(long.version).toBeGreaterThanOrEqual(short.version);
  });

  it('responds to error correction levels', () => {
    const low = render({ content: 'a'.repeat(200), errorCorrectionLevel: 'L' });
    const high = render({ content: 'a'.repeat(200), errorCorrectionLevel: 'H' });
    expect(low.errorCorrectionLevel).toBe('L');
    expect(high.errorCorrectionLevel).toBe('H');
    expect(high.moduleCount).toBeGreaterThan(low.moduleCount);
  });

  it('allows custom dark-on-light colors and flags low contrast', () => {
    const custom = render({ foreground: '#0B3B5C', background: '#ECF6FF' });
    expect(custom.foreground).toBe('#0b3b5c');
    expect(custom.background).toBe('#ecf6ff');
    expect(custom.strongContrast).toBe(true);
    expect(custom.svg).toContain('fill="#0b3b5c"');
    const weak = render({ foreground: '#888888', background: '#999999' });
    expect(weak.strongContrast).toBe(false);
    expect(weak.contrastRatio).toBeLessThan(2);
  });

  it('forces maximum error correction when a center logo is present', () => {
    const result = render({ errorCorrectionLevel: 'L', logoDataUrl: LOGO });
    expect(result.hasLogo).toBe(true);
    expect(result.errorCorrectionLevel).toBe('H');
    expect(result.svg).toContain('<image href="data:image/png;base64,');
    expect(result.svg).toContain('preserveAspectRatio="xMidYMid meet"');
  });

  it('clears modules beneath the logo plate', () => {
    const plain = render({ errorCorrectionLevel: 'H', shape: 'square' });
    const withLogo = render({ errorCorrectionLevel: 'H', shape: 'square', logoDataUrl: LOGO });
    const rects = (result: typeof plain) => (result.svg.match(/<rect /g) ?? []).length;
    // The logo adds one plate rect but removes every dark module beneath the cutout.
    expect(rects(withLogo)).toBeLessThan(rects(plain));
    expect(withLogo.matrix).toEqual(plain.matrix);
  });

  it('escapes accessible labels', () => {
    const result = render({ label: 'Code <script>alert("x")</script> & more' });
    expect(result.svg).toContain('aria-label="Code &lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; more"');
    expect(result.svg).not.toContain('<script>');
  });

  it('rejects empty, overlong, and unsafe inputs with typed errors', () => {
    expect(() => render({ content: '' })).toThrow(QrRenderError);
    try {
      render({ content: '   ' });
    } catch (error) {
      expect(error).toMatchObject({ code: 'empty' });
    }
    try {
      render({ content: 'a'.repeat(3000), errorCorrectionLevel: 'H' });
      throw new Error('expected overlong QR to fail');
    } catch (error) {
      expect(error).toBeInstanceOf(QrRenderError);
      expect(error).toMatchObject({ code: 'too-long' });
    }
    expect(() => render({ foreground: 'red' })).toThrow(QrRenderError);
    expect(() => render({ background: '#fff;"><svg' })).toThrow(QrRenderError);
    expect(() => render({ logoDataUrl: 'javascript:alert(1)' })).toThrow(QrRenderError);
    expect(() => render({ logoDataUrl: 'data:image/svg+xml;base64,PHN2Zz4=' })).toThrow(
      QrRenderError,
    );
    expect(() => render({ exportSize: 0 })).toThrow(QrRenderError);
    expect(() => render({ exportSize: Number.NaN })).toThrow(QrRenderError);
  });

  it('enforces the 2 MiB decoded logo byte cap in the engine', () => {
    const exact = logoOfByteLength(MAX_LOGO_BYTES);
    expect(MAX_LOGO_BYTES).toBe(2 * 1024 * 1024);
    expect(isValidLogoDataUrl(exact)).toBe(true);
    expect(createQrScene({ content: 'https://epixtools.com', logoDataUrl: exact }).hasLogo).toBe(true);

    const over = logoOfByteLength(MAX_LOGO_BYTES + 1);
    expect(isValidLogoDataUrl(over)).toBe(false);
    expect(() =>
      createQrScene({ content: 'https://epixtools.com', logoDataUrl: over }),
    ).toThrow(QrRenderError);
    expect(isValidLogoDataUrl('data:image/png;base64,AAAAA')).toBe(false);
  });
});

import { describe, expect, it } from 'vitest';
import {
  BARCODE_MAX_PIXELS,
  BARCODE_MIN_CONTRAST,
  BarcodeError,
  CODE128_PATTERNS,
  EAN13_G,
  EAN13_GUARD_CENTER,
  EAN13_GUARD_END,
  EAN13_GUARD_START,
  EAN13_L,
  EAN13_PARITY,
  EAN13_R,
  barRuns,
  barcodeContrast,
  code128Checksum,
  createBarcodeScene,
  ean13CheckDigit,
  encodeCode128Bits,
  encodeEan13Bits,
  normalizeBarcodeColor,
  normalizeCode128,
  normalizeEan13,
  renderBarcodeSvg,
} from '@/lib/barcode/barcode';

function bitsToString(bits: Uint8Array): string {
  return Array.from(bits).join('');
}

describe('Code 128', () => {
  it('has the canonical 107 patterns with correct module widths', () => {
    expect(CODE128_PATTERNS).toHaveLength(107);
    for (let index = 0; index < 106; index += 1) {
      const pattern = CODE128_PATTERNS[index]!;
      expect(pattern).toMatch(/^[1-4]{6}$/);
      const sum = Array.from(pattern).reduce((total, digit) => total + Number(digit), 0);
      expect(sum, `pattern ${index}`).toBe(11);
    }
    expect(CODE128_PATTERNS[106]).toBe('2331112');
    expect(new Set(CODE128_PATTERNS).size).toBe(107);
  });

  it('normalizes valid ASCII 32–126 and rejects bad input', () => {
    expect(normalizeCode128('Hello, World! 123')).toBe('Hello, World! 123');
    expect(normalizeCode128(' ')).toBe(' ');
    expect(normalizeCode128('~')).toBe('~');
    expect(() => normalizeCode128('')).toThrowError(BarcodeError);
    try {
      normalizeCode128('caf\u00e9');
    } catch (error) {
      expect(error).toBeInstanceOf(BarcodeError);
      expect((error as BarcodeError).code).toBe('charset');
    }
    try {
      normalizeCode128('\u0001');
    } catch (error) {
      expect((error as BarcodeError).code).toBe('charset');
    }
    try {
      normalizeCode128('A'.repeat(65));
    } catch (error) {
      expect((error as BarcodeError).code).toBe('length');
    }
    expect(() => normalizeCode128('A'.repeat(64))).not.toThrow();
  });

  it('computes the checksum (start B + weighted values mod 103)', () => {
    // 'A' is value 33: (104 + 33 * 1) % 103 = 34.
    expect(code128Checksum('A')).toBe(34);
    // 'AB' -> (104 + 33*1 + 34*2) % 103 = 205 % 103 = 102.
    expect(code128Checksum('AB')).toBe(102);
    // 'Wikipedia' is a common worked example; verify independently.
    const text = 'Wikipedia';
    let sum = 104;
    for (let index = 0; index < text.length; index += 1) {
      sum += (text.charCodeAt(index) - 32) * (index + 1);
    }
    expect(code128Checksum(text)).toBe(sum % 103);
  });

  it('encodes start B, data, checksum and stop in module order', () => {
    const bits = encodeCode128Bits('A');
    // 211214 (start B) + 111323 (A=33) + 131123 (checksum 34) + 2331112 (stop)
    const expected = [[2,1,1,2,1,4],[1,1,1,3,2,3],[1,3,1,1,2,3],[2,3,3,1,1,1,2]]
      .flatMap((widths) =>
        widths.flatMap((width, element) => {
          const isBar = element % 2 === 0;
          return Array.from({ length: width }, () => (isBar ? '1' : '0'));
        }),
      )
      .join('');
    expect(bitsToString(bits)).toBe(expected);
    expect(bits).toHaveLength(11 * 3 + 13);
    expect(bits[0]).toBe(1);
    expect(bits.at(-1)).toBe(1);
  });
});

describe('EAN-13', () => {
  it('keeps L/G/R and parity tables internally consistent', () => {
    for (let digit = 0; digit < 10; digit += 1) {
      const l = EAN13_L[digit]!;
      const r = EAN13_R[digit]!;
      const g = EAN13_G[digit]!;
      expect(l).toHaveLength(7);
      expect(r).toHaveLength(7);
      expect(g).toHaveLength(7);
      expect(l.replace(/0/g, 'x').replace(/1/g, '0').replace(/x/g, '1')).toBe(r);
      expect(g).toBe(r.split('').reverse().join(''));
      // L codes have odd parity; G and R codes have even parity.
      expect(l.split('').filter((c) => c === '1').length % 2).toBe(1);
      expect(g.split('').filter((c) => c === '1').length % 2).toBe(0);
      expect(r.split('').filter((c) => c === '1').length % 2).toBe(0);
    }
    expect(EAN13_PARITY).toHaveLength(10);
    expect(EAN13_PARITY[0]).toBe('LLLLLL');
    expect(EAN13_PARITY[4]).toBe('LGLLGG');
    for (const parity of EAN13_PARITY) {
      expect(parity).toHaveLength(6);
      expect(parity).toMatch(/^[LG]{6}$/);
    }
  });

  it('computes and validates check digits', () => {
    expect(ean13CheckDigit('400638133393')).toBe(1);
    expect(ean13CheckDigit('590123412345')).toBe(7);
    expect(ean13CheckDigit('000000000000')).toBe(0);
    expect(normalizeEan13('400638133393')).toEqual({
      digits: '4006381333931',
      checkDigit: 1,
      corrected: true,
    });
    expect(normalizeEan13(' 4006381333931 ')).toEqual({
      digits: '4006381333931',
      checkDigit: 1,
      corrected: false,
    });
    expect(() => normalizeEan13('4006381333932')).toThrowError(BarcodeError);
    try {
      normalizeEan13('4006381333932');
    } catch (error) {
      expect((error as BarcodeError).code).toBe('checksum');
    }
    for (const bad of ['', '12345', '400638133393a', '12345678901234']) {
      expect(() => normalizeEan13(bad)).toThrowError(BarcodeError);
    }
    try {
      normalizeEan13('12345');
    } catch (error) {
      expect((error as BarcodeError).code).toBe('format');
    }
  });

  it('encodes the known vector 4006381333931 to the exact 95-module bit string', () => {
    const bits = encodeEan13Bits('4006381333931');
    const expected =
      EAN13_GUARD_START +
      EAN13_L[0] + EAN13_G[0] + EAN13_L[6] + EAN13_L[3] + EAN13_G[8] + EAN13_G[1] +
      EAN13_GUARD_CENTER +
      EAN13_R[3] + EAN13_R[3] + EAN13_R[3] + EAN13_R[9] + EAN13_R[3] + EAN13_R[1] +
      EAN13_GUARD_END;
    expect(expected).toBe(
      '101' +
        '0001101' + '0100111' + '0101111' + '0111101' + '0001001' + '0110011' +
        '01010' +
        '1000010' + '1000010' + '1000010' + '1110100' + '1000010' + '1100110' +
        '101',
    );
    expect(expected).toHaveLength(95);
    expect(bitsToString(bits)).toBe(expected);
  });
});

describe('barcode scene and SVG', () => {
  it('normalizes hex colors and computes WCAG contrast', () => {
    expect(normalizeBarcodeColor('#AbC')).toBe('#aabbcc');
    expect(normalizeBarcodeColor('112233')).toBe('#112233');
    expect(normalizeBarcodeColor(' #FFFFFF ')).toBe('#ffffff');
    expect(normalizeBarcodeColor('red')).toBeNull();
    expect(normalizeBarcodeColor('#gggggg')).toBeNull();
    expect(normalizeBarcodeColor('"><script>')).toBeNull();
    expect(barcodeContrast('#000000', '#ffffff')).toBeCloseTo(21, 5);
    expect(barcodeContrast('#ffffff', '#ffffff')).toBeCloseTo(1, 5);
    expect(barcodeContrast('nope', '#fff')).toBe(1);
  });

  it('merges adjacent bars into runs', () => {
    expect(barRuns(Uint8Array.from([1, 1, 0, 1, 0, 0, 1]))).toEqual([
      { start: 0, length: 2 },
      { start: 3, length: 1 },
      { start: 6, length: 1 },
    ]);
    expect(barRuns(Uint8Array.from([0, 0, 0]))).toEqual([]);
  });

  it('builds a consistent SVG layout with quiet zones and human-readable text', () => {
    const scene = createBarcodeScene({ type: 'ean13', data: '4006381333931' });
    expect(scene.data).toBe('4006381333931');
    expect(scene.humanText).toBe('4 006381 333931');
    expect(scene.moduleCount).toBe(95);
    expect(scene.quietZone).toBe(11);
    expect(scene.widthPx).toBe((95 + 22) * 4);
    const svg = renderBarcodeSvg({ type: 'ean13', data: '4006381333931' });
    expect(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"')).toBe(true);
    expect(svg).toContain(`width="${scene.widthPx}"`);
    expect(svg).toContain(`height="${scene.heightPx}"`);
    expect(svg).toContain('fill="#ffffff"');
    expect(svg).toContain('fill="#000000"');
    expect(svg).toContain('>4 006381 333931</text>');
    expect(svg).toContain('data-contrast="ok"');
    expect(svg.endsWith('</svg>')).toBe(true);
  });

  it('escapes Code 128 payloads in SVG text and aria labels', () => {
    const payload = '"<&>' + String.fromCharCode(39);
    const svg = renderBarcodeSvg({ type: 'code128', data: payload });
    expect(svg).not.toContain(payload);
    expect(svg).toContain('&quot;&lt;&amp;&gt;&apos;');
    expect(svg).toContain('aria-label="&quot;&lt;&amp;&gt;&apos;"');
  });

  it('supports text-off, custom scale, colors and quiet zone', () => {
    const svg = renderBarcodeSvg({
      type: 'code128',
      data: 'EPIXTOOLS',
      scale: 3,
      barHeight: 60,
      showText: false,
      foreground: '#0c4a36',
      background: '#eff8f1',
      quietZone: 4,
    });
    expect(svg).not.toContain('<text');
    expect(svg).not.toContain('EPIXTOOLS</text>');
    expect(svg).toContain('fill="#0c4a36"');
    expect(svg).toContain('fill="#eff8f1"');
    expect(svg).toContain('width="3"');
  });

  it('flags low contrast and rejects invalid colors or sizes', () => {
    const low = createBarcodeScene({
      type: 'code128',
      data: 'X',
      foreground: '#777777',
      background: '#888888',
    });
    expect(low.lowContrast).toBe(true);
    expect(low.contrastRatio).toBeLessThan(BARCODE_MIN_CONTRAST);
    expect(() => createBarcodeScene({ type: 'code128', data: 'X', foreground: 'red' })).toThrowError(
      BarcodeError,
    );
    expect(() =>
      createBarcodeScene({ type: 'code128', data: 'X', background: 'url(javascript:1)' }),
    ).toThrowError(BarcodeError);
    for (const bad of [
      { scale: 0 }, { scale: 17 }, { scale: 2.5 },
      { barHeight: 10 }, { barHeight: 401 }, { quietZone: 40 },
    ]) {
      expect(() => createBarcodeScene({ type: 'code128', data: 'X', ...bad })).toThrowError(
        BarcodeError,
      );
    }
  });

  it('rejects scenes wider than the export ceiling', () => {
    expect(() =>
      createBarcodeScene({ type: 'code128', data: 'A'.repeat(64), scale: 16, quietZone: 32 }),
    ).toThrowError(BarcodeError);
    const width = (11 * (64 + 2) + 13 + 2 * 10) * 16;
    expect(width).toBeGreaterThan(BARCODE_MAX_PIXELS);
  });
});
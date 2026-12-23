/**
 * Case-fold, remove Latin combining diacritics, fold a few special letters
 * (notably Vietnamese đ), and turn punctuation into spaces. Marks used by
 * Indic, Arabic and other scripts are preserved so words stay intact.
 */
export function normalizeSearchText(input: string): string {
  return input
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/đ|ð/g, 'd')
    .replace(/ø/g, 'o')
    .replace(/ł/g, 'l')
    .replace(/æ/g, 'ae')
    .replace(/œ/g, 'oe')
    .replace(/ß/g, 'ss')
    .replace(/[^\p{L}\p{N}\p{M}]+/gu, ' ')
    .trim();
}

export function tokenizeSearchText(input: string): string[] {
  const normalized = normalizeSearchText(input);
  return normalized ? normalized.split(' ') : [];
}

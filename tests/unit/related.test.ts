import { describe, expect, it } from 'vitest';
import { TOOL_IDS } from '@/lib/tools/registry';
import { getRelatedTools } from '@/lib/tools/related';

describe('related tools', () => {
  it('returns three unique non-self suggestions for every tool', () => {
    for (const id of TOOL_IDS) {
      const related = getRelatedTools(id);
      expect(related, id).toHaveLength(3);
      expect(new Set(related).size, id).toBe(3);
      expect(related, id).not.toContain(id);
    }
  });

  it('honours curated workflow pairs over raw registry order', () => {
    expect(getRelatedTools('svgpng')[0]).toBe('convert');
    expect(getRelatedTools('imgpdf')[0]).toBe('pdf');
    expect(getRelatedTools('pdf')[0]).toBe('imgpdf');
    expect(getRelatedTools('markdown')[0]).toBe('json');
  });
});

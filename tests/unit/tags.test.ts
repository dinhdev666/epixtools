import { describe, expect, it } from 'vitest';
import { buildQuickTags, buildTagOptions, filterTagOptions, QUICK_TAG_LIMIT } from '@/lib/search/tags';
import type { TagOption } from '@/lib/search/tags';
import type { ToolSearchEntry } from '@/lib/search/types';

const entry = (id: ToolSearchEntry['id'], tags: ToolSearchEntry['tags'], tagLabels: string[]): ToolSearchEntry => ({
  id,
  slug: 'qr-code',
  path: `/tools/${id}/`,
  title: id,
  description: '',
  category: 'images',
  categoryLabel: 'Images',
  tags,
  tagLabels,
  icon: 'qr',
  featured: false,
  isNew: false,
});

describe('directory tag options', () => {
  it('counts tags once per tool and ranks common tags first', () => {
    const options = buildTagOptions([
      entry('qr', ['image', 'png'], ['Image', 'PNG']),
      entry('compress', ['image', 'compress'], ['Image', 'Compress']),
      entry('crop', ['image', 'crop'], ['Image', 'Crop']),
    ]);
    expect(options[0]).toEqual({ id: 'image', label: 'Image', count: 3 });
    expect(options.slice(1).map((option) => option.id).sort()).toEqual(['compress', 'crop', 'png']);
  });

  it('keeps selected tags visible and caps the quick row for large catalogs', () => {
    const options = Array.from({ length: 200 }, (_, index) => ({
      id: `tag-${index}` as ToolSearchEntry['tags'][number],
      label: `Tag ${index}`,
      count: 200 - index,
    }));
    const quick = buildQuickTags(options, ['tag-199' as ToolSearchEntry['tags'][number]]);
    expect(quick).toHaveLength(QUICK_TAG_LIMIT);
    expect(quick[0]?.id).toBe('tag-199');
    expect(new Set(quick.map((option) => option.id)).size).toBe(quick.length);
  });

  it('filters tags without accents and matches tag ids', () => {
    const options: TagOption[] = [
      { id: 'image', label: 'Hình ảnh', count: 2 },
      { id: 'compress', label: 'PDF', count: 1 },
    ];
    expect(filterTagOptions(options, 'hinh anh').map((option) => option.id)).toEqual(['image']);
    expect(filterTagOptions(options, 'pdf').map((option) => option.id)).toEqual(['compress']);
    expect(filterTagOptions(options, '')).toHaveLength(2);
  });
});

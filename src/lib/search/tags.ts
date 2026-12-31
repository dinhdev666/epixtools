import type { ToolTagId } from '@/lib/tools/registry';
import { normalizeSearchText } from './normalize';
import type { ToolSearchEntry } from './types';

export interface TagOption {
  id: ToolTagId;
  label: string;
  count: number;
}

export const QUICK_TAG_LIMIT = 8;
export const TAG_PAGE_SIZE = 48;

/** Count each tag once per tool and rank the most useful tags first. */
export function buildTagOptions(index: readonly ToolSearchEntry[]): TagOption[] {
  const counts = new Map<ToolTagId, { label: string; count: number }>();
  for (const entry of index) {
    entry.tags.forEach((tag, position) => {
      const existing = counts.get(tag);
      if (existing) existing.count += 1;
      else counts.set(tag, { label: entry.tagLabels[position] ?? tag, count: 1 });
    });
  }
  return Array.from(counts, ([id, value]) => ({ id, label: value.label, count: value.count })).sort(
    (a, b) => b.count - a.count || a.label.localeCompare(b.label),
  );
}

/** Keep selected tags visible, then fill the quick row with the most common tags. */
export function buildQuickTags(
  options: readonly TagOption[],
  selected: readonly ToolTagId[],
  limit = QUICK_TAG_LIMIT,
): TagOption[] {
  const byId = new Map(options.map((option) => [option.id, option]));
  const quick: TagOption[] = [];
  const seen = new Set<ToolTagId>();
  for (const id of selected) {
    const option = byId.get(id);
    if (!option || seen.has(id)) continue;
    quick.push(option);
    seen.add(id);
  }
  for (const option of options) {
    if (quick.length >= limit) break;
    if (seen.has(option.id)) continue;
    quick.push(option);
    seen.add(option.id);
  }
  return quick;
}

export function filterTagOptions(options: readonly TagOption[], query: string): TagOption[] {
  const needle = normalizeSearchText(query);
  if (!needle) return [...options];
  return options.filter((option) => {
    const label = normalizeSearchText(option.label);
    const id = normalizeSearchText(option.id);
    return label.includes(needle) || id.includes(needle);
  });
}

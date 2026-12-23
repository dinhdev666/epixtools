import type {
  ToolCategoryId,
  ToolIcon,
  ToolRouteKey,
  ToolSlug,
  ToolTagId,
} from '@/lib/tools/registry';

/** One transport-safe, already-localized tool entry for search and cards. */
export interface ToolSearchEntry {
  id: ToolRouteKey;
  slug: ToolSlug;
  path: string;
  title: string;
  description: string;
  category: ToolCategoryId;
  categoryLabel: string;
  tags: ToolTagId[];
  tagLabels: string[];
  icon: ToolIcon;
  featured: boolean;
  isNew: boolean;
}

export interface ToolSearchFilters {
  category?: ToolCategoryId | null;
  tags?: readonly ToolTagId[];
}

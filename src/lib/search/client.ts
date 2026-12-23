import type { LocaleCode } from '@/i18n/config';
import type { ToolSearchEntry } from './types';

const indexCache = new Map<string, Promise<ToolSearchEntry[]>>();

function isIndexPayload(value: unknown): value is ToolSearchEntry[] {
  return (
    Array.isArray(value) &&
    value.every(
      (item) =>
        typeof item === 'object' &&
        item !== null &&
        typeof (item as { id?: unknown }).id === 'string' &&
        typeof (item as { title?: unknown }).title === 'string' &&
        typeof (item as { path?: unknown }).path === 'string',
    )
  );
}

/** Lazily fetch and cache the static localized index in the browser. */
export function fetchToolIndex(locale: LocaleCode): Promise<ToolSearchEntry[]> {
  const cached = indexCache.get(locale);
  if (cached) return cached;
  const request = fetch(`/tool-index/${encodeURIComponent(locale)}.json`)
    .then(async (response) => {
      if (!response.ok) throw new Error(`Tool index request failed: ${response.status}`);
      const payload: unknown = await response.json();
      if (!isIndexPayload(payload)) throw new Error('Tool index payload is invalid.');
      return payload;
    })
    .catch((error: unknown) => {
      indexCache.delete(locale);
      throw error;
    });
  indexCache.set(locale, request);
  return request;
}

/** Test helper: forget cached promises between cases. */
export function clearToolIndexCache(): void {
  indexCache.clear();
}

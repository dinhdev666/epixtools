import { ArrowRight, Search, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { LocaleCode } from '@/i18n/config';
import type { DirectoryMessages } from '@/i18n/subset';
import { createTranslator } from '@/i18n/translate';
import { searchTools } from '@/lib/search/score';
import type { ToolSearchEntry } from '@/lib/search/types';
import { TOOL_CATEGORIES } from '@/lib/tools/registry';
import type { ToolCategoryId, ToolTagId } from '@/lib/tools/registry';
import { TOOL_ICONS } from '@/components/tools/toolIcons';

declare global {
  interface Window {
    __epixtoolsInitialQuery?: string;
  }
}

interface ToolDirectoryProps {
  locale: LocaleCode;
  messages: DirectoryMessages;
  initialIndex: ToolSearchEntry[];
}

function isCategory(value: string): value is ToolCategoryId {
  return (TOOL_CATEGORIES as readonly string[]).includes(value);
}

export default function ToolDirectory({ messages, initialIndex }: ToolDirectoryProps) {
  const t = createTranslator(messages);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<ToolCategoryId | null>(null);
  const [selectedTags, setSelectedTags] = useState<ToolTagId[]>([]);
  const [ready, setReady] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const categoryLabels = useMemo(() => {
    const map = new Map<ToolCategoryId, string>();
    for (const entry of initialIndex) map.set(entry.category, entry.categoryLabel);
    return map;
  }, [initialIndex]);

  const availableTags = useMemo(() => {
    const seen = new Map<ToolTagId, string>();
    for (const entry of initialIndex) {
      entry.tags.forEach((tag, index) => {
        if (!seen.has(tag)) seen.set(tag, entry.tagLabels[index] ?? tag);
      });
    }
    return Array.from(seen, ([id, label]) => ({ id, label }));
  }, [initialIndex]);

  useEffect(() => {
    // The inline boot script captures a shared `q` term into memory and removes
    // it from the address before hydration or analytics. Fall back to the URL
    // when that script did not run (for example, when analytics is disabled).
    const capturedQuery = window.__epixtoolsInitialQuery;
    const applyFromUrl = (initial: boolean) => {
      const params = new URLSearchParams(window.location.search);
      const nextCategory = params.get('category') ?? '';
      setQuery((initial ? capturedQuery : undefined) ?? params.get('q') ?? '');
      setCategory(isCategory(nextCategory) ? nextCategory : null);
      setSelectedTags(
        Array.from(
          new Set(
            (params.get('tags') ?? '')
              .split(',')
              .map((tag) => tag.trim())
              .filter((tag): tag is ToolTagId => availableTags.some((item) => item.id === tag)),
          ),
        ),
      );
    };
    const frame = requestAnimationFrame(() => {
      applyFromUrl(true);
      setReady(true);
    });
    const handlePopState = () => applyFromUrl(false);
    window.addEventListener('popstate', handlePopState);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('popstate', handlePopState);
    };
  }, [availableTags]);

  useEffect(() => {
    if (!ready) return;
    const params = new URLSearchParams();
    // Free-text searches stay only in component memory, so page views, shared
    // links after load, and history changes never carry the visitor's terms.
    if (category) params.set('category', category);
    if (selectedTags.length > 0) params.set('tags', selectedTags.join(','));
    const search = params.toString();
    const next = `${window.location.pathname}${search ? `?${search}` : ''}${window.location.hash}`;
    try {
      window.history.replaceState(window.history.state, '', next);
    } catch {
      // Shareable URLs are best-effort; search and filters still work if the
      // browser rate-limits history writes. Analytics independently refuses
      // to inject GTM until any q parameter is gone from the address.
    }
  }, [ready, query, category, selectedTags]);

  const results = useMemo(
    () => searchTools(initialIndex, query, { category, tags: selectedTags }),
    [initialIndex, query, category, selectedTags],
  );
  const hasActiveFilters = query.trim().length > 0 || category !== null || selectedTags.length > 0;

  function toggleTag(tag: ToolTagId) {
    setSelectedTags((previous) =>
      previous.includes(tag) ? previous.filter((item) => item !== tag) : [...previous, tag],
    );
  }

  function clearFilters() {
    setQuery('');
    setCategory(null);
    setSelectedTags([]);
    inputRef.current?.focus();
  }

  return (
    <section
      className="directory"
      aria-label={t('tools.searchLabel')}
      data-ready={ready ? 'true' : 'false'}
    >
      <div className="directory-controls glass">
        <div className="directory-search-wrap">
          <Search size={20} strokeWidth={1.9} aria-hidden="true" />
          <input
            ref={inputRef}
            type="search"
            className="directory-search-input"
            aria-label={t('tools.searchLabel')}
            placeholder={t('tools.searchPlaceholder')}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            autoComplete="off"
            spellCheck={false}
          />
          {query.length > 0 && (
            <button
              type="button"
              className="directory-search-clear"
              aria-label={t('search.clear')}
              title={t('search.clear')}
              onClick={() => {
                setQuery('');
                inputRef.current?.focus();
              }}
            >
              <X size={16} strokeWidth={2} aria-hidden="true" />
            </button>
          )}
        </div>

        <div className="directory-filter-block">
          <span className="directory-filter-label" id="directory-category-label">
            {t('tools.categoryLabel')}
          </span>
          <div className="directory-chips" role="group" aria-labelledby="directory-category-label">
            <button
              type="button"
              className="category-filter"
              aria-pressed={category === null}
              data-active={category === null ? 'true' : 'false'}
              onClick={() => setCategory(null)}
            >
              {t('tools.allCategories')}
            </button>
            {TOOL_CATEGORIES.map((item) => (
              <button
                key={item}
                type="button"
                className="category-filter"
                aria-pressed={category === item}
                data-active={category === item ? 'true' : 'false'}
                onClick={() => setCategory(category === item ? null : item)}
              >
                {categoryLabels.get(item) ?? item}
              </button>
            ))}
          </div>
        </div>

        <div className="directory-filter-block">
          <span className="directory-filter-label" id="directory-tag-label">
            {t('tools.tagsLabel')}
          </span>
          <div className="directory-tag-row" role="group" aria-labelledby="directory-tag-label">
            {availableTags.map((tag) => {
              const active = selectedTags.includes(tag.id);
              return (
                <button
                  key={tag.id}
                  type="button"
                  className="tag-filter"
                  aria-pressed={active}
                  data-active={active ? 'true' : 'false'}
                  onClick={() => toggleTag(tag.id)}
                >
                  {tag.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="directory-status-row">
          <p className="directory-count" role="status" aria-live="polite">
            {t('tools.resultsCount', { count: results.length })}
          </p>
          {hasActiveFilters && (
            <button type="button" className="directory-clear" onClick={clearFilters}>
              <X size={14} strokeWidth={2} aria-hidden="true" />
              {t('tools.clearFilters')}
            </button>
          )}
        </div>
      </div>

      {results.length > 0 ? (
        <div className="directory-grid">
          {results.map((entry) => {
            const Icon = TOOL_ICONS[entry.icon];
            return (
              <a key={entry.id} className="directory-card glass" href={entry.path}>
                <div className="directory-card-top">
                  <span className="directory-icon" aria-hidden="true">
                    <Icon size={23} strokeWidth={1.8} />
                  </span>
                  <span className="directory-badges">
                    {entry.isNew && <span className="new-badge">{t('tools.new')}</span>}
                    <span className="directory-category">{entry.categoryLabel}</span>
                  </span>
                </div>
                <h2 className="directory-title">{entry.title}</h2>
                <p className="directory-desc">{entry.description}</p>
                <ul className="directory-tags" aria-label={t('tools.tagsLabel')}>
                  {entry.tagLabels.slice(0, 4).map((label, index) => (
                    <li key={entry.tags[index] ?? label}>{label}</li>
                  ))}
                </ul>
                <span className="tool-card-cta directory-cta">
                  {t('tool.open')}
                  <span className="cta-circle" aria-hidden="true">
                    <ArrowRight className="flip-rtl" size={16} strokeWidth={1.9} />
                  </span>
                </span>
              </a>
            );
          })}
        </div>
      ) : (
        <div className="directory-empty glass" role="status">
          <span className="directory-empty-icon" aria-hidden="true">
            <Search size={26} strokeWidth={1.7} />
          </span>
          <h2 className="directory-empty-title">{t('tools.emptyTitle')}</h2>
          <p className="directory-empty-body">{t('tools.emptyBody')}</p>
          <button type="button" className="btn btn-secondary btn-sm" onClick={clearFilters}>
            {t('tools.clearFilters')}
          </button>
        </div>
      )}
    </section>
  );
}

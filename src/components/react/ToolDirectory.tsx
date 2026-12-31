import { ArrowRight, Search, Tags, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { LocaleCode } from '@/i18n/config';
import type { DirectoryMessages } from '@/i18n/subset';
import { createTranslator } from '@/i18n/translate';
import { fetchToolIndex } from '@/lib/search/client';
import { searchTools } from '@/lib/search/score';
import { takeInitialQuery } from '@/lib/search/handoff';
import {
  buildQuickTags,
  buildTagOptions,
  filterTagOptions,
  TAG_PAGE_SIZE,
} from '@/lib/search/tags';
import type { ToolSearchEntry } from '@/lib/search/types';
import { TOOL_CATEGORIES } from '@/lib/tools/registry';
import type { ToolCategoryId, ToolTagId } from '@/lib/tools/registry';
import { TOOL_ICONS } from '@/components/tools/toolIcons';

interface ToolDirectoryProps {
  locale: LocaleCode;
  messages: DirectoryMessages;
}

function isCategory(value: string): value is ToolCategoryId {
  return (TOOL_CATEGORIES as readonly string[]).includes(value);
}

export default function ToolDirectory({ locale, messages }: ToolDirectoryProps) {
  const t = createTranslator(messages);
  const [index, setIndex] = useState<ToolSearchEntry[] | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<ToolCategoryId | null>(null);
  const [selectedTags, setSelectedTags] = useState<ToolTagId[]>([]);
  const [tagsOpen, setTagsOpen] = useState(false);
  const [tagQuery, setTagQuery] = useState('');
  const [tagLimit, setTagLimit] = useState(TAG_PAGE_SIZE);
  const [ready, setReady] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const tagButtonRef = useRef<HTMLButtonElement>(null);
  const tagPanelRef = useRef<HTMLDivElement>(null);
  const tagSearchRef = useRef<HTMLInputElement>(null);

  const entries = useMemo(() => index ?? [], [index]);
  const categoryLabels = useMemo(() => {
    const map = new Map<ToolCategoryId, string>();
    for (const entry of entries) map.set(entry.category, entry.categoryLabel);
    return map;
  }, [entries]);

  const tagOptions = useMemo(() => buildTagOptions(entries), [entries]);
  const quickTags = useMemo(
    () => buildQuickTags(tagOptions, selectedTags),
    [tagOptions, selectedTags],
  );
  const orderedPanelTags = useMemo(() => {
    const matching = filterTagOptions(tagOptions, tagQuery).sort((a, b) =>
      a.label.localeCompare(b.label),
    );
    return [
      ...matching.filter((tag) => selectedTags.includes(tag.id)),
      ...matching.filter((tag) => !selectedTags.includes(tag.id)),
    ];
  }, [tagOptions, tagQuery, selectedTags]);
  const visiblePanelTags = orderedPanelTags.slice(0, tagLimit);

  useEffect(() => {
    let cancelled = false;
    fetchToolIndex(locale)
      .then((data) => {
        if (!cancelled) setIndex(data);
      })
      .catch(() => {
        if (!cancelled) setLoadError(true);
      });
    return () => {
      cancelled = true;
    };
  }, [locale, loadAttempt]);

  useEffect(() => {
    if (!index) return;
    // Module memory holds the captured initial term; popstate only restores
    // filters and never clears what the visitor is currently typing.
    const applyFromUrl = (initial: boolean) => {
      const params = new URLSearchParams(window.location.search);
      const nextCategory = params.get('category') ?? '';
      if (initial) setQuery(takeInitialQuery() ?? params.get('q') ?? '');
      setCategory(isCategory(nextCategory) ? nextCategory : null);
      setSelectedTags(
        Array.from(
          new Set(
            (params.get('tags') ?? '')
              .split(',')
              .map((tag) => tag.trim())
              .filter((tag): tag is ToolTagId => tagOptions.some((item) => item.id === tag)),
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
  }, [index, tagOptions]);

  useEffect(() => {
    if (!tagsOpen) return;
    const panel = tagPanelRef.current;
    if (!panel) return;
    tagSearchRef.current?.focus({ preventScroll: true });
    const rect = panel.getBoundingClientRect();
    if (rect.top < 8 || rect.bottom > window.innerHeight - 8) {
      panel.scrollIntoView({ block: 'center', behavior: 'instant' });
    }
  }, [tagsOpen]);

  useEffect(() => {
    if (!tagsOpen) return;
    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (tagPanelRef.current?.contains(target) || tagButtonRef.current?.contains(target)) return;
      setTagsOpen(false);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setTagsOpen(false);
      tagButtonRef.current?.focus();
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [tagsOpen]);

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
    () => searchTools(entries, query, { category, tags: selectedTags }),
    [entries, query, category, selectedTags],
  );
  const hasActiveFilters = query.trim().length > 0 || category !== null || selectedTags.length > 0;

  function toggleTag(tag: ToolTagId) {
    setSelectedTags((previous) =>
      previous.includes(tag) ? previous.filter((item) => item !== tag) : [...previous, tag],
    );
  }

  function toggleTagPanel() {
    if (tagsOpen) {
      setTagsOpen(false);
      return;
    }
    setTagQuery('');
    setTagLimit(TAG_PAGE_SIZE);
    setTagsOpen(true);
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

        <div className="directory-filter-block directory-tag-block">
          <span className="directory-filter-label" id="directory-tag-label">
            {t('tools.tagsLabel')}
          </span>
          <div className="directory-tag-row" role="group" aria-labelledby="directory-tag-label">
            {quickTags.map((tag) => {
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
            <button
              ref={tagButtonRef}
              type="button"
              className="tag-panel-toggle"
              aria-expanded={tagsOpen}
              aria-controls={tagsOpen ? 'directory-tag-panel' : undefined}
              onClick={toggleTagPanel}
            >
              <Tags size={14} strokeWidth={2} aria-hidden="true" />
              {t('tools.allTags', { count: tagOptions.length })}
            </button>
          </div>
          {tagsOpen && (
            <div
              ref={tagPanelRef}
              id="directory-tag-panel"
              className="tag-panel glass-strong"
              role="dialog"
              aria-label={t('tools.tagsLabel')}
            >
              <div className="tag-panel-head">
                <span className="tag-panel-title">{t('tools.tagsLabel')}</span>
                <button
                  type="button"
                  className="tag-panel-close"
                  aria-label={t('common.close')}
                  onClick={() => {
                    setTagsOpen(false);
                    tagButtonRef.current?.focus();
                  }}
                >
                  <X size={16} strokeWidth={2} aria-hidden="true" />
                </button>
              </div>
              <div className="tag-panel-search">
                <Search size={16} strokeWidth={1.9} aria-hidden="true" />
                <input
                  ref={tagSearchRef}
                  type="search"
                  className="tag-panel-input"
                  aria-label={t('tools.tagSearchLabel')}
                  placeholder={t('tools.tagSearchPlaceholder')}
                  value={tagQuery}
                  onChange={(event) => {
                    setTagQuery(event.target.value);
                    setTagLimit(TAG_PAGE_SIZE);
                  }}
                  autoComplete="off"
                  spellCheck={false}
                />
              </div>
              {orderedPanelTags.length > 0 ? (
                <>
                  <div
                    className="tag-panel-list"
                    role="group"
                    aria-labelledby="directory-tag-label"
                  >
                    {visiblePanelTags.map((tag) => {
                      const active = selectedTags.includes(tag.id);
                      return (
                        <button
                          key={tag.id}
                          type="button"
                          className="tag-option"
                          aria-pressed={active}
                          data-active={active ? 'true' : 'false'}
                          onClick={() => toggleTag(tag.id)}
                        >
                          <span>{tag.label}</span>
                          <span className="tag-option-count" aria-hidden="true">
                            {tag.count}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  {visiblePanelTags.length < orderedPanelTags.length && (
                    <button
                      type="button"
                      className="tag-panel-more"
                      onClick={() => setTagLimit((value) => value + TAG_PAGE_SIZE)}
                    >
                      {t('tools.showMoreTags')}
                    </button>
                  )}
                </>
              ) : (
                <p className="tag-panel-empty" role="status">
                  {t('tools.noTagsFound')}
                </p>
              )}
            </div>
          )}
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

      {!index && !loadError ? (
        <div className="directory-empty glass" role="status">
          <p className="directory-empty-title">{t('search.loading')}</p>
        </div>
      ) : loadError ? (
        <div className="directory-empty glass" role="alert">
          <p className="directory-empty-title">{t('search.error')}</p>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => {
              setLoadError(false);
              setIndex(null);
              setLoadAttempt((value) => value + 1);
            }}
          >
            {t('search.retry')}
          </button>
        </div>
      ) : results.length > 0 ? (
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

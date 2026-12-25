import { ArrowRight, LoaderCircle, Search, X } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import type { LocaleCode } from '@/i18n/config';
import type { ShellMessages } from '@/i18n/subset';
import { createTranslator } from '@/i18n/translate';
import { localizePath } from '@/lib/routes';
import { fetchToolIndex } from '@/lib/search/client';
import { searchTools } from '@/lib/search/score';
import type { ToolSearchEntry } from '@/lib/search/types';
import { TOOL_ICONS } from '@/components/tools/toolIcons';

interface SearchDialogProps {
  locale: LocaleCode;
  messages: ShellMessages;
  onClose: () => void;
}

const MAX_RESULTS = 8;
const SUGGESTION_COUNT = 6;

export default function SearchDialog({ locale, messages, onClose }: SearchDialogProps) {
  const t = createTranslator(messages);
  const [loadState, setLoadState] = useState<{
    status: 'loading' | 'ready' | 'error';
    entries: ToolSearchEntry[] | null;
  }>({ status: 'loading', entries: null });
  const [reloadKey, setReloadKey] = useState(0);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const baseId = useId().replace(/:/g, '');
  const listId = `${baseId}-results`;
  const titleId = `${baseId}-title`;

  useEffect(() => {
    let active = true;
    fetchToolIndex(locale)
      .then((data) => {
        if (!active) return;
        setLoadState({ status: 'ready', entries: data });
        setActiveIndex(0);
      })
      .catch(() => {
        if (!active) return;
        setLoadState({ status: 'error', entries: null });
      });
    return () => {
      active = false;
    };
  }, [locale, reloadKey]);

  const { status, entries } = loadState;
  const loading = status === 'loading';
  const loadError = status === 'error';

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const frame = requestAnimationFrame(() => inputRef.current?.focus());
    return () => {
      cancelAnimationFrame(frame);
      document.body.style.overflow = previousOverflow;
    };
  }, []);

  useEffect(() => {
    const handleEscape = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      onClose();
    };
    document.addEventListener('keydown', handleEscape);
    return () => document.removeEventListener('keydown', handleEscape);
  }, [onClose]);

  const hasQuery = query.trim().length > 0;
  const results = useMemo(
    () => (entries ? searchTools(entries, query) : []),
    [entries, query],
  );
  const displayed = useMemo(
    () => (hasQuery ? results.slice(0, MAX_RESULTS) : results.slice(0, SUGGESTION_COUNT)),
    [hasQuery, results],
  );
  const safeActiveIndex = displayed.length ? Math.min(activeIndex, displayed.length - 1) : 0;
  const activeResult = displayed[safeActiveIndex];
  const hasResultList = displayed.length > 0;

  const seeAllHref = `${localizePath(locale, 'tools')}${
    hasQuery ? `?q=${encodeURIComponent(query.trim())}` : ''
  }`;

  function handleOverlayKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      onClose();
      return;
    }
    if (event.key !== 'Tab') return;
    const focusable = Array.from(
      dialogRef.current?.querySelectorAll<HTMLElement>('a[href], button:not(:disabled), input:not(:disabled)') ?? [],
    ).filter((element) => element.offsetParent !== null);
    if (focusable.length === 0) return;
    const first = focusable[0]!;
    const last = focusable[focusable.length - 1]!;
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  function handleInputKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (displayed.length > 0) setActiveIndex((safeActiveIndex + 1) % displayed.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (displayed.length > 0) {
        setActiveIndex((safeActiveIndex - 1 + displayed.length) % displayed.length);
      }
    } else if (event.key === 'Enter' && activeResult) {
      event.preventDefault();
      window.location.assign(activeResult.path);
    }
  }

  return (
    <div
      className="search-overlay"
      role="presentation"
      onKeyDown={handleOverlayKeyDown}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        className="search-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <div className="search-dialog-top">
          <span id={titleId} className="search-dialog-title">
            {t('search.dialogLabel')}
          </span>
          <button
            type="button"
            className="search-close"
            aria-label={t('search.close')}
            title={t('search.close')}
            onClick={onClose}
          >
            <X size={18} strokeWidth={1.9} aria-hidden="true" />
          </button>
        </div>

        <div className="search-dialog-field">
          <Search size={19} strokeWidth={1.9} aria-hidden="true" />
          <input
            ref={inputRef}
            type="search"
            className="search-dialog-input"
            role="combobox"
            aria-expanded={hasResultList}
            aria-controls={hasResultList ? listId : undefined}
            aria-autocomplete="list"
            aria-activedescendant={activeResult ? `${baseId}-option-${safeActiveIndex}` : undefined}
            aria-label={t('search.placeholder')}
            placeholder={t('search.placeholder')}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setActiveIndex(0);
            }}
            onKeyDown={handleInputKeyDown}
            autoComplete="off"
            spellCheck={false}
          />
          {hasQuery && (
            <button
              type="button"
              className="search-dialog-clear"
              aria-label={t('search.clear')}
              title={t('search.clear')}
              onClick={() => {
                setQuery('');
                setActiveIndex(0);
                inputRef.current?.focus();
              }}
            >
              <X size={15} strokeWidth={2} aria-hidden="true" />
            </button>
          )}
        </div>

        <div className="search-dialog-body">
          {loading && (
            <p className="search-dialog-status" role="status">
              <LoaderCircle className="search-spinner" size={18} strokeWidth={1.9} aria-hidden="true" />
              {t('search.loading')}
            </p>
          )}

          {!loading && loadError && (
            <div className="search-dialog-error" role="alert">
              <p>{t('search.error')}</p>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  setLoadState({ status: 'loading', entries: null });
                  setReloadKey((value) => value + 1);
                }}
              >
                {t('search.retry')}
              </button>
            </div>
          )}

          {!loading && !loadError && entries && (
            <>
              <div className="search-dialog-meta">
                <span>{hasQuery ? t('search.resultsLabel') : t('search.suggested')}</span>
                <span className="search-dialog-count" role="status" aria-live="polite">
                  {t('search.resultsCount', { count: results.length })}
                </span>
              </div>

              {displayed.length > 0 ? (
                <div id={listId} className="search-results" role="listbox" aria-label={t('search.resultsLabel')}>
                  {displayed.map((entry, index) => {
                    const Icon = TOOL_ICONS[entry.icon];
                    const active = entry.id === activeResult?.id;
                    return (
                      <a
                        key={entry.id}
                        id={`${baseId}-option-${index}`}
                        role="option"
                        aria-selected={active}
                        className="search-result"
                        data-active={active ? 'true' : 'false'}
                        href={entry.path}
                        onMouseEnter={() => setActiveIndex(index)}
                      >
                        <span className="search-result-icon" aria-hidden="true">
                          <Icon size={19} strokeWidth={1.8} />
                        </span>
                        <span className="search-result-copy">
                          <span className="search-result-heading">
                            <span className="search-result-title">{entry.title}</span>
                            <span className="search-result-category">{entry.categoryLabel}</span>
                          </span>
                          <span className="search-result-desc">{entry.description}</span>
                        </span>
                        <ArrowRight className="search-result-arrow flip-rtl" size={17} strokeWidth={1.9} aria-hidden="true" />
                      </a>
                    );
                  })}
                </div>
              ) : (
                <div className="search-empty" role="status">
                  <span className="search-empty-icon" aria-hidden="true">
                    <Search size={22} strokeWidth={1.8} />
                  </span>
                  <p className="search-empty-title">{t('search.noResultsTitle', { query: query.trim() })}</p>
                  <p className="search-empty-body">{t('search.noResultsBody')}</p>
                </div>
              )}
            </>
          )}
        </div>

        <div className="search-dialog-foot">
          <span className="search-dialog-hint">{t('search.hint')}</span>
          <a className="search-see-all" href={seeAllHref} onClick={onClose}>
            {t('search.seeAll')}
            <ArrowRight className="flip-rtl" size={15} strokeWidth={1.9} aria-hidden="true" />
          </a>
        </div>
      </div>
    </div>
  );
}

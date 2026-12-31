import { Check, ChevronDown, Globe2, Search } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { LOCALES, getLocale } from '@/i18n/config';
import type { LocaleCode } from '@/i18n/config';
import type { ShellMessages } from '@/i18n/subset';
import { createTranslator } from '@/i18n/translate';
import { localizePath } from '@/lib/routes';
import type { RouteKey } from '@/lib/routes';

interface LanguageMenuProps {
  locale: LocaleCode;
  route: RouteKey;
  messages: ShellMessages;
}

export default function LanguageMenu({ locale, route, messages }: LanguageMenuProps) {
  const t = createTranslator(messages);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const panelId = useId();
  const current = getLocale(locale);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return LOCALES;
    return LOCALES.filter(
      (item) =>
        item.nativeName.toLowerCase().includes(needle) ||
        item.englishName.toLowerCase().includes(needle) ||
        item.code.toLowerCase().includes(needle),
    );
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    const list = listRef.current;
    const active = list?.querySelector<HTMLElement>('.lang-option[aria-current="true"]');
    if (list && active) {
      const listRect = list.getBoundingClientRect();
      const activeRect = active.getBoundingClientRect();
      const centered =
        list.scrollTop +
        (activeRect.top - listRect.top) -
        (list.clientHeight - activeRect.height) / 2;
      list.scrollTop = Math.max(0, Math.min(centered, list.scrollHeight - list.clientHeight));
    }
    const frame = requestAnimationFrame(() => searchRef.current?.focus());
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  useEffect(() => {
    if (listRef.current) listRef.current.scrollTop = 0;
  }, [query]);

  const toggle = () => {
    setQuery('');
    setOpen((value) => !value);
  };

  return (
    <div className="lang-root" ref={rootRef}>
      <button
        ref={triggerRef}
        type="button"
        className="lang-button"
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={t('nav.chooseLanguage')}
        title={t('nav.chooseLanguage')}
        onClick={toggle}
      >
        <Globe2 size={17} strokeWidth={1.8} aria-hidden="true" />
        <span className="lang-native">{current.nativeName}</span>
        <ChevronDown className="lang-chevron" size={14} strokeWidth={1.9} aria-hidden="true" />
      </button>

      {open && (
        <div
          id={panelId}
          className="lang-panel"
          role="dialog"
          aria-label={t('nav.chooseLanguage')}
        >
          <div className="lang-panel-label">
            <Globe2 size={14} strokeWidth={1.8} aria-hidden="true" />
            <span>{t('nav.chooseLanguage')}</span>
          </div>
          <div className="lang-search-wrap">
            <Search size={16} strokeWidth={1.8} aria-hidden="true" />
            <input
              ref={searchRef}
              type="search"
              className="lang-search"
              placeholder={t('nav.languageSearch')}
              aria-label={t('nav.languageSearch')}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              autoComplete="off"
              spellCheck={false}
            />
          </div>
          {filtered.length === 0 ? (
            <p className="lang-empty" role="status">
              {t('nav.languageEmpty')}
            </p>
          ) : (
            <ul className="lang-list" ref={listRef}>
              {filtered.map((item) => {
                const active = item.code === locale;
                return (
                  <li key={item.code}>
                    <a
                      className="lang-option"
                      href={localizePath(item.code, route)}
                      hrefLang={item.code}
                      lang={item.code}
                      aria-current={active ? 'true' : undefined}
                      onClick={() => setOpen(false)}
                    >
                      <span>
                        <span className="lang-option-native" dir={item.dir}>
                          {item.nativeName}
                        </span>
                        <span className="lang-option-en" lang="en" dir="ltr">
                          {item.englishName}
                        </span>
                      </span>
                      {active && (
                        <>
                          <Check
                            className="lang-option-check"
                            size={16}
                            strokeWidth={2.1}
                            aria-hidden="true"
                          />
                          <span className="sr-only">{t('nav.currentLanguage')}</span>
                        </>
                      )}
                    </a>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

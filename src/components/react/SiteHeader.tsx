import {
  ExternalLink,
  FileText,
  Heart,
  House,
  Info,
  LayoutGrid,
  Mail,
  Menu,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { DONATE_URL } from '@/config/site';
import type { LocaleCode } from '@/i18n/config';
import { getLocale } from '@/i18n/config';
import type { ShellMessages } from '@/i18n/subset';
import { createTranslator } from '@/i18n/translate';
import { localizePath } from '@/lib/routes';
import type { RouteKey } from '@/lib/routes';
import { isToolId } from '@/lib/tools/registry';
import Brand from '@/components/ui/Brand';
import LanguageMenu from './LanguageMenu';
import ThemeControls from './ThemeControls';

const SearchDialog = lazy(() => import('./SearchDialog'));

interface SiteHeaderProps {
  locale: LocaleCode;
  messages: ShellMessages;
  route: RouteKey;
}

const PRIMARY_ITEMS: Array<{
  route: 'home' | 'tools' | 'about';
  labelKey: 'nav.home' | 'nav.tools' | 'nav.about';
  icon: typeof House;
}> = [
  { route: 'home', labelKey: 'nav.home', icon: House },
  { route: 'tools', labelKey: 'nav.tools', icon: LayoutGrid },
  { route: 'about', labelKey: 'nav.about', icon: Info },
];

const SECONDARY_ITEMS: Array<{
  route: 'contact' | 'privacy' | 'terms';
  labelKey: 'nav.contact' | 'nav.privacy' | 'nav.terms';
  icon: typeof House;
}> = [
  { route: 'contact', labelKey: 'nav.contact', icon: Mail },
  { route: 'privacy', labelKey: 'nav.privacy', icon: ShieldCheck },
  { route: 'terms', labelKey: 'nav.terms', icon: FileText },
];

export default function SiteHeader({ locale, messages, route }: SiteHeaderProps) {
  const t = createTranslator(messages);
  const dir = getLocale(locale).dir;
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const shellRef = useRef<HTMLDivElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const searchTriggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const handleShortcut = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && searchOpen) {
        event.preventDefault();
        setSearchOpen(false);
        requestAnimationFrame(() => searchTriggerRef.current?.focus());
        return;
      }
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        if (searchOpen) {
          setSearchOpen(false);
          requestAnimationFrame(() => searchTriggerRef.current?.focus());
        } else {
          setMobileOpen(false);
          setSearchOpen(true);
        }
      }
    };
    window.addEventListener('keydown', handleShortcut);
    return () => window.removeEventListener('keydown', handleShortcut);
  }, [searchOpen]);

  useEffect(() => {
    if (!mobileOpen) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (!shellRef.current?.contains(event.target as Node)) setMobileOpen(false);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMobileOpen(false);
        toggleRef.current?.focus();
      }
    };
    const handleResize = () => {
      if (window.innerWidth >= 1120) setMobileOpen(false);
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', handleResize);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', handleResize);
    };
  }, [mobileOpen]);

  const isActive = (itemRoute: RouteKey) =>
    route === itemRoute || (itemRoute === 'tools' && isToolId(route));

  function closeSearch() {
    setSearchOpen(false);
    requestAnimationFrame(() => searchTriggerRef.current?.focus());
  }

  return (
    <header className="site-header" dir={dir}>
      <div className="wrap">
        <div className="header-shell" ref={shellRef}>
          <div className="header-inner glass-strong">
            <Brand href={localizePath(locale, 'home')} ariaLabel={t('nav.brandAria')} />

            <nav className="desktop-nav" aria-label={t('nav.mainLabel')}>
              {PRIMARY_ITEMS.map((item) => (
                <a
                  key={item.route}
                  className="nav-link"
                  href={localizePath(locale, item.route)}
                  aria-current={isActive(item.route) ? 'page' : undefined}
                >
                  {t(item.labelKey)}
                </a>
              ))}
            </nav>

            <div className="header-actions">
              <button
                ref={searchTriggerRef}
                type="button"
                className="header-search-button"
                aria-label={t('search.open')}
                title={t('search.open')}
                aria-haspopup="dialog"
                aria-expanded={searchOpen}
                onClick={() => {
                  setMobileOpen(false);
                  setSearchOpen(true);
                }}
              >
                <Search size={16} strokeWidth={1.9} aria-hidden="true" />
                <span className="header-search-label">{t('search.open')}</span>
                <kbd className="header-search-kbd">Ctrl K</kbd>
              </button>

              {DONATE_URL && (
                <a
                  className="header-donate"
                  href={DONATE_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <Heart size={15} strokeWidth={2} aria-hidden="true" />
                  <span>{t('nav.donate')}</span>
                  <span className="sr-only"> ({t('common.external')})</span>
                </a>
              )}

              <ThemeControls messages={messages} />
              <LanguageMenu locale={locale} route={route} messages={messages} />

              <button
                ref={toggleRef}
                type="button"
                className="menu-toggle"
                aria-expanded={mobileOpen}
                aria-controls="mobile-navigation"
                aria-label={mobileOpen ? t('nav.closeMenu') : t('nav.openMenu')}
                onClick={() => setMobileOpen((value) => !value)}
              >
                {mobileOpen ? (
                  <X size={19} strokeWidth={1.9} aria-hidden="true" />
                ) : (
                  <Menu size={19} strokeWidth={1.9} aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          {mobileOpen && (
            <div id="mobile-navigation" className="mobile-panel glass-strong">
              <nav className="mobile-nav" aria-label={t('nav.mainLabel')}>
                {PRIMARY_ITEMS.map((item) => {
                  const Icon = item.icon;
                  return (
                    <a
                      key={item.route}
                      className="mobile-link"
                      href={localizePath(locale, item.route)}
                      aria-current={isActive(item.route) ? 'page' : undefined}
                      onClick={() => setMobileOpen(false)}
                    >
                      <Icon size={18} strokeWidth={1.8} aria-hidden="true" />
                      <span>{t(item.labelKey)}</span>
                    </a>
                  );
                })}
                <span className="mobile-nav-divider" aria-hidden="true" />
                {SECONDARY_ITEMS.map((item) => {
                  const Icon = item.icon;
                  return (
                    <a
                      key={item.route}
                      className="mobile-link mobile-link-secondary"
                      href={localizePath(locale, item.route)}
                      aria-current={route === item.route ? 'page' : undefined}
                      onClick={() => setMobileOpen(false)}
                    >
                      <Icon size={17} strokeWidth={1.8} aria-hidden="true" />
                      <span>{t(item.labelKey)}</span>
                    </a>
                  );
                })}
                {DONATE_URL && (
                  <a
                    className="mobile-link mobile-donate-link"
                    href={DONATE_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => setMobileOpen(false)}
                  >
                    <Heart size={17} strokeWidth={1.9} aria-hidden="true" />
                    <span>{t('nav.donate')}</span>
                    <ExternalLink className="mobile-donate-external" size={14} strokeWidth={1.8} aria-hidden="true" />
                    <span className="sr-only"> ({t('common.external')})</span>
                  </a>
                )}
              </nav>
            </div>
          )}

          {searchOpen && (
            <Suspense
              fallback={
                <div
                  className="search-overlay"
                  role="presentation"
                  onClick={(event) => {
                    if (event.target === event.currentTarget) closeSearch();
                  }}
                >
                  <div
                    className="search-dialog"
                    role="dialog"
                    aria-modal="true"
                    aria-label={t('search.dialogLabel')}
                    aria-busy="true"
                  >
                    <p className="search-dialog-status" role="status">
                      {t('search.loading')}
                    </p>
                  </div>
                </div>
              }
            >
              <SearchDialog locale={locale} messages={messages} onClose={closeSearch} />
            </Suspense>
          )}
        </div>
      </div>
    </header>
  );
}

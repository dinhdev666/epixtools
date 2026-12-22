import { House, ImageDown, Menu, MonitorPlay, QrCode, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { LocaleCode } from '@/i18n/config';
import { getLocale } from '@/i18n/config';
import type { Messages } from '@/i18n/en';
import { createTranslator } from '@/i18n/translate';
import { localizePath } from '@/lib/routes';
import type { RouteKey } from '@/lib/routes';
import Brand from '@/components/ui/Brand';
import LanguageMenu from './LanguageMenu';
import ThemeControls from './ThemeControls';

interface SiteHeaderProps {
  locale: LocaleCode;
  messages: Messages;
  route: RouteKey;
}

const NAV_ITEMS: Array<{
  route: RouteKey;
  labelKey: 'nav.home' | 'nav.qr' | 'nav.compress' | 'nav.youtube';
  icon: typeof House;
}> = [
  { route: 'home', labelKey: 'nav.home', icon: House },
  { route: 'qr', labelKey: 'nav.qr', icon: QrCode },
  { route: 'compress', labelKey: 'nav.compress', icon: ImageDown },
  { route: 'youtube', labelKey: 'nav.youtube', icon: MonitorPlay },
];

export default function SiteHeader({ locale, messages, route }: SiteHeaderProps) {
  const t = createTranslator(messages);
  const dir = getLocale(locale).dir;
  const [mobileOpen, setMobileOpen] = useState(false);
  const shellRef = useRef<HTMLDivElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);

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

  return (
    <header className="site-header" dir={dir}>
      <div className="wrap">
        <div className="header-shell" ref={shellRef}>
          <div className="header-inner glass-strong">
            <Brand href={localizePath(locale, 'home')} ariaLabel={t('nav.brandAria')} />

            <nav className="desktop-nav" aria-label={t('nav.mainLabel')}>
              {NAV_ITEMS.map((item) => (
                <a
                  key={item.route}
                  className="nav-link"
                  href={localizePath(locale, item.route)}
                  aria-current={route === item.route ? 'page' : undefined}
                >
                  {t(item.labelKey)}
                </a>
              ))}
            </nav>

            <div className="header-actions">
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
                {NAV_ITEMS.map((item) => {
                  const Icon = item.icon;
                  return (
                    <a
                      key={item.route}
                      className="mobile-link"
                      href={localizePath(locale, item.route)}
                      aria-current={route === item.route ? 'page' : undefined}
                      onClick={() => setMobileOpen(false)}
                    >
                      <Icon size={18} strokeWidth={1.8} aria-hidden="true" />
                      <span>{t(item.labelKey)}</span>
                    </a>
                  );
                })}
              </nav>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}

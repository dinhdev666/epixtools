import { Check, Monitor, Moon, Sun } from 'lucide-react';
import { useEffect, useId, useRef, useState, useSyncExternalStore } from 'react';
import type { ShellMessages } from '@/i18n/subset';
import { createTranslator } from '@/i18n/translate';
import { persistTheme, readStoredTheme, subscribeTheme } from '@/lib/theme';
import type { ThemeMode } from '@/lib/theme';

interface ThemeControlsProps {
  messages: ShellMessages;
}

const OPTIONS: Array<{
  mode: ThemeMode;
  labelKey: 'theme.light' | 'theme.system' | 'theme.dark';
  icon: typeof Sun;
}> = [
  { mode: 'light', labelKey: 'theme.light', icon: Sun },
  { mode: 'system', labelKey: 'theme.system', icon: Monitor },
  { mode: 'dark', labelKey: 'theme.dark', icon: Moon },
];

export default function ThemeControls({ messages }: ThemeControlsProps) {
  const t = createTranslator(messages);
  const mode = useSyncExternalStore<ThemeMode>(subscribeTheme, readStoredTheme, () => 'system');
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const optionRefs = useRef<Record<ThemeMode, HTMLButtonElement | null>>({
    light: null,
    system: null,
    dark: null,
  });
  const panelId = useId();
  const current = OPTIONS.find((option) => option.mode === mode) ?? OPTIONS[1]!;
  const CurrentIcon = current.icon;
  const currentLabel = t(current.labelKey);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
        return;
      }
      if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
      const options = OPTIONS.map((option) => optionRefs.current[option.mode]).filter(
        (element): element is HTMLButtonElement => element !== null,
      );
      const currentIndex = options.indexOf(document.activeElement as HTMLButtonElement);
      if (currentIndex === -1) return;
      event.preventDefault();
      const nextIndex =
        event.key === 'Home'
          ? 0
          : event.key === 'End'
            ? options.length - 1
            : (currentIndex + (event.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length;
      options[nextIndex]?.focus();
    };
    const frame = requestAnimationFrame(() => optionRefs.current[mode]?.focus());
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, mode]);

  return (
    <div className="theme-root" ref={rootRef}>
      <button
        ref={triggerRef}
        type="button"
        className="theme-button"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        aria-label={t('theme.triggerAria', { mode: currentLabel })}
        title={t('theme.triggerAria', { mode: currentLabel })}
        onClick={() => setOpen((value) => !value)}
      >
        <CurrentIcon size={17} strokeWidth={1.9} aria-hidden="true" />
      </button>

      {open && (
        <div id={panelId} className="theme-menu" role="group" aria-label={t('theme.label')}>
          <span className="theme-menu-label">{t('theme.label')}</span>
          {OPTIONS.map((option) => {
            const Icon = option.icon;
            const label = t(option.labelKey);
            const active = mode === option.mode;
            return (
              <button
                key={option.mode}
                ref={(element) => {
                  optionRefs.current[option.mode] = element;
                }}
                type="button"
                className="theme-option"
                data-active={active ? 'true' : 'false'}
                aria-pressed={active}
                onClick={() => {
                  persistTheme(option.mode);
                  setOpen(false);
                  triggerRef.current?.focus();
                }}
              >
                <Icon size={16} strokeWidth={1.9} aria-hidden="true" />
                <span>{label}</span>
                {active && <Check className="theme-option-check" size={15} strokeWidth={2.2} aria-hidden="true" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

import { Monitor, Moon, Sun } from 'lucide-react';
import { useSyncExternalStore } from 'react';
import type { Messages } from '@/i18n/en';
import { createTranslator } from '@/i18n/translate';
import {
  persistTheme,
  readStoredTheme,
  subscribeTheme,
} from '@/lib/theme';
import type { ThemeMode } from '@/lib/theme';

interface ThemeControlsProps {
  messages: Messages;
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
  const mode = useSyncExternalStore<ThemeMode>(
    subscribeTheme,
    readStoredTheme,
    () => 'system',
  );

  return (
    <div className="theme-switch" role="group" aria-label={t('theme.label')}>
      {OPTIONS.map((option) => {
        const Icon = option.icon;
        const label = t(option.labelKey);
        return (
          <button
            key={option.mode}
            type="button"
            className="theme-option"
            data-active={mode === option.mode ? 'true' : 'false'}
            aria-pressed={mode === option.mode}
            aria-label={label}
            title={label}
            onClick={() => persistTheme(option.mode)}
          >
            <Icon size={15} strokeWidth={1.9} aria-hidden="true" />
          </button>
        );
      })}
    </div>
  );
}

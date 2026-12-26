import {
  Check,
  CircleAlert,
  Copy,
  Eye,
  EyeOff,
  Info,
  KeyRound,
  RefreshCw,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, FormEvent } from 'react';
import type { Messages, TranslationKey } from '@/i18n/en';
import { createTranslator } from '@/i18n/translate';
import { writeClipboard } from '@/lib/clipboard';
import {
  DEFAULT_PASSWORD_LENGTH,
  DEFAULT_WORD_COUNT,
  MAX_PASSWORD_LENGTH,
  MAX_WORD_COUNT,
  MIN_PASSWORD_LENGTH,
  MIN_WORD_COUNT,
  PasswordError,
  classifyStrength,
  estimatePassphraseEntropy,
  estimatePasswordEntropy,
  generatePassphrase,
  generatePassword,
} from '@/lib/password/password';
import type { StrengthLevel } from '@/lib/password/password';
import '@/styles/tool-kit.css';

interface PasswordStudioProps {
  locale: string;
  messages: Messages;
}

type Mode = 'password' | 'passphrase';
type ClassKey = 'lowercase' | 'uppercase' | 'numbers' | 'symbols';
type Separator = '-' | '.' | '_' | ' ';

const SEPARATORS: ReadonlyArray<{ value: Separator; key: TranslationKey }> = [
  { value: '-', key: 'password.separatorHyphen' },
  { value: '.', key: 'password.separatorDot' },
  { value: '_', key: 'password.separatorUnderscore' },
  { value: ' ', key: 'password.separatorSpace' },
];

const STRENGTH_KEYS: Record<StrengthLevel, TranslationKey> = {
  weak: 'password.strengthWeak',
  fair: 'password.strengthFair',
  good: 'password.strengthGood',
  strong: 'password.strengthStrong',
};

const COPY_RESET_MS = 2000;

function generationErrorKey(error: unknown): TranslationKey {
  if (error instanceof PasswordError) {
    if (error.code === 'no-class') return 'password.errorNoClass';
    if (error.code === 'length') return 'password.errorLength';
    if (error.code === 'too-short') return 'password.errorTooShort';
    if (error.code === 'word-count') return 'password.errorWordCount';
  }
  return 'password.errorSecure';
}

export default function PasswordStudio({ locale, messages }: PasswordStudioProps) {
  const t = useMemo(() => createTranslator(messages), [messages]);
  const numbers = useMemo(
    () => new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }),
    [locale],
  );
  const copyTimerRef = useRef<number | null>(null);
  const copySeqRef = useRef(0);

  const [mode, setMode] = useState<Mode>('password');
  const [length, setLength] = useState(DEFAULT_PASSWORD_LENGTH);
  const [classes, setClasses] = useState<Record<ClassKey, boolean>>({
    lowercase: true,
    uppercase: true,
    numbers: true,
    symbols: true,
  });
  const [excludeAmbiguous, setExcludeAmbiguous] = useState(false);
  const [wordCount, setWordCount] = useState(DEFAULT_WORD_COUNT);
  const [separator, setSeparator] = useState<Separator>('-');
  const [capitalize, setCapitalize] = useState(false);
  const [includeNumber, setIncludeNumber] = useState(false);
  const [secret, setSecret] = useState<string | null>(null);
  const [bits, setBits] = useState<number | null>(null);
  const [visible, setVisible] = useState(true);
  const [error, setError] = useState<TranslationKey | null>(null);
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);

  useEffect(() => {
    return () => {
      copySeqRef.current += 1;
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    };
  }, []);

  function resetCopyFeedback() {
    copySeqRef.current += 1;
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }
    setCopied(false);
    setCopyFailed(false);
  }

  function clearOutcome() {
    resetCopyFeedback();
    setSecret(null);
    setBits(null);
    setError(null);
    setVisible(true);
  }

  function handleMode(next: Mode) {
    if (next === mode) return;
    clearOutcome();
    setMode(next);
  }

  function handleLength(next: number) {
    if (!Number.isFinite(next)) return;
    clearOutcome();
    setLength(next);
  }

  function toggleClass(key: ClassKey) {
    clearOutcome();
    setClasses((previous) => ({ ...previous, [key]: !previous[key] }));
  }

  function handleExcludeAmbiguous() {
    clearOutcome();
    setExcludeAmbiguous((previous) => !previous);
  }

  function handleWordCount(next: number) {
    if (!Number.isFinite(next)) return;
    clearOutcome();
    setWordCount(next);
  }

  function handleSeparator(next: Separator) {
    clearOutcome();
    setSeparator(next);
  }

  function handleGenerate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    resetCopyFeedback();
    try {
      if (mode === 'password') {
        const options = {
          length,
          lowercase: classes.lowercase,
          uppercase: classes.uppercase,
          numbers: classes.numbers,
          symbols: classes.symbols,
          excludeAmbiguous,
        };
        const value = generatePassword(options);
        setSecret(value);
        setBits(estimatePasswordEntropy(options));
      } else {
        const options = { wordCount, separator, capitalize, includeNumber };
        const value = generatePassphrase(options);
        setSecret(value);
        setBits(estimatePassphraseEntropy(options));
      }
      setError(null);
      setVisible(true);
    } catch (caught) {
      setSecret(null);
      setBits(null);
      setError(generationErrorKey(caught));
      setVisible(true);
    }
  }

  async function handleCopy() {
    if (!secret) return;
    const seq = copySeqRef.current + 1;
    copySeqRef.current = seq;
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }
    const ok = await writeClipboard(secret);
    if (seq !== copySeqRef.current) return;
    setCopied(ok);
    setCopyFailed(!ok);
    copyTimerRef.current = window.setTimeout(() => {
      if (copySeqRef.current !== seq) return;
      setCopied(false);
      setCopyFailed(false);
      copyTimerRef.current = null;
    }, COPY_RESET_MS);
  }

  const strength = bits === null ? null : classifyStrength(bits);
  const strengthKey = strength ? STRENGTH_KEYS[strength] : null;
  const roundedBits = bits === null ? null : Math.round(bits);
  const meterStyle: CSSProperties | undefined =
    bits === null ? undefined : { width: `${Math.max(4, Math.min(100, bits))}%` };
  const hiddenSecret = secret ? '•'.repeat(Math.min(secret.length, 48)) : '';
  const statusText = copied
    ? t('password.copied')
    : strengthKey && roundedBits !== null
      ? `${t(strengthKey)} · ${t('password.entropyValue', { bits: numbers.format(roundedBits) })}`
      : '';

  return (
    <section className="studio glass-strong kit-studio password-studio" aria-label={t('tool.password.name')}>
      <div className="kit-layout">
        <form className="kit-controls glass-inset" onSubmit={handleGenerate} noValidate>
          <div className="kit-switch">
            <span id="password-mode-label" className="field-label kit-switch-label">
              {t('password.modeLabel')}
            </span>
            <div
              className="segmented segmented-fill kit-mode-switch"
              role="group"
              aria-labelledby="password-mode-label"
            >
              <button
                type="button"
                className="segmented-option kit-mode-option"
                aria-pressed={mode === 'password'}
                onClick={() => handleMode('password')}
              >
                {t('password.modePassword')}
              </button>
              <button
                type="button"
                className="segmented-option kit-mode-option"
                aria-pressed={mode === 'passphrase'}
                onClick={() => handleMode('passphrase')}
              >
                {t('password.modePassphrase')}
              </button>
            </div>
          </div>

          {mode === 'password' ? (
            <>
              <div className="kit-field">
                <label className="field-label" htmlFor="password-length">
                  {t('password.lengthLabel')}
                </label>
                <div className="kit-range-row">
                  <input
                    id="password-length"
                    className="kit-range"
                    type="range"
                    min={MIN_PASSWORD_LENGTH}
                    max={MAX_PASSWORD_LENGTH}
                    step={1}
                    value={length}
                    aria-valuetext={t('password.lengthValue', { count: numbers.format(length) })}
                    onChange={(event) => handleLength(Number(event.currentTarget.value))}
                  />
                  <span className="kit-range-value">
                    {t('password.lengthValue', { count: numbers.format(length) })}
                  </span>
                </div>
              </div>
              <fieldset className="kit-fieldset">
                <legend className="field-label kit-legend">{t('password.settingsTitle')}</legend>
                <div className="kit-check-grid">
                  <label className="kit-check">
                    <input
                      type="checkbox"
                      checked={classes.lowercase}
                      onChange={() => toggleClass('lowercase')}
                    />
                    <span>{t('password.lowercase')}</span>
                  </label>
                  <label className="kit-check">
                    <input
                      type="checkbox"
                      checked={classes.uppercase}
                      onChange={() => toggleClass('uppercase')}
                    />
                    <span>{t('password.uppercase')}</span>
                  </label>
                  <label className="kit-check">
                    <input
                      type="checkbox"
                      checked={classes.numbers}
                      onChange={() => toggleClass('numbers')}
                    />
                    <span>{t('password.numbers')}</span>
                  </label>
                  <label className="kit-check">
                    <input
                      type="checkbox"
                      checked={classes.symbols}
                      onChange={() => toggleClass('symbols')}
                    />
                    <span>{t('password.symbols')}</span>
                  </label>
                  <label className="kit-check">
                    <input
                      type="checkbox"
                      checked={excludeAmbiguous}
                      onChange={handleExcludeAmbiguous}
                    />
                    <span>{t('password.excludeAmbiguous')}</span>
                  </label>
                </div>
              </fieldset>
            </>
          ) : (
            <>
              <div className="kit-field">
                <label className="field-label" htmlFor="password-word-count">
                  {t('password.wordCountLabel')}
                </label>
                <div className="kit-range-row">
                  <input
                    id="password-word-count"
                    className="kit-range"
                    type="range"
                    min={MIN_WORD_COUNT}
                    max={MAX_WORD_COUNT}
                    step={1}
                    value={wordCount}
                    aria-valuetext={t('password.wordCountValue', {
                      count: numbers.format(wordCount),
                    })}
                    onChange={(event) => handleWordCount(Number(event.currentTarget.value))}
                  />
                  <span className="kit-range-value">
                    {t('password.wordCountValue', { count: numbers.format(wordCount) })}
                  </span>
                </div>
              </div>
              <div className="kit-field">
                <label className="field-label" htmlFor="password-separator">
                  {t('password.separatorLabel')}
                </label>
                <select
                  id="password-separator"
                  className="field-select kit-select"
                  value={separator}
                  onChange={(event) => handleSeparator(event.currentTarget.value as Separator)}
                >
                  {SEPARATORS.map((option) => (
                    <option key={option.key} value={option.value}>
                      {t(option.key)}
                    </option>
                  ))}
                </select>
              </div>
              <fieldset className="kit-fieldset">
                <legend className="field-label kit-legend">{t('password.settingsTitle')}</legend>
                <div className="kit-check-grid">
                  <label className="kit-check">
                    <input
                      type="checkbox"
                      checked={capitalize}
                      onChange={() => {
                        clearOutcome();
                        setCapitalize((previous) => !previous);
                      }}
                    />
                    <span>{t('password.capitalize')}</span>
                  </label>
                  <label className="kit-check">
                    <input
                      type="checkbox"
                      checked={includeNumber}
                      onChange={() => {
                        clearOutcome();
                        setIncludeNumber((previous) => !previous);
                      }}
                    />
                    <span>{t('password.includeNumber')}</span>
                  </label>
                </div>
              </fieldset>
            </>
          )}

          {error && (
            <div className="notice notice-danger kit-error-box" role="alert">
              <CircleAlert size={17} strokeWidth={2} aria-hidden="true" />
              <p>{t(error)}</p>
            </div>
          )}

          <button type="submit" className="btn btn-primary kit-action">
            {secret ? (
              <RefreshCw size={17} strokeWidth={2} aria-hidden="true" />
            ) : (
              <KeyRound size={17} strokeWidth={2} aria-hidden="true" />
            )}
            {secret ? t('password.regenerate') : t('password.generate')}
          </button>
        </form>

        <div className="kit-result glass-inset">
          <h2 className="kit-result-title">
            <KeyRound size={18} strokeWidth={1.9} aria-hidden="true" />
            {t(mode === 'password' ? 'password.passwordLabel' : 'password.passphraseLabel')}
          </h2>
          {secret ? (
            <>
              <div className="kit-secret">
                <code className="kit-secret-value" dir="ltr" aria-label={t(mode === 'password' ? 'password.passwordLabel' : 'password.passphraseLabel')}>
                  {visible ? secret : hiddenSecret}
                </code>
                <div className="kit-secret-actions">
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    aria-pressed={!visible}
                    onClick={() => setVisible((previous) => !previous)}
                  >
                    {visible ? (
                      <EyeOff size={16} strokeWidth={1.9} aria-hidden="true" />
                    ) : (
                      <Eye size={16} strokeWidth={1.9} aria-hidden="true" />
                    )}
                    {visible ? t('password.hide') : t('password.show')}
                  </button>
                  <button
                    type="button"
                    className={`btn btn-primary btn-sm${copied ? ' is-copied' : ''}`}
                    onClick={() => void handleCopy()}
                  >
                    {copied ? (
                      <Check size={16} strokeWidth={2.2} aria-hidden="true" />
                    ) : (
                      <Copy size={16} strokeWidth={1.9} aria-hidden="true" />
                    )}
                    {copied ? t('password.copied') : t('password.copy')}
                  </button>
                </div>
              </div>
              {strength && strengthKey && roundedBits !== null && bits !== null && (
                <div className="kit-strength">
                  <div className="kit-strength-row">
                    <span className="kit-strength-label">{t(strengthKey)}</span>
                    <span className="kit-strength-bits">
                      {t('password.entropyValue', { bits: numbers.format(roundedBits) })}
                    </span>
                  </div>
                  <div
                    className="kit-meter"
                    role="meter"
                    aria-label={t('password.strengthLabel')}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={Math.round(Math.min(100, bits))}
                  >
                    <span className={`kit-meter-fill is-${strength}`} style={meterStyle} />
                  </div>
                </div>
              )}
              {copyFailed && (
                <div className="notice notice-danger kit-error-box" role="alert">
                  <CircleAlert size={17} strokeWidth={2} aria-hidden="true" />
                  <p>{t('password.copyError')}</p>
                </div>
              )}
            </>
          ) : (
            !error && (
              <div className="kit-empty">
                <span className="kit-empty-icon" aria-hidden="true">
                  <KeyRound size={24} strokeWidth={1.8} />
                </span>
                <p className="kit-empty-title">{t('password.emptyTitle')}</p>
                <p className="kit-empty-body">{t('password.emptyBody')}</p>
              </div>
            )
          )}
          <p className="kit-status" role="status" aria-live="polite">
            {statusText}
          </p>
        </div>
      </div>
      <p className="notice notice-warning kit-notice">
        <Info size={17} strokeWidth={2} aria-hidden="true" />
        {t('password.notice')}
      </p>
    </section>
  );
}

import {
  Check,
  CircleAlert,
  Copy,
  FileKey2,
  Info,
  KeyRound,
  LoaderCircle,
  ShieldCheck,
  Type,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent, DragEvent, SubmitEvent } from 'react';
import type { Messages, TranslationKey } from '@/i18n/en';
import { createTranslator, type TranslationVars } from '@/i18n/translate';
import { writeClipboard } from '@/lib/clipboard';
import { formatBytes } from '@/lib/compress/format';
import {
  HMAC_ALGORITHMS,
  HmacError,
  MAX_HMAC_FILE_BYTES,
  hmacFile,
  hmacText,
} from '@/lib/hmac/hmac';
import type { HmacAlgorithm, HmacResult } from '@/lib/hmac/hmac';
import '@/styles/tool-kit.css';
import '@/styles/tool-hmac.css';

interface HmacStudioProps {
  locale: string;
  messages: Messages;
}

type Mode = 'text' | 'file';
type OutputKind = 'hex' | 'base64';
type StudioKey = TranslationKey | `hmac.${string}` | `tool.hmac.${string}`;

const COPY_RESET_MS = 2000;

function hmacErrorKey(caught: unknown): StudioKey {
  if (caught instanceof HmacError) {
    if (caught.code === 'secret') return 'hmac.errorSecret';
    if (caught.code === 'size') return 'hmac.errorSize';
    if (caught.code === 'read') return 'hmac.errorRead';
    if (caught.code === 'crypto') return 'hmac.errorCrypto';
    if (caught.code === 'algorithm') return 'hmac.errorAlgorithm';
  }
  return 'hmac.errorGeneric';
}

export default function HmacStudio({ locale, messages }: HmacStudioProps) {
  const t = useMemo(() => {
    const translate = createTranslator(messages) as (key: string, vars?: TranslationVars) => string;
    return (key: StudioKey, vars?: TranslationVars) => translate(key, vars);
  }, [messages]);
  const inputRef = useRef<HTMLInputElement>(null);
  const mountedRef = useRef(true);
  const requestRef = useRef(0);
  const copyTimerRef = useRef<number | null>(null);
  const copySeqRef = useRef(0);

  const [mode, setMode] = useState<Mode>('text');
  const [algorithm, setAlgorithm] = useState<HmacAlgorithm>('SHA-256');
  const [secret, setSecret] = useState('');
  const [message, setMessage] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [isWorking, setIsWorking] = useState(false);
  const [result, setResult] = useState<HmacResult | null>(null);
  const [error, setError] = useState<StudioKey | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [copiedKey, setCopiedKey] = useState<OutputKind | null>(null);
  const [copyFailed, setCopyFailed] = useState(false);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      requestRef.current += 1;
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
    setCopiedKey(null);
    setCopyFailed(false);
  }

  function clearOutcome() {
    requestRef.current += 1;
    resetCopyFeedback();
    setResult(null);
    setError(null);
  }

  function handleMode(next: Mode) {
    if (next === mode) return;
    clearOutcome();
    setMode(next);
    setIsDragging(false);
    setFile(null);
    if (inputRef.current) inputRef.current.value = '';
  }

  function handleAlgorithm(next: HmacAlgorithm) {
    if (next === algorithm) return;
    clearOutcome();
    setAlgorithm(next);
  }

  function handleSecret(next: string) {
    if (isWorking) return;
    clearOutcome();
    setSecret(next);
  }

  function handleMessage(next: string) {
    if (isWorking) return;
    clearOutcome();
    setMessage(next);
  }

  function selectFile(next: File) {
    if (isWorking) return;
    clearOutcome();
    if (next.size > MAX_HMAC_FILE_BYTES) {
      setFile(null);
      setError('hmac.errorSize');
      return;
    }
    setFile(next);
  }

  function handleFileInput(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const next = input.files?.[0] ?? null;
    input.value = '';
    if (next) selectFile(next);
  }

  function handleDragOver(event: DragEvent<HTMLButtonElement>) {
    event.preventDefault();
    if (isWorking) return;
    event.dataTransfer.dropEffect = 'copy';
    if (!isDragging) setIsDragging(true);
  }

  function handleDragLeave(event: DragEvent<HTMLButtonElement>) {
    const next = event.relatedTarget;
    if (!(next instanceof Node) || !event.currentTarget.contains(next)) setIsDragging(false);
  }

  function handleDrop(event: DragEvent<HTMLButtonElement>) {
    event.preventDefault();
    setIsDragging(false);
    if (isWorking) return;
    const next = event.dataTransfer.files[0] ?? null;
    if (next) selectFile(next);
  }

  async function handleRun(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isWorking) return;
    if (mode === 'file' && !file) return;
    if (secret.length === 0) {
      setError('hmac.errorSecret');
      return;
    }
    const runId = requestRef.current + 1;
    requestRef.current = runId;
    resetCopyFeedback();
    setResult(null);
    setError(null);
    setIsWorking(true);
    try {
      const output =
        mode === 'text'
          ? await hmacText(secret, message, algorithm)
          : await hmacFile(secret, file!, algorithm);
      if (!mountedRef.current || runId !== requestRef.current) return;
      setResult(output);
    } catch (caught) {
      if (!mountedRef.current || runId !== requestRef.current) return;
      setError(hmacErrorKey(caught));
    } finally {
      if (mountedRef.current && runId === requestRef.current) setIsWorking(false);
    }
  }

  async function handleCopy(kind: OutputKind) {
    if (!result) return;
    const value = result[kind];
    if (value.length === 0) return;
    const seq = copySeqRef.current + 1;
    copySeqRef.current = seq;
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }
    const ok = await writeClipboard(value);
    if (seq !== copySeqRef.current) return;
    setCopiedKey(ok ? kind : null);
    setCopyFailed(!ok);
    if (ok) {
      copyTimerRef.current = window.setTimeout(() => {
        if (copySeqRef.current !== seq) return;
        setCopiedKey(null);
        copyTimerRef.current = null;
      }, COPY_RESET_MS);
    }
  }

  const statusText = isWorking
    ? t('hmac.actionBusy')
    : copiedKey
      ? t('hmac.copiedValue', {
          label: t(copiedKey === 'hex' ? 'hmac.hexLabel' : 'hmac.base64Label'),
        })
      : '';
  const canRun = !isWorking && secret.length > 0 && (mode === 'text' || file !== null);

  return (
    <section className="studio glass-strong kit-studio hmac-studio" aria-label={t('tool.hmac.name')}>
      <input
        ref={inputRef}
        className="kit-file-input"
        type="file"
        tabIndex={-1}
        aria-label={t('hmac.chooseFile')}
        onChange={handleFileInput}
      />
      <div className="kit-layout">
        <form className="kit-controls glass-inset" onSubmit={handleRun} noValidate>
          <div className="kit-switch">
            <span id="hmac-algorithm-label" className="field-label kit-switch-label">
              {t('hmac.algorithmLabel')}
            </span>
            <div
              className="segmented segmented-fill kit-mode-switch"
              role="group"
              aria-labelledby="hmac-algorithm-label"
            >
              {HMAC_ALGORITHMS.map((option) => (
                <button
                  key={option}
                  type="button"
                  className="segmented-option kit-mode-option"
                  aria-pressed={algorithm === option}
                  disabled={isWorking}
                  onClick={() => handleAlgorithm(option)}
                >
                  {option}
                </button>
              ))}
            </div>
          </div>

          <div className="kit-switch">
            <span id="hmac-mode-label" className="field-label kit-switch-label">
              {t('hmac.modeLabel')}
            </span>
            <div
              className="segmented segmented-fill kit-mode-switch"
              role="group"
              aria-labelledby="hmac-mode-label"
            >
              {(['text', 'file'] as const).map((option) => (
                <button
                  key={option}
                  type="button"
                  className="segmented-option kit-mode-option"
                  aria-pressed={mode === option}
                  disabled={isWorking}
                  onClick={() => handleMode(option)}
                >
                  {option === 'text' ? (
                    <Type size={15} strokeWidth={1.9} aria-hidden="true" />
                  ) : (
                    <FileKey2 size={15} strokeWidth={1.9} aria-hidden="true" />
                  )}
                  {t(option === 'text' ? 'hmac.modeText' : 'hmac.modeFile')}
                </button>
              ))}
            </div>
          </div>

          <div className="kit-field">
            <label className="field-label" htmlFor="hmac-secret">
              {t('hmac.secretLabel')}
            </label>
            <input
              id="hmac-secret"
              className="field-input hmac-secret-input"
              type="text"
              value={secret}
              placeholder={t('hmac.secretPlaceholder')}
              dir="ltr"
              spellCheck={false}
              autoCapitalize="off"
              autoComplete="off"
              disabled={isWorking}
              aria-describedby="hmac-secret-hint"
              onChange={(event) => handleSecret(event.currentTarget.value)}
            />
            <p id="hmac-secret-hint" className="field-hint kit-hint">
              {t('hmac.secretHint')}
            </p>
          </div>

          {mode === 'text' ? (
            <div className="kit-field">
              <label className="field-label" htmlFor="hmac-message">
                {t('hmac.messageLabel')}
              </label>
              <textarea
                id="hmac-message"
                className="field-textarea kit-textarea hmac-textarea"
                value={message}
                placeholder={t('hmac.messagePlaceholder')}
                disabled={isWorking}
                spellCheck={false}
                aria-describedby="hmac-message-hint"
                onChange={(event) => handleMessage(event.currentTarget.value)}
              />
              <p id="hmac-message-hint" className="field-hint kit-hint">
                {t('hmac.messageHint')}
              </p>
            </div>
          ) : file ? (
            <div className="kit-file-card">
              <div className="kit-file-row">
                <span className="kit-file-badge" aria-hidden="true">
                  <FileKey2 size={22} strokeWidth={1.8} />
                </span>
                <div className="kit-file-meta">
                  <p className="kit-file-name" title={file.name} dir="auto">
                    {file.name}
                  </p>
                  <p className="kit-file-size">{formatBytes(file.size, locale)}</p>
                </div>
              </div>
              <button
                type="button"
                className="btn btn-secondary btn-sm kit-file-change"
                disabled={isWorking}
                onClick={() => inputRef.current?.click()}
              >
                <FileKey2 size={15} strokeWidth={1.9} aria-hidden="true" />
                {t('hmac.changeFile')}
              </button>
            </div>
          ) : (
            <button
              type="button"
              className={`kit-dropzone${isDragging ? ' is-dragging' : ''}`}
              disabled={isWorking}
              onClick={() => inputRef.current?.click()}
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
            >
              <span className="kit-dropzone-icon" aria-hidden="true">
                <FileKey2 size={26} strokeWidth={1.8} />
              </span>
              <span className="kit-dropzone-copy">
                <span className="kit-dropzone-title">{t('hmac.dropTitle')}</span>
                <span className="kit-dropzone-hint">{t('hmac.fileHint')}</span>
              </span>
              <span className="btn btn-primary btn-sm kit-choose" aria-hidden="true">
                {t('hmac.chooseFile')}
              </span>
            </button>
          )}

          {error && (
            <div className="notice notice-danger kit-error-box" role="alert">
              <CircleAlert size={17} strokeWidth={2} aria-hidden="true" />
              <p>{t(error)}</p>
            </div>
          )}

          <button type="submit" className="btn btn-primary kit-action" disabled={!canRun}>
            {isWorking ? (
              <LoaderCircle className="spin" size={17} strokeWidth={2} aria-hidden="true" />
            ) : (
              <ShieldCheck size={17} strokeWidth={2} aria-hidden="true" />
            )}
            {isWorking ? t('hmac.actionBusy') : t('hmac.action')}
          </button>
        </form>

        <div className="kit-result glass-inset" aria-busy={isWorking}>
          <h2 className="kit-result-title">
            <KeyRound size={18} strokeWidth={1.9} aria-hidden="true" />
            {t('hmac.resultTitle')}
          </h2>

          {result ? (
            <>
              <div className="hmac-outputs">
                {(['hex', 'base64'] as const).map((kind) => {
                  const label = t(kind === 'hex' ? 'hmac.hexLabel' : 'hmac.base64Label');
                  const value = result[kind];
                  const copied = copiedKey === kind;
                  return (
                    <div key={kind} className="hmac-output-group">
                      <div className="hmac-output-head">
                        <span className="hmac-output-label">{label}</span>
                        <button
                          type="button"
                          className={`btn btn-secondary btn-sm hmac-copy${copied ? ' is-copied' : ''}`}
                          aria-label={t('hmac.copyValue', { label })}
                          onClick={() => void handleCopy(kind)}
                        >
                          {copied ? (
                            <Check size={15} strokeWidth={2.2} aria-hidden="true" />
                          ) : (
                            <Copy size={15} strokeWidth={1.9} aria-hidden="true" />
                          )}
                          {copied ? t('hmac.copied') : t('hmac.copy')}
                        </button>
                      </div>
                      <textarea
                        className="field-textarea kit-textarea kit-output hmac-output"
                        value={value}
                        readOnly
                        rows={2}
                        dir="ltr"
                        spellCheck={false}
                        aria-label={label}
                      />
                    </div>
                  );
                })}
              </div>
              {copyFailed && (
                <div className="notice notice-danger kit-error-box" role="alert">
                  <CircleAlert size={17} strokeWidth={2} aria-hidden="true" />
                  <p>{t('hmac.copyError')}</p>
                </div>
              )}
            </>
          ) : (
            <div className="kit-empty">
              <span className="kit-empty-icon" aria-hidden="true">
                {isWorking ? (
                  <LoaderCircle className="spin" size={24} strokeWidth={1.8} />
                ) : (
                  <KeyRound size={24} strokeWidth={1.8} />
                )}
              </span>
              <p className="kit-empty-title">{t('hmac.emptyTitle')}</p>
              <p className="kit-empty-body">{t('hmac.emptyBody')}</p>
            </div>
          )}

          <p className="kit-status" role="status" aria-live="polite">
            {statusText}
          </p>
        </div>
      </div>

      <p className="notice notice-warning kit-notice">
        <Info size={17} strokeWidth={2} aria-hidden="true" />
        {t('hmac.notice')}
      </p>
    </section>
  );
}

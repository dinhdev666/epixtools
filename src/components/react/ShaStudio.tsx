import {
  Check,
  CircleAlert,
  Copy,
  FileKey2,
  Fingerprint,
  Info,
  LoaderCircle,
  Type,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent, DragEvent, SubmitEvent } from 'react';
import type { Messages, TranslationKey } from '@/i18n/en';
import { createTranslator } from '@/i18n/translate';
import { writeClipboard } from '@/lib/clipboard';
import { formatBytes } from '@/lib/compress/format';
import {
  MAX_SHA_FILE_BYTES,
  SHA_ALGORITHMS,
  ShaError,
  hashFile,
  hashText,
  shaDigestMatches,
} from '@/lib/sha/sha';
import type { ShaAlgorithm } from '@/lib/sha/sha';
import '@/styles/tool-kit.css';

interface ShaStudioProps {
  locale: string;
  messages: Messages;
}

type Mode = 'text' | 'file';

const COPY_RESET_MS = 2000;
const ALGORITHMS: readonly ShaAlgorithm[] = SHA_ALGORITHMS;

export default function ShaStudio({ locale, messages }: ShaStudioProps) {
  const t = useMemo(() => createTranslator(messages), [messages]);
  const inputRef = useRef<HTMLInputElement>(null);
  const mountedRef = useRef(true);
  const requestRef = useRef(0);
  const copyTimerRef = useRef<number | null>(null);
  const copySeqRef = useRef(0);

  const [mode, setMode] = useState<Mode>('text');
  const [algorithm, setAlgorithm] = useState<ShaAlgorithm>('SHA-256');
  const [text, setText] = useState('');
  const [expected, setExpected] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [isWorking, setIsWorking] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState<TranslationKey | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [copied, setCopied] = useState(false);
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
    setCopied(false);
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

  function handleAlgorithm(next: ShaAlgorithm) {
    if (next === algorithm) return;
    clearOutcome();
    setAlgorithm(next);
  }

  function handleText(next: string) {
    if (isWorking) return;
    clearOutcome();
    setText(next);
  }

  function handleExpected(next: string) {
    if (isWorking) return;
    resetCopyFeedback();
    setExpected(next);
  }

  function selectFile(next: File) {
    if (isWorking) return;
    clearOutcome();
    if (next.size > MAX_SHA_FILE_BYTES) {
      setError('sha.errorSize');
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

  function actionError(caught: unknown): TranslationKey {
    if (caught instanceof ShaError) {
      if (caught.code === 'size') return 'sha.errorSize';
      if (caught.code === 'read') return 'sha.errorRead';
      if (caught.code === 'crypto') return 'sha.errorCrypto';
      if (caught.code === 'invalid') return 'sha.errorInvalid';
    }
    return 'sha.errorGeneric';
  }

  async function handleRun(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isWorking || (mode === 'file' && !file)) return;
    const runId = requestRef.current + 1;
    requestRef.current = runId;
    resetCopyFeedback();
    setResult(null);
    setError(null);
    setIsWorking(true);
    try {
      const digest = mode === 'text' ? await hashText(text, algorithm) : await hashFile(file!, algorithm);
      if (!mountedRef.current || runId !== requestRef.current) return;
      setResult(digest);
    } catch (caught) {
      if (!mountedRef.current || runId !== requestRef.current) return;
      setError(actionError(caught));
    } finally {
      if (mountedRef.current && runId === requestRef.current) setIsWorking(false);
    }
  }

  async function handleCopy() {
    if (!result) return;
    const seq = copySeqRef.current + 1;
    copySeqRef.current = seq;
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }
    const ok = await writeClipboard(result);
    if (seq !== copySeqRef.current) return;
    setCopied(ok);
    setCopyFailed(!ok);
    copyTimerRef.current = window.setTimeout(() => {
      if (copySeqRef.current !== seq) return;
      setCopied(false);
      copyTimerRef.current = null;
    }, COPY_RESET_MS);
  }

  const statusText = isWorking
    ? mode === 'file' && file
      ? t('md5.reading', { name: file.name })
      : t('sha.actionBusy')
    : copied
      ? t('md5.copied')
      : result
        ? `${algorithm} · ${result.length}`
        : '';

  return (
    <section className="studio glass-strong kit-studio sha-studio" aria-label={t('tool.sha.name')}>
      <input
        ref={inputRef}
        className="kit-file-input"
        type="file"
        tabIndex={-1}
        aria-label={t('md5.chooseFile')}
        onChange={handleFileInput}
      />
      <div className="kit-layout">
        <form className="kit-controls glass-inset" onSubmit={handleRun} noValidate>
          <div className="kit-switch">
            <span id="sha-algorithm-label" className="field-label kit-switch-label">
              {t('sha.algorithmLabel')}
            </span>
            <div
              className="segmented segmented-fill kit-mode-switch"
              role="group"
              aria-labelledby="sha-algorithm-label"
            >
              {ALGORITHMS.map((option) => (
                <button
                  key={option}
                  type="button"
                  className="segmented-option kit-mode-option"
                  aria-pressed={algorithm === option}
                  disabled={isWorking}
                  onClick={() => handleAlgorithm(option)}
                >
                  {t(
                    option === 'SHA-1'
                      ? 'sha.algorithmSha1'
                      : option === 'SHA-256'
                        ? 'sha.algorithmSha256'
                        : option === 'SHA-384'
                          ? 'sha.algorithmSha384'
                          : 'sha.algorithmSha512',
                  )}
                </button>
              ))}
            </div>
            <p className="field-hint kit-hint">
              {t(
                algorithm === 'SHA-1'
                  ? 'sha.algorithmHint1'
                  : algorithm === 'SHA-256'
                    ? 'sha.algorithmHint256'
                    : algorithm === 'SHA-384'
                      ? 'sha.algorithmHint384'
                      : 'sha.algorithmHint512',
              )}
            </p>
            {algorithm === 'SHA-1' && (
              <p className="notice notice-warning kit-hint" role="note">
                {t('sha.weakWarning')}
              </p>
            )}
          </div>

          <div className="kit-switch">
            <span id="sha-mode-label" className="field-label kit-switch-label">
              {t('md5.modeLabel')}
            </span>
            <div
              className="segmented segmented-fill kit-mode-switch"
              role="group"
              aria-labelledby="sha-mode-label"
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
                  {t(option === 'text' ? 'md5.modeText' : 'md5.modeFile')}
                </button>
              ))}
            </div>
          </div>

          {mode === 'text' ? (
            <div className="kit-field">
              <label className="field-label" htmlFor="sha-text">
                {t('md5.textLabel')}
              </label>
              <textarea
                id="sha-text"
                className="field-textarea kit-textarea"
                value={text}
                placeholder={t('md5.textPlaceholder')}
                aria-describedby="sha-text-hint"
                disabled={isWorking}
                spellCheck={false}
                onChange={(event) => handleText(event.currentTarget.value)}
              />
              <p id="sha-text-hint" className="field-hint kit-hint">
                {t('md5.textHint')}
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
                {t('md5.changeFile')}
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
                <span className="kit-dropzone-title">{t('md5.dropTitle')}</span>
                <span className="kit-dropzone-hint">{t('md5.fileHint')}</span>
              </span>
              <span className="btn btn-primary btn-sm kit-choose" aria-hidden="true">
                {t('md5.chooseFile')}
              </span>
            </button>
          )}

          <div className="kit-field">
            <label className="field-label" htmlFor="sha-expected">
              {t('sha.expectedLabel')}
            </label>
            <input
              id="sha-expected"
              className="field-input"
              type="text"
              value={expected}
              placeholder={t('sha.expectedPlaceholder')}
              dir="ltr"
              autoComplete="off"
              spellCheck={false}
              disabled={isWorking}
              onChange={(event) => handleExpected(event.currentTarget.value)}
            />
            <p className="field-hint kit-hint">{t('sha.expectedHint')}</p>
          </div>

          {error && (
            <div className="notice notice-danger kit-error-box" role="alert">
              <CircleAlert size={17} strokeWidth={2} aria-hidden="true" />
              <p>{t(error)}</p>
            </div>
          )}

          <button
            type="submit"
            className="btn btn-primary kit-action"
            disabled={isWorking || (mode === 'file' && !file)}
          >
            {isWorking ? (
              <LoaderCircle className="spin" size={17} strokeWidth={2} aria-hidden="true" />
            ) : (
              <Fingerprint size={17} strokeWidth={2} aria-hidden="true" />
            )}
            {isWorking ? t('sha.actionBusy') : t('sha.action')}
          </button>
        </form>

        <div className="kit-result glass-inset" aria-busy={isWorking}>
          <h2 className="kit-result-title">
            <Fingerprint size={18} strokeWidth={1.9} aria-hidden="true" />
            {t('sha.resultLabel')}
          </h2>
          {result ? (
            <>
              <textarea
                id="sha-output"
                className="field-textarea kit-textarea kit-output sha-output"
                value={result}
                readOnly
                dir="ltr"
                spellCheck={false}
                aria-label={t('sha.resultLabel')}
              />
              {expected.trim().length > 0 && (
                <div
                  className={`notice ${shaDigestMatches(result, expected) ? 'notice-success' : 'notice-danger'} sha-compare`}
                  role="status"
                >
                  {shaDigestMatches(result, expected)
                    ? t('sha.expectedMatch')
                    : t('sha.expectedMismatch')}
                </div>
              )}
              <div className="kit-copy-row">
                <button
                  type="button"
                  className={`btn btn-primary${copied ? ' is-copied' : ''}`}
                  onClick={() => void handleCopy()}
                >
                  {copied ? (
                    <Check size={17} strokeWidth={2.2} aria-hidden="true" />
                  ) : (
                    <Copy size={17} strokeWidth={1.9} aria-hidden="true" />
                  )}
                  {copied ? t('md5.copied') : t('md5.copy')}
                </button>
              </div>
              {copyFailed && (
                <div className="notice notice-danger kit-error-box" role="alert">
                  <CircleAlert size={17} strokeWidth={2} aria-hidden="true" />
                  <p>{t('md5.copyError')}</p>
                </div>
              )}
            </>
          ) : (
            <div className="kit-empty">
              <span className="kit-empty-icon" aria-hidden="true">
                {isWorking ? (
                  <LoaderCircle className="spin" size={24} strokeWidth={1.8} />
                ) : (
                  <Fingerprint size={24} strokeWidth={1.8} />
                )}
              </span>
              <p className="kit-empty-title">{t('sha.emptyTitle')}</p>
              <p className="kit-empty-body">{t('sha.emptyBody')}</p>
            </div>
          )}
          <p className="kit-status" role="status" aria-live="polite">
            {statusText}
          </p>
        </div>
      </div>
      <p className="notice notice-warning kit-notice">
        <Info size={17} strokeWidth={2} aria-hidden="true" />
        {t('sha.notice')}
      </p>
    </section>
  );
}

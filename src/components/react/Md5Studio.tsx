import {
  Check,
  CircleAlert,
  Copy,
  FileText,
  Hash,
  Info,
  LoaderCircle,
  Type,
  Upload,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent, DragEvent, FormEvent } from 'react';
import type { Messages, TranslationKey } from '@/i18n/en';
import { createTranslator } from '@/i18n/translate';
import { md5File, md5Hex } from '@/lib/md5/md5';
import '@/styles/tool-md5.css';

interface Md5StudioProps {
  locale: string;
  messages: Messages;
}

type Mode = 'text' | 'file';
type Phase = 'idle' | 'working' | 'done' | 'error';

interface SelectedFile {
  name: string;
  size: number;
}

interface Progress {
  loaded: number;
  total: number;
}

const COPY_RESET_MS = 2000;
const BYTE_UNITS = ['B', 'KB', 'MB', 'GB', 'TB'] as const;

function formatByteSize(bytes: number, locale: string): string {
  const formatter = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });
  if (bytes < 1024) return `${formatter.format(bytes)} ${BYTE_UNITS[0]}`;
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < BYTE_UNITS.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${formatter.format(value)} ${BYTE_UNITS[unit]}`;
}

function yieldToBrowser(): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, 0);
  });
}

/** Legacy selection copy used when the async Clipboard API is missing or denied. */
function legacyCopy(text: string): boolean {
  if (typeof document === 'undefined') return false;
  const previous =
    document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const proxy = document.createElement('textarea');
  proxy.value = text;
  proxy.readOnly = true;
  proxy.tabIndex = -1;
  proxy.setAttribute('aria-hidden', 'true');
  proxy.setAttribute('dir', 'ltr');
  proxy.className = 'md5-clipboard-proxy';
  proxy.style.position = 'fixed';
  proxy.style.insetBlockStart = '0';
  proxy.style.insetInlineStart = '-9999px';
  proxy.style.opacity = '0';
  proxy.style.pointerEvents = 'none';
  document.body.append(proxy);

  let copied = false;
  try {
    proxy.focus({ preventScroll: true });
    proxy.select();
    proxy.setSelectionRange(0, text.length);
    copied = document.execCommand('copy');
  } catch {
    // Keep the failure flag when the legacy command is unavailable or throws.
  } finally {
    proxy.remove();
    if (previous?.isConnected) previous.focus({ preventScroll: true });
  }
  return copied;
}

/** Copy through the Clipboard API first, with a temporary-textarea fallback and final failure flag. */
async function writeClipboard(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.clipboard?.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Permission denied, insecure context, or a non-focused document: try the legacy path.
  }
  return legacyCopy(text);
}

export default function Md5Studio({ locale, messages }: Md5StudioProps) {
  const t = useMemo(() => createTranslator(messages), [messages]);

  const [mode, setMode] = useState<Mode>('text');
  const [text, setText] = useState('');
  const [phase, setPhase] = useState<Phase>('idle');
  const [hash, setHash] = useState<string | null>(null);
  const [error, setError] = useState<TranslationKey | null>(null);
  const [selectedFile, setSelectedFile] = useState<SelectedFile | null>(null);
  const [progress, setProgress] = useState<Progress>({ loaded: 0, total: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  const [isCopying, setIsCopying] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const requestRef = useRef(0);
  const copyTimerRef = useRef<number | null>(null);
  const copySeqRef = useRef(0);

  const isWorking = phase === 'working';

  useEffect(() => {
    return () => {
      requestRef.current += 1;
      abortRef.current?.abort();
      abortRef.current = null;
      copySeqRef.current += 1;
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
        copyTimerRef.current = null;
      }
    };
  }, []);

  function clearCopyTimer() {
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }
  }

  function resetCopyFeedback() {
    copySeqRef.current += 1;
    clearCopyTimer();
    setCopied(false);
    setCopyFailed(false);
    setIsCopying(false);
  }

  /** Invalidate in-flight work and abort any running file read. */
  function cancelPendingWork() {
    requestRef.current += 1;
    abortRef.current?.abort();
    abortRef.current = null;
  }

  function handleModeChange(next: Mode) {
    if (next === mode) return;
    cancelPendingWork();
    resetCopyFeedback();
    setMode(next);
    setPhase('idle');
    setHash(null);
    setError(null);
    setSelectedFile(null);
    setProgress({ loaded: 0, total: 0 });
    setIsDragging(false);
    // Typed text survives tab switches; only the previous result and copy state are cleared.
  }

  function handleTextChange(value: string) {
    if (isWorking) return;
    setText(value);
    if (hash !== null || error !== null || phase !== 'idle') {
      setHash(null);
      setError(null);
      setPhase('idle');
      resetCopyFeedback();
    }
  }

  async function handleHashText(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (mode !== 'text' || isWorking) return;

    cancelPendingWork();
    resetCopyFeedback();
    const requestId = requestRef.current;
    const value = text;
    setHash(null);
    setError(null);
    setPhase('working');

    try {
      // Let the busy state paint before the synchronous digest runs.
      await yieldToBrowser();
      if (requestId !== requestRef.current) return;
      const digest = md5Hex(value);
      if (requestId !== requestRef.current) return;
      setHash(digest);
      setPhase('done');
    } catch {
      if (requestId !== requestRef.current) return;
      setHash(null);
      setError('md5.errorGeneric');
      setPhase('error');
    }
  }

  async function startFileHash(file: File) {
    cancelPendingWork();
    const controller = new AbortController();
    abortRef.current = controller;
    const requestId = requestRef.current;

    resetCopyFeedback();
    setSelectedFile({ name: file.name, size: file.size });
    setProgress({ loaded: 0, total: file.size });
    setHash(null);
    setError(null);
    setPhase('working');

    try {
      const digest = await md5File(file, {
        signal: controller.signal,
        onProgress: (loaded, total) => {
          if (requestId !== requestRef.current || controller.signal.aborted) return;
          setProgress({ loaded, total });
        },
      });
      if (requestId !== requestRef.current || controller.signal.aborted) return;
      setHash(digest);
      setPhase('done');
    } catch {
      if (requestId !== requestRef.current || controller.signal.aborted) return;
      setHash(null);
      setError('md5.errorRead');
      setPhase('error');
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
    }
  }

  function handleFileInput(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0] ?? null;
    // Clear the picker so choosing the same file again still fires a change event.
    input.value = '';
    if (!file || mode !== 'file' || isWorking) return;
    void startFileHash(file);
  }

  function openFilePicker() {
    if (isWorking) return;
    fileInputRef.current?.click();
  }

  function handleDragOver(event: DragEvent<HTMLButtonElement>) {
    event.preventDefault();
    if (isWorking) return;
    event.dataTransfer.dropEffect = 'copy';
    if (!isDragging) setIsDragging(true);
  }

  function handleDragLeave(event: DragEvent<HTMLButtonElement>) {
    const next = event.relatedTarget;
    if (!(next instanceof Node) || !event.currentTarget.contains(next)) {
      setIsDragging(false);
    }
  }

  function handleDrop(event: DragEvent<HTMLButtonElement>) {
    event.preventDefault();
    setIsDragging(false);
    if (isWorking) return;
    const file = event.dataTransfer.files[0] ?? null;
    if (file) void startFileHash(file);
  }

  async function handleCopy() {
    if (hash === null || isCopying) return;
    const seq = copySeqRef.current + 1;
    copySeqRef.current = seq;
    clearCopyTimer();
    setCopied(false);
    setCopyFailed(false);
    setIsCopying(true);

    const ok = await writeClipboard(hash);
    if (seq !== copySeqRef.current) return;
    setIsCopying(false);
    if (ok) {
      setCopied(true);
      copyTimerRef.current = window.setTimeout(() => {
        copyTimerRef.current = null;
        setCopied(false);
      }, COPY_RESET_MS);
    } else {
      setCopyFailed(true);
    }
  }

  const percent =
    progress.total > 0 ? Math.min(100, Math.floor((progress.loaded / progress.total) * 100)) : 100;
  const progressText = t('md5.progress', { percent });

  return (
    <div
      className="studio glass-strong md5-studio"
      role="region"
      aria-label={t('tool.md5.name')}
    >
      <input
        ref={fileInputRef}
        id="md5-file"
        className="md5-file-input"
        type="file"
        hidden
        tabIndex={-1}
        aria-label={t('md5.chooseFile')}
        onChange={handleFileInput}
      />

      <div className="md5-layout">
        <div className="md5-controls glass-inset">
          <div className="md5-mode">
            <span id="md5-mode-label" className="field-label md5-mode-label">
              {t('md5.modeLabel')}
            </span>
            <div
              className="segmented segmented-fill md5-mode-switch"
              role="group"
              aria-labelledby="md5-mode-label"
            >
              <button
                type="button"
                className="segmented-option md5-mode-option"
                aria-pressed={mode === 'text'}
                onClick={() => handleModeChange('text')}
              >
                <Type size={15} strokeWidth={1.9} aria-hidden="true" />
                {t('md5.modeText')}
              </button>
              <button
                type="button"
                className="segmented-option md5-mode-option"
                aria-pressed={mode === 'file'}
                onClick={() => handleModeChange('file')}
              >
                <FileText size={15} strokeWidth={1.9} aria-hidden="true" />
                {t('md5.modeFile')}
              </button>
            </div>
          </div>

          {mode === 'text' ? (
            <form className="md5-panel md5-text-panel" onSubmit={handleHashText}>
              <div className="md5-field">
                <label className="field-label" htmlFor="md5-text">
                  {t('md5.textLabel')}
                </label>
                <textarea
                  id="md5-text"
                  className="field-textarea md5-textarea"
                  value={text}
                  placeholder={t('md5.textPlaceholder')}
                  aria-describedby="md5-text-hint"
                  disabled={isWorking}
                  spellCheck={false}
                  autoCapitalize="off"
                  dir="auto"
                  onChange={(event) => handleTextChange(event.target.value)}
                />
                <p id="md5-text-hint" className="field-hint md5-hint">
                  {t('md5.textHint')}
                </p>
              </div>
              <button
                type="submit"
                className="btn btn-primary md5-action"
                disabled={isWorking}
                aria-busy={isWorking}
              >
                {isWorking ? (
                  <LoaderCircle className="spin" size={17} strokeWidth={2} aria-hidden="true" />
                ) : (
                  <Hash size={17} strokeWidth={1.9} aria-hidden="true" />
                )}
                {isWorking ? t('md5.actionBusy') : t('md5.action')}
              </button>
            </form>
          ) : (
            <div className="md5-panel md5-file-panel">
              <button
                type="button"
                className={`md5-dropzone${isDragging ? ' is-dragging' : ''}${
                  selectedFile ? ' has-file' : ''
                }`}
                disabled={isWorking}
                aria-busy={isWorking}
                onClick={openFilePicker}
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
                onDragEnd={() => setIsDragging(false)}
              >
                <span className="md5-dropzone-icon" aria-hidden="true">
                  {isWorking ? (
                    <LoaderCircle className="spin" size={26} strokeWidth={1.8} />
                  ) : (
                    <Upload size={26} strokeWidth={1.7} />
                  )}
                </span>
                <span className="md5-dropzone-copy">
                  <span className="md5-dropzone-title">
                    {isDragging ? t('md5.dropActive') : t('md5.dropTitle')}
                  </span>
                  <span className="md5-dropzone-hint">{t('md5.fileHint')}</span>
                </span>
                <span className="btn btn-primary btn-sm md5-choose">
                  <Upload size={15} strokeWidth={1.9} aria-hidden="true" />
                  {selectedFile ? t('md5.changeFile') : t('md5.chooseFile')}
                </span>
              </button>

              {selectedFile && (
                <div className="md5-file-card glass-inset">
                  <div className="md5-file-row">
                    <span className="md5-file-badge" aria-hidden="true">
                      <FileText size={19} strokeWidth={1.8} />
                    </span>
                    <div className="md5-file-meta">
                      <p className="md5-file-name" title={selectedFile.name} dir="auto">
                        {selectedFile.name}
                      </p>
                      <p className="md5-file-size">
                        {formatByteSize(selectedFile.size, locale)}
                      </p>
                    </div>
                  </div>

                  {isWorking && (
                    <div className="md5-progress-block">
                      <p className="md5-reading" role="status">
                        <LoaderCircle
                          className="spin"
                          size={14}
                          strokeWidth={2}
                          aria-hidden="true"
                        />
                        <span>{t('md5.reading', { name: selectedFile.name })}</span>
                      </p>
                      <div
                        className="md5-progress"
                        role="progressbar"
                        aria-label={t('md5.fileLabel')}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={percent}
                        aria-valuetext={progressText}
                      >
                        <span
                          className="md5-progress-fill"
                          style={{ inlineSize: `${percent}%` }}
                        />
                      </div>
                      <p className="md5-progress-text">{progressText}</p>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="md5-result-col">
          <div className="md5-result glass-inset" aria-busy={isWorking}>
            <h2 className="md5-result-title">
              <Hash size={16} strokeWidth={1.9} aria-hidden="true" />
              {t('md5.resultLabel')}
            </h2>

            {error !== null ? (
              <div className="notice notice-danger md5-error" role="alert">
                <CircleAlert size={16} strokeWidth={2} aria-hidden="true" />
                <p>{t(error)}</p>
              </div>
            ) : hash !== null ? (
              <div className="md5-result-ready">
                <output
                  className="md5-output"
                  aria-label={t('md5.resultLabel')}
                  dir="ltr"
                >
                  {hash}
                </output>
                <div className="md5-result-actions">
                  <button
                    type="button"
                    className={`btn btn-primary md5-copy${copied ? ' is-copied' : ''}`}
                    disabled={isCopying}
                    onClick={() => void handleCopy()}
                  >
                    {copied ? (
                      <Check size={17} strokeWidth={2.1} aria-hidden="true" />
                    ) : (
                      <Copy size={17} strokeWidth={1.9} aria-hidden="true" />
                    )}
                    {t('md5.copy')}
                  </button>
                  <p className="md5-copied" role="status" aria-live="polite">
                    {copied ? t('md5.copied') : ''}
                  </p>
                </div>
                {copyFailed && (
                  <p className="notice notice-danger md5-copy-error" role="alert">
                    <CircleAlert size={16} strokeWidth={2} aria-hidden="true" />
                    <span>{t('md5.copyError')}</span>
                  </p>
                )}
              </div>
            ) : (
              <div className="md5-empty">
                <span className="md5-empty-icon" aria-hidden="true">
                  <Hash size={28} strokeWidth={1.6} />
                </span>
                <p className="md5-empty-title">{t('md5.emptyTitle')}</p>
                <p className="md5-empty-body">{t('md5.emptyBody')}</p>
              </div>
            )}
          </div>
        </div>
      </div>

      <p className="notice notice-warning md5-notice">
        <Info size={16} strokeWidth={2} aria-hidden="true" />
        <span>{t('md5.notice')}</span>
      </p>
    </div>
  );
}

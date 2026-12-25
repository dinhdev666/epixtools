import {
  Braces,
  Check,
  CircleAlert,
  Copy,
  Download,
  FileText,
  Info,
  LoaderCircle,
  Type,
  Upload,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent, DragEvent, FormEvent } from 'react';
import type { Messages, TranslationKey } from '@/i18n/en';
import { createTranslator } from '@/i18n/translate';
import {
  Base64Error,
  MAX_BASE64_FILE_BYTES,
  base64ToBytes,
  bytesToBase64,
  decodeBase64ToUtf8,
  decodedFilename,
  encodeUtf8ToBase64,
  encodedFilename,
  sanitizeDecodedName,
} from '@/lib/base64/base64';
import '@/styles/tool-base64.css';

interface Base64StudioProps {
  locale: string;
  messages: Messages;
}

type Mode = 'text' | 'file';
type Operation = 'encode' | 'decode';
type Phase = 'idle' | 'working' | 'done' | 'error';

interface SelectedFile {
  file: File;
  name: string;
  size: number;
}

type StudioResult =
  | {
      kind: 'text';
      text: string;
      operation: Operation;
      downloadName: string;
    }
  | {
      kind: 'binary';
      bytes: Uint8Array;
    };

const COPY_RESET_MS = 2000;
const OBJECT_URL_LIFETIME_MS = 1500;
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
  proxy.className = 'base64-clipboard-proxy';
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

/**
 * Decode a local Base64 text file to bytes. Binary or non-Base64 files, empty
 * files and broken padding all surface as Base64Error('invalid'), which the
 * studio maps to the file-text error. Oversized decoded payloads keep 'size'.
 */
function decodeBase64FileBytes(buffer: ArrayBuffer): Uint8Array {
  let text: string;
  try {
    // The default BOM handling strips a leading UTF-8 byte-order mark from text files.
    text = new TextDecoder('utf-8', { fatal: true }).decode(new Uint8Array(buffer));
  } catch {
    throw new Base64Error('invalid');
  }
  if (text.trim().length === 0) throw new Base64Error('invalid');
  try {
    return base64ToBytes(text, { maxBytes: MAX_BASE64_FILE_BYTES });
  } catch (error) {
    if (error instanceof Base64Error && error.code === 'size') throw error;
    throw new Base64Error('invalid');
  }
}

function errorKeyFor(error: unknown): TranslationKey {
  if (error instanceof Base64Error) {
    if (error.code === 'invalid') return 'base64.errorInvalid';
    if (error.code === 'utf8') return 'base64.errorUtf8';
    return 'base64.errorSize';
  }
  return 'base64.errorGeneric';
}

export default function Base64Studio({ locale, messages }: Base64StudioProps) {
  const t = useMemo(() => createTranslator(messages), [messages]);

  const [mode, setMode] = useState<Mode>('text');
  const [operation, setOperation] = useState<Operation>('encode');
  const [text, setText] = useState('');
  const [selectedFile, setSelectedFile] = useState<SelectedFile | null>(null);
  const [phase, setPhase] = useState<Phase>('idle');
  const [result, setResult] = useState<StudioResult | null>(null);
  const [error, setError] = useState<TranslationKey | null>(null);
  const [outputName, setOutputName] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  const [isCopying, setIsCopying] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const outputNameRef = useRef<HTMLTextAreaElement>(null);
  const requestRef = useRef(0);
  const copyTimerRef = useRef<number | null>(null);
  const copySeqRef = useRef(0);
  const objectUrlRef = useRef<{ url: string; timer: number } | null>(null);

  const isWorking = phase === 'working';
  const isEncode = operation === 'encode';

  useEffect(() => {
    return () => {
      requestRef.current += 1;
      copySeqRef.current += 1;
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
        copyTimerRef.current = null;
      }
      const pendingUrl = objectUrlRef.current;
      if (pendingUrl) {
        window.clearTimeout(pendingUrl.timer);
        URL.revokeObjectURL(pendingUrl.url);
        objectUrlRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    const field = outputNameRef.current;
    if (!field) return;
    const resize = () => {
      field.style.height = 'auto';
      const borders = field.offsetHeight - field.clientHeight;
      field.style.height = `${field.scrollHeight + borders}px`;
    };
    resize();
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, [outputName, result]);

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

  /** Invalidate in-flight work so stale async results are ignored. */
  function cancelPendingWork() {
    requestRef.current += 1;
  }

  function clearOutcome() {
    setPhase('idle');
    setResult(null);
    setError(null);
    setOutputName('');
  }

  function releaseObjectUrl() {
    const pendingUrl = objectUrlRef.current;
    if (!pendingUrl) return;
    window.clearTimeout(pendingUrl.timer);
    URL.revokeObjectURL(pendingUrl.url);
    objectUrlRef.current = null;
  }

  function handleModeChange(next: Mode) {
    if (next === mode) return;
    cancelPendingWork();
    resetCopyFeedback();
    setMode(next);
    clearOutcome();
    setSelectedFile(null);
    setIsDragging(false);
    if (fileInputRef.current) fileInputRef.current.value = '';
    // Typed text survives tab switches; only the previous result and copy state are cleared.
  }

  function handleOperationChange(next: Operation) {
    if (next === operation) return;
    cancelPendingWork();
    resetCopyFeedback();
    setOperation(next);
    clearOutcome();
    setIsDragging(false);
    // The chosen text or file stays available so it can be re-run with the other operation.
  }

  function handleTextChange(value: string) {
    if (isWorking) return;
    cancelPendingWork();
    resetCopyFeedback();
    setText(value);
    clearOutcome();
  }

  function selectFile(file: File) {
    cancelPendingWork();
    resetCopyFeedback();
    clearOutcome();
    setSelectedFile({ file, name: file.name, size: file.size });
  }

  function handleFileInput(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0] ?? null;
    // Clear the picker so choosing the same file again still fires a change event.
    input.value = '';
    if (!file || mode !== 'file' || isWorking) return;
    selectFile(file);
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
    if (file) selectFile(file);
  }

  async function handleRun(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isWorking) return;

    const file = mode === 'file' ? (selectedFile?.file ?? null) : null;
    const fileName = selectedFile?.name ?? '';
    const requestId = requestRef.current + 1;
    requestRef.current = requestId;
    resetCopyFeedback();
    setResult(null);
    setError(null);
    setOutputName('');

    if (mode === 'file' && file === null) {
      setError('base64.errorEmptyFile');
      setPhase('error');
      return;
    }

    setPhase('working');

    try {
      // Let the busy state paint before synchronous conversion or file reads.
      await yieldToBrowser();
      if (requestId !== requestRef.current) return;

      if (mode === 'text') {
        const output =
          operation === 'encode' ? encodeUtf8ToBase64(text) : decodeBase64ToUtf8(text);
        if (requestId !== requestRef.current) return;
        setResult({
          kind: 'text',
          text: output,
          operation,
          downloadName: operation === 'encode' ? 'base64-output.txt' : 'decoded.txt',
        });
        setPhase('done');
        return;
      }

      if (file === null) return;
      if (file.size > MAX_BASE64_FILE_BYTES) {
        setError('base64.errorSize');
        setPhase('error');
        return;
      }

      let buffer: ArrayBuffer;
      try {
        buffer = await file.arrayBuffer();
      } catch {
        if (requestId !== requestRef.current) return;
        setResult(null);
        setError('base64.errorRead');
        setPhase('error');
        return;
      }
      if (requestId !== requestRef.current) return;

      if (operation === 'encode') {
        const output = bytesToBase64(new Uint8Array(buffer));
        if (requestId !== requestRef.current) return;
        setResult({
          kind: 'text',
          text: output,
          operation: 'encode',
          downloadName: encodedFilename(fileName),
        });
        setPhase('done');
        return;
      }

      try {
        const bytes = decodeBase64FileBytes(buffer);
        if (requestId !== requestRef.current) return;
        setOutputName(decodedFilename(fileName));
        setResult({ kind: 'binary', bytes });
        setPhase('done');
      } catch (decodeError) {
        if (requestId !== requestRef.current) return;
        setResult(null);
        setError(
          decodeError instanceof Base64Error && decodeError.code === 'size'
            ? 'base64.errorSize'
            : 'base64.errorFileText',
        );
        setPhase('error');
      }
    } catch (caught) {
      if (requestId !== requestRef.current) return;
      setResult(null);
      setError(errorKeyFor(caught));
      setPhase('error');
    }
  }

  async function handleCopy() {
    if (result?.kind !== 'text' || isCopying) return;
    const value = result.text;
    const seq = copySeqRef.current + 1;
    copySeqRef.current = seq;
    clearCopyTimer();
    setCopied(false);
    setCopyFailed(false);
    setIsCopying(true);

    const ok = await writeClipboard(value);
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

  function handleDownload() {
    if (result === null) return;
    let blob: Blob;
    let filename: string;
    if (result.kind === 'text') {
      blob = new Blob([result.text], { type: 'text/plain;charset=utf-8' });
      filename = result.downloadName;
    } else {
      const safeName = sanitizeDecodedName(outputName);
      setOutputName(safeName);
      // Copy into a fresh ArrayBuffer so the Blob never aliases component state.
      const bytes = new Uint8Array(result.bytes.byteLength);
      bytes.set(result.bytes);
      blob = new Blob([bytes.buffer], { type: 'application/octet-stream' });
      filename = safeName;
    }

    releaseObjectUrl();
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    anchor.rel = 'noopener';
    anchor.style.display = 'none';
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    const timer = window.setTimeout(() => {
      URL.revokeObjectURL(url);
      if (objectUrlRef.current?.url === url) objectUrlRef.current = null;
    }, OBJECT_URL_LIFETIME_MS);
    objectUrlRef.current = { url, timer };
  }

  const textLabelKey: TranslationKey = isEncode
    ? 'base64.encodeTextLabel'
    : 'base64.decodeTextLabel';
  const textPlaceholderKey: TranslationKey = isEncode
    ? 'base64.encodeTextPlaceholder'
    : 'base64.decodeTextPlaceholder';
  const textHintKey: TranslationKey = isEncode ? 'base64.encodeTextHint' : 'base64.decodeTextHint';
  const dropTitleKey: TranslationKey = isEncode
    ? 'base64.fileEncodeDropTitle'
    : 'base64.fileDecodeDropTitle';
  const fileHintKey: TranslationKey = isEncode ? 'base64.fileEncodeHint' : 'base64.fileDecodeHint';
  const actionLabelKey: TranslationKey = isEncode
    ? 'base64.encodeAction'
    : 'base64.decodeAction';
  const panelTitleKey: TranslationKey =
    result?.kind === 'binary' || (operation === 'decode' && mode === 'file')
      ? 'base64.outputFileLabel'
      : operation === 'encode'
        ? 'base64.outputLabel'
        : 'base64.decodedLabel';
  const resultLabelKey: TranslationKey =
    result?.kind === 'binary'
      ? 'base64.outputFileLabel'
      : result?.operation === 'decode'
        ? 'base64.decodedLabel'
        : 'base64.outputLabel';

  return (
    <section
      className="studio glass-strong base64-studio"
      aria-label={t('tool.base64.name')}
    >
      <input
        ref={fileInputRef}
        id="base64-file"
        className="base64-file-input"
        type="file"
        hidden
        tabIndex={-1}
        aria-label={t(isEncode ? 'base64.fileEncodeLabel' : 'base64.fileDecodeLabel')}
        onChange={handleFileInput}
      />

      <div className="base64-layout">
        <form className="base64-controls glass-inset" onSubmit={handleRun} noValidate>
          <div className="base64-switches">
            <div className="base64-switch">
              <span id="base64-mode-label" className="field-label base64-switch-label">
                {t('base64.modeLabel')}
              </span>
              <div
                className="segmented segmented-fill base64-mode-switch"
                role="group"
                aria-labelledby="base64-mode-label"
              >
                <button
                  type="button"
                  className="segmented-option base64-mode-option"
                  aria-pressed={mode === 'text'}
                  disabled={isWorking}
                  onClick={() => handleModeChange('text')}
                >
                  <Type size={15} strokeWidth={1.9} aria-hidden="true" />
                  {t('base64.modeText')}
                </button>
                <button
                  type="button"
                  className="segmented-option base64-mode-option"
                  aria-pressed={mode === 'file'}
                  disabled={isWorking}
                  onClick={() => handleModeChange('file')}
                >
                  <FileText size={15} strokeWidth={1.9} aria-hidden="true" />
                  {t('base64.modeFile')}
                </button>
              </div>
            </div>

            <div className="base64-switch">
              <span id="base64-action-label" className="field-label base64-switch-label">
                {t('base64.actionLabel')}
              </span>
              <div
                className="segmented segmented-fill base64-operation-switch"
                role="group"
                aria-labelledby="base64-action-label"
              >
                <button
                  type="button"
                  className="segmented-option base64-mode-option"
                  aria-pressed={operation === 'encode'}
                  disabled={isWorking}
                  onClick={() => handleOperationChange('encode')}
                >
                  {t('base64.actionEncode')}
                </button>
                <button
                  type="button"
                  className="segmented-option base64-mode-option"
                  aria-pressed={operation === 'decode'}
                  disabled={isWorking}
                  onClick={() => handleOperationChange('decode')}
                >
                  {t('base64.actionDecode')}
                </button>
              </div>
            </div>
          </div>

          {mode === 'text' ? (
            <div className="base64-panel base64-text-panel">
              <div className="base64-field">
                <label className="field-label" htmlFor="base64-input">
                  {t(textLabelKey)}
                </label>
                <textarea
                  id="base64-input"
                  className="field-textarea base64-textarea"
                  value={text}
                  placeholder={t(textPlaceholderKey)}
                  aria-describedby="base64-input-hint"
                  disabled={isWorking}
                  spellCheck={false}
                  autoCapitalize="off"
                  autoCorrect="off"
                  dir="auto"
                  onChange={(event) => handleTextChange(event.target.value)}
                />
                <p id="base64-input-hint" className="field-hint base64-hint">
                  {t(textHintKey)}
                </p>
              </div>
            </div>
          ) : (
            <div className="base64-panel base64-file-panel">
              <button
                type="button"
                className={`base64-dropzone${isDragging ? ' is-dragging' : ''}${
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
                <span className="base64-dropzone-icon" aria-hidden="true">
                  {isWorking ? (
                    <LoaderCircle className="spin" size={26} strokeWidth={1.8} />
                  ) : (
                    <Upload size={26} strokeWidth={1.7} />
                  )}
                </span>
                <span className="base64-dropzone-copy">
                  <span className="base64-dropzone-title">
                    {isDragging ? t('base64.dropActive') : t(dropTitleKey)}
                  </span>
                  <span className="base64-dropzone-hint">{t(fileHintKey)}</span>
                </span>
                <span className="btn btn-primary btn-sm base64-choose">
                  <Upload size={15} strokeWidth={1.9} aria-hidden="true" />
                  {selectedFile ? t('base64.changeFile') : t('base64.chooseFile')}
                </span>
              </button>

              {selectedFile && (
                <div className="base64-file-card glass-inset">
                  <div className="base64-file-row">
                    <span className="base64-file-badge" aria-hidden="true">
                      <FileText size={19} strokeWidth={1.8} />
                    </span>
                    <div className="base64-file-meta">
                      <p className="base64-file-name" title={selectedFile.name} dir="auto">
                        {selectedFile.name}
                      </p>
                      <p className="base64-file-size">
                        {formatByteSize(selectedFile.size, locale)}
                      </p>
                    </div>
                  </div>

                  {isWorking && (
                    <p className="base64-reading" role="status">
                      <LoaderCircle
                        className="spin"
                        size={14}
                        strokeWidth={2}
                        aria-hidden="true"
                      />
                      <span>{t('base64.readingFile', { name: selectedFile.name })}</span>
                    </p>
                  )}
                </div>
              )}
            </div>
          )}

          <button
            type="submit"
            className="btn btn-primary base64-action"
            disabled={isWorking || (mode === 'file' && !selectedFile)}
            aria-busy={isWorking}
          >
            {isWorking ? (
              <LoaderCircle className="spin" size={17} strokeWidth={2} aria-hidden="true" />
            ) : (
              <Braces size={17} strokeWidth={1.9} aria-hidden="true" />
            )}
            {t(actionLabelKey)}
          </button>
        </form>

        <div className="base64-result-col">
          <div className="base64-result glass-inset" aria-busy={isWorking}>
            <h2 className="base64-result-title">
              <Braces size={16} strokeWidth={1.9} aria-hidden="true" />
              {t(panelTitleKey)}
            </h2>

            {error !== null ? (
              <div className="notice notice-danger base64-error" role="alert">
                <CircleAlert size={16} strokeWidth={2} aria-hidden="true" />
                <p>{t(error)}</p>
              </div>
            ) : result !== null ? (
              <div className="base64-result-ready">
                {result.kind === 'text' ? (
                  <>
                    <textarea
                      id="base64-output"
                      className="field-textarea base64-output"
                      readOnly
                      rows={8}
                      wrap="soft"
                      value={result.text}
                      aria-label={t(
                        result.operation === 'encode'
                          ? 'base64.outputLabel'
                          : 'base64.decodedLabel',
                      )}
                      dir={result.operation === 'encode' ? 'ltr' : 'auto'}
                      spellCheck={false}
                    />
                    <div className="base64-result-actions">
                      <button
                        type="button"
                        className={`btn btn-primary base64-copy${copied ? ' is-copied' : ''}`}
                        disabled={isCopying}
                        onClick={() => void handleCopy()}
                      >
                        {copied ? (
                          <Check size={17} strokeWidth={2.1} aria-hidden="true" />
                        ) : (
                          <Copy size={17} strokeWidth={1.9} aria-hidden="true" />
                        )}
                        {t('base64.copy')}
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary base64-download"
                        onClick={handleDownload}
                      >
                        <Download size={17} strokeWidth={1.9} aria-hidden="true" />
                        {t('base64.downloadText')}
                      </button>
                    </div>
                    <p className="base64-copied" role="status" aria-live="polite">
                      {copied ? t('base64.copied') : ''}
                    </p>
                    {copyFailed && (
                      <p className="notice notice-danger base64-copy-error" role="alert">
                        <CircleAlert size={16} strokeWidth={2} aria-hidden="true" />
                        <span>{t('base64.copyError')}</span>
                      </p>
                    )}
                  </>
                ) : (
                  <>
                    <div className="base64-output-file">
                      <label className="field-label" htmlFor="base64-output-name">
                        {t('base64.fileNameLabel')}
                      </label>
                      <textarea
                        ref={outputNameRef}
                        id="base64-output-name"
                        className="field-input base64-output-name"
                        rows={1}
                        value={outputName}
                        aria-describedby="base64-output-name-hint"
                        spellCheck={false}
                        autoComplete="off"
                        autoCapitalize="off"
                        dir="auto"
                        onChange={(event) =>
                          setOutputName(event.target.value.replace(/[\r\n]+/g, ' '))
                        }
                        onKeyDown={(event) => {
                          if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                            event.preventDefault();
                          }
                        }}
                        onBlur={() => setOutputName((current) => sanitizeDecodedName(current))}
                      />
                      <p id="base64-output-name-hint" className="field-hint base64-hint">
                        {t('base64.fileNameHint')}
                      </p>
                    </div>
                    <div className="base64-result-actions">
                      <button
                        type="button"
                        className="btn btn-primary base64-download"
                        onClick={handleDownload}
                      >
                        <Download size={17} strokeWidth={1.9} aria-hidden="true" />
                        {t('base64.downloadFile')}
                      </button>
                    </div>
                  </>
                )}
                <p className="base64-status" role="status" aria-live="polite">
                  <Check size={15} strokeWidth={2.1} aria-hidden="true" />
                  <span>{t(resultLabelKey)}</span>
                </p>
              </div>
            ) : (
              <div className="base64-empty">
                <span className="base64-empty-icon" aria-hidden="true">
                  <Braces size={28} strokeWidth={1.6} />
                </span>
                <p className="base64-empty-title">{t('base64.emptyTitle')}</p>
                <p className="base64-empty-body">{t('base64.emptyBody')}</p>
              </div>
            )}
          </div>
        </div>
      </div>

      <p className="notice notice-warning base64-notice">
        <Info size={16} strokeWidth={2} aria-hidden="true" />
        <span>{t('base64.notice')}</span>
      </p>
    </section>
  );
}

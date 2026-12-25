import {
  AppWindow,
  Check,
  CircleAlert,
  Copy,
  Download,
  FileImage,
  ImagePlus,
  Info,
  LoaderCircle,
  Sparkles,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { DragEvent } from 'react';
import type { Messages, TranslationKey } from '@/i18n/en';
import { createTranslator } from '@/i18n/translate';
import { formatBytes } from '@/lib/compress/format';
import { downloadBlob } from '@/lib/download';
import { FAVICON_SIZES, faviconFiles } from '@/lib/favicon/favicon';
import type { FaviconFit } from '@/lib/favicon/favicon';
import { FaviconRenderError, renderFaviconSet } from '@/lib/favicon/render';
import type { FaviconSet } from '@/lib/favicon/render';
import { validateRasterFile } from '@/lib/image/io';
import '@/styles/tool-favicon.css';

interface FaviconStudioProps {
  locale: string;
  messages: Messages;
}

interface SourceImage {
  file: File;
  previewUrl: string;
}

interface ProgressState {
  done: number;
  total: number;
}

type CopyStatus = 'idle' | 'copied' | 'error';

const INPUT_ACCEPT = 'image/jpeg,image/png,image/webp';
const FIT_OPTIONS = ['contain', 'cover'] as const satisfies readonly FaviconFit[];
const FIT_LABELS: Record<FaviconFit, TranslationKey> = {
  contain: 'favicon.fitContain',
  cover: 'favicon.fitCover',
};
const FIT_HINTS: Record<FaviconFit, TranslationKey> = {
  contain: 'favicon.fitContainHint',
  cover: 'favicon.fitCoverHint',
};
const COPY_FEEDBACK_MS = 2000;

/** Legacy selection copy used when the async Clipboard API is missing or denied. */
function legacyCopy(text: string): boolean {
  if (typeof document === 'undefined' || !document.body) return false;
  const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const proxy = document.createElement('textarea');
  proxy.value = text;
  proxy.readOnly = true;
  proxy.tabIndex = -1;
  proxy.setAttribute('aria-hidden', 'true');
  proxy.setAttribute('dir', 'ltr');
  proxy.className = 'favicon-clipboard-proxy';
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
    copied = typeof document.execCommand === 'function' && document.execCommand('copy');
  } catch {
    // Keep the failure flag when the legacy command is unavailable or throws.
  } finally {
    proxy.remove();
    if (previous?.isConnected) previous.focus({ preventScroll: true });
  }
  return copied;
}

/** Clipboard API first, temporary-textarea fallback second, final failure flag third. */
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

function renderErrorKey(error: unknown): TranslationKey {
  if (error instanceof FaviconRenderError) {
    switch (error.code) {
      case 'type':
        return 'favicon.errorType';
      case 'size':
        return 'favicon.errorSize';
      case 'decode':
        return 'favicon.errorDecode';
      case 'read':
        return 'favicon.errorRead';
      default:
        return 'favicon.errorBuild';
    }
  }
  return 'favicon.errorBuild';
}

export default function FaviconStudio({ locale, messages }: FaviconStudioProps) {
  const t = useMemo(() => createTranslator(messages), [messages]);
  const numberFormatter = useMemo(
    () => new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }),
    [locale],
  );

  const inputRef = useRef<HTMLInputElement>(null);
  const sourceUrlRef = useRef<string | null>(null);
  const resultRef = useRef<FaviconSet | null>(null);
  const mountedRef = useRef(true);
  const abortRef = useRef<AbortController | null>(null);
  const jobSeqRef = useRef(0);
  const copySeqRef = useRef(0);
  const copyTimerRef = useRef<number | null>(null);

  const [source, setSource] = useState<SourceImage | null>(null);
  const [sourceThumbFailed, setSourceThumbFailed] = useState(false);
  const [fit, setFit] = useState<FaviconFit>('contain');
  const [result, setResult] = useState<FaviconSet | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [progress, setProgress] = useState<ProgressState | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [fileError, setFileError] = useState<TranslationKey | null>(null);
  const [actionError, setActionError] = useState<TranslationKey | null>(null);
  const [copyStatus, setCopyStatus] = useState<CopyStatus>('idle');

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      jobSeqRef.current += 1;
      copySeqRef.current += 1;
      abortRef.current?.abort();
      abortRef.current = null;
      if (sourceUrlRef.current) {
        URL.revokeObjectURL(sourceUrlRef.current);
        sourceUrlRef.current = null;
      }
      if (resultRef.current) {
        resultRef.current.release();
        resultRef.current = null;
      }
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
        copyTimerRef.current = null;
      }
    };
  }, []);

  function resetCopyFeedback() {
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }
    copySeqRef.current += 1;
    setCopyStatus('idle');
  }

  function releaseResult() {
    const current = resultRef.current;
    resultRef.current = null;
    current?.release();
  }

  function clearResult() {
    releaseResult();
    setResult(null);
    resetCopyFeedback();
    setActionError(null);
  }

  function cancelPendingJob() {
    abortRef.current?.abort();
    abortRef.current = null;
    jobSeqRef.current += 1;
    setIsBusy(false);
    setProgress(null);
  }

  function openPicker() {
    inputRef.current?.click();
  }

  function handleSelectedFile(file: File) {
    const check = validateRasterFile(file);
    if (check !== 'ok') {
      // Keep the previous valid source and result; only report the rejected file.
      setFileError(check === 'type' ? 'favicon.errorType' : 'favicon.errorSize');
      return;
    }

    // A new source always cancels an in-flight pack and clears any previous result.
    cancelPendingJob();
    clearResult();
    setFileError(null);
    const nextUrl = URL.createObjectURL(file);
    const previousUrl = sourceUrlRef.current;
    sourceUrlRef.current = nextUrl;
    setSourceThumbFailed(false);
    setSource({ file, previewUrl: nextUrl });
    if (previousUrl) URL.revokeObjectURL(previousUrl);
  }

  function handleFitChange(next: FaviconFit) {
    if (next === fit) return;
    cancelPendingJob();
    clearResult();
    setFileError(null);
    setFit(next);
  }

  function handleDragOver(event: DragEvent<HTMLElement>) {
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
    if (!isDragging) setIsDragging(true);
  }

  function handleDragLeave(event: DragEvent<HTMLElement>) {
    const next = event.relatedTarget;
    if (!(next instanceof Node) || !event.currentTarget.contains(next)) {
      setIsDragging(false);
    }
  }

  function handleDrop(event: DragEvent<HTMLElement>) {
    event.preventDefault();
    setIsDragging(false);
    const [first] = Array.from(event.dataTransfer.files);
    if (first) handleSelectedFile(first);
  }

  async function handleGenerate() {
    if (!source || isBusy) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const runId = jobSeqRef.current + 1;
    jobSeqRef.current = runId;
    const requestFit = fit;

    clearResult();
    setFileError(null);
    setIsBusy(true);
    setProgress({ done: 0, total: FAVICON_SIZES.length });

    try {
      const data = await renderFaviconSet(
        source.file,
        requestFit,
        (done, total) => {
          if (!mountedRef.current || runId !== jobSeqRef.current) return;
          setProgress({ done, total });
        },
        { signal: controller.signal },
      );
      if (!mountedRef.current || runId !== jobSeqRef.current) {
        data.release();
        return;
      }
      if (resultRef.current) resultRef.current.release();
      resultRef.current = data;
      setResult(data);
    } catch (error) {
      if (!mountedRef.current || runId !== jobSeqRef.current) return;
      if (error instanceof FaviconRenderError && error.code === 'cancelled') return;
      setActionError(renderErrorKey(error));
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
      if (mountedRef.current && runId === jobSeqRef.current) {
        setIsBusy(false);
        setProgress(null);
      }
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
    setCopyStatus('idle');
    const copied = await writeClipboard(result.snippet);
    if (!mountedRef.current || seq !== copySeqRef.current) return;
    if (copied) {
      setCopyStatus('copied');
      copyTimerRef.current = window.setTimeout(() => {
        copyTimerRef.current = null;
        if (mountedRef.current && seq === copySeqRef.current) setCopyStatus('idle');
      }, COPY_FEEDBACK_MS);
    } else {
      setCopyStatus('error');
    }
  }

  function handleDownload() {
    if (!result) return;
    downloadBlob(result.zip.blob, result.zip.filename);
  }

  const summary = result
    ? t('favicon.resultSummary', {
        count: numberFormatter.format(result.fileCount),
        size: formatBytes(result.zip.blob.size, locale),
      })
    : null;

  const iconFiles = useMemo(() => {
    const specs = faviconFiles();
    return [
      ...specs
        .filter((spec) => spec.kind === 'ico')
        .map((spec) => ({
          filename: spec.filename,
          detail: t('favicon.fileIco'),
          kind: spec.kind,
        })),
      ...specs
        .filter((spec) => spec.kind === 'png')
        .map((spec) => ({
          filename: spec.filename,
          detail: t('favicon.filePng', {
            size: numberFormatter.format(spec.sizes[0] ?? 0),
          }),
          kind: spec.kind,
        })),
    ];
  }, [numberFormatter, t]);

  function formatSize(size: number): string {
    const value = numberFormatter.format(size);
    return `${value} × ${value} px`;
  }

  return (
    <section
      className={`studio glass-strong favicon-studio${isDragging ? ' is-dragging' : ''}`}
      aria-label={t('tool.favicon.name')}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      onDragEnd={() => setIsDragging(false)}
    >
      <input
        ref={inputRef}
        id="favicon-file"
        className="favicon-file-input"
        type="file"
        accept={INPUT_ACCEPT}
        hidden
        aria-label={t('favicon.chooseImage')}
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = '';
          if (file) handleSelectedFile(file);
        }}
      />

      {fileError && (
        <p className="notice notice-danger favicon-alert" role="alert">
          <CircleAlert size={15} strokeWidth={2} aria-hidden="true" />
          <span>{t(fileError)}</span>
        </p>
      )}

      <div className="favicon-layout">
        <div className="favicon-left">
          {source ? (
            <div className="favicon-source glass-inset">
              <span
                className={`favicon-source-thumb${sourceThumbFailed ? ' is-fallback' : ''}`}
              >
                {sourceThumbFailed ? (
                  <FileImage
                    className="favicon-source-fallback"
                    size={24}
                    strokeWidth={1.7}
                    aria-hidden="true"
                  />
                ) : (
                  <img
                    src={source.previewUrl}
                    alt={source.file.name}
                    draggable={false}
                    onError={() => setSourceThumbFailed(true)}
                  />
                )}
              </span>
              <div className="favicon-source-copy">
                <span className="favicon-source-name" title={source.file.name}>
                  {source.file.name}
                </span>
                <p className="favicon-source-hint">{t('favicon.imageHint')}</p>
                {isDragging && (
                  <p className="favicon-drop-cue" role="status">
                    {t('favicon.dropActive')}
                  </p>
                )}
              </div>
              <button
                type="button"
                className="btn btn-secondary btn-sm favicon-change"
                onClick={openPicker}
              >
                <ImagePlus size={15} strokeWidth={1.9} aria-hidden="true" />
                <span>{t('favicon.changeImage')}</span>
              </button>
            </div>
          ) : (
            <button
              type="button"
              className={`dropzone favicon-dropzone${isDragging ? ' is-dragging' : ''}`}
              onClick={openPicker}
            >
              <span className="dropzone-icon favicon-dropzone-icon" aria-hidden="true">
                <AppWindow size={27} strokeWidth={1.65} />
              </span>
              <span className="dropzone-title">
                {isDragging ? t('favicon.dropActive') : t('favicon.dropTitle')}
              </span>
              <span className="btn btn-primary dropzone-cta">
                <ImagePlus size={17} strokeWidth={1.9} aria-hidden="true" />
                {t('favicon.chooseImage')}
              </span>
              <span className="dropzone-hint">{t('favicon.imageHint')}</span>
            </button>
          )}

          <div className="favicon-controls glass-inset">
            <fieldset className="favicon-fit-fieldset" aria-labelledby="favicon-fit-legend">
              <legend id="favicon-fit-legend" className="setting-label favicon-fit-legend">
                {t('favicon.fitLabel')}
              </legend>
              <div className="segmented segmented-fill favicon-fit-group">
                {FIT_OPTIONS.map((option) => (
                  <button
                    key={option}
                    type="button"
                    className={`segmented-option favicon-fit favicon-fit-${option}`}
                    aria-pressed={fit === option}
                    onClick={() => handleFitChange(option)}
                  >
                    {t(FIT_LABELS[option])}
                  </button>
                ))}
              </div>
              <p className="setting-hint favicon-fit-hint">{t(FIT_HINTS[fit])}</p>
            </fieldset>

            <button
              type="button"
              className="btn btn-primary favicon-generate"
              disabled={!source || isBusy}
              aria-busy={isBusy}
              onClick={() => void handleGenerate()}
            >
              {isBusy ? (
                <LoaderCircle className="spin" size={17} strokeWidth={2} aria-hidden="true" />
              ) : (
                <Sparkles size={17} strokeWidth={1.9} aria-hidden="true" />
              )}
              <span>{isBusy ? t('favicon.generating') : t('favicon.generate')}</span>
            </button>

            {isBusy && progress && (
              <div className="favicon-progress-block">
                <progress
                  className="favicon-progress"
                  value={progress.done}
                  max={progress.total}
                  aria-label={t('favicon.generating')}
                />
                <span className="favicon-progress-count" dir="ltr" aria-hidden="true">
                  {progress.done} / {progress.total}
                </span>
              </div>
            )}

            {actionError && (
              <p className="notice notice-danger favicon-action-error" role="alert">
                <CircleAlert size={15} strokeWidth={2} aria-hidden="true" />
                <span>{t(actionError)}</span>
              </p>
            )}
          </div>
        </div>

        <div className="favicon-output">
          {result && summary ? (
            <div className="favicon-result glass-inset">
              <div className="favicon-result-head">
                <div className="favicon-result-copy">
                  <h2 className="favicon-result-title">{t('favicon.resultTitle')}</h2>
                  <p className="favicon-result-summary" role="status">
                    {summary}
                  </p>
                </div>
                <button
                  type="button"
                  className="btn btn-primary favicon-download"
                  onClick={handleDownload}
                >
                  <Download size={17} strokeWidth={1.9} aria-hidden="true" />
                  <span>{t('favicon.downloadZip')}</span>
                </button>
              </div>

              <div className="favicon-section">
                <h3 className="favicon-section-title" id="favicon-preview-title">
                  {t('favicon.previewLabel')}
                </h3>
                <div className="favicon-preview">
                  {result.previews.map((preview) => (
                    <figure key={preview.filename} className="favicon-preview-item">
                      <span className="favicon-preview-frame">
                        <img
                          className="favicon-preview-img"
                          src={preview.url}
                          alt={preview.filename}
                          width={preview.size}
                          height={preview.size}
                          draggable={false}
                        />
                      </span>
                      <figcaption className="favicon-preview-label" dir="ltr">
                        {formatSize(preview.size)}
                      </figcaption>
                    </figure>
                  ))}
                </div>
              </div>

              <div className="favicon-section">
                <h3 className="favicon-section-title" id="favicon-files-title">
                  {t('favicon.filesLabel')}
                </h3>
                <ul className="favicon-files" aria-labelledby="favicon-files-title">
                  {iconFiles.map((file) => (
                    <li key={file.filename}>
                      <span className="favicon-file-icon" aria-hidden="true">
                        {file.kind === 'ico' ? (
                          <AppWindow size={14} strokeWidth={1.9} />
                        ) : (
                          <FileImage size={14} strokeWidth={1.9} />
                        )}
                      </span>
                      <span className="favicon-file-copy">
                        <code className="favicon-file-name" dir="ltr">
                          {file.filename}
                        </code>
                        <span className="favicon-file-detail">{file.detail}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="favicon-section favicon-snippet">
                <div className="favicon-snippet-head">
                  <div className="favicon-snippet-copy">
                    <h3 className="favicon-section-title" id="favicon-snippet-title">
                      {t('favicon.snippetTitle')}
                    </h3>
                    <p className="setting-hint favicon-snippet-hint">{t('favicon.snippetHint')}</p>
                  </div>
                  <button
                    type="button"
                    className={`btn btn-secondary favicon-copy${copyStatus === 'copied' ? ' is-copied' : ''}`}
                    onClick={() => void handleCopy()}
                  >
                    {copyStatus === 'copied' ? (
                      <Check size={16} strokeWidth={2.1} aria-hidden="true" />
                    ) : (
                      <Copy size={16} strokeWidth={1.9} aria-hidden="true" />
                    )}
                    <span>{t('favicon.copySnippet')}</span>
                  </button>
                </div>
                <pre className="favicon-snippet-code">
                  <code dir="ltr">{result.snippet}</code>
                </pre>
                <p className="favicon-copy-status" role="status" aria-live="polite">
                  {copyStatus === 'copied' ? t('favicon.snippetCopied') : ''}
                </p>
                {copyStatus === 'error' && (
                  <p className="notice notice-danger favicon-copy-error" role="alert">
                    <CircleAlert size={15} strokeWidth={2} aria-hidden="true" />
                    <span>{t('favicon.copyError')}</span>
                  </p>
                )}
              </div>
            </div>
          ) : (
            <div className="favicon-empty glass-inset">
              <span className="favicon-empty-icon" aria-hidden="true">
                <AppWindow size={30} strokeWidth={1.5} />
              </span>
              <p className="favicon-empty-title">{t('favicon.emptyTitle')}</p>
              <p className="favicon-empty-body">{t('favicon.emptyBody')}</p>
            </div>
          )}
        </div>
      </div>

      <p className="notice notice-info favicon-notice">
        <Info size={15} strokeWidth={1.9} aria-hidden="true" />
        <span>{t('favicon.notice')}</span>
      </p>
    </section>
  );
}

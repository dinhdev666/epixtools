import {
  Archive,
  ArrowRight,
  Check,
  ChevronDown,
  CircleAlert,
  Download,
  ImageOff,
  ImagePlus,
  LoaderCircle,
  Minus,
  SlidersHorizontal,
  Upload,
  X,
  Zap,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, DragEvent } from 'react';
import type { Messages, TranslationKey } from '@/i18n/en';
import { createTranslator } from '@/i18n/translate';
import type { Translator } from '@/i18n/translate';
import { downloadBlob } from '@/lib/download';
import {
  DEFAULT_COMPRESS_SETTINGS,
  QUALITY_MAX,
  QUALITY_MIN,
  WIDTH_OPTIONS,
  ZIPPED_IMAGES_FILENAME,
  buildResultsZip,
  compressImage,
  downloadCompressedImage,
  formatBytes,
  validateIncomingFiles,
} from '@/lib/compress/core';
import { computeSavings } from '@/lib/compress/format';
import { dedupeFilenames } from '@/lib/compress/names';
import { CompressError } from '@/lib/compress/types';
import type {
  CompressResult,
  CompressSettings,
  OutputFormat,
} from '@/lib/compress/types';

interface ImageCompressorProps {
  locale: string;
  messages: Messages;
}

type FileStatus = 'pending' | 'working' | 'done' | 'failed';

interface BatchFile {
  id: string;
  file: File;
  previewUrl: string;
  previewFailed: boolean;
  result: CompressResult | null;
  status: FileStatus;
  errorText: string | null;
}

const FORMAT_ORDER: readonly OutputFormat[] = ['webp', 'jpeg', 'png'];

const FORMAT_LABELS: Record<OutputFormat, TranslationKey> = {
  webp: 'compress.formatWebp',
  jpeg: 'compress.formatJpeg',
  png: 'compress.formatPng',
};

const FORMAT_HINTS: Record<OutputFormat, TranslationKey> = {
  webp: 'compress.formatHintWebp',
  jpeg: 'compress.formatHintJpeg',
  png: 'compress.formatHintPng',
};

const INPUT_ACCEPT = 'image/jpeg,image/png,image/webp';

function failureMessage(error: unknown, formatLabel: string, t: Translator): string {
  if (error instanceof CompressError) {
    if (error.code === 'format') {
      return t('compress.errorFormat', { format: formatLabel });
    }
    if (error.code === 'decode') return t('compress.errorDecode');
  }
  return t('compress.errorGeneric');
}

function yieldToBrowser(): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, 16);
  });
}

export default function ImageCompressor({ locale, messages }: ImageCompressorProps) {
  const t = useMemo(() => createTranslator(messages), [messages]);
  const inputRef = useRef<HTMLInputElement>(null);
  const urlsRef = useRef<Set<string>>(new Set());
  const idRef = useRef(0);

  const [files, setFiles] = useState<BatchFile[]>([]);
  const [settings, setSettings] = useState<CompressSettings>(DEFAULT_COMPRESS_SETTINGS);
  const [isDragging, setIsDragging] = useState(false);
  const [isCompressing, setIsCompressing] = useState(false);
  const [notices, setNotices] = useState<string[]>([]);
  const [zipBusy, setZipBusy] = useState(false);
  const [zipError, setZipError] = useState<TranslationKey | null>(null);

  useEffect(() => {
    const urls = urlsRef.current;
    return () => {
      urls.forEach((url) => URL.revokeObjectURL(url));
      urls.clear();
    };
  }, []);

  const controlsLocked = isCompressing || zipBusy;
  const hasFiles = files.length > 0;

  const doneEntries = files.flatMap((item) =>
    item.status === 'done' && item.result ? [{ item, result: item.result }] : [],
  );
  const doneCount = doneEntries.length;
  const uniqueNames = dedupeFilenames(doneEntries.map((entry) => entry.result.filename));
  const nameById = new Map<string, string>(
    doneEntries.map((entry, index) => [entry.item.id, uniqueNames[index]!]),
  );
  const totalOriginal = doneEntries.reduce((sum, entry) => sum + entry.result.originalBytes, 0);
  const totalOutput = doneEntries.reduce((sum, entry) => sum + entry.result.outputBytes, 0);
  const savings = computeSavings(totalOriginal, totalOutput);
  const allDone = hasFiles && files.every((item) => item.status === 'done');
  const qualityProgress = ((settings.quality - QUALITY_MIN) / (QUALITY_MAX - QUALITY_MIN)) * 100;
  const numberFormatter = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 });

  function nextId(): string {
    idRef.current += 1;
    return `epix-image-${idRef.current}-${Date.now()}`;
  }

  function addFiles(incoming: File[]) {
    if (controlsLocked || incoming.length === 0) return;
    const { accepted, rejected } = validateIncomingFiles(files.length, incoming);
    const messagesToShow: string[] = [];
    let limitNoted = false;
    for (const item of rejected) {
      if (item.reason === 'limit') {
        if (!limitNoted) {
          messagesToShow.push(t('compress.errorLimit'));
          limitNoted = true;
        }
      } else if (item.reason === 'type') {
        messagesToShow.push(t('compress.errorType', { name: item.file.name }));
      } else {
        messagesToShow.push(t('compress.errorSize', { name: item.file.name }));
      }
    }
    setNotices(messagesToShow);
    setZipError(null);
    if (accepted.length === 0) return;

    const nextItems: BatchFile[] = accepted.map((file) => {
      const previewUrl = URL.createObjectURL(file);
      urlsRef.current.add(previewUrl);
      return {
        id: nextId(),
        file,
        previewUrl,
        previewFailed: false,
        result: null,
        status: 'pending',
        errorText: null,
      };
    });
    setFiles((previous) => [...previous, ...nextItems]);
  }

  function handleInputChange(incoming: FileList | null) {
    if (incoming) addFiles(Array.from(incoming));
    if (inputRef.current) inputRef.current.value = '';
  }

  function openPicker() {
    if (!controlsLocked) inputRef.current?.click();
  }

  function handleDragOver(event: DragEvent<HTMLButtonElement>) {
    event.preventDefault();
    if (controlsLocked) return;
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
    if (controlsLocked) return;
    const dropped = Array.from(event.dataTransfer.files);
    if (dropped.length > 0) addFiles(dropped);
  }

  function resetResults() {
    setFiles((previous) =>
      previous.map((item) => ({
        ...item,
        status: 'pending',
        result: null,
        errorText: null,
      })),
    );
    setZipError(null);
  }

  function patchSettings(patch: Partial<CompressSettings>) {
    if (controlsLocked) return;
    setSettings((previous) => ({ ...previous, ...patch }));
    resetResults();
  }

  function handleRemove(id: string) {
    if (controlsLocked) return;
    const target = files.find((item) => item.id === id);
    if (target) {
      URL.revokeObjectURL(target.previewUrl);
      urlsRef.current.delete(target.previewUrl);
    }
    setFiles((previous) => previous.filter((item) => item.id !== id));
    setZipError(null);
  }

  async function handleCompress() {
    if (controlsLocked) return;
    const targets = files.filter((item) => item.status !== 'done');
    if (targets.length === 0) return;
    const settingsSnapshot = settings;
    const formatLabel = t(FORMAT_LABELS[settingsSnapshot.format]);
    setIsCompressing(true);
    setZipError(null);

    for (const target of targets) {
      const itemId = target.id;
      setFiles((previous) =>
        previous.map((item) =>
          item.id === itemId
            ? { ...item, status: 'working', result: null, errorText: null }
            : item,
        ),
      );
      await yieldToBrowser();
      try {
        const result = await compressImage(target.file, settingsSnapshot);
        setFiles((previous) =>
          previous.map((item) =>
            item.id === itemId
              ? { ...item, status: 'done', result, errorText: null }
              : item,
          ),
        );
      } catch (error) {
        const errorText = failureMessage(error, formatLabel, t);
        setFiles((previous) =>
          previous.map((item) =>
            item.id === itemId
              ? { ...item, status: 'failed', result: null, errorText, previewFailed: true }
              : item,
          ),
        );
      }
    }
    setIsCompressing(false);
  }

  function handleDownloadOne(item: BatchFile) {
    if (!item.result) return;
    downloadCompressedImage({
      ...item.result,
      filename: nameById.get(item.id) ?? item.result.filename,
    });
  }

  async function handleZipDownload() {
    if (controlsLocked || doneEntries.length === 0) return;
    setZipBusy(true);
    setZipError(null);
    try {
      const entries = doneEntries.map(({ item, result }) => ({
        filename: nameById.get(item.id) ?? result.filename,
        blob: result.blob,
      }));
      const blob = await buildResultsZip(entries);
      downloadBlob(blob, ZIPPED_IMAGES_FILENAME);
    } catch {
      setZipError('compress.zipError');
    } finally {
      setZipBusy(false);
    }
  }

  return (
    <div
      className="studio glass-strong compressor-studio"
      role="region"
      aria-label={t('tool.compress.name')}
    >
      <input
        ref={inputRef}
        type="file"
        accept={INPUT_ACCEPT}
        multiple
        hidden
        onChange={(event) => handleInputChange(event.target.files)}
      />

      <button
        type="button"
        className={`dropzone${hasFiles ? ' is-compact' : ''}${isDragging ? ' is-dragging' : ''}`}
        onClick={openPicker}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        onDragEnd={() => setIsDragging(false)}
        disabled={controlsLocked}
      >
        {hasFiles ? (
          <>
            <span className="dropzone-icon" aria-hidden="true">
              <Upload size={19} strokeWidth={1.9} />
            </span>
            <span className="dropzone-compact-label">
              <strong>{isDragging ? t('compress.dropActive') : t('compress.addMore')}</strong>
              <span>{t('compress.dropHint')}</span>
            </span>
            <span className="dropzone-compact-cta" aria-hidden="true">
              <ImagePlus size={15} strokeWidth={1.9} />
              {t('compress.choose')}
            </span>
          </>
        ) : (
          <>
            <span className="dropzone-icon" aria-hidden="true">
              <Upload size={27} strokeWidth={1.65} />
            </span>
            <span className="dropzone-title">
              {isDragging ? t('compress.dropActive') : t('compress.dropTitle')}
            </span>
            <span className="dropzone-or">{t('compress.dropOr')}</span>
            <span className="btn btn-primary dropzone-cta">
              <ImagePlus size={17} strokeWidth={1.9} aria-hidden="true" />
              {t('compress.choose')}
            </span>
            <span className="dropzone-hint">{t('compress.dropHint')}</span>
          </>
        )}
      </button>

      {notices.length > 0 && (
        <div className="compress-notices" role="alert">
          {notices.map((message, index) => (
            <p key={`${index}-${message}`} className="notice notice-danger">
              <CircleAlert size={15} strokeWidth={2} aria-hidden="true" />
              <span>{message}</span>
            </p>
          ))}
        </div>
      )}

      {hasFiles && (
        <div className="compress-layout">
          <aside className="compress-settings glass-inset" aria-label={t('compress.settingsTitle')}>
            <h2 className="settings-heading">
              <SlidersHorizontal size={17} strokeWidth={1.9} aria-hidden="true" />
              {t('compress.settingsTitle')}
            </h2>

            <div className="setting">
              <div className="setting-label-row">
                <label className="setting-label" htmlFor="compress-quality">
                  {t('compress.qualityLabel')}
                </label>
                <span className="setting-value" dir="ltr">
                  {numberFormatter.format(settings.quality)}%
                </span>
              </div>
              <input
                id="compress-quality"
                className="range"
                type="range"
                min={QUALITY_MIN}
                max={QUALITY_MAX}
                step={1}
                value={settings.quality}
                disabled={controlsLocked || settings.format === 'png'}
                style={{ '--range-progress': `${qualityProgress}%` } as CSSProperties}
                onChange={(event) => patchSettings({ quality: Number(event.target.value) })}
              />
              <p className="setting-hint">
                {settings.format === 'png'
                  ? t('compress.formatHintPng')
                  : t('compress.qualityHint')}
              </p>
            </div>

            <div className="setting">
              <label className="setting-label" htmlFor="compress-width">
                {t('compress.widthLabel')}
              </label>
              <div className="select-wrap">
                <select
                  id="compress-width"
                  className="field-select"
                  value={settings.maxWidth === null ? 'original' : String(settings.maxWidth)}
                  disabled={controlsLocked}
                  onChange={(event) =>
                    patchSettings({
                      maxWidth:
                        event.target.value === 'original'
                          ? null
                          : Number(event.target.value),
                    })
                  }
                >
                  {WIDTH_OPTIONS.map((width) => (
                    <option key={width ?? 'original'} value={width === null ? 'original' : String(width)}>
                      {width === null
                        ? t('compress.widthOriginal')
                        : `${numberFormatter.format(width)} px`}
                    </option>
                  ))}
                </select>
                <ChevronDown size={16} strokeWidth={1.9} aria-hidden="true" />
              </div>
              <p className="setting-hint">{t('compress.widthHint')}</p>
            </div>

            <div className="setting">
              <span className="setting-label" id="compress-format-label">
                {t('compress.formatLabel')}
              </span>
              <div
                className="segmented segmented-fill"
                role="group"
                aria-labelledby="compress-format-label"
              >
                {FORMAT_ORDER.map((format) => (
                  <button
                    key={format}
                    type="button"
                    className="segmented-option"
                    aria-pressed={settings.format === format}
                    disabled={controlsLocked}
                    onClick={() => {
                      if (settings.format !== format) patchSettings({ format });
                    }}
                  >
                    {t(FORMAT_LABELS[format])}
                  </button>
                ))}
              </div>
              <p className="setting-hint">{t(FORMAT_HINTS[settings.format])}</p>
            </div>

            <button
              type="button"
              className="btn btn-primary compress-action"
              disabled={controlsLocked || allDone}
              aria-busy={isCompressing}
              onClick={handleCompress}
            >
              {isCompressing ? (
                <LoaderCircle className="spin" size={17} strokeWidth={2} aria-hidden="true" />
              ) : allDone ? (
                <Check size={17} strokeWidth={2.1} aria-hidden="true" />
              ) : (
                <Zap size={17} strokeWidth={1.9} aria-hidden="true" />
              )}
              {isCompressing
                ? t('compress.actionBusy')
                : allDone
                  ? t('compress.actionDone')
                  : t('compress.action')}
            </button>
          </aside>

          <div className="compress-results">
            {doneCount > 0 && (
              <div className="result-head">
                <div className="result-summary">
                  <span className="summary-ring" aria-hidden="true">
                    {savings.savedBytes > 0 ? (
                      <Minus size={22} strokeWidth={1.9} />
                    ) : (
                      <Check size={21} strokeWidth={2} />
                    )}
                  </span>
                  <div>
                    <p className="summary-title">
                      {savings.savedBytes > 0
                        ? t('compress.summarySaved', {
                            percent: numberFormatter.format(savings.savedPercent),
                          })
                        : t('compress.summaryNone')}
                    </p>
                    <p className="summary-detail">
                      {savings.savedBytes > 0
                        ? t('compress.summaryDetail', {
                            saved: formatBytes(savings.savedBytes, locale),
                            done: numberFormatter.format(doneCount),
                            count: numberFormatter.format(files.length),
                          })
                        : t('compress.summaryNoneDetail', {
                            count: numberFormatter.format(doneCount),
                          })}
                    </p>
                  </div>
                </div>
                <div className="result-actions">
                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={controlsLocked}
                    aria-busy={zipBusy}
                    onClick={handleZipDownload}
                  >
                    {zipBusy ? (
                      <LoaderCircle className="spin" size={16} strokeWidth={2} aria-hidden="true" />
                    ) : (
                      <Archive size={16} strokeWidth={1.9} aria-hidden="true" />
                    )}
                    {zipBusy ? t('compress.zipBuilding') : t('compress.downloadAll')}
                  </button>
                </div>
              </div>
            )}

            {zipError && (
              <p className="notice notice-danger" role="alert">
                <CircleAlert size={15} strokeWidth={2} aria-hidden="true" />
                <span>{t(zipError)}</span>
              </p>
            )}

            <ul className="file-list">
              {files.map((item) => {
                const result = item.result;
                const savedNumber =
                  result && result.savedPercent > 0
                    ? numberFormatter.format(result.savedPercent)
                    : null;
                const downloadName = nameById.get(item.id) ?? result?.filename ?? item.file.name;
                return (
                  <li key={item.id} className="file-row glass-inset">
                    {item.previewFailed ? (
                      <span className="file-thumb file-thumb-fallback" aria-hidden="true">
                        <ImageOff size={20} strokeWidth={1.7} />
                      </span>
                    ) : (
                      <img
                        className="file-thumb"
                        src={item.previewUrl}
                        alt=""
                        draggable={false}
                        onError={() => {
                          setFiles((previous) =>
                            previous.map((file) =>
                              file.id === item.id && !file.previewFailed
                                ? { ...file, previewFailed: true }
                                : file,
                            ),
                          );
                        }}
                      />
                    )}
                    <div className="file-info">
                      <div className="file-title-row">
                        <span className="file-name" title={item.file.name}>
                          {item.file.name}
                        </span>
                        {savedNumber && (
                          <span className="file-saving" dir="ltr">
                            −{savedNumber}%
                          </span>
                        )}
                      </div>
                      <div className="file-meta">
                        {item.status === 'pending' && (
                          <>
                            <span>{formatBytes(item.file.size, locale)}</span>
                            <span className="meta-note">{t('compress.statusPending')}</span>
                          </>
                        )}
                        {item.status === 'working' && (
                          <span className="meta-working" role="status">
                            <LoaderCircle
                              className="spin"
                              size={12}
                              strokeWidth={2}
                              aria-hidden="true"
                            />
                            {t('compress.statusWorking')}
                          </span>
                        )}
                        {item.status === 'failed' && (
                          <span className="meta-failed" role="alert">
                            <CircleAlert size={13} strokeWidth={2} aria-hidden="true" />
                            {item.errorText ?? t('compress.errorGeneric')}
                          </span>
                        )}
                        {item.status === 'done' && result && (
                          <>
                            <span className="meta-savings">
                              <span>{formatBytes(result.originalBytes, locale)}</span>
                              <ArrowRight
                                className="flip-rtl file-arrow"
                                size={12}
                                strokeWidth={2}
                                aria-hidden="true"
                              />
                              <span className="size-after">
                                {formatBytes(result.outputBytes, locale)}
                              </span>
                            </span>
                            <span className="meta-detail">
                              <span className="meta-dims" dir="ltr">
                                {numberFormatter.format(result.width)} ×{' '}
                                {numberFormatter.format(result.height)}
                              </span>
                              <span className="meta-note">
                                {result.keptOriginal
                                  ? t('compress.statusKept')
                                  : result.savedPercent > 0
                                    ? t('compress.statusDone')
                                    : t('compress.noSavings')}
                              </span>
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                    <div className="file-actions">
                      {item.status === 'done' && result && (
                        <button
                          type="button"
                          className="btn-icon is-download"
                          aria-label={t('compress.downloadAria', { name: downloadName })}
                          title={t('compress.downloadAria', { name: downloadName })}
                          disabled={controlsLocked}
                          onClick={() => handleDownloadOne(item)}
                        >
                          <Download size={16} strokeWidth={1.9} aria-hidden="true" />
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn-icon"
                        aria-label={t('compress.removeAria', { name: item.file.name })}
                        title={t('compress.removeAria', { name: item.file.name })}
                        disabled={controlsLocked}
                        onClick={() => handleRemove(item.id)}
                      >
                        <X size={16} strokeWidth={1.9} aria-hidden="true" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}

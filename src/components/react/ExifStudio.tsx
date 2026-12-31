import {
  Camera,
  CircleAlert,
  Download,
  Eye,
  ImagePlus,
  Info,
  LoaderCircle,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent, DragEvent, SubmitEvent } from 'react';
import type { Messages, TranslationKey } from '@/i18n/en';
import { createTranslator } from '@/i18n/translate';
import { formatBytes } from '@/lib/compress/format';
import { downloadBlob } from '@/lib/download';
import { readExifFields } from '@/lib/exif/exif';
import type { ExifField, ExifFieldId } from '@/lib/exif/exif';
import { StripError, stripImageMetadata } from '@/lib/exif/strip';
import type { StripResult } from '@/lib/exif/strip';
import { decodeImageFile, validateRasterFile } from '@/lib/image/io';
import type { DecodedImage, ImageFormat } from '@/lib/image/io';
import { detectImageFormat } from '@/lib/image/format';
import '@/styles/tool-kit.css';

interface ExifStudioProps {
  locale: string;
  messages: Messages;
}

interface ExifSource {
  file: File;
  previewUrl: string;
  format: ImageFormat;
  width: number;
  height: number;
  size: number;
  fields: ExifField[];
}

interface CleanResult {
  data: StripResult;
  previewUrl: string;
}

const FORMAT_LABELS: Record<ImageFormat, TranslationKey> = {
  webp: 'compress.formatWebp',
  jpeg: 'compress.formatJpeg',
  png: 'compress.formatPng',
};

const FIELD_KEYS: Record<ExifFieldId, TranslationKey> = {
  camera: 'exif.fieldCamera',
  lens: 'exif.fieldLens',
  dateTaken: 'exif.fieldDateTaken',
  exposure: 'exif.fieldExposure',
  aperture: 'exif.fieldAperture',
  iso: 'exif.fieldIso',
  focalLength: 'exif.fieldFocalLength',
  software: 'exif.fieldSoftware',
  gps: 'exif.fieldGps',
};

const INPUT_ACCEPT = 'image/jpeg,image/png,image/webp';

export default function ExifStudio({ locale, messages }: ExifStudioProps) {
  const t = useMemo(() => createTranslator(messages), [messages]);
  const numbers = useMemo(
    () => new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }),
    [locale],
  );
  const inputRef = useRef<HTMLInputElement>(null);
  const mountedRef = useRef(true);
  const sourceUrlRef = useRef<string | null>(null);
  const resultUrlRef = useRef<string | null>(null);
  const loadSeqRef = useRef(0);
  const jobSeqRef = useRef(0);

  const [source, setSource] = useState<ExifSource | null>(null);
  const [result, setResult] = useState<CleanResult | null>(null);
  const [isDecoding, setIsDecoding] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [fileError, setFileError] = useState<TranslationKey | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      loadSeqRef.current += 1;
      jobSeqRef.current += 1;
      if (sourceUrlRef.current) {
        URL.revokeObjectURL(sourceUrlRef.current);
        sourceUrlRef.current = null;
      }
      if (resultUrlRef.current) {
        URL.revokeObjectURL(resultUrlRef.current);
        resultUrlRef.current = null;
      }
    };
  }, []);

  const controlsLocked = isBusy || isDecoding;

  function clearResult() {
    if (resultUrlRef.current) {
      URL.revokeObjectURL(resultUrlRef.current);
      resultUrlRef.current = null;
    }
    setResult(null);
    setActionError(null);
  }

  function openPicker() {
    if (controlsLocked) return;
    inputRef.current?.click();
  }

  async function loadFile(file: File) {
    if (controlsLocked) return;
    const check = validateRasterFile(file);
    if (check !== 'ok') {
      setFileError(check === 'type' ? 'exif.errorType' : 'exif.errorSize');
      return;
    }
    const format = detectImageFormat(file);
    if (!format) {
      setFileError('exif.errorType');
      return;
    }
    const seq = loadSeqRef.current + 1;
    loadSeqRef.current = seq;
    setFileError(null);
    setIsDecoding(true);
    try {
      let bytes: Uint8Array;
      try {
        bytes = new Uint8Array(await file.arrayBuffer());
      } catch {
        if (mountedRef.current && seq === loadSeqRef.current) setFileError('exif.errorRead');
        return;
      }
      const fields = readExifFields(bytes);
      let decoded: DecodedImage;
      try {
        decoded = await decodeImageFile(file);
      } catch {
        if (mountedRef.current && seq === loadSeqRef.current) setFileError('exif.errorDecode');
        return;
      }
      let width: number;
      let height: number;
      try {
        width = decoded.width;
        height = decoded.height;
      } finally {
        decoded.release();
      }
      if (!mountedRef.current || seq !== loadSeqRef.current) return;
      const previewUrl = URL.createObjectURL(file);
      const previousUrl = sourceUrlRef.current;
      sourceUrlRef.current = previewUrl;
      clearResult();
      setSource({ file, previewUrl, format, width, height, size: file.size, fields });
      if (previousUrl) URL.revokeObjectURL(previousUrl);
    } finally {
      if (mountedRef.current && seq === loadSeqRef.current) setIsDecoding(false);
    }
  }

  function handleFileInput(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0] ?? null;
    input.value = '';
    if (file) void loadFile(file);
  }

  function handleDragOver(event: DragEvent<HTMLButtonElement>) {
    event.preventDefault();
    if (controlsLocked) return;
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
    if (controlsLocked) return;
    const file = event.dataTransfer.files[0] ?? null;
    if (file) void loadFile(file);
  }

  function actionMessage(error: unknown, formatLabel: string): string {
    if (error instanceof StripError) {
      if (error.code === 'type') return t('exif.errorType');
      if (error.code === 'size') return t('exif.errorSize');
      if (error.code === 'decode') return t('exif.errorDecode');
      if (error.code === 'read') return t('exif.errorRead');
      if (error.code === 'format') return t('exif.errorFormat', { format: formatLabel });
    }
    return t('exif.errorGeneric');
  }

  async function handleRun(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (controlsLocked || !source) return;
    const runId = jobSeqRef.current + 1;
    jobSeqRef.current = runId;
    const requestedFormatLabel = t(FORMAT_LABELS[source.format]);
    clearResult();
    setIsBusy(true);
    try {
      const data = await stripImageMetadata(source.file);
      if (!mountedRef.current || runId !== jobSeqRef.current) return;
      const previewUrl = URL.createObjectURL(data.blob);
      if (resultUrlRef.current) URL.revokeObjectURL(resultUrlRef.current);
      resultUrlRef.current = previewUrl;
      setResult({ data, previewUrl });
    } catch (error) {
      if (!mountedRef.current || runId !== jobSeqRef.current) return;
      setActionError(actionMessage(error, requestedFormatLabel));
    } finally {
      if (mountedRef.current && runId === jobSeqRef.current) setIsBusy(false);
    }
  }

  function handleDownload() {
    if (controlsLocked || !result) return;
    downloadBlob(result.data.blob, result.data.filename);
  }

  const hasGps = source?.fields.some((field) => field.id === 'gps') ?? false;
  const sourceFormatLabel = source ? t(FORMAT_LABELS[source.format]) : '';
  const statusText = isBusy
    ? t('exif.actionBusy')
    : result
      ? t('exif.cleanMeta', {
          format: t(FORMAT_LABELS[result.data.format]),
          width: numbers.format(result.data.width),
          height: numbers.format(result.data.height),
          original: formatBytes(result.data.originalBytes, locale),
          output: formatBytes(result.data.outputBytes, locale),
        })
      : '';

  return (
    <section className="studio glass-strong kit-studio exif-studio" aria-label={t('tool.exif.name')}>
      <input
        ref={inputRef}
        className="kit-file-input"
        type="file"
        accept={INPUT_ACCEPT}
        tabIndex={-1}
        aria-label={t('exif.chooseImage')}
        onChange={handleFileInput}
      />
      <div className="kit-layout is-wide-controls">
        <form className="kit-controls glass-inset" onSubmit={handleRun} noValidate>
          {source ? (
            <div className="kit-file-card">
              <div className="kit-file-row">
                <img className="kit-thumb" src={source.previewUrl} alt="" />
                <div className="kit-file-meta">
                  <p className="kit-file-name" title={source.file.name} dir="auto">
                    {source.file.name}
                  </p>
                  <p className="kit-file-size">
                    {t('exif.fileMeta', {
                      format: sourceFormatLabel,
                      width: numbers.format(source.width),
                      height: numbers.format(source.height),
                      size: formatBytes(source.size, locale),
                    })}
                  </p>
                </div>
              </div>
              <button
                type="button"
                className="btn btn-secondary btn-sm kit-file-change"
                onClick={openPicker}
                disabled={controlsLocked}
              >
                <ImagePlus size={15} strokeWidth={1.9} aria-hidden="true" />
                {t('exif.changeImage')}
              </button>
            </div>
          ) : (
            <button
              type="button"
              className={`kit-dropzone${isDragging ? ' is-dragging' : ''}`}
              onClick={openPicker}
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
              disabled={controlsLocked}
            >
              <span className="kit-dropzone-icon" aria-hidden="true">
                {isDecoding ? (
                  <LoaderCircle className="spin" size={26} strokeWidth={1.8} />
                ) : (
                  <Camera size={26} strokeWidth={1.8} />
                )}
              </span>
              <span className="kit-dropzone-copy">
                <span className="kit-dropzone-title">{t('exif.dropTitle')}</span>
                <span className="kit-dropzone-hint">{t('exif.imageHint')}</span>
              </span>
              <span className="btn btn-primary btn-sm kit-choose" aria-hidden="true">
                {t('exif.chooseImage')}
              </span>
            </button>
          )}

          {source && (
            <>
              <section className="kit-meta-section" aria-labelledby="exif-metadata-title">
                <h3 id="exif-metadata-title" className="kit-section-title">
                  {t('exif.metadataTitle')}
                </h3>
                {source.fields.length > 0 ? (
                  <dl className="kit-meta-list">
                    {source.fields.map((field) => (
                      <div key={field.id} className="kit-meta-row">
                        <dt className="kit-meta-label">{t(FIELD_KEYS[field.id])}</dt>
                        <dd className="kit-meta-value" dir={field.id === 'gps' ? 'ltr' : 'auto'}>
                          {field.value}
                        </dd>
                      </div>
                    ))}
                  </dl>
                ) : (
                  <div className="kit-no-exif">
                    <p className="kit-no-exif-title">{t('exif.noExifTitle')}</p>
                    <p>
                      {source.format === 'jpeg'
                        ? t('exif.noExifJpeg')
                        : t('exif.noExifOther', { format: sourceFormatLabel })}
                    </p>
                  </div>
                )}
                {hasGps && (
                  <p className="notice notice-warning kit-notice" role="note">
                    <CircleAlert size={17} strokeWidth={2} aria-hidden="true" />
                    {t('exif.gpsPrivacy')}
                  </p>
                )}
              </section>

              <section className="kit-meta-section" aria-labelledby="exif-remove-title">
                <h3 id="exif-remove-title" className="kit-section-title">
                  {t('exif.removeTitle')}
                </h3>
                <p className="kit-remove-body">{t('exif.removeBody')}</p>
              </section>
            </>
          )}

          {fileError && (
            <div className="notice notice-danger kit-error-box" role="alert">
              <CircleAlert size={17} strokeWidth={2} aria-hidden="true" />
              <p>{t(fileError)}</p>
            </div>
          )}
          {actionError && (
            <div className="notice notice-danger kit-error-box" role="alert">
              <CircleAlert size={17} strokeWidth={2} aria-hidden="true" />
              <p>{actionError}</p>
            </div>
          )}

          <button
            type="submit"
            className="btn btn-primary kit-action"
            disabled={controlsLocked || !source}
          >
            {isBusy ? (
              <LoaderCircle className="spin" size={17} strokeWidth={2} aria-hidden="true" />
            ) : (
              <Eye size={17} strokeWidth={2} aria-hidden="true" />
            )}
            {isBusy ? t('exif.actionBusy') : t('exif.action')}
          </button>
        </form>

        <div className="kit-result glass-inset" aria-busy={isBusy}>
          <h2 className="kit-result-title">
            <Camera size={18} strokeWidth={1.9} aria-hidden="true" />
            {t('exif.cleanTitle')}
          </h2>
          {result ? (
            <>
              <div className="kit-preview">
                <img
                  className="kit-image-preview"
                  src={result.previewUrl}
                  alt={t('exif.cleanTitle')}
                />
              </div>
              <p className="kit-result-meta">
                {t('exif.cleanMeta', {
                  format: t(FORMAT_LABELS[result.data.format]),
                  width: numbers.format(result.data.width),
                  height: numbers.format(result.data.height),
                  original: formatBytes(result.data.originalBytes, locale),
                  output: formatBytes(result.data.outputBytes, locale),
                })}
              </p>
              <button
                type="button"
                className="btn btn-primary kit-action"
                onClick={handleDownload}
                disabled={isBusy}
              >
                <Download size={17} strokeWidth={2} aria-hidden="true" />
                {t('exif.download')}
              </button>
            </>
          ) : (
            <div className="kit-empty">
              <span className="kit-empty-icon" aria-hidden="true">
                {isBusy ? (
                  <LoaderCircle className="spin" size={24} strokeWidth={1.8} />
                ) : (
                  <Camera size={24} strokeWidth={1.8} />
                )}
              </span>
              <p className="kit-empty-title">{t('exif.emptyTitle')}</p>
              <p className="kit-empty-body">{t('exif.emptyBody')}</p>
            </div>
          )}
          <p className="kit-status" role="status" aria-live="polite">
            {statusText}
          </p>
        </div>
      </div>
      <p className="notice notice-warning kit-notice">
        <Info size={17} strokeWidth={2} aria-hidden="true" />
        {t('exif.notice')}
      </p>
    </section>
  );
}

import {
  CircleAlert,
  CircleCheck,
  Download,
  Image as ImageIcon,
  Info,
  LoaderCircle,
  Palette,
  Sparkles,
  Upload,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent, DragEvent } from 'react';
import type { Messages, TranslationKey } from '@/i18n/en';
import type { TranslationVars } from '@/i18n/translate';
import { createTranslator } from '@/i18n/translate';
import { downloadBlob } from '@/lib/download';
import {
  SvgPngError,
  parseSvgDimensions,
  sanitizeSvg,
  validateSvgFile,
} from '@/lib/svgpng/svgpng';
import type { SanitizedSvg, SvgDimensions } from '@/lib/svgpng/svgpng';
import { SVGPNG_FILENAME, rasterizeSvgToPng } from '@/lib/svgpng/export';
import ColorPicker from '@/components/ui/ColorPicker';
import '@/styles/tool-kit.css';
import '@/styles/tool-svgpng.css';

interface SvgPngStudioProps {
  locale: string;
  messages: Messages;
}

type StudioKey = TranslationKey | `svgpng.${string}` | `tool.svgpng.${string}`;
type Notice = { kind: 'success' | 'error'; key: StudioKey };

const WIDTH_OPTIONS = [256, 512, 1024, 2048] as const;

function svgErrorKey(error: unknown): StudioKey {
  if (error instanceof SvgPngError) {
    switch (error.code) {
      case 'empty':
        return 'svgpng.sourceErrorEmpty';
      case 'too-large':
        return 'svgpng.sourceErrorTooLarge';
      case 'not-svg':
        return 'svgpng.sourceErrorNotSvg';
      case 'malformed':
        return 'svgpng.sourceErrorMalformed';
      case 'size':
        return 'svgpng.errorSize';
      case 'color':
        return 'svgpng.errorColor';
      case 'decode':
        return 'svgpng.errorDecode';
      case 'encode':
        return 'svgpng.errorEncode';
    }
  }
  return 'svgpng.errorGeneric';
}

export default function SvgPngStudio({ locale, messages }: SvgPngStudioProps) {
  const t = useMemo(() => {
    const translate = createTranslator(messages);
    return (key: StudioKey, vars?: TranslationVars) => translate(key as TranslationKey, vars);
  }, [messages]);
  const numbers = useMemo(
    () => new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }),
    [locale],
  );
  const fileInputRef = useRef<HTMLInputElement>(null);
  const pngUrlRef = useRef<string | null>(null);

  const [source, setSource] = useState('');
  const [uploadedName, setUploadedName] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [fileError, setFileError] = useState<StudioKey | null>(null);
  const [width, setWidth] = useState<number>(512);
  const [transparent, setTransparent] = useState(false);
  const [background, setBackground] = useState('#ffffff');
  const [converting, setConverting] = useState(false);
  const [png, setPng] = useState<{
    blob: Blob;
    width: number;
    height: number;
    url: string;
  } | null>(null);
  const [convertError, setConvertError] = useState<StudioKey | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);

  const sanitized = useMemo<{
    result: SanitizedSvg | null;
    dims: SvgDimensions | null;
    error: StudioKey | null;
  }>(() => {
    if (source.trim().length === 0) return { result: null, dims: null, error: null };
    try {
      const result = sanitizeSvg(source);
      return { result, dims: parseSvgDimensions(result.svg), error: null };
    } catch (error) {
      return { result: null, dims: null, error: svgErrorKey(error) };
    }
  }, [source]);

  useEffect(() => {
    return () => {
      if (pngUrlRef.current) URL.revokeObjectURL(pngUrlRef.current);
      pngUrlRef.current = null;
    };
  }, []);

  function clearOutput() {
    if (pngUrlRef.current) URL.revokeObjectURL(pngUrlRef.current);
    pngUrlRef.current = null;
    setPng(null);
    setConvertError(null);
    setNotice(null);
  }

  function handleSourceChange(value: string) {
    setSource(value);
    setUploadedName(null);
    setFileError(null);
    clearOutput();
  }

  async function handleFile(file: File) {
    setFileError(null);
    const verdict = validateSvgFile(file);
    if (verdict === 'type') {
      setFileError('svgpng.fileErrorType');
      return;
    }
    if (verdict === 'size') {
      setFileError('svgpng.fileErrorSize');
      return;
    }
    try {
      const text = await file.text();
      setSource(text);
      setUploadedName(file.name);
      setFileError(null);
      clearOutput();
    } catch {
      setFileError('svgpng.fileErrorRead');
    }
  }

  function handleFileInput(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (file) void handleFile(file);
  }

  function openFilePicker() {
    fileInputRef.current?.click();
  }

  function handleDragOver(event: DragEvent<HTMLButtonElement>) {
    event.preventDefault();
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
    const file = event.dataTransfer.files[0];
    if (file) void handleFile(file);
  }

  function chooseWidth(next: number) {
    if (next === width) return;
    setWidth(next);
    clearOutput();
  }

  async function handleConvert() {
    if (!sanitized.result || converting) return;
    setConverting(true);
    clearOutput();
    try {
      const raster = await rasterizeSvgToPng(source, {
        width,
        background: transparent ? null : background,
      });
      const url = URL.createObjectURL(raster.blob);
      pngUrlRef.current = url;
      setPng({ blob: raster.blob, width: raster.width, height: raster.height, url });
      setNotice({ kind: 'success', key: 'svgpng.converted' });
    } catch (error) {
      clearOutput();
      setConvertError(svgErrorKey(error));
    } finally {
      setConverting(false);
    }
  }

  function handleDownload() {
    if (!png) return;
    downloadBlob(png.blob, SVGPNG_FILENAME);
    setNotice({ kind: 'success', key: 'svgpng.downloaded' });
  }

  const result = sanitized.result;
  const dims = sanitized.dims;
  const canConvert = result !== null && !converting;
  const removedTotal = result
    ? result.removedElements.length + result.removedAttributes
    : 0;
  const statusText = notice
    ? t(notice.key)
    : png
      ? t('svgpng.pngReady', {
          width: numbers.format(png.width),
          height: numbers.format(png.height),
        })
      : '';

  return (
    <section
      className="studio glass-strong kit-studio svgpng-studio"
      aria-label={t('svgpng.builderLabel')}
    >
      <div className="kit-layout is-wide-controls">
        <div className="kit-controls glass-inset">
          <div className="kit-field">
            <span className="field-label">{t('svgpng.uploadLabel')}</span>
            <button
              type="button"
              className={`kit-dropzone svgpng-dropzone${isDragging ? ' is-dragging' : ''}`}
              onClick={openFilePicker}
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
              onDragEnd={() => setIsDragging(false)}
            >
              <span className="kit-dropzone-icon" aria-hidden="true">
                <Upload size={24} strokeWidth={1.7} />
              </span>
              <span className="kit-dropzone-copy">
                <span className="kit-dropzone-title">{t('svgpng.dropTitle')}</span>
                <span className="kit-dropzone-hint">{t('svgpng.dropHint')}</span>
              </span>
              <span className="btn btn-primary btn-sm kit-choose">
                {t('svgpng.uploadCta')}
              </span>
            </button>
            <input
              ref={fileInputRef}
              className="kit-file-input"
              type="file"
              accept=".svg,image/svg+xml"
              tabIndex={-1}
              aria-hidden="true"
              onChange={handleFileInput}
            />
            {uploadedName && (
              <p className="svgpng-filename" dir="auto">
                {t('svgpng.loadedFile', { name: uploadedName })}
              </p>
            )}
            {fileError && (
              <p className="field-error" role="alert">
                <CircleAlert size={14} strokeWidth={2} aria-hidden="true" />
                {t(fileError)}
              </p>
            )}
          </div>

          <div className="kit-field">
            <label className="field-label" htmlFor="svgpng-source">
              {t('svgpng.sourceLabel')}
            </label>
            <textarea
              id="svgpng-source"
              className="field-textarea kit-textarea svgpng-source"
              rows={8}
              dir="ltr"
              spellCheck={false}
              autoComplete="off"
              placeholder={t('svgpng.sourcePlaceholder')}
              aria-invalid={sanitized.error !== null}
              aria-describedby="svgpng-source-hint"
              value={source}
              onChange={(event) => handleSourceChange(event.currentTarget.value)}
            />
            <p id="svgpng-source-hint" className="field-hint kit-hint">
              {t('svgpng.sourceHint')}
            </p>
            {sanitized.error && (
              <p className="field-error" role="alert">
                <CircleAlert size={14} strokeWidth={2} aria-hidden="true" />
                {t(sanitized.error)}
              </p>
            )}
          </div>

          {result && (
            <p className="svgpng-sanitized" role="status">
              <CircleCheck size={15} strokeWidth={2} aria-hidden="true" />
              {removedTotal === 0
                ? t('svgpng.sanitizedClean')
                : t('svgpng.sanitizedSummary', {
                    elements: numbers.format(result.removedElements.length),
                    attributes: numbers.format(result.removedAttributes),
                  })}
            </p>
          )}

          <div className="control-section">
            <h2 className="control-heading">
              <Sparkles size={17} strokeWidth={1.9} aria-hidden="true" />
              {t('svgpng.outputTitle')}
            </h2>

            <div className="control-subsection">
              <span className="field-label" id="svgpng-width-label">
                {t('svgpng.widthLabel')}
              </span>
              <div
                className="segmented segmented-fill svgpng-widths"
                role="group"
                aria-labelledby="svgpng-width-label"
              >
                {WIDTH_OPTIONS.map((option) => (
                  <button
                    key={option}
                    type="button"
                    className="segmented-option"
                    aria-pressed={width === option}
                    disabled={converting}
                    onClick={() => chooseWidth(option)}
                  >
                    {t('svgpng.widthValue', { value: numbers.format(option) })}
                  </button>
                ))}
              </div>
            </div>

            <div className="control-subsection">
              <span className="field-label">
                <Palette size={14} strokeWidth={1.9} aria-hidden="true" />{' '}
                {t('svgpng.backgroundLabel')}
              </span>
              <label className="kit-check">
                <input
                  type="checkbox"
                  checked={transparent}
                  disabled={converting}
                  onChange={(event) => {
                    setTransparent(event.currentTarget.checked);
                    clearOutput();
                  }}
                />
                <span>{t('svgpng.transparentLabel')}</span>
              </label>
              <div className="color-row svgpng-color-row">
                <div className="color-field">
                  <ColorPicker
                    id="svgpng-color-background"
                    value={background}
                    label={t('svgpng.backgroundLabel')}
                    messages={messages}
                    disabled={transparent || converting}
                    onChange={(value) => {
                      setBackground(value.toLowerCase());
                      clearOutput();
                    }}
                  />
                  <span className="color-meta">
                    <span className="color-label">{t('svgpng.backgroundLabel')}</span>
                    <span className="color-hex" dir="ltr">
                      {transparent ? t('svgpng.transparentValue') : background}
                    </span>
                  </span>
                </div>
              </div>
              <p className="field-hint kit-hint">{t('svgpng.transparentHint')}</p>
            </div>

            {convertError && (
              <div className="notice notice-danger kit-error-box" role="alert">
                <CircleAlert size={17} strokeWidth={2} aria-hidden="true" />
                <p>{t(convertError)}</p>
              </div>
            )}

            <button
              type="button"
              className="btn btn-primary kit-action"
              disabled={!canConvert}
              aria-busy={converting}
              onClick={() => void handleConvert()}
            >
              {converting ? (
                <LoaderCircle className="spin" size={17} strokeWidth={2} aria-hidden="true" />
              ) : (
                <ImageIcon size={17} strokeWidth={1.9} aria-hidden="true" />
              )}
              {converting ? t('svgpng.converting') : t('svgpng.convert')}
            </button>
          </div>
        </div>

        <div className="kit-result glass-inset">
          <div className="svgpng-panel">
            <h2 className="kit-result-title">
              <ImageIcon size={18} strokeWidth={1.9} aria-hidden="true" />
              {t('svgpng.previewLabel')}
            </h2>
            {result && dims ? (
              <>
                <div
                  className="svgpng-preview"
                  role="img"
                  aria-label={t('svgpng.previewAlt')}
                  // Sanitizer output contains only allowlisted shapes, gradients, text and local styles.
                  dangerouslySetInnerHTML={{ __html: result.svg }}
                />
                <p className="svgpng-meta">
                  <span>{t('svgpng.dimensionsLabel')}</span>
                  <span dir="ltr">
                    {t('svgpng.dimensionsValue', {
                      width: numbers.format(Math.round(dims.width)),
                      height: numbers.format(Math.round(dims.height)),
                    })}
                  </span>
                </p>
              </>
            ) : sanitized.error ? (
              <div className="kit-error-box svgpng-empty" role="alert">
                <CircleAlert size={24} strokeWidth={1.8} aria-hidden="true" />
                <p>{t(sanitized.error)}</p>
              </div>
            ) : (
              <div className="kit-empty">
                <span className="kit-empty-icon" aria-hidden="true">
                  <ImageIcon size={26} strokeWidth={1.7} />
                </span>
                <p className="kit-empty-title">{t('svgpng.sourceEmptyTitle')}</p>
                <p className="kit-empty-body">{t('svgpng.sourceEmptyBody')}</p>
              </div>
            )}
            <p className="svgpng-note">{t('svgpng.sanitizedNote')}</p>
          </div>

          <div className="svgpng-panel svgpng-result-panel">
            <h2 className="kit-result-title">
              <Sparkles size={18} strokeWidth={1.9} aria-hidden="true" />
              {t('svgpng.pngTitle')}
            </h2>
            {png ? (
              <>
                <div className="svgpng-preview svgpng-preview-checker">
                  <img src={png.url} alt={t('svgpng.pngPreviewAlt')} />
                </div>
                <p className="svgpng-meta">
                  <span dir="ltr">
                    {t('svgpng.dimensionsValue', {
                      width: numbers.format(png.width),
                      height: numbers.format(png.height),
                    })}
                  </span>
                </p>
                <button type="button" className="btn btn-primary kit-action" onClick={handleDownload}>
                  <Download size={17} strokeWidth={1.9} aria-hidden="true" />
                  {t('svgpng.download')}
                </button>
              </>
            ) : (
              <div className="kit-empty">
                <span className="kit-empty-icon" aria-hidden="true">
                  <ImageIcon size={26} strokeWidth={1.7} />
                </span>
                <p className="kit-empty-title">{t('svgpng.pngEmptyTitle')}</p>
                <p className="kit-empty-body">{t('svgpng.pngEmptyBody')}</p>
              </div>
            )}
            {notice && (
              <p
                className={`notice ${notice.kind === 'success' ? 'notice-success' : 'notice-danger'} svgpng-notice`}
                role={notice.kind === 'error' ? 'alert' : 'status'}
              >
                {notice.kind === 'success' ? (
                  <CircleCheck size={15} strokeWidth={2} aria-hidden="true" />
                ) : (
                  <CircleAlert size={15} strokeWidth={2} aria-hidden="true" />
                )}
                {t(notice.key)}
              </p>
            )}
            <p className="kit-status" role="status" aria-live="polite">
              {statusText}
            </p>
          </div>
        </div>
      </div>

      <p className="notice notice-warning kit-notice">
        <Info size={17} strokeWidth={2} aria-hidden="true" />
        {t('svgpng.privacyNote')}
      </p>
    </section>
  );
}

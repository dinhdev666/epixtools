import {
  CircleAlert,
  Crop,
  Download,
  ImagePlus,
  LoaderCircle,
  Move,
  RotateCcw,
  SlidersHorizontal,
  Upload,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, DragEvent, PointerEvent as ReactPointerEvent } from 'react';
import type { Messages, TranslationKey } from '@/i18n/en';
import { createTranslator } from '@/i18n/translate';
import type { Translator } from '@/i18n/translate';
import { formatBytes } from '@/lib/compress/format';
import {
  applyCropAspect,
  clampCropRect,
  cropImageFile,
  fitAspectRect,
  moveCropRect,
  ratioForAspect,
  resizeCropRect,
} from '@/lib/crop/crop';
import type { CropAspect, CropHandle, CropRect, CropResult } from '@/lib/crop/crop';
import { downloadBlob } from '@/lib/download';
import { ImageError, decodeImageFile, validateRasterFile } from '@/lib/image/io';
import type { ImageFormat } from '@/lib/image/io';
import '@/styles/tool-crop.css';

interface CropStudioProps {
  locale: string;
  messages: Messages;
}

interface LoadedImage {
  file: File;
  previewUrl: string;
  width: number;
  height: number;
}

interface ResultView {
  data: CropResult;
  previewUrl: string;
}

interface DragState {
  mode: 'move' | 'resize';
  handle: CropHandle | null;
  pointerId: number;
  startX: number;
  startY: number;
  startRect: CropRect;
  displayedWidth: number;
  displayedHeight: number;
  naturalWidth: number;
  naturalHeight: number;
  ratio: number | null;
}

const FORMAT_ORDER: readonly ImageFormat[] = ['webp', 'jpeg', 'png'];
const FORMAT_LABELS: Record<ImageFormat, TranslationKey> = {
  webp: 'compress.formatWebp',
  jpeg: 'compress.formatJpeg',
  png: 'compress.formatPng',
};
const FORMAT_HINTS: Record<ImageFormat, TranslationKey> = {
  webp: 'compress.formatHintWebp',
  jpeg: 'compress.formatHintJpeg',
  png: 'compress.formatHintPng',
};
const ASPECT_OPTIONS: readonly { value: CropAspect; label: TranslationKey }[] = [
  { value: 'free', label: 'crop.aspectFree' },
  { value: 'original', label: 'crop.aspectOriginal' },
  { value: '1:1', label: 'crop.aspectSquare' },
  { value: '4:3', label: 'crop.aspectFourThree' },
  { value: '3:2', label: 'crop.aspectThreeTwo' },
  { value: '16:9', label: 'crop.aspectSixteenNine' },
];
const CROP_HANDLES: readonly CropHandle[] = ['nw', 'ne', 'sw', 'se'];
const INPUT_ACCEPT = 'image/jpeg,image/png,image/webp';
const QUALITY_MIN = 1;
const QUALITY_MAX = 100;
const DEFAULT_QUALITY = 90;
const DEFAULT_FORMAT: ImageFormat = 'webp';
const EMPTY_RECT: CropRect = { x: 0, y: 0, width: 0, height: 0 };

function actionErrorMessage(error: unknown, formatLabel: string, t: Translator): string {
  if (error instanceof ImageError) {
    if (error.code === 'format') return t('crop.errorFormat', { format: formatLabel });
    if (error.code === 'decode') return t('crop.errorDecode');
  }
  return t('crop.errorGeneric');
}

function clampNumber(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export default function CropStudio({ locale, messages }: CropStudioProps) {
  const t = useMemo(() => createTranslator(messages), [messages]);
  const numberFormatter = useMemo(
    () => new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }),
    [locale],
  );

  const inputRef = useRef<HTMLInputElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  const previewUrlRef = useRef<string | null>(null);
  const resultUrlRef = useRef<string | null>(null);
  const rectRef = useRef<CropRect>(EMPTY_RECT);
  const activeDragRef = useRef<(() => void) | null>(null);
  const mountedRef = useRef(true);
  const loadSeqRef = useRef(0);
  const jobSeqRef = useRef(0);

  const [image, setImage] = useState<LoadedImage | null>(null);
  const [rect, setRect] = useState<CropRect>(EMPTY_RECT);
  const [aspect, setAspect] = useState<CropAspect>('free');
  const [format, setFormat] = useState<ImageFormat>(DEFAULT_FORMAT);
  const [quality, setQuality] = useState(DEFAULT_QUALITY);
  const [result, setResult] = useState<ResultView | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [isDecoding, setIsDecoding] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [fileError, setFileError] = useState<TranslationKey | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    if (rootRef.current) rootRef.current.dataset.ready = 'true';
    return () => {
      mountedRef.current = false;
      loadSeqRef.current += 1;
      jobSeqRef.current += 1;
      activeDragRef.current?.();
      activeDragRef.current = null;
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
        previewUrlRef.current = null;
      }
      if (resultUrlRef.current) {
        URL.revokeObjectURL(resultUrlRef.current);
        resultUrlRef.current = null;
      }
    };
  }, []);

  const controlsLocked = isBusy || isDecoding;
  const errorText = fileError ? t(fileError) : actionError;
  const qualityProgress = ((quality - QUALITY_MIN) / (QUALITY_MAX - QUALITY_MIN)) * 100;
  const formatLabel = t(FORMAT_LABELS[format]);

  function clearResult() {
    jobSeqRef.current += 1;
    if (resultUrlRef.current) {
      URL.revokeObjectURL(resultUrlRef.current);
      resultUrlRef.current = null;
    }
    setResult(null);
    setActionError(null);
    setFileError(null);
  }

  function applyRect(next: CropRect) {
    const previous = rectRef.current;
    if (
      previous.x === next.x &&
      previous.y === next.y &&
      previous.width === next.width &&
      previous.height === next.height
    ) {
      return;
    }
    rectRef.current = next;
    setRect(next);
    clearResult();
  }

  function openPicker() {
    if (controlsLocked) return;
    inputRef.current?.click();
  }

  async function loadFile(file: File) {
    if (controlsLocked) return;
    const check = validateRasterFile(file);
    if (check !== 'ok') {
      setActionError(null);
      setFileError(check === 'type' ? 'crop.errorType' : 'crop.errorSize');
      return;
    }

    const seq = loadSeqRef.current + 1;
    loadSeqRef.current = seq;
    setFileError(null);
    setIsDecoding(true);
    try {
      const decoded = await decodeImageFile(file);
      let width: number;
      let height: number;
      try {
        width = decoded.width;
        height = decoded.height;
      } finally {
        // Cropping re-decodes the file in cropImageFile, so the load-time bitmap is not kept alive.
        decoded.release();
      }
      if (!mountedRef.current || seq !== loadSeqRef.current) return;

      clearResult();
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
      const previewUrl = URL.createObjectURL(file);
      previewUrlRef.current = previewUrl;
      const full: CropRect = { x: 0, y: 0, width, height };
      rectRef.current = full;
      setRect(full);
      setAspect('free');
      setImage({ file, previewUrl, width, height });
    } catch {
      if (!mountedRef.current || seq !== loadSeqRef.current) return;
      // Keep the previous valid image and its result when the new file cannot be decoded.
      setActionError(null);
      setFileError('crop.errorDecode');
    } finally {
      if (mountedRef.current && seq === loadSeqRef.current) setIsDecoding(false);
    }
  }

  function handleInputChange(files: FileList | null) {
    const [file] = files ? Array.from(files) : [];
    if (inputRef.current) inputRef.current.value = '';
    if (file) void loadFile(file);
  }

  function handleDragOver(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    if (controlsLocked) return;
    event.dataTransfer.dropEffect = 'copy';
    if (!isDragging) setIsDragging(true);
  }

  function handleDragLeave(event: DragEvent<HTMLDivElement>) {
    const next = event.relatedTarget;
    if (!(next instanceof Node) || !event.currentTarget.contains(next)) {
      setIsDragging(false);
    }
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setIsDragging(false);
    if (controlsLocked) return;
    const [first] = Array.from(event.dataTransfer.files);
    if (first) void loadFile(first);
  }

  function handleAspect(nextAspect: CropAspect) {
    if (controlsLocked || !image) return;
    setAspect(nextAspect);
    applyRect(
      fitAspectRect(image.width, image.height, ratioForAspect(nextAspect, image.width, image.height)),
    );
  }

  function handleReset() {
    if (controlsLocked || !image) return;
    applyRect(fitAspectRect(image.width, image.height, ratioForAspect(aspect, image.width, image.height)));
  }

  function handleXChange(value: number) {
    if (controlsLocked || !image || !Number.isFinite(value)) return;
    const base = rectRef.current;
    const ratio = ratioForAspect(aspect, image.width, image.height);
    const nextX = clampNumber(Math.round(value), 0, image.width - 1);
    const candidate: CropRect = {
      ...base,
      x: nextX,
      width: Math.min(base.width, image.width - nextX),
    };
    applyRect(
      ratio === null
        ? clampCropRect(candidate, image.width, image.height)
        : applyCropAspect(candidate, ratio, image.width, image.height, 'se'),
    );
  }

  function handleYChange(value: number) {
    if (controlsLocked || !image || !Number.isFinite(value)) return;
    const base = rectRef.current;
    const ratio = ratioForAspect(aspect, image.width, image.height);
    const nextY = clampNumber(Math.round(value), 0, image.height - 1);
    const candidate: CropRect = {
      ...base,
      y: nextY,
      height: Math.min(base.height, image.height - nextY),
    };
    applyRect(
      ratio === null
        ? clampCropRect(candidate, image.width, image.height)
        : applyCropAspect(candidate, ratio, image.width, image.height, 'se'),
    );
  }

  function handleWidthChange(value: number) {
    if (controlsLocked || !image || !Number.isFinite(value)) return;
    const base = rectRef.current;
    const ratio = ratioForAspect(aspect, image.width, image.height);
    const candidate: CropRect = {
      ...base,
      width: clampNumber(Math.round(value), 1, Math.max(1, image.width - base.x)),
    };
    applyRect(
      ratio === null
        ? clampCropRect(candidate, image.width, image.height)
        : applyCropAspect(candidate, ratio, image.width, image.height, 'se'),
    );
  }

  function handleHeightChange(value: number) {
    if (controlsLocked || !image || !Number.isFinite(value)) return;
    const base = rectRef.current;
    const ratio = ratioForAspect(aspect, image.width, image.height);
    const targetHeight = clampNumber(Math.round(value), 1, Math.max(1, image.height - base.y));
    if (ratio === null) {
      applyRect(clampCropRect({ ...base, height: targetHeight }, image.width, image.height));
      return;
    }
    // applyCropAspect derives height from width, so scale the width to make height the driver.
    const drivenWidth = Math.max(1, Math.round(targetHeight * ratio));
    applyRect(
      applyCropAspect(
        { ...base, width: drivenWidth, height: targetHeight },
        ratio,
        image.width,
        image.height,
        'se',
      ),
    );
  }

  function handleFormat(nextFormat: ImageFormat) {
    if (controlsLocked || nextFormat === format) return;
    clearResult();
    setFormat(nextFormat);
  }

  function handleQuality(nextQuality: number) {
    if (controlsLocked || !Number.isFinite(nextQuality)) return;
    const clamped = clampNumber(Math.round(nextQuality), QUALITY_MIN, QUALITY_MAX);
    if (clamped === quality) return;
    clearResult();
    setQuality(clamped);
  }

  function beginDrag(
    event: ReactPointerEvent<HTMLElement>,
    mode: 'move' | 'resize',
    handle?: CropHandle,
  ) {
    if (event.button !== 0 || controlsLocked || !image) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const bounds = canvas.getBoundingClientRect();
    if (bounds.width <= 0 || bounds.height <= 0) return;

    event.preventDefault();
    event.stopPropagation();
    activeDragRef.current?.();

    const target = event.currentTarget;
    const { pointerId } = event;
    try {
      target.setPointerCapture(pointerId);
    } catch {
      // Pointer capture is an enhancement; the window listeners below still track the drag.
    }

    const drag: DragState = {
      mode,
      handle: handle ?? null,
      pointerId,
      startX: event.clientX,
      startY: event.clientY,
      startRect: rectRef.current,
      displayedWidth: bounds.width,
      displayedHeight: bounds.height,
      naturalWidth: image.width,
      naturalHeight: image.height,
      ratio: ratioForAspect(aspect, image.width, image.height),
    };
    setIsDragging(true);

    function onMove(moveEvent: PointerEvent) {
      if (moveEvent.pointerId !== pointerId) return;
      const dx = ((moveEvent.clientX - drag.startX) * drag.naturalWidth) / drag.displayedWidth;
      const dy = ((moveEvent.clientY - drag.startY) * drag.naturalHeight) / drag.displayedHeight;
      const next =
        drag.mode === 'move'
          ? moveCropRect(drag.startRect, dx, dy, drag.naturalWidth, drag.naturalHeight)
          : resizeCropRect(
              drag.startRect,
              drag.handle ?? 'se',
              dx,
              dy,
              drag.naturalWidth,
              drag.naturalHeight,
              drag.ratio,
            );
      applyRect(next);
    }

    function onWindowBlur() {
      endDrag(true);
    }

    function finish(finishEvent: PointerEvent) {
      if (finishEvent.pointerId !== pointerId) return;
      endDrag(true);
    }

    function cancel() {
      endDrag(false);
    }

    function endDrag(notify: boolean) {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', finish);
      window.removeEventListener('pointercancel', finish);
      window.removeEventListener('blur', onWindowBlur);
      try {
        if (target.hasPointerCapture(pointerId)) target.releasePointerCapture(pointerId);
      } catch {
        // The element may already be detached; nothing left to release.
      }
      if (activeDragRef.current === cancel) activeDragRef.current = null;
      if (notify) setIsDragging(false);
    }

    activeDragRef.current = cancel;
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', finish);
    window.addEventListener('pointercancel', finish);
    window.addEventListener('blur', onWindowBlur);
  }

  async function handleCrop() {
    if (controlsLocked || !image) return;
    const runId = jobSeqRef.current + 1;
    jobSeqRef.current = runId;
    const requestRect = rectRef.current;
    const requestFormat = format;
    const requestedFormatLabel = formatLabel;
    const requestQuality = quality;
    setIsBusy(true);
    setActionError(null);
    setFileError(null);
    try {
      const data = await cropImageFile(image.file, requestRect, requestFormat, requestQuality);
      if (!mountedRef.current || runId !== jobSeqRef.current) return;
      if (resultUrlRef.current) URL.revokeObjectURL(resultUrlRef.current);
      const previewUrl = URL.createObjectURL(data.blob);
      resultUrlRef.current = previewUrl;
      setResult({ data, previewUrl });
    } catch (error) {
      if (!mountedRef.current || runId !== jobSeqRef.current) return;
      if (resultUrlRef.current) {
        URL.revokeObjectURL(resultUrlRef.current);
        resultUrlRef.current = null;
      }
      setResult(null);
      setActionError(actionErrorMessage(error, requestedFormatLabel, t));
    } finally {
      if (mountedRef.current && runId === jobSeqRef.current) setIsBusy(false);
    }
  }

  function handleDownload() {
    if (!result) return;
    downloadBlob(result.data.blob, result.data.filename);
  }

  const frameStyle: CSSProperties = image
    ? {
        insetInlineStart: `${(rect.x / image.width) * 100}%`,
        insetBlockStart: `${(rect.y / image.height) * 100}%`,
        inlineSize: `${(rect.width / image.width) * 100}%`,
        blockSize: `${(rect.height / image.height) * 100}%`,
      }
    : {};
  const leftPercent = image ? (rect.x / image.width) * 100 : 0;
  const topPercent = image ? (rect.y / image.height) * 100 : 0;
  const widthPercent = image ? (rect.width / image.width) * 100 : 0;
  const heightPercent = image ? (rect.height / image.height) * 100 : 0;
  const rightPercent = Math.max(0, 100 - leftPercent - widthPercent);
  const bottomPercent = Math.max(0, 100 - topPercent - heightPercent);
  return (
    <div
      ref={rootRef}
      className="studio glass-strong crop-studio"
      role="region"
      aria-label={t('tool.crop.name')}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      onDragEnd={() => setIsDragging(false)}
    >
      <input
        ref={inputRef}
        type="file"
        accept={INPUT_ACCEPT}
        hidden
        aria-label={t('crop.dropAria')}
        onChange={(event) => handleInputChange(event.target.files)}
      />

      <button
        type="button"
        className={`crop-drop${image ? ' is-compact' : ''}${isDragging ? ' is-dragging' : ''}`}
        onClick={openPicker}
        disabled={controlsLocked}
      >
        {image ? (
          <>
            <span className="crop-drop-icon" aria-hidden="true">
              <Upload size={19} strokeWidth={1.9} />
            </span>
            <span className="crop-drop-compact-label">
              <strong>{isDragging ? t('crop.dropActive') : t('crop.changeImage')}</strong>
              <span>{t('crop.dropHint')}</span>
            </span>
            <span className="crop-drop-compact-cta" aria-hidden="true">
              <ImagePlus size={15} strokeWidth={1.9} />
              {t('crop.changeImage')}
            </span>
          </>
        ) : (
          <>
            <span className="crop-drop-icon" aria-hidden="true">
              <Upload size={27} strokeWidth={1.65} />
            </span>
            <span className="crop-drop-title">
              {isDragging ? t('crop.dropActive') : t('crop.dropTitle')}
            </span>
            <span className="crop-drop-or">{t('crop.dropOr')}</span>
            <span className="btn btn-primary crop-drop-cta">
              <ImagePlus size={17} strokeWidth={1.9} aria-hidden="true" />
              {t('crop.choose')}
            </span>
            <span className="crop-drop-hint">{t('crop.dropHint')}</span>
          </>
        )}
      </button>

      {errorText && (
        <p className="notice notice-danger crop-alert" role="alert">
          <CircleAlert size={15} strokeWidth={2} aria-hidden="true" />
          <span>{errorText}</span>
        </p>
      )}

      {image && (
        <div className="crop-layout">
          <div className="crop-preview-col">
            <div className="crop-stage" role="group" aria-label={t('crop.areaLabel')}>
              <div
                ref={canvasRef}
                className="crop-canvas"
                style={
                  {
                    '--crop-ratio': image.width / image.height,
                    aspectRatio: `${image.width} / ${image.height}`,
                  } as CSSProperties
                }
              >
                <img
                  className="crop-source"
                  src={image.previewUrl}
                  alt=""
                  width={image.width}
                  height={image.height}
                  draggable={false}
                />
                <div className="crop-overlay" aria-hidden="true">
                  <div className="crop-shade crop-shade-top" style={{ blockSize: `${topPercent}%` }} />
                  <div
                    className="crop-shade crop-shade-bottom"
                    style={{ blockSize: `${bottomPercent}%` }}
                  />
                  <div
                    className="crop-shade crop-shade-left"
                    style={{
                      insetBlockStart: `${topPercent}%`,
                      blockSize: `${heightPercent}%`,
                      inlineSize: `${leftPercent}%`,
                    }}
                  />
                  <div
                    className="crop-shade crop-shade-right"
                    style={{
                      insetBlockStart: `${topPercent}%`,
                      blockSize: `${heightPercent}%`,
                      inlineSize: `${rightPercent}%`,
                    }}
                  />
                  <div
                    className={`crop-frame${isDragging ? ' is-dragging' : ''}`}
                    style={frameStyle}
                    onPointerDown={(event) => beginDrag(event, 'move')}
                  >
                    {CROP_HANDLES.map((handle) => (
                      <span
                        key={handle}
                        className={`crop-handle crop-handle-${handle}`}
                        data-handle={handle}
                        onPointerDown={(event) => beginDrag(event, 'resize', handle)}
                      />
                    ))}
                  </div>
                </div>
              </div>
            </div>

            <div className="crop-readout">
              <span className="crop-readout-item">
                {t('crop.originalLabel', {
                  width: numberFormatter.format(image.width),
                  height: numberFormatter.format(image.height),
                })}
              </span>
              <span className="crop-readout-item crop-readout-selection">
                {t('crop.selectionLabel', {
                  width: numberFormatter.format(rect.width),
                  height: numberFormatter.format(rect.height),
                })}
              </span>
            </div>

            <p className="crop-frame-hint">
              <Move size={15} strokeWidth={1.9} aria-hidden="true" />
              <span>{t('crop.frameHint')}</span>
            </p>
          </div>

          <div className="crop-controls">
            <section className="crop-panel glass-inset" aria-labelledby="crop-frame-title">
              <h2 className="crop-panel-title" id="crop-frame-title">
                <Crop size={17} strokeWidth={1.9} aria-hidden="true" />
                {t('crop.frameTitle')}
              </h2>

              <div className="crop-aspect-group">
                <span className="crop-field-label" id="crop-aspect-label">
                  {t('crop.aspectLabel')}
                </span>
                <div className="crop-aspects" role="group" aria-labelledby="crop-aspect-label">
                  {ASPECT_OPTIONS.map((option) => (
                    <button
                      key={option.value}
                      type="button"
                      className="crop-aspect-option"
                      aria-pressed={aspect === option.value}
                      disabled={controlsLocked}
                      onClick={() => handleAspect(option.value)}
                    >
                      {t(option.label)}
                    </button>
                  ))}
                </div>
              </div>

              <div className="crop-fields">
                <div className="crop-field">
                  <label className="crop-field-label" htmlFor="crop-x">
                    {t('crop.xLabel')}
                  </label>
                  <input
                    id="crop-x"
                    className="field-input crop-input"
                    type="number"
                    inputMode="numeric"
                    dir="ltr"
                    min={0}
                    max={Math.max(0, image.width - 1)}
                    step={1}
                    value={rect.x}
                    disabled={controlsLocked}
                    onChange={(event) => handleXChange(Number(event.target.value))}
                  />
                </div>
                <div className="crop-field">
                  <label className="crop-field-label" htmlFor="crop-y">
                    {t('crop.yLabel')}
                  </label>
                  <input
                    id="crop-y"
                    className="field-input crop-input"
                    type="number"
                    inputMode="numeric"
                    dir="ltr"
                    min={0}
                    max={Math.max(0, image.height - 1)}
                    step={1}
                    value={rect.y}
                    disabled={controlsLocked}
                    onChange={(event) => handleYChange(Number(event.target.value))}
                  />
                </div>
                <div className="crop-field">
                  <label className="crop-field-label" htmlFor="crop-width">
                    {t('crop.widthLabel')}
                  </label>
                  <input
                    id="crop-width"
                    className="field-input crop-input"
                    type="number"
                    inputMode="numeric"
                    dir="ltr"
                    min={1}
                    max={Math.max(1, image.width - rect.x)}
                    step={1}
                    value={rect.width}
                    disabled={controlsLocked}
                    onChange={(event) => handleWidthChange(Number(event.target.value))}
                  />
                </div>
                <div className="crop-field">
                  <label className="crop-field-label" htmlFor="crop-height">
                    {t('crop.heightLabel')}
                  </label>
                  <input
                    id="crop-height"
                    className="field-input crop-input"
                    type="number"
                    inputMode="numeric"
                    dir="ltr"
                    min={1}
                    max={Math.max(1, image.height - rect.y)}
                    step={1}
                    value={rect.height}
                    disabled={controlsLocked}
                    onChange={(event) => handleHeightChange(Number(event.target.value))}
                  />
                </div>
              </div>

              <div className="crop-reset-row">
                <button
                  type="button"
                  className="btn btn-secondary btn-sm crop-reset"
                  disabled={controlsLocked}
                  onClick={handleReset}
                >
                  <RotateCcw size={15} strokeWidth={1.9} aria-hidden="true" />
                  {t('crop.reset')}
                </button>
              </div>
            </section>

            <section className="crop-panel glass-inset" aria-labelledby="crop-output-title">
              <h2 className="crop-panel-title" id="crop-output-title">
                <SlidersHorizontal size={17} strokeWidth={1.9} aria-hidden="true" />
                {t('crop.outputTitle')}
              </h2>

              <div className="crop-format-group">
                <span className="crop-field-label" id="crop-format-label">
                  {t('compress.formatLabel')}
                </span>
                <div className="crop-formats" role="group" aria-labelledby="crop-format-label">
                  {FORMAT_ORDER.map((option) => (
                    <button
                      key={option}
                      type="button"
                      className="crop-format-option"
                      aria-pressed={format === option}
                      disabled={controlsLocked}
                      onClick={() => handleFormat(option)}
                    >
                      {t(FORMAT_LABELS[option])}
                    </button>
                  ))}
                </div>
                <p className="crop-hint">{t(FORMAT_HINTS[format])}</p>
              </div>

              <div className="crop-quality-group">
                <div className="crop-quality-head">
                  <label className="crop-field-label" htmlFor="crop-quality">
                    {t('compress.qualityLabel')}
                  </label>
                  <span className="crop-quality-value" dir="ltr">
                    {numberFormatter.format(quality)}%
                  </span>
                </div>
                <input
                  id="crop-quality"
                  className="range"
                  type="range"
                  min={QUALITY_MIN}
                  max={QUALITY_MAX}
                  step={1}
                  value={quality}
                  disabled={controlsLocked || format === 'png'}
                  style={{ '--range-progress': `${qualityProgress}%` } as CSSProperties}
                  onChange={(event) => handleQuality(Number(event.target.value))}
                />
                <p className="crop-hint">
                  {format === 'png' ? t('compress.formatHintPng') : t('compress.qualityHint')}
                </p>
              </div>

              <button
                type="button"
                className="btn btn-primary crop-action"
                disabled={controlsLocked}
                aria-busy={isBusy}
                onClick={() => void handleCrop()}
              >
                {isBusy ? (
                  <LoaderCircle className="spin" size={17} strokeWidth={2} aria-hidden="true" />
                ) : (
                  <Crop size={17} strokeWidth={1.9} aria-hidden="true" />
                )}
                {isBusy ? t('crop.actionBusy') : t('crop.action')}
              </button>
            </section>

            <section className="crop-result glass-inset" aria-live="polite" aria-atomic="true">
              {result ? (
                <div className="crop-result-body">
                  <div className="crop-result-preview">
                    <img
                      className="crop-result-image"
                      src={result.previewUrl}
                      alt=""
                      draggable={false}
                    />
                  </div>
                  <p className="crop-result-meta">
                    {t('crop.resultMeta', {
                      width: numberFormatter.format(result.data.width),
                      height: numberFormatter.format(result.data.height),
                      size: formatBytes(result.data.outputBytes, locale),
                    })}
                  </p>
                  <button
                    type="button"
                    className="btn btn-primary crop-download"
                    disabled={controlsLocked}
                    onClick={handleDownload}
                  >
                    <Download size={17} strokeWidth={1.9} aria-hidden="true" />
                    {t('crop.download')}
                  </button>
                </div>
              ) : (
                <div className="crop-result-empty">
                  <span className="crop-result-empty-icon" aria-hidden="true">
                    <Crop size={22} strokeWidth={1.8} />
                  </span>
                  <p className="crop-empty-title">{t('crop.emptyTitle')}</p>
                  <p className="crop-empty-body">{t('crop.emptyBody')}</p>
                </div>
              )}
            </section>
          </div>
        </div>
      )}
    </div>
  );
}

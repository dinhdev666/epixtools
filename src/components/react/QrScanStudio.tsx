import {
  Camera,
  CameraOff,
  Check,
  CircleAlert,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  ImageUp,
  Info,
  LoaderCircle,
  ScanLine,
  Wifi,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent, DragEvent } from 'react';
import type { Messages, TranslationKey } from '@/i18n/en';
import { createTranslator } from '@/i18n/translate';
import {
  classifyCameraError,
  requestCameraStream,
  stopMediaStream,
} from '@/lib/qrscan/camera';
import type { CameraFailureReason } from '@/lib/qrscan/camera';
import { QrScanError, decodeQrFromMediaFrame, decodeQrImageFile } from '@/lib/qrscan/decode';
import { classifyQrPayload } from '@/lib/qrscan/payload';
import type { DecodedQrPayload, QrPayloadKind } from '@/lib/qrscan/payload';
import '@/styles/tool-qrscan.css';

interface QrScanStudioProps {
  locale: string;
  messages: Messages;
}

type Source = 'image' | 'camera';
type CameraState = 'idle' | 'starting' | 'scanning' | 'error';
type CopyStatus = 'idle' | 'copying' | 'copied' | 'failed';

interface CameraRuntime {
  session: number;
  stream: MediaStream | null;
  frameRequest: number | null;
  canvas: HTMLCanvasElement | null;
  lastScanAt: number;
  active: boolean;
}

const KIND_LABEL_KEYS: Record<QrPayloadKind, TranslationKey> = {
  url: 'qrscan.kindUrl',
  wifi: 'qrscan.kindWifi',
  email: 'qrscan.kindEmail',
  phone: 'qrscan.kindPhone',
  sms: 'qrscan.kindSms',
  text: 'qrscan.kindText',
};

const CAMERA_ERROR_KEYS: Record<CameraFailureReason, TranslationKey> = {
  denied: 'qrscan.cameraDenied',
  'not-found': 'qrscan.cameraNotFound',
  error: 'qrscan.cameraError',
};

const COPY_RESET_MS = 2000;
const SCAN_INTERVAL_MS = 180;
const CAMERA_DECODE_MAX_SIDE = 1024;
const PASSWORD_MASK = '••••••••';

function errorKeyFor(error: unknown): TranslationKey {
  if (error instanceof QrScanError) {
    switch (error.code) {
      case 'type':
        return 'qrscan.errorType';
      case 'size':
        return 'qrscan.errorSize';
      case 'decode':
        return 'qrscan.errorDecode';
      case 'no-qr':
        return 'qrscan.errorNoQr';
      case 'read':
        return 'qrscan.errorRead';
    }
  }
  return 'qrscan.errorRead';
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
  proxy.className = 'qrscan-clipboard-proxy';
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

/** Stop camera tracks, cancel the frame loop, and invalidate any pending getUserMedia request. */
function releaseCameraRuntime(runtime: CameraRuntime): void {
  runtime.active = false;
  runtime.session += 1;
  if (runtime.frameRequest !== null) {
    window.cancelAnimationFrame(runtime.frameRequest);
    runtime.frameRequest = null;
  }
  const stream = runtime.stream;
  runtime.stream = null;
  stopMediaStream(stream);
  runtime.lastScanAt = 0;
}

function releaseVideoElement(video: HTMLVideoElement | null): void {
  if (!video) return;
  try {
    video.pause();
  } catch {
    // The preview may already be detached or paused.
  }
  video.srcObject = null;
}

export default function QrScanStudio({ messages }: QrScanStudioProps) {
  const t = useMemo(() => createTranslator(messages), [messages]);

  const [source, setSource] = useState<Source>('image');
  const [result, setResult] = useState<DecodedQrPayload | null>(null);
  const [imageError, setImageError] = useState<TranslationKey | null>(null);
  const [workingName, setWorkingName] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [copyStatus, setCopyStatus] = useState<CopyStatus>('idle');
  const [showPassword, setShowPassword] = useState(false);
  const [cameraState, setCameraState] = useState<CameraState>('idle');
  const [cameraError, setCameraError] = useState<TranslationKey | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const imageRequestRef = useRef(0);
  const copyTimerRef = useRef<number | null>(null);
  const copySeqRef = useRef(0);
  const cameraRef = useRef<CameraRuntime>({
    session: 0,
    stream: null,
    frameRequest: null,
    canvas: null,
    lastScanAt: 0,
    active: false,
  });

  useEffect(() => {
    // The runtime object is created once and mutated in place, so it stays current for cleanup.
    const runtime = cameraRef.current;
    return () => {
      imageRequestRef.current += 1;
      copySeqRef.current += 1;
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
        copyTimerRef.current = null;
      }
      releaseCameraRuntime(runtime);
      if (runtime.canvas) {
        runtime.canvas.width = 0;
        runtime.canvas.height = 0;
        runtime.canvas = null;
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
    setCopyStatus('idle');
  }

  /** Invalidate any in-flight image decode so its result cannot overwrite newer state. */
  function cancelImageWork() {
    imageRequestRef.current += 1;
  }

  function releaseCamera() {
    releaseCameraRuntime(cameraRef.current);
    releaseVideoElement(videoRef.current);
  }

  function handleSourceChange(next: Source) {
    if (next === source) return;
    cancelImageWork();
    releaseCamera();
    resetCopyFeedback();
    setSource(next);
    setResult(null);
    setImageError(null);
    setCameraError(null);
    setCameraState('idle');
    setWorkingName(null);
    setShowPassword(false);
    setIsDragging(false);
  }

  async function startFileScan(file: File) {
    cancelImageWork();
    const requestId = imageRequestRef.current;
    resetCopyFeedback();
    setResult(null);
    setImageError(null);
    setShowPassword(false);
    setWorkingName(file.name);

    try {
      const raw = await decodeQrImageFile(file);
      if (requestId !== imageRequestRef.current) return;
      setResult(classifyQrPayload(raw));
      setImageError(null);
    } catch (error) {
      if (requestId !== imageRequestRef.current) return;
      setResult(null);
      setImageError(errorKeyFor(error));
    } finally {
      if (requestId === imageRequestRef.current) setWorkingName(null);
    }
  }

  function handleFileInput(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0] ?? null;
    // Clear the picker so choosing the same file again still fires a change event.
    input.value = '';
    if (!file || source !== 'image' || workingName !== null) return;
    void startFileScan(file);
  }

  function openFilePicker() {
    if (workingName !== null) return;
    fileInputRef.current?.click();
  }

  function handleDragOver(event: DragEvent<HTMLButtonElement>) {
    event.preventDefault();
    if (workingName !== null) return;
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
    if (workingName !== null) return;
    const file = event.dataTransfer.files[0] ?? null;
    if (file) void startFileScan(file);
  }

  async function handleCameraStart() {
    if (cameraState === 'starting' || cameraState === 'scanning') return;

    cancelImageWork();
    resetCopyFeedback();
    releaseCamera();
    setResult(null);
    setImageError(null);
    setCameraError(null);
    setWorkingName(null);
    setIsDragging(false);
    setShowPassword(false);

    let mediaDevices: MediaDevices | undefined;
    try {
      mediaDevices = typeof navigator === 'undefined' ? undefined : navigator.mediaDevices;
    } catch {
      mediaDevices = undefined;
    }
    if (!mediaDevices || typeof mediaDevices.getUserMedia !== 'function') {
      setCameraState('error');
      setCameraError('qrscan.cameraUnsupported');
      return;
    }

    const runtime = cameraRef.current;
    const session = runtime.session;
    setCameraState('starting');

    let stream: MediaStream;
    try {
      stream = await requestCameraStream(mediaDevices);
    } catch (error) {
      if (session !== runtime.session) return;
      setCameraState('error');
      setCameraError(CAMERA_ERROR_KEYS[classifyCameraError(error)]);
      return;
    }

    if (session !== runtime.session) {
      // Stop, source switch, reset, or unmount happened while permission was pending.
      stopMediaStream(stream);
      return;
    }

    runtime.stream = stream;
    runtime.active = true;
    setCameraState('scanning');
  }

  function handleCameraStop() {
    releaseCamera();
    setCameraState('idle');
    setCameraError(null);
  }

  function handleScanAnother() {
    cancelImageWork();
    releaseCamera();
    resetCopyFeedback();
    setResult(null);
    setImageError(null);
    setCameraError(null);
    setCameraState('idle');
    setWorkingName(null);
    setShowPassword(false);
    setIsDragging(false);
  }

  useEffect(() => {
    if (source !== 'camera' || cameraState !== 'scanning') return;
    const video = videoRef.current;
    const runtime = cameraRef.current;
    const stream = runtime.stream;
    if (!video || !stream) return;

    const session = runtime.session;
    let cancelled = false;
    video.srcObject = stream;

    const finishWithRaw = (raw: string) => {
      releaseCameraRuntime(runtime);
      releaseVideoElement(video);
      setCameraState('idle');
      setCameraError(null);
      setImageError(null);
      setShowPassword(false);
      setResult(classifyQrPayload(raw));
    };

    const scanFrame = (now: number) => {
      if (cancelled || !runtime.active || runtime.session !== session) return;
      runtime.frameRequest = window.requestAnimationFrame(scanFrame);
      if (now - runtime.lastScanAt < SCAN_INTERVAL_MS) return;
      runtime.lastScanAt = now;
      if (video.readyState < 2 || video.videoWidth <= 0 || video.videoHeight <= 0) return;

      let raw: string | null;
      try {
        if (runtime.canvas === null) {
          runtime.canvas = document.createElement('canvas');
        }
        raw = decodeQrFromMediaFrame(
          video,
          video.videoWidth,
          video.videoHeight,
          CAMERA_DECODE_MAX_SIDE,
          runtime.canvas,
        );
      } catch {
        // A transient frame failure should not stop the live preview; keep looking.
        return;
      }
      if (raw === null) return;
      finishWithRaw(raw);
    };

    runtime.lastScanAt = 0;
    runtime.frameRequest = window.requestAnimationFrame(scanFrame);
    const playAttempt = video.play();
    if (playAttempt) {
      void playAttempt.catch(() => {
        if (cancelled || runtime.session !== session || !runtime.active) return;
        releaseCameraRuntime(runtime);
        releaseVideoElement(video);
        setCameraState('error');
        setCameraError('qrscan.cameraError');
      });
    }

    return () => {
      cancelled = true;
      if (runtime.frameRequest !== null) {
        window.cancelAnimationFrame(runtime.frameRequest);
        runtime.frameRequest = null;
      }
      try {
        video.pause();
      } catch {
        // The preview may already be detached or paused.
      }
      if (video.srcObject === stream) video.srcObject = null;
    };
  }, [source, cameraState]);

  async function handleCopy() {
    if (result === null || copyStatus === 'copying') return;
    const seq = copySeqRef.current + 1;
    copySeqRef.current = seq;
    clearCopyTimer();
    setCopyStatus('copying');

    const ok = await writeClipboard(result.raw);
    if (seq !== copySeqRef.current) return;
    if (ok) {
      setCopyStatus('copied');
      copyTimerRef.current = window.setTimeout(() => {
        copyTimerRef.current = null;
        if (seq === copySeqRef.current) setCopyStatus('idle');
      }, COPY_RESET_MS);
    } else {
      setCopyStatus('failed');
    }
  }

  const isBusy = workingName !== null;
  const isCameraActive = cameraState === 'starting' || cameraState === 'scanning';
  const wifi = result?.kind === 'wifi' ? result.wifi : undefined;
  const securityLabel =
    wifi?.security === 'nopass'
      ? t('qrscan.wifiNoPassword')
      : wifi?.security === 'unknown'
        ? '—'
        : (wifi?.security ?? '');

  return (
    <section
      className="studio glass-strong qrscan-studio"
      aria-label={t('tool.qrscan.name')}
    >
      <p className="sr-only" role="status" aria-live="polite">
        {result
          ? `${t('qrscan.resultTitle')}: ${t(KIND_LABEL_KEYS[result.kind])}`
          : ''}
      </p>
      <div className="qrscan-layout">
        <div className="qrscan-controls glass-inset">
          <div className="qrscan-source">
            <span id="qrscan-source-label" className="field-label qrscan-source-label">
              {t('qrscan.sourceLabel')}
            </span>
            <div
              className="segmented segmented-fill qrscan-source-switch"
              role="group"
              aria-labelledby="qrscan-source-label"
            >
              <button
                type="button"
                className="segmented-option qrscan-source-option"
                aria-pressed={source === 'image'}
                onClick={() => handleSourceChange('image')}
              >
                <ImageUp size={15} strokeWidth={1.9} aria-hidden="true" />
                <span>{t('qrscan.sourceImage')}</span>
              </button>
              <button
                type="button"
                className="segmented-option qrscan-source-option"
                aria-pressed={source === 'camera'}
                onClick={() => handleSourceChange('camera')}
              >
                <Camera size={15} strokeWidth={1.9} aria-hidden="true" />
                <span>{t('qrscan.sourceCamera')}</span>
              </button>
            </div>
          </div>

          {source === 'image' ? (
            <div className="qrscan-panel qrscan-image-panel">
              <input
                ref={fileInputRef}
                id="qrscan-file"
                className="qrscan-file-input"
                type="file"
                hidden
                tabIndex={-1}
                accept="image/jpeg,image/png,image/webp"
                aria-label={t('qrscan.chooseImage')}
                onChange={handleFileInput}
              />
              <button
                type="button"
                className={`qrscan-dropzone${isDragging ? ' is-dragging' : ''}`}
                disabled={isBusy}
                aria-busy={isBusy}
                aria-describedby="qrscan-image-hint"
                onClick={openFilePicker}
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
                onDragEnd={() => setIsDragging(false)}
              >
                <span className="qrscan-dropzone-icon" aria-hidden="true">
                  {isBusy ? (
                    <LoaderCircle className="spin" size={26} strokeWidth={1.8} />
                  ) : (
                    <ImageUp size={26} strokeWidth={1.7} />
                  )}
                </span>
                <span className="qrscan-dropzone-copy">
                  <span className="qrscan-dropzone-title">
                    {isDragging ? t('qrscan.imageDropActive') : t('qrscan.imageDropTitle')}
                  </span>
                  <span id="qrscan-image-hint" className="qrscan-dropzone-hint">
                    {t('qrscan.imageHint')}
                  </span>
                </span>
                <span className="btn btn-primary btn-sm qrscan-choose">
                  <ImageUp size={15} strokeWidth={1.9} aria-hidden="true" />
                  <span>{t('qrscan.chooseImage')}</span>
                </span>
              </button>

              {isBusy && workingName !== null && (
                <p className="qrscan-reading" role="status" aria-live="polite">
                  <LoaderCircle className="spin" size={14} strokeWidth={2} aria-hidden="true" />
                  <span>{t('qrscan.imageReading', { name: workingName })}</span>
                </p>
              )}
            </div>
          ) : (
            <div className="qrscan-panel qrscan-camera-panel">
              <div className="qrscan-camera-head">
                <span className="qrscan-camera-icon" aria-hidden="true">
                  <Camera size={22} strokeWidth={1.8} />
                </span>
                <div className="qrscan-camera-copy">
                  <h2 className="qrscan-camera-title">{t('qrscan.cameraTitle')}</h2>
                  <p className="qrscan-camera-body">{t('qrscan.cameraBody')}</p>
                </div>
              </div>

              {isCameraActive ? (
                <div className="qrscan-camera-stage">
                  <video
                    ref={videoRef}
                    className="qrscan-video"
                    muted
                    playsInline
                    autoPlay
                    aria-label={t('qrscan.cameraPreview')}
                  />
                  <p className="qrscan-camera-status" role="status" aria-live="polite">
                    {cameraState === 'starting' ? (
                      <LoaderCircle
                        className="spin"
                        size={15}
                        strokeWidth={2}
                        aria-hidden="true"
                      />
                    ) : (
                      <ScanLine size={15} strokeWidth={2} aria-hidden="true" />
                    )}
                    <span>
                      {cameraState === 'starting'
                        ? t('qrscan.cameraStarting')
                        : t('qrscan.cameraScanning')}
                    </span>
                  </p>
                  <button
                    type="button"
                    className="btn btn-secondary qrscan-camera-stop"
                    onClick={handleCameraStop}
                  >
                    <CameraOff size={16} strokeWidth={1.9} aria-hidden="true" />
                    <span>{t('qrscan.cameraStop')}</span>
                  </button>
                </div>
              ) : (
                <>
                  {cameraError !== null && (
                    <div className="notice notice-danger qrscan-camera-error" role="alert">
                      <CircleAlert size={16} strokeWidth={2} aria-hidden="true" />
                      <p>{t(cameraError)}</p>
                    </div>
                  )}
                  <button
                    type="button"
                    className="btn btn-primary qrscan-camera-start"
                    onClick={() => void handleCameraStart()}
                  >
                    <Camera size={16} strokeWidth={1.9} aria-hidden="true" />
                    <span>{t('qrscan.cameraStart')}</span>
                  </button>
                </>
              )}

              <p className="qrscan-camera-privacy">{t('qrscan.cameraPrivacy')}</p>
            </div>
          )}
        </div>

        <div className="qrscan-result-col">
          <div className="qrscan-result-panel glass-inset" aria-busy={isBusy}>
            {imageError !== null ? (
              <div className="notice notice-danger qrscan-error" role="alert">
                <CircleAlert size={16} strokeWidth={2} aria-hidden="true" />
                <p>{t(imageError)}</p>
              </div>
            ) : result !== null ? (
              <div className="qrscan-result">
                <div className="qrscan-result-head">
                  <h2 className="qrscan-result-title">
                    <ScanLine size={16} strokeWidth={1.9} aria-hidden="true" />
                    <span>{t('qrscan.resultTitle')}</span>
                  </h2>
                  <p className="qrscan-kind-row">
                    <span className="qrscan-kind-label">{t('qrscan.resultKindLabel')}</span>
                    <span className={`qrscan-kind qrscan-kind-${result.kind}`}>
                      {t(KIND_LABEL_KEYS[result.kind])}
                    </span>
                  </p>
                </div>

                <div className="qrscan-raw-block">
                  <p id="qrscan-raw-label" className="field-label qrscan-raw-label">
                    {t('qrscan.rawLabel')}
                  </p>
                  <output
                    className="qrscan-raw"
                    aria-labelledby="qrscan-raw-label"
                    dir={result.kind === 'url' ? 'ltr' : 'auto'}
                  >
                    {result.raw}
                  </output>
                </div>

                {result.kind === 'wifi' && wifi !== undefined && (
                  <div className="qrscan-wifi glass-inset" aria-labelledby="qrscan-wifi-title">
                    <h3 id="qrscan-wifi-title" className="qrscan-wifi-title">
                      <Wifi size={16} strokeWidth={1.9} aria-hidden="true" />
                      <span>{t('qrscan.wifiTitle')}</span>
                    </h3>
                    <dl className="qrscan-wifi-list">
                      <div className="qrscan-wifi-row">
                        <dt className="qrscan-wifi-label">{t('qrscan.wifiNetwork')}</dt>
                        <dd className="qrscan-wifi-value qrscan-wifi-ssid" dir="auto">
                          {wifi.ssid}
                        </dd>
                      </div>
                      <div className="qrscan-wifi-row">
                        <dt className="qrscan-wifi-label">{t('qrscan.wifiSecurity')}</dt>
                        <dd className="qrscan-wifi-value qrscan-wifi-security">{securityLabel}</dd>
                      </div>
                      <div className="qrscan-wifi-row">
                        <dt className="qrscan-wifi-label">{t('qrscan.wifiHidden')}</dt>
                        <dd className="qrscan-wifi-value qrscan-wifi-hidden">
                          {wifi.hidden ? t('qrscan.wifiYes') : t('qrscan.wifiNo')}
                        </dd>
                      </div>
                      <div className="qrscan-wifi-row">
                        <dt className="qrscan-wifi-label">{t('qrscan.wifiPassword')}</dt>
                        <dd className="qrscan-wifi-value qrscan-wifi-password-cell">
                          {wifi.password.length === 0 ? (
                            <span className="qrscan-wifi-nopassword">
                              {t('qrscan.wifiNoPassword')}
                            </span>
                          ) : (
                            <>
                              <span
                                className="qrscan-wifi-password"
                                data-visible={showPassword ? 'true' : 'false'}
                                dir="ltr"
                              >
                                {showPassword ? wifi.password : PASSWORD_MASK}
                              </span>
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm qrscan-wifi-toggle"
                                aria-pressed={showPassword}
                                onClick={() => setShowPassword((visible) => !visible)}
                              >
                                {showPassword ? (
                                  <EyeOff size={15} strokeWidth={1.9} aria-hidden="true" />
                                ) : (
                                  <Eye size={15} strokeWidth={1.9} aria-hidden="true" />
                                )}
                                <span>
                                  {showPassword
                                    ? t('qrscan.wifiHidePassword')
                                    : t('qrscan.wifiShowPassword')}
                                </span>
                              </button>
                            </>
                          )}
                        </dd>
                      </div>
                    </dl>
                  </div>
                )}

                <div className="qrscan-actions">
                  <button
                    type="button"
                    className={`btn btn-primary qrscan-copy${
                      copyStatus === 'copied' ? ' is-copied' : ''
                    }`}
                    disabled={copyStatus === 'copying'}
                    onClick={() => void handleCopy()}
                  >
                    {copyStatus === 'copied' ? (
                      <Check size={17} strokeWidth={2.1} aria-hidden="true" />
                    ) : (
                      <Copy size={17} strokeWidth={1.9} aria-hidden="true" />
                    )}
                    <span>{t('qrscan.copyContent')}</span>
                  </button>
                  {result.kind === 'url' && result.url !== undefined && (
                    <a
                      className="btn btn-secondary qrscan-open"
                      href={result.url}
                      target="_blank"
                      rel="noopener noreferrer nofollow"
                    >
                      <ExternalLink size={16} strokeWidth={1.9} aria-hidden="true" />
                      <span>{t('qrscan.openLink')}</span>
                    </a>
                  )}
                  <button
                    type="button"
                    className="btn btn-secondary qrscan-scan-another"
                    onClick={handleScanAnother}
                  >
                    <ScanLine size={16} strokeWidth={1.9} aria-hidden="true" />
                    <span>{t('qrscan.scanAnother')}</span>
                  </button>
                </div>

                <p className="qrscan-copied" role="status" aria-live="polite">
                  {copyStatus === 'copied' ? t('qrscan.copied') : ''}
                </p>
                {copyStatus === 'failed' && (
                  <p className="notice notice-danger qrscan-copy-error" role="alert">
                    <CircleAlert size={16} strokeWidth={2} aria-hidden="true" />
                    <span>{t('qrscan.copyError')}</span>
                  </p>
                )}
              </div>
            ) : (
              <div className="qrscan-empty">
                <span className="qrscan-empty-icon" aria-hidden="true">
                  <ScanLine size={28} strokeWidth={1.6} />
                </span>
                <p className="qrscan-empty-title">{t('qrscan.emptyTitle')}</p>
                <p className="qrscan-empty-body">{t('qrscan.emptyBody')}</p>
              </div>
            )}
          </div>
        </div>
      </div>

      <p className="notice notice-warning qrscan-notice">
        <Info size={16} strokeWidth={2} aria-hidden="true" />
        <span>{t('qrscan.notice')}</span>
      </p>
    </section>
  );
}

import { X } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent } from 'react';
import type { Messages } from '@/i18n/en';
import { createTranslator } from '@/i18n/translate';
import { parseHex, rgbToHex } from '@/lib/color/color';
import { hsvToRgb, rgbToHsv } from '@/lib/color/hsv';
import type { Hsv } from '@/lib/color/hsv';
import PickerModal from './PickerModal';
import '@/styles/pickers.css';

interface ColorPickerProps {
  id?: string;
  label: string;
  value: string;
  onChange: (hex: string) => void;
  messages: Messages;
  disabled?: boolean;
  className?: string;
}

const PRESETS = [
  '#11231E',
  '#52665F',
  '#FFFFFF',
  '#E76F51',
  '#D95627',
  '#F4A261',
  '#E9C46A',
  '#0B6B58',
  '#2A9D8F',
  '#3A86FF',
  '#1D3557',
  '#000000',
] as const;

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(maximum, Math.max(minimum, value));
}

function normalizeHex(value: string): string {
  const rgb = parseHex(value);
  return rgb ? rgbToHex(rgb) : '#000000';
}

function hsvFromHex(value: string): Hsv {
  return rgbToHsv(parseHex(normalizeHex(value))!);
}

export default function ColorPicker({
  id,
  label,
  value,
  onChange,
  messages,
  disabled = false,
  className,
}: ColorPickerProps) {
  const t = useMemo(() => createTranslator(messages), [messages]);
  const hexFieldId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const svRef = useRef<HTMLDivElement>(null);
  const hueRef = useRef<HTMLDivElement>(null);
  const lastEmittedRef = useRef(normalizeHex(value));

  const [open, setOpen] = useState(false);
  const [hsv, setHsv] = useState<Hsv>(() => hsvFromHex(value));
  const [hexDraft, setHexDraft] = useState(() => normalizeHex(value));
  const [hexInvalid, setHexInvalid] = useState(false);

  useEffect(() => {
    const normalized = normalizeHex(value);
    if (normalized === lastEmittedRef.current) return;
    lastEmittedRef.current = normalized;
    const next = hsvFromHex(normalized);
    setHsv((previous) => (next.s === 0 ? { ...next, h: previous.h } : next));
    setHexDraft(normalized);
    setHexInvalid(false);
  }, [value]);

  const canonical = normalizeHex(value);
  const currentHex = rgbToHex(hsvToRgb(hsv));

  function emit(next: Hsv) {
    const hex = rgbToHex(hsvToRgb(next));
    lastEmittedRef.current = hex;
    setHsv(next);
    setHexDraft(hex);
    setHexInvalid(false);
    onChange(hex);
  }

  function openPicker() {
    if (disabled) return;
    const normalized = normalizeHex(value);
    lastEmittedRef.current = normalized;
    setHsv(hsvFromHex(normalized));
    setHexDraft(normalized);
    setHexInvalid(false);
    setOpen(true);
  }

  function updateSvFromPointer(clientX: number, clientY: number) {
    const field = svRef.current;
    if (!field) return;
    const rect = field.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const s = clamp(((clientX - rect.left) / rect.width) * 100, 0, 100);
    const v = clamp((1 - (clientY - rect.top) / rect.height) * 100, 0, 100);
    emit({ ...hsv, s, v });
  }

  function updateHueFromPointer(clientX: number) {
    const slider = hueRef.current;
    if (!slider) return;
    const rect = slider.getBoundingClientRect();
    if (rect.width <= 0) return;
    const h = clamp(((clientX - rect.left) / rect.width) * 360, 0, 359.999);
    emit({ ...hsv, h });
  }

  function handleSvPointerDown(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    event.currentTarget.focus();
    updateSvFromPointer(event.clientX, event.clientY);
  }

  function handleSvPointerMove(event: PointerEvent<HTMLDivElement>) {
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
    updateSvFromPointer(event.clientX, event.clientY);
  }

  function handleSvPointerUp(event: PointerEvent<HTMLDivElement>) {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  }

  function handleSvKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const step = event.shiftKey ? 10 : 1;
    let nextS = hsv.s;
    let nextV = hsv.v;
    if (event.key === 'ArrowLeft') nextS -= step;
    else if (event.key === 'ArrowRight') nextS += step;
    else if (event.key === 'ArrowUp') nextV += step;
    else if (event.key === 'ArrowDown') nextV -= step;
    else if (event.key === 'Home') nextS = 0;
    else if (event.key === 'End') nextS = 100;
    else return;
    event.preventDefault();
    emit({ ...hsv, s: clamp(nextS, 0, 100), v: clamp(nextV, 0, 100) });
  }

  function handleHuePointerDown(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    event.currentTarget.focus();
    updateHueFromPointer(event.clientX);
  }

  function handleHuePointerMove(event: PointerEvent<HTMLDivElement>) {
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
    updateHueFromPointer(event.clientX);
  }

  function handleHuePointerUp(event: PointerEvent<HTMLDivElement>) {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  }

  function handleHueKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const step = event.shiftKey ? 10 : 1;
    let next = hsv.h;
    if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') next -= step;
    else if (event.key === 'ArrowRight' || event.key === 'ArrowUp') next += step;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = 359;
    else return;
    event.preventDefault();
    emit({ ...hsv, h: clamp(next, 0, 359.999) });
  }

  function handleHexChange(next: string) {
    setHexDraft(next);
    const rgb = parseHex(next);
    if (!rgb) {
      setHexInvalid(next.trim().length > 0);
      return;
    }
    const hex = rgbToHex(rgb);
    const nextHsv = rgbToHsv(rgb);
    lastEmittedRef.current = hex;
    setHsv((previous) => (nextHsv.s === 0 ? { ...nextHsv, h: previous.h } : nextHsv));
    setHexInvalid(false);
    onChange(hex);
  }

  function handleHexBlur() {
    setHexDraft(currentHex);
    setHexInvalid(false);
  }

  function choosePreset(hex: string) {
    const next = hsvFromHex(hex);
    emit(next.s === 0 ? { ...next, h: hsv.h } : next);
  }

  return (
    <>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        className={`picker-trigger color-picker-trigger${className ? ` ${className}` : ''}`}
        disabled={disabled}
        aria-label={label}
        aria-haspopup="dialog"
        aria-expanded={open}
        title={label}
        onClick={openPicker}
      >
        <span className="picker-swatch" style={{ backgroundColor: canonical }} aria-hidden="true" />
      </button>
      <PickerModal
        open={open}
        onClose={() => setOpen(false)}
        label={t('picker.colorDialog')}
        className="color-picker-dialog"
      >
        <div className="picker-dialog-head">
          <h2>{label}</h2>
          <button
            type="button"
            className="picker-close"
            aria-label={t('common.close')}
            onClick={() => setOpen(false)}
          >
            <X size={18} strokeWidth={2} aria-hidden="true" />
          </button>
        </div>
        <div
          ref={svRef}
          className="color-sv"
          dir="ltr"
          role="slider"
          tabIndex={0}
          aria-label={t('picker.saturationBrightness')}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(hsv.v)}
          aria-valuetext={t('picker.saturationBrightnessValue', {
            saturation: Math.round(hsv.s),
            brightness: Math.round(hsv.v),
          })}
          style={{ backgroundColor: `hsl(${hsv.h} 100% 50%)` }}
          onPointerDown={handleSvPointerDown}
          onPointerMove={handleSvPointerMove}
          onPointerUp={handleSvPointerUp}
          onPointerCancel={handleSvPointerUp}
          onKeyDown={handleSvKeyDown}
        >
          <span
            className="color-sv-thumb"
            style={{ left: `${hsv.s}%`, top: `${100 - hsv.v}%`, backgroundColor: currentHex }}
            aria-hidden="true"
          />
        </div>
        <div className="color-hue-row">
          <div
            ref={hueRef}
            className="color-hue"
            dir="ltr"
            role="slider"
            tabIndex={0}
            aria-label={t('picker.hue')}
            aria-valuemin={0}
            aria-valuemax={359}
            aria-valuenow={Math.round(hsv.h) % 360}
            aria-valuetext={t('picker.hueValue', { value: Math.round(hsv.h) % 360 })}
            onPointerDown={handleHuePointerDown}
            onPointerMove={handleHuePointerMove}
            onPointerUp={handleHuePointerUp}
            onPointerCancel={handleHuePointerUp}
            onKeyDown={handleHueKeyDown}
          >
            <span
              className="color-hue-thumb"
              style={{ left: `${(hsv.h / 360) * 100}%`, backgroundColor: `hsl(${hsv.h} 100% 50%)` }}
              aria-hidden="true"
            />
          </div>
        </div>
        <div className="color-picker-hex">
          <label className="field-label" htmlFor={hexFieldId}>
            {t('picker.hexLabel')}
          </label>
          <input
            id={hexFieldId}
            className="field-input"
            type="text"
            dir="ltr"
            value={hexDraft}
            spellCheck={false}
            autoComplete="off"
            aria-invalid={hexInvalid}
            onChange={(event) => handleHexChange(event.currentTarget.value)}
            onBlur={handleHexBlur}
          />
          {hexInvalid && (
            <p className="picker-field-error" role="alert">
              {t('picker.hexInvalid')}
            </p>
          )}
        </div>
        <div className="color-presets" role="group" aria-label={t('picker.presets')}>
          {PRESETS.map((hex) => (
            <button
              key={hex}
              type="button"
              className="color-preset"
              style={{ backgroundColor: hex }}
              aria-label={hex}
              aria-pressed={canonical === hex}
              title={hex}
              onClick={() => choosePreset(hex)}
            />
          ))}
        </div>
      </PickerModal>
    </>
  );
}

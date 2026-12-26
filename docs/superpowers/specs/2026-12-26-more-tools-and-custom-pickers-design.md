# EpixTools — Five More Tools and Custom Pickers Design

**Date:** 2026-12-26
**Status:** Approved by the owner's request to add the five proposed tools and replace native pickers with site-matched controls

## Intent

Grow EpixTools from fifteen to twenty fully client-side tools and remove native
color inputs and select dropdowns from the tool UI. Pickers and dropdowns must
feel like the site's warm optical-glass design in light, dark, mobile, and RTL
contexts, while remaining keyboard and screen-reader accessible.

## New tools

- **Color Contrast Checker** — `/tools/color-contrast-checker/`, id `contrast`,
  developer. Opaque colors only, WCAG 2.x relative luminance and contrast ratio,
  AA/AAA grades for normal and large text, live previews, swap, and nearest
  accessible text-color suggestion toward black or white for a 4.5:1 target.
- **UUID Generator** — `/tools/uuid-generator/`, id `uuid`, generators. UUID v4
  from Web Crypto random bytes and UUID v7 with a 48-bit Unix millisecond
  timestamp plus random bits, version/variant bits set, bulk 1–250 values,
  uppercase option, copy and `.txt` download. Missing secure randomness errors;
  no `Math.random`.
- **Unix Timestamp Converter** — `/tools/unix-timestamp-converter/`, id
  `timestamp`, developer. Decimal numeric input in Auto/seconds/milliseconds,
  current-time action, custom date-time picker, outputs for ISO 8601 UTC, UTC
  date-time, local date-time, weekday, Unix seconds and milliseconds, with
  per-value copy. Auto treats absolute values with 12+ integer digits as
  milliseconds. Bounded to valid JavaScript Date values.
- **SHA-256 & SHA-512 Hash Generator** — `/tools/sha-hash-generator/`, id `sha`,
  developer. Text (UTF-8) or any local file up to 25 MiB hashed with Web Crypto
  `crypto.subtle.digest`; algorithm segmented control, copy result, specific
  errors for size/read/unsupported crypto.
- **Text Diff Checker** — `/tools/text-diff/`, id `diff`, developer. Two texts
  compared by lines or words (word mode tokenizes whitespace, words, and
  punctuation to reconstruct text). LCS dynamic programming with bounded
  200,000 characters per side and 2,000 tokens per side/cell budget. Shows
  added/removed/unchanged statistics, semantic `<ins>`/`<del>` visual diff,
  copy and download a plain-text report.

All five are compact cards with `isNew: true`; previous compact tools become
`isNew: false`. No backend, API route, upload, analytics input, or new runtime
dependency.

## Custom controls replacing native UI

### ColorPicker

Replaces every `<input type="color">`: Color Converter, both QR foreground and
background pickers, and both Color Contrast Checker colors. A styled swatch
trigger opens a modal warm-glass picker rendered in a portal. The panel has a
2D saturation/brightness area, a rainbow hue slider, a validated HEX text field,
and quick preset swatches. Pointer dragging and arrow keys update values.
`PickerModal` handles portal rendering, focus trap, Escape/backdrop close, focus
return, and scroll lock. No native color picker is used.

### DateTimePicker

A custom calendar and 24-hour time panel for Unix Timestamp Converter. Uses pure
calendar-grid helpers, localized month/weekday/full-date labels via `Intl`,
previous/next month and year buttons, selectable day grid, styled Hour/Minute/
Second text fields, Today, and Done. No `<input type="date">`,
`<input type="time">`, `<input type="datetime-picker">`, or native picker API is
used. Operates in local or UTC mode through a segmented control.

### SelectControl

Replaces every native `<select>` in the current UI: QR Wi-Fi security, image
compressor max width, JSON indentation, and password/passphrase separator.
Implements a labelled combobox trigger plus a styled listbox with selected
check, active option highlight, outside-click close, and
ArrowUp/ArrowDown/Home/End/Enter/Space/Escape keyboard behavior. Uses logical
properties for RTL.

Range sliders and checkboxes remain native form inputs with existing site
styling; file picking stays behind styled dropzones. No browser date, time,
color, or select popup is exposed.

## Shared styling and i18n

- New reusable components live under `src/components/ui/`:
  `PickerModal.tsx`, `ColorPicker.tsx`, `DateTimePicker.tsx`, `SelectControl.tsx`.
- `src/styles/pickers.css` owns picker/select styling, dark/light tokens, focus
  rings, reduced-motion rules, and responsive modal sizing (320 px+).
- All new UI strings and picker labels are added to English first, then mirrored
  into all 29 translated catalogs with matching placeholders.
- One shared studio stylesheet `tool-kit.css` gains only the new studio-specific
  classes needed for contrast, UUID, timestamp, SHA, and diff layouts.

## Review focus

1. WCAG luminance/ratio math, grades, and suggestions verified with known
   vectors and contrast boundary tests.
2. UUID version/variant bits, v7 timestamp encoding, deterministic injection,
   bulk limits, and secure RNG failure handling.
3. Timestamp parsing edge cases (negative, decimals, ms/seconds/auto, range),
   timezone-independent UTC formatting, calendar month/leap-year grids, and
   local/UTC picker round-trips.
4. SHA vectors for empty/ASCII/Unicode input across both algorithms, file
   errors, and 25 MiB bound.
5. Diff correctness for insert/delete/equal, whitespace/unusual Unicode,
   reconstruction of before/after, bounded large inputs, and report formatting.
6. Picker accessibility and absence of native color/date/time/select controls
   in source and rendered dialogs; mobile/RTL layout and dark mode.

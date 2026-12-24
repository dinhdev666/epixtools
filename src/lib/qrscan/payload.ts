export type QrPayloadKind = 'url' | 'wifi' | 'email' | 'phone' | 'sms' | 'text';

export type WifiQrSecurity = 'WPA' | 'WEP' | 'nopass' | 'unknown';

export interface WifiQrDetails {
  ssid: string;
  password: string;
  security: WifiQrSecurity;
  hidden: boolean;
}

export interface DecodedQrPayload {
  kind: QrPayloadKind;
  raw: string;
  url?: string;
  email?: string;
  phone?: string;
  wifi?: WifiQrDetails;
}

const WIFI_PREFIX = /^WIFI:/i;
const PLAIN_EMAIL =
  /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/;

function hasControlCharacters(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code <= 0x1f || (code >= 0x7f && code <= 0x9f)) return true;
  }
  return false;
}

function normalizeWifiSecurity(value: string): WifiQrSecurity {
  const normalized = value.trim().toUpperCase();
  if (normalized === 'NOPASS') return 'nopass';
  // The generator only emits WPA/WEP/nopass, but real codes use WPA2/WPA3 variants.
  if (normalized.startsWith('WPA')) return 'WPA';
  if (normalized === 'WEP') return 'WEP';
  return 'unknown';
}

/**
 * Parse a ZXing WIFI: payload. Reserved characters may be backslash-escaped in
 * values (`\;`, `\,`, `\:`, `\"`, `\\`). Returns null for non-WIFI or malformed input.
 */
export function parseWifiPayload(raw: string): WifiQrDetails | null {
  if (typeof raw !== 'string' || !WIFI_PREFIX.test(raw)) return null;
  const body = raw.slice(5);
  if (body.length === 0) return null;

  let ssid: string | undefined;
  let password: string | undefined;
  let type: string | undefined;
  let hidden = false;
  let sawField = false;
  let index = 0;

  while (index < body.length) {
    const nextCharacter = body[index];
    if (nextCharacter === ';') {
      // Only the extra trailing terminator from `...;;` is allowed to be empty.
      if (!sawField) return null;
      for (let rest = index; rest < body.length; rest += 1) {
        if (body[rest] !== ';') return null;
      }
      break;
    }

    let key = '';
    let value = '';
    let sawColon = false;
    let terminated = false;

    while (index < body.length) {
      const character = body[index] ?? '';
      if (character === '\\') {
        const escaped = body[index + 1];
        if (escaped === undefined) return null;
        if (sawColon) value += escaped;
        else key += escaped;
        index += 2;
        continue;
      }
      if (character === ';') {
        terminated = true;
        index += 1;
        break;
      }
      if (character === ':' && !sawColon) {
        sawColon = true;
        index += 1;
        continue;
      }
      if (sawColon) value += character;
      else key += character;
      index += 1;
    }

    if (!terminated || !sawColon) return null;
    const normalizedKey = key.trim().toUpperCase();
    if (normalizedKey.length === 0) return null;
    sawField = true;

    switch (normalizedKey) {
      case 'S':
        ssid = value;
        break;
      case 'P':
        password = value;
        break;
      case 'T':
        type = value;
        break;
      case 'H':
        hidden = value.trim().toLowerCase() === 'true';
        break;
      default:
        // Unknown fields are ignored for forward compatibility with other generators.
        break;
    }
  }

  if (!sawField || ssid === undefined || ssid.length === 0) return null;

  return {
    ssid,
    password: password ?? '',
    security: normalizeWifiSecurity(type ?? ''),
    hidden,
  };
}

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function textResult(raw: string): DecodedQrPayload {
  return { kind: 'text', raw };
}

/**
 * Classify decoded QR text without executing or opening it. Only explicit
 * http(s) URLs receive a `url`; unsafe schemes such as javascript:, data:,
 * vbscript:, and file: always remain plain text.
 */
export function classifyQrPayload(raw: string): DecodedQrPayload {
  const wifi = parseWifiPayload(raw);
  if (wifi !== null) return { kind: 'wifi', raw, wifi };

  const candidate = raw.trim();
  if (candidate.length === 0 || hasControlCharacters(candidate)) return textResult(raw);

  if (/^https?:/i.test(candidate)) {
    try {
      const parsed = new URL(candidate);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        return { kind: 'url', raw, url: parsed.href };
      }
    } catch {
      // Invalid URLs fall through to the remaining classifiers and then plain text.
    }
  }

  if (/^mailto:/i.test(candidate)) {
    const rest = candidate.slice(7);
    const address = safeDecode(rest.split(/[?#]/, 1)[0] ?? '').trim();
    if (address.length > 0) return { kind: 'email', raw, email: address };
    return textResult(raw);
  }

  if (PLAIN_EMAIL.test(candidate)) {
    return { kind: 'email', raw, email: candidate };
  }

  if (/^tel:/i.test(candidate)) {
    const phone = safeDecode(candidate.slice(4)).trim();
    if (phone.length > 0) return { kind: 'phone', raw, phone };
    return textResult(raw);
  }

  if (/^sms:/i.test(candidate)) {
    const rest = candidate.slice(4);
    const target = safeDecode(rest.split('?', 1)[0] ?? '').trim();
    if (target.length > 0) return { kind: 'sms', raw, phone: target };
    return textResult(raw);
  }

  return textResult(raw);
}

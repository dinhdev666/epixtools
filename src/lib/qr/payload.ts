export type WifiSecurity = 'WPA' | 'WEP' | 'nopass';

export interface WifiPayloadInput {
  ssid: string;
  password: string;
  security: WifiSecurity;
  hidden: boolean;
}

/** Escape reserved characters for the ZXing WIFI: URI format. */
export function escapeWifiValue(value: string): string {
  return value.replace(/([\\;,":])/g, '\\$1');
}

export function buildWifiPayload({
  ssid,
  password,
  security,
  hidden,
}: WifiPayloadInput): string {
  let payload = `WIFI:T:${security};S:${escapeWifiValue(ssid)};`;
  if (security !== 'nopass') {
    payload += `P:${escapeWifiValue(password)};`;
  }
  if (hidden) payload += 'H:true;';
  return `${payload};`;
}

import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import type { Locator, Page, Request } from '@playwright/test';
import QRCode from 'qrcode';
import type { QRCodeToBufferOptions } from 'qrcode';
import { buildWifiPayload } from '../../src/lib/qr/payload';
import { EXPECTED_GTM_URL } from './analytics-support';
import { expectLayoutFits, fixture, waitForIslandHydration } from './support';

const studioFor = (page: Page): Locator =>
  page.getByRole('region', { name: 'QR Code Scanner' });

const PASSWORD_MASK = '••••••••';

interface MockCameraTrack {
  stopCalls: number;
  track: MediaStreamTrack;
}

interface MockCameraProbe {
  calls: unknown[];
  tracks: MockCameraTrack[];
}

interface MockCameraSummary {
  calls: unknown[];
  tracks: Array<{ stopCalls: number; readyState: string }>;
}

async function qrPng(
  content: string,
  options: QRCodeToBufferOptions = {},
  width = 512,
): Promise<Buffer> {
  return QRCode.toBuffer(content, {
    type: 'png',
    width,
    margin: 4,
    errorCorrectionLevel: 'M',
    ...options,
  });
}

async function uploadQr(
  studio: Locator,
  content: string,
  name = 'qr-code.png',
  options: QRCodeToBufferOptions = {},
): Promise<void> {
  const input = studio.locator('#qrscan-file');
  await expect(input).toBeAttached();
  await input.setInputFiles({
    name,
    mimeType: 'image/png',
    buffer: await qrPng(content, options),
  });
}

function imageTab(studio: Locator): Locator {
  return studio.getByRole('button', { name: 'Image', exact: true });
}

function cameraTab(studio: Locator): Locator {
  return studio.getByRole('button', { name: 'Camera', exact: true });
}

async function readCameraProbe(page: Page): Promise<MockCameraSummary> {
  return page.evaluate(() => {
    const holder = globalThis as unknown as { __qrscanCameraProbe?: MockCameraProbe };
    const probe = holder.__qrscanCameraProbe;
    if (!probe) return { calls: [], tracks: [] };
    return {
      calls: probe.calls,
      tracks: probe.tracks.map((entry) => ({
        stopCalls: entry.stopCalls,
        readyState: entry.track.readyState,
      })),
    };
  });
}

/**
 * Install a fake rear camera backed by a canvas capture stream. The stream is a real
 * MediaStream so the studio's <video> preview receives frames, but no hardware is touched.
 */
async function installMockCamera(page: Page, qrDataUrl: string | null): Promise<void> {
  await page.addInitScript((dataUrl: string | null) => {
    const probe: MockCameraProbe = { calls: [], tracks: [] };
    (globalThis as unknown as { __qrscanCameraProbe?: MockCameraProbe }).__qrscanCameraProbe =
      probe;

    const makeStream = async (constraints: unknown): Promise<MediaStream> => {
      probe.calls.push(constraints);
      const canvas = document.createElement('canvas');
      canvas.width = 640;
      canvas.height = 640;
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Canvas 2D unavailable');

      let frame: HTMLImageElement | null = null;
      if (dataUrl) {
        frame = new Image();
        frame.src = dataUrl;
        await frame.decode();
      }

      const paint = () => {
        context.fillStyle = '#ffffff';
        context.fillRect(0, 0, canvas.width, canvas.height);
        if (frame) {
          context.drawImage(frame, 0, 0, canvas.width, canvas.height);
        } else {
          context.fillStyle = '#11231e';
          context.fillRect(48, 48, 140, 140);
          context.fillStyle = '#d95627';
          context.fillRect(220, 220, 120, 120);
        }
      };
      paint();

      const stream = canvas.captureStream(15);
      const track = stream.getVideoTracks()[0];
      if (!track) throw new Error('Mock camera produced no video track');
      const entry: MockCameraTrack = { stopCalls: 0, track };
      const originalStop = track.stop.bind(track);
      track.stop = () => {
        entry.stopCalls += 1;
        originalStop();
      };
      probe.tracks.push(entry);

      const timer = window.setInterval(() => {
        if (track.readyState === 'ended') {
          window.clearInterval(timer);
          return;
        }
        paint();
      }, 40);

      return stream;
    };

    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia: (constraints: unknown) => makeStream(constraints) },
    });
  }, qrDataUrl);
}

test.describe('QR Code Scanner', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/tools/qr-code-scanner/');
    await expect(studioFor(page)).toBeVisible();
  });

  test('shows an honest empty state, safe source controls, and the warning notice', async ({
    page,
  }) => {
    const studio = studioFor(page);
    await expect(studio).toHaveClass(/\bqrscan-studio\b/);
    await expect(studio).toHaveClass(/\bstudio\b/);
    await expect(studio).toHaveClass(/\bglass-strong\b/);

    await expect(studio.locator('.qrscan-empty-title')).toHaveText(
      'Your scan result will appear here',
    );
    await expect(studio.locator('.qrscan-empty-body')).toHaveText(
      'Choose a QR image or start the camera. This tool only reads the code; it never opens links automatically.',
    );
    await expect(studio.locator('.qrscan-result')).toHaveCount(0);
    await expect(studio.locator('.qrscan-open')).toHaveCount(0);

    const notice = studio.locator('.qrscan-notice');
    await expect(notice).toBeVisible();
    await expect(notice).toContainText(
      'QR codes can contain untrusted text. Check the content before opening links or joining a network.',
    );

    const input = studio.locator('#qrscan-file');
    await expect(input).toHaveAttribute('type', 'file');
    await expect(input).toHaveAttribute('accept', 'image/jpeg,image/png,image/webp');
    await expect(input).toBeHidden();

    const tabs = studio.getByRole('group', { name: 'Choose where to scan from' });
    const image = tabs.getByRole('button', { name: 'Image', exact: true });
    const camera = tabs.getByRole('button', { name: 'Camera', exact: true });
    await expect(image).toHaveAttribute('aria-pressed', 'true');
    await expect(camera).toHaveAttribute('aria-pressed', 'false');

    const dropzone = studio.getByRole('button', { name: /Drop a QR image here/ });
    await expect(dropzone).toBeVisible();
    await expect(dropzone).toBeEnabled();
    await expect(dropzone).toContainText('JPG, PNG, or WebP · up to 25 MB · processed on your device');

    await camera.click();
    await expect(camera).toHaveAttribute('aria-pressed', 'true');
    await expect(image).toHaveAttribute('aria-pressed', 'false');
    await expect(studio.locator('.qrscan-camera-start')).toBeVisible();
    await expect(studio.locator('.qrscan-camera-start')).toHaveText(/Start camera/);
    await expect(studio.locator('.qrscan-camera-stop')).toHaveCount(0);
    await expect(studio.locator('video')).toHaveCount(0);
    await expect(studio.locator('.qrscan-camera-error')).toHaveCount(0);
    await expect(studio.locator('.qrscan-empty-title')).toBeVisible();
  });

  test('decodes a URL image locally and exposes only a safe new-tab link', async ({ page }) => {
    const studio = studioFor(page);
    const content = 'https://example.com/scan/path?x=1&y=two#frag';
    const origin = new URL(page.url()).origin;
    const requests: Array<{ method: string; url: string }> = [];
    const onRequest = (request: Request) => {
      requests.push({ method: request.method(), url: request.url() });
    };
    page.on('request', onRequest);

    await uploadQr(studio, content, 'url-code.png');

    const result = studio.locator('.qrscan-result');
    await expect(result).toBeVisible({ timeout: 15_000 });
    await expect(studio.locator('.qrscan-result-title')).toHaveText('Decoded result');
    await expect(studio.locator('.qrscan-kind-label')).toHaveText('Type');
    await expect(studio.locator('.qrscan-kind')).toHaveText('Link');
    const raw = studio.locator('.qrscan-raw');
    await expect(raw).toHaveText(content);
    await expect(raw).toHaveAttribute('dir', 'ltr');
    await expect(studio.locator('.qrscan-empty')).toHaveCount(0);
    await expect(studio.locator('.qrscan-copy')).toBeVisible();
    await expect(studio.locator('.qrscan-wifi')).toHaveCount(0);

    const open = studio.locator('a.qrscan-open');
    await expect(open).toHaveCount(1);
    await expect(open).toHaveAttribute('href', content);
    await expect(open).toHaveAttribute('target', '_blank');
    await expect(open).toHaveAttribute('rel', 'noopener noreferrer nofollow');
    await expect(open).toContainText('Open link');

    page.off('request', onRequest);
    const unexpected = requests.filter(({ method, url }) => {
      if (url === EXPECTED_GTM_URL && (method === 'GET' || method === 'HEAD')) return false;
      const local = url.startsWith(origin) || url.startsWith('data:') || url.startsWith('blob:');
      return !local || (method !== 'GET' && method !== 'HEAD');
    });
    expect(unexpected).toEqual([]);
  });

  test('decodes plain text as inert escaped content without a link action', async ({ page }) => {
    const studio = studioFor(page);
    const content = 'Plain text <script>alert(1)</script> & "quotes"';
    await uploadQr(studio, content, 'text-code.png');

    await expect(studio.locator('.qrscan-result')).toBeVisible({ timeout: 15_000 });
    await expect(studio.locator('.qrscan-kind')).toHaveText('Text');
    await expect(studio.locator('.qrscan-kind-label')).toHaveText('Type');
    const raw = studio.locator('.qrscan-raw');
    await expect(raw).toHaveText(content);
    await expect(raw).toHaveAttribute('dir', 'auto');
    await expect(studio.locator('.qrscan-raw script')).toHaveCount(0);
    await expect(studio.locator('.qrscan-result a')).toHaveCount(0);
    await expect(studio.locator('.qrscan-open')).toHaveCount(0);
    await expect(studio.locator('.qrscan-wifi')).toHaveCount(0);
  });

  test('keeps a javascript: QR payload as inert text and never renders a link', async ({
    page,
  }) => {
    const studio = studioFor(page);
    const content = 'javascript:alert(1)';
    await uploadQr(studio, content, 'unsafe-code.png');

    await expect(studio.locator('.qrscan-result')).toBeVisible({ timeout: 15_000 });
    await expect(studio.locator('.qrscan-kind')).toHaveText('Text');
    await expect(studio.locator('.qrscan-raw')).toHaveText(content);
    await expect(studio.locator('.qrscan-open')).toHaveCount(0);
    await expect(studio.locator('.qrscan-result a')).toHaveCount(0);
    await expect(studio.locator('a[href^="javascript:"]')).toHaveCount(0);
    await expect(studio.locator('.qrscan-result img, .qrscan-result iframe')).toHaveCount(0);
  });

  test('decodes a transparent QR PNG over an opaque white backdrop', async ({ page }) => {
    const studio = studioFor(page);
    const content = 'transparent-backdrop-check';
    const buffer = await qrPng(content, { color: { dark: '#000000ff', light: '#00000000' } });
    await studio.locator('#qrscan-file').setInputFiles({
      name: 'transparent-qr.png',
      mimeType: 'image/png',
      buffer,
    });

    await expect(studio.locator('.qrscan-result')).toBeVisible({ timeout: 15_000 });
    await expect(studio.locator('.qrscan-kind')).toHaveText('Text');
    await expect(studio.locator('.qrscan-raw')).toHaveText(content);
  });

  test('shows parsed Wi-Fi details with a masked password and show/hide toggle', async ({
    page,
  }) => {
    const studio = studioFor(page);
    const ssid = 'Cafe;Guest "5G", floor:2 \\';
    const password = 'p@ss:word\\1,ok;';
    const rawValue = buildWifiPayload({ ssid, password, security: 'WPA', hidden: true });
    await uploadQr(studio, rawValue, 'wifi-code.png');

    await expect(studio.locator('.qrscan-result')).toBeVisible({ timeout: 15_000 });
    await expect(studio.locator('.qrscan-kind')).toHaveText('Wi-Fi network');
    await expect(studio.locator('.qrscan-raw')).toHaveText(rawValue);
    await expect(studio.locator('.qrscan-open')).toHaveCount(0);
    await expect(studio.locator('.qrscan-result a')).toHaveCount(0);

    const card = studio.locator('.qrscan-wifi');
    await expect(card).toBeVisible();
    await expect(card.locator('.qrscan-wifi-title')).toHaveText('Wi-Fi details');
    await expect(card.locator('.qrscan-wifi-ssid')).toHaveText(ssid);
    await expect(card.locator('.qrscan-wifi-security')).toHaveText('WPA');
    await expect(card.locator('.qrscan-wifi-hidden')).toHaveText('Yes');
    const passwordValue = card.locator('.qrscan-wifi-password');
    const toggle = card.locator('.qrscan-wifi-toggle');
    await expect(passwordValue).toHaveText(PASSWORD_MASK);
    await expect(passwordValue).not.toContainText(password);
    await expect(toggle).toHaveAccessibleName('Show password');
    await expect(toggle).toHaveAttribute('aria-pressed', 'false');

    await toggle.click();
    await expect(passwordValue).toHaveText(password);
    await expect(toggle).toHaveAccessibleName('Hide password');
    await expect(toggle).toHaveAttribute('aria-pressed', 'true');

    await toggle.click();
    await expect(passwordValue).toHaveText(PASSWORD_MASK);
    await expect(passwordValue).not.toContainText(password);
    await expect(toggle).toHaveAccessibleName('Show password');
    await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  });

  test('shows an open Wi-Fi network as passwordless without a reveal control', async ({ page }) => {
    const studio = studioFor(page);
    const rawValue = buildWifiPayload({
      ssid: 'Open Guest',
      password: '',
      security: 'nopass',
      hidden: false,
    });
    await uploadQr(studio, rawValue, 'open-wifi.png');

    await expect(studio.locator('.qrscan-result')).toBeVisible({ timeout: 15_000 });
    await expect(studio.locator('.qrscan-kind')).toHaveText('Wi-Fi network');
    const card = studio.locator('.qrscan-wifi');
    await expect(card.locator('.qrscan-wifi-ssid')).toHaveText('Open Guest');
    await expect(card.locator('.qrscan-wifi-security')).toHaveText('No password');
    await expect(card.locator('.qrscan-wifi-hidden')).toHaveText('No');
    await expect(card.locator('.qrscan-wifi-nopassword')).toHaveText('No password');
    await expect(card.locator('.qrscan-wifi-password')).toHaveCount(0);
    await expect(card.locator('.qrscan-wifi-toggle')).toHaveCount(0);
  });

  test('reports type, corrupt, empty, and no-QR errors, then resets with Scan another', async ({
    page,
  }) => {
    const studio = studioFor(page);
    const input = studio.locator('#qrscan-file');
    const error = studio.locator('.qrscan-error');
    const result = studio.locator('.qrscan-result');

    await uploadQr(studio, 'https://example.com/first');
    await expect(result).toBeVisible({ timeout: 15_000 });
    await expect(studio.locator('.qrscan-raw')).toHaveText('https://example.com/first');
    await expect(input).toHaveValue('');

    // Wrong type: distinct error, previous result cleared, no false success.
    await input.setInputFiles({
      name: 'animated.gif',
      mimeType: 'image/gif',
      buffer: readFileSync(fixture('animated.gif')),
    });
    await expect(error).toBeVisible();
    await expect(error).toHaveAttribute('role', 'alert');
    await expect(error).toContainText('Choose a JPG, PNG, or WebP image.');
    await expect(result).toHaveCount(0);
    await expect(studio.locator('.qrscan-empty')).toHaveCount(0);
    await expect(input).toHaveValue('');

    // Oversized file with an accepted type and name: distinct size error, never decoded.
    await input.evaluate((element) => {
      const inputElement = element as HTMLInputElement;
      const transfer = new DataTransfer();
      transfer.items.add(
        new File([new Uint8Array(25 * 1024 * 1024 + 1)], 'too-large.png', {
          type: 'image/png',
        }),
      );
      inputElement.files = transfer.files;
      inputElement.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await expect(error).toContainText('That image is larger than 25 MB.');
    await expect(result).toHaveCount(0);
    await expect(studio.locator('.qrscan-empty')).toHaveCount(0);
    await expect(input).toHaveValue('');

    // Corrupt bytes with an accepted MIME type.
    await input.setInputFiles(fixture('corrupt.jpg'));
    await expect(error).toContainText(
      'Couldn’t read that image. Try a clearer screenshot or photo.',
      { timeout: 15_000 },
    );
    await expect(result).toHaveCount(0);

    // Zero-byte file claiming to be a PNG must not produce a false result.
    await input.setInputFiles({ name: 'empty.png', mimeType: 'image/png', buffer: Buffer.alloc(0) });
    await expect(error).toContainText(
      'Couldn’t read that image. Try a clearer screenshot or photo.',
      { timeout: 15_000 },
    );
    await expect(result).toHaveCount(0);

    // Valid image with no QR code.
    await input.setInputFiles(fixture('photo.jpg'));
    await expect(error).toContainText(
      'No QR code was found. Try a sharper, closer image with the whole code visible.',
      { timeout: 15_000 },
    );
    await expect(result).toHaveCount(0);
    await expect(studio.locator('.qrscan-empty')).toHaveCount(0);

    // A later valid attempt replaces the error with a result and re-enables the same-file retry.
    await uploadQr(studio, 'second scan text');
    await expect(error).toHaveCount(0);
    await expect(result).toBeVisible({ timeout: 15_000 });
    await expect(studio.locator('.qrscan-kind')).toHaveText('Text');
    await expect(studio.locator('.qrscan-raw')).toHaveText('second scan text');
    await expect(input).toHaveValue('');

    await studio.locator('.qrscan-scan-another').click();
    await expect(result).toHaveCount(0);
    await expect(studio.locator('.qrscan-raw')).toHaveCount(0);
    await expect(studio.locator('.qrscan-open')).toHaveCount(0);
    await expect(studio.locator('.qrscan-copied')).toHaveCount(0);
    await expect(studio.locator('.qrscan-empty-title')).toHaveText(
      'Your scan result will appear here',
    );

    await uploadQr(studio, 'https://example.com/first');
    await expect(result).toBeVisible({ timeout: 15_000 });
    await expect(studio.locator('.qrscan-raw')).toHaveText('https://example.com/first');
  });

  test.describe('copying', () => {
    test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

    test('copies the exact raw content, announces it, and clears feedback after scanning again', async ({
      page,
    }) => {
      const studio = studioFor(page);
      const content = 'copy this <exact> & value';
      await uploadQr(studio, content);
      await expect(studio.locator('.qrscan-result')).toBeVisible({ timeout: 15_000 });

      const copyButton = studio.locator('.qrscan-copy');
      const status = studio.locator('.qrscan-copied');
      await expect(copyButton).toContainText('Copy content');
      await expect(status).toHaveAttribute('role', 'status');
      await expect(status).toHaveAttribute('aria-live', 'polite');
      await expect(status).toHaveText('');

      await copyButton.click();
      await expect(status).toHaveText('Content copied');
      await expect
        .poll(() => page.evaluate(() => navigator.clipboard.readText()))
        .toBe(content);

      // The polite feedback clears itself after roughly two seconds.
      await expect(status).toHaveText('', { timeout: 6000 });

      await copyButton.click();
      await expect(status).toHaveText('Content copied');
      await studio.locator('.qrscan-scan-another').click();
      await expect(studio.locator('.qrscan-copy')).toHaveCount(0);
      await expect(studio.locator('.qrscan-copied')).toHaveCount(0);
      await expect(studio.locator('.qrscan-result')).toHaveCount(0);
    });

    test('shows the copy error alert when both clipboard paths fail', async ({ page }) => {
      await page.addInitScript(() => {
        Object.defineProperty(navigator, 'clipboard', { configurable: true, get: () => undefined });
        Document.prototype.execCommand = () => false;
      });
      await page.goto('/tools/qr-code-scanner/');

      const studio = studioFor(page);
      await uploadQr(studio, 'uncopyable text');
      await expect(studio.locator('.qrscan-result')).toBeVisible({ timeout: 15_000 });
      await studio.locator('.qrscan-copy').click();

      const alert = studio.locator('.qrscan-copy-error');
      await expect(alert).toBeVisible();
      await expect(alert).toHaveAttribute('role', 'alert');
      await expect(alert).toContainText(
        'Couldn’t copy automatically. Select the content and copy it manually.',
      );
      await expect(studio.locator('.qrscan-copied')).toHaveText('');
      await expect(studio.locator('.qrscan-raw')).toHaveText('uncopyable text');
    });
  });

  test('reports cameraUnsupported when mediaDevices is missing and never auto-starts', async ({
    page,
  }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'mediaDevices', { configurable: true, get: () => undefined });
    });
    await page.goto('/tools/qr-code-scanner/');
    const studio = studioFor(page);
    await waitForIslandHydration(page, '.qrscan-studio');

    await cameraTab(studio).click();
    const start = studio.locator('.qrscan-camera-start');
    const error = studio.locator('.qrscan-camera-error');
    await expect(start).toBeVisible();
    await expect(error).toHaveCount(0);
    await expect(studio.locator('.qrscan-camera-stop')).toHaveCount(0);
    await expect(studio.locator('video')).toHaveCount(0);
    await expect(studio.locator('.qrscan-empty-title')).toBeVisible();

    await start.click();
    await expect(error).toBeVisible();
    await expect(error).toHaveAttribute('role', 'alert');
    await expect(error).toContainText(
      'This browser does not support camera scanning. Choose a QR image instead.',
    );
    await expect(studio.locator('.qrscan-result')).toHaveCount(0);
    await expect(studio.locator('.qrscan-camera-stop')).toHaveCount(0);
    await expect(start).toBeVisible();
  });

  for (const scenario of [
    {
      errorName: 'NotAllowedError',
      message:
        'Camera access was blocked. Allow camera access in your browser, or scan a QR image instead.',
    },
    {
      errorName: 'SecurityError',
      message:
        'Camera access was blocked. Allow camera access in your browser, or scan a QR image instead.',
    },
    {
      errorName: 'NotFoundError',
      message: 'No camera was found on this device. You can scan a QR image instead.',
    },
    {
      errorName: 'NotReadableError',
      message:
        'Couldn’t start the camera. Close other apps using it and try again, or scan an image instead.',
    },
  ]) {
    test(`maps camera ${scenario.errorName} to its localized error after an explicit start`, async ({
      page,
    }) => {
      await page.addInitScript((errorName: string) => {
        const calls: unknown[] = [];
        (globalThis as unknown as { __qrscanCameraCalls?: unknown[] }).__qrscanCameraCalls = calls;
        Object.defineProperty(navigator, 'mediaDevices', {
          configurable: true,
          value: {
            getUserMedia: (constraints: unknown) => {
              calls.push(constraints);
              return Promise.reject(new DOMException('Mock camera failure', errorName));
            },
          },
        });
      }, scenario.errorName);
      await page.goto('/tools/qr-code-scanner/');
      const studio = studioFor(page);

      await cameraTab(studio).click();
      const error = studio.locator('.qrscan-camera-error');
      await expect(error).toHaveCount(0);
      expect(
        await page.evaluate(
          () => (globalThis as unknown as { __qrscanCameraCalls?: unknown[] }).__qrscanCameraCalls,
        ),
      ).toEqual([]);

      await studio.locator('.qrscan-camera-start').click();
      await expect(error).toBeVisible();
      await expect(error).toHaveAttribute('role', 'alert');
      await expect(error).toContainText(scenario.message);
      expect(
        await page.evaluate(
          () => (globalThis as unknown as { __qrscanCameraCalls?: unknown[] }).__qrscanCameraCalls,
        ),
      ).toEqual([{ video: { facingMode: 'environment' }, audio: false }]);
      await expect(studio.locator('.qrscan-camera-start')).toBeVisible();
      await expect(studio.locator('.qrscan-camera-stop')).toHaveCount(0);
      await expect(studio.locator('.qrscan-result')).toHaveCount(0);
      await expect(studio.locator('.qrscan-empty-title')).toBeVisible();
    });
  }

  test('decodes a QR from camera frames, stops all tracks on first match, and resets cleanly', async ({
    page,
  }) => {
    const content = 'https://camera.example/scan?source=qr';
    const dataUrl = await QRCode.toDataURL(content, {
      type: 'image/png',
      width: 640,
      margin: 4,
      errorCorrectionLevel: 'M',
    });
    await installMockCamera(page, dataUrl);
    await page.goto('/tools/qr-code-scanner/');
    const studio = studioFor(page);

    await cameraTab(studio).click();
    expect((await readCameraProbe(page)).calls).toEqual([]);
    await expect(studio.locator('.qrscan-camera-start')).toBeVisible();

    await studio.locator('.qrscan-camera-start').click();
    const result = studio.locator('.qrscan-result');
    await expect(result).toBeVisible({ timeout: 15_000 });
    await expect(studio.locator('.qrscan-kind')).toHaveText('Link');
    await expect(studio.locator('.qrscan-raw')).toHaveText(content);
    await expect(studio.locator('.qrscan-raw')).toHaveAttribute('dir', 'ltr');
    await expect(studio.locator('a.qrscan-open')).toHaveAttribute('href', content);

    // The camera is stopped as soon as the first match appears.
    await expect(studio.locator('video')).toHaveCount(0);
    await expect(studio.locator('.qrscan-camera-stop')).toHaveCount(0);
    await expect(studio.locator('.qrscan-camera-error')).toHaveCount(0);
    const probe = await readCameraProbe(page);
    expect(probe.calls).toEqual([{ video: { facingMode: 'environment' }, audio: false }]);
    expect(probe.tracks).toHaveLength(1);
    expect(probe.tracks[0]?.stopCalls).toBe(1);
    expect(probe.tracks[0]?.readyState).toBe('ended');

    await studio.locator('.qrscan-scan-another').click();
    await expect(result).toHaveCount(0);
    await expect(studio.locator('.qrscan-open')).toHaveCount(0);
    await expect(studio.locator('.qrscan-empty-title')).toBeVisible();
    expect((await readCameraProbe(page)).tracks[0]?.stopCalls).toBe(1);
  });

  test('stops camera tracks on Stop and on source switch without producing a result', async ({
    page,
  }) => {
    await installMockCamera(page, null);
    await page.goto('/tools/qr-code-scanner/');
    const studio = studioFor(page);

    await cameraTab(studio).click();
    await studio.locator('.qrscan-camera-start').click();
    await expect(studio.locator('.qrscan-video')).toBeVisible();
    await expect(studio.locator('.qrscan-camera-status')).toContainText('Looking for a QR code…');
    await expect(studio.locator('.qrscan-camera-stop')).toBeVisible();
    await expect(studio.locator('.qrscan-camera-start')).toHaveCount(0);
    await expect(studio.locator('.qrscan-camera-privacy')).toContainText(
      'Camera access is optional.',
    );

    await studio.locator('.qrscan-camera-stop').click();
    await expect(studio.locator('.qrscan-camera-start')).toBeVisible();
    await expect(studio.locator('.qrscan-video')).toHaveCount(0);
    await expect(studio.locator('.qrscan-camera-stop')).toHaveCount(0);
    await expect(studio.locator('.qrscan-result')).toHaveCount(0);
    await expect(studio.locator('.qrscan-empty-title')).toBeVisible();

    let probe = await readCameraProbe(page);
    expect(probe.calls).toHaveLength(1);
    expect(probe.tracks[0]?.stopCalls).toBe(1);
    expect(probe.tracks[0]?.readyState).toBe('ended');

    // Start a second session, then switch to the image source while it is still scanning.
    await studio.locator('.qrscan-camera-start').click();
    await expect(studio.locator('.qrscan-video')).toBeVisible();
    await expect(studio.locator('.qrscan-camera-stop')).toBeVisible();
    probe = await readCameraProbe(page);
    expect(probe.calls).toHaveLength(2);
    expect(probe.tracks[1]?.stopCalls).toBe(0);
    expect(probe.tracks[1]?.readyState).toBe('live');

    await imageTab(studio).click();
    await expect(studio.locator('#qrscan-file')).toBeAttached();
    await expect(studio.locator('video')).toHaveCount(0);
    await expect(studio.locator('.qrscan-result')).toHaveCount(0);
    await expect(studio.locator('.qrscan-empty-title')).toBeVisible();

    probe = await readCameraProbe(page);
    expect(probe.tracks[1]?.stopCalls).toBe(1);
    expect(probe.tracks[1]?.readyState).toBe('ended');

    // Returning to the camera tab is a clean ready state, not the old stream.
    await cameraTab(studio).click();
    await expect(studio.locator('.qrscan-camera-start')).toBeVisible();
    await expect(studio.locator('video')).toHaveCount(0);
    await expect(studio.locator('.qrscan-camera-error')).toHaveCount(0);
  });

  test('cancels a pending camera request on Stop and stops the late stream immediately', async ({
    page,
  }) => {
    await page.addInitScript(() => {
      const probe: MockCameraProbe = { calls: [], tracks: [] };
      (globalThis as unknown as { __qrscanCameraProbe?: MockCameraProbe }).__qrscanCameraProbe =
        probe;
      let resolveRequest: ((stream: MediaStream) => void) | null = null;
      (globalThis as unknown as { __qrscanReleaseCamera?: () => void }).__qrscanReleaseCamera =
        () => {
          const canvas = document.createElement('canvas');
          canvas.width = 320;
          canvas.height = 320;
          const context = canvas.getContext('2d');
          if (!context) throw new Error('Canvas 2D unavailable');
          context.fillStyle = '#ffffff';
          context.fillRect(0, 0, 320, 320);
          context.fillStyle = '#11231e';
          context.fillRect(24, 24, 96, 96);
          const stream = canvas.captureStream(10);
          const track = stream.getVideoTracks()[0];
          if (!track) throw new Error('Mock camera produced no video track');
          const entry: MockCameraTrack = { stopCalls: 0, track };
          const originalStop = track.stop.bind(track);
          track.stop = () => {
            entry.stopCalls += 1;
            originalStop();
          };
          probe.tracks.push(entry);
          resolveRequest?.(stream);
        };
      Object.defineProperty(navigator, 'mediaDevices', {
        configurable: true,
        value: {
          getUserMedia: (constraints: unknown) => {
            probe.calls.push(constraints);
            return new Promise<MediaStream>((resolve) => {
              resolveRequest = resolve;
            });
          },
        },
      });
    });
    await page.goto('/tools/qr-code-scanner/');
    const studio = studioFor(page);

    await cameraTab(studio).click();
    await studio.locator('.qrscan-camera-start').click();
    await expect(studio.locator('.qrscan-camera-status')).toContainText('Starting camera…');
    await expect(studio.locator('.qrscan-camera-stop')).toBeVisible();
    await expect(studio.locator('.qrscan-video')).toBeVisible();
    let probe = await readCameraProbe(page);
    expect(probe.calls).toHaveLength(1);
    expect(probe.tracks).toHaveLength(0);

    await studio.locator('.qrscan-camera-stop').click();
    await expect(studio.locator('.qrscan-camera-start')).toBeVisible();
    await expect(studio.locator('.qrscan-video')).toHaveCount(0);
    await expect(studio.locator('.qrscan-camera-stop')).toHaveCount(0);
    await expect(studio.locator('.qrscan-camera-error')).toHaveCount(0);

    // Permission resolves after Stop: the late stream must be stopped immediately and ignored.
    await page.evaluate(() => {
      (globalThis as unknown as { __qrscanReleaseCamera?: () => void }).__qrscanReleaseCamera?.();
    });
    await expect
      .poll(async () => {
        probe = await readCameraProbe(page);
        return probe.tracks[0]?.stopCalls ?? 0;
      })
      .toBe(1);
    probe = await readCameraProbe(page);
    expect(probe.tracks).toHaveLength(1);
    expect(probe.tracks[0]?.readyState).toBe('ended');
    await expect(studio.locator('video')).toHaveCount(0);
    await expect(studio.locator('.qrscan-result')).toHaveCount(0);
    await expect(studio.locator('.qrscan-camera-start')).toBeVisible();
    await expect(studio.locator('.qrscan-empty-title')).toBeVisible();
  });

  for (const width of [390, 320] as const) {
    test(`fits the studio at ${width}px in empty, camera, and revealed Wi-Fi result states`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto('/tools/qr-code-scanner/');
      const studio = studioFor(page);
      await expect(studio).toBeVisible();
      await expect(studio.locator('.qrscan-empty-title')).toBeVisible();
      await expectLayoutFits(page);

      await cameraTab(studio).click();
      await expect(studio.locator('.qrscan-camera-start')).toBeVisible();
      await expectLayoutFits(page);

      await imageTab(studio).click();
      const ssid = 'Very-Long-Guest-Network-Name;Floor-12, "East Wing"';
      const password = 'long-pass:word,with;reserved\\characters-and-more-1234567890';
      const rawValue = buildWifiPayload({ ssid, password, security: 'WPA', hidden: true });
      await uploadQr(studio, rawValue, 'long-wifi.png');

      await expect(studio.locator('.qrscan-result')).toBeVisible({ timeout: 15_000 });
      await expect(studio.locator('.qrscan-wifi-ssid')).toHaveText(ssid);
      await expect(studio.locator('.qrscan-wifi-password')).toHaveText(PASSWORD_MASK);
      await expect(studio.locator('.qrscan-open')).toHaveCount(0);
      await expect(studio.locator('.qrscan-notice')).toBeVisible();
      await expectLayoutFits(page);

      await studio.locator('.qrscan-wifi-toggle').click();
      await expect(studio.locator('.qrscan-wifi-password')).toHaveText(password);
      await expect(studio.locator('.qrscan-copy')).toBeVisible();
      await expect(studio.locator('.qrscan-scan-another')).toBeVisible();
      await expectLayoutFits(page);
    });
  }
});

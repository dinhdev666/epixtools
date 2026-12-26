import { expect, test } from '@playwright/test';
import { PNG } from 'pngjs';
import { clickAndDownload, decodeQrFromPng, fixture, waitForIslandHydration } from './support';

test.describe('QR Code Generator', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/tools/qr-code/');
    await expect(page.getByRole('region', { name: 'QR code builder' })).toBeVisible();
    await waitForIslandHydration(page, '.qr-studio');
  });

  test('empty state is honest, then live preview produces scannable PNG and SVG downloads', async ({
    page,
  }) => {
    const studio = page.getByRole('region', { name: 'QR code builder' });
    const pngButton = studio.getByRole('button', { name: 'Download PNG', exact: true });
    const svgButton = studio.getByRole('button', { name: 'Download SVG', exact: true });

    await expect(studio.getByText('Your QR code will appear here')).toBeVisible();
    await expect(studio.locator('.qr-output svg')).toHaveCount(0);
    await expect(pngButton).toBeDisabled();
    await expect(svgButton).toBeDisabled();

    const content = 'https://epixtools.com/tools/qr-code/?ref=e2e&check=1';
    await studio.locator('#qr-content').fill(content);

    await expect(studio.locator('.qr-output svg')).toBeVisible();
    await expect(studio.getByText('Ready to scan')).toBeVisible();
    await expect(studio.locator('.status-chip')).toContainText('Good contrast');
    await expect(pngButton).toBeEnabled();
    await expect(svgButton).toBeEnabled();

    const pngDownload = await clickAndDownload(page, () => pngButton.click());
    expect(pngDownload.filename).toBe('epixtools-qr-code.png');
    const raster = PNG.sync.read(pngDownload.bytes);
    expect(raster.width).toBe(1024);
    expect(raster.height).toBe(1024);
    expect(decodeQrFromPng(pngDownload.bytes)).toBe(content);
    await expect(studio.locator('.export-status')).toContainText('Downloaded');

    const svgDownload = await clickAndDownload(page, () => svgButton.click());
    expect(svgDownload.filename).toBe('epixtools-qr-code.svg');
    const svg = svgDownload.bytes.toString('utf8');
    expect(svg.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true);
    expect(svg).toContain('<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024"');
    expect(svg).toContain('role="img" aria-label="QR code preview"');
    expect(svg).toContain('fill="#ffffff"');
    expect(svg).toContain('fill="#10241f"');
    expect(svg).not.toContain('<script');
    expect(svg).not.toContain('javascript:');
    expect(svg).not.toContain('<image');

    await studio.locator('#qr-content').fill('   ');
    await expect(studio.getByText('Your QR code will appear here')).toBeVisible();
    await expect(pngButton).toBeDisabled();
  });

  test('Wi-Fi mode escapes reserved characters and round-trips through a real PNG', async ({
    page,
  }) => {
    const studio = page.getByRole('region', { name: 'QR code builder' });
    const pngButton = studio.getByRole('button', { name: 'Download PNG', exact: true });

    await studio.getByRole('button', { name: 'Wi-Fi', exact: true }).click();
    const ssid = studio.locator('#qr-wifi-ssid');
    const password = studio.locator('#qr-wifi-password');
    await expect(ssid).toBeVisible();
    await expect(studio.getByText('Enter a network name to build your Wi-Fi code.')).toBeVisible();
    await expect(pngButton).toBeDisabled();

    await ssid.fill('Cafe;Guest');
    await expect(studio.locator('.qr-output svg')).toBeVisible();
    await expect(pngButton).toBeEnabled();

    await expect(password).toHaveAttribute('type', 'password');
    await password.fill('p@ss:word\\1,ok');
    await studio.getByRole('button', { name: 'Show password' }).click();
    await expect(password).toHaveAttribute('type', 'text');
    await expect(studio.getByRole('button', { name: 'Hide password' })).toBeVisible();
    await studio.getByRole('button', { name: 'Hide password' }).click();
    await expect(password).toHaveAttribute('type', 'password');

    await studio.locator('#qr-wifi-security').click();
    await studio.getByRole('option', { name: 'WEP', exact: true }).click();
    await studio.getByLabel('Hidden network').check();
    await expect(password).toBeVisible();

    const download = await clickAndDownload(page, () => pngButton.click());
    const expected = String.raw`WIFI:T:WEP;S:Cafe\;Guest;P:p@ss\:word\\1\,ok;H:true;;`;
    expect(decodeQrFromPng(download.bytes)).toBe(expected);

    await studio.locator('#qr-wifi-security').click();
    await studio.getByRole('option', { name: 'Open (no password)', exact: true }).click();
    await expect(password).toHaveCount(0);
    const openDownload = await clickAndDownload(page, () => pngButton.click());
    expect(decodeQrFromPng(openDownload.bytes)).toBe(
      String.raw`WIFI:T:nopass;S:Cafe\;Guest;H:true;;`,
    );
  });

  test('palette, module shape, and export size change the real output', async ({ page }) => {
    const studio = page.getByRole('region', { name: 'QR code builder' });
    const content = 'EpixTools — shaped QR ✓';
    await studio.locator('#qr-content').fill(content);

    await studio.getByRole('button', { name: 'Ocean', exact: true }).click();
    await studio.getByRole('button', { name: 'Dots', exact: true }).click();
    await studio.getByRole('button', { name: '512 px', exact: true }).click();
    const preview = studio.locator('.qr-output svg');
    await expect(preview).toHaveAttribute('width', '512');
    await expect(preview).toHaveAttribute('height', '512');
    await expect(preview.locator('circle').first()).toBeVisible();
    const colorFields = studio.locator('.color-field');
    await expect(colorFields.nth(0).locator('.color-hex')).toHaveText('#0b3b5c');
    await expect(colorFields.nth(1).locator('.color-hex')).toHaveText('#ecf6ff');

    const download = await clickAndDownload(page, () =>
      studio.getByRole('button', { name: 'Download PNG', exact: true }).click(),
    );
    const raster = PNG.sync.read(download.bytes);
    expect(raster.width).toBe(512);
    expect(raster.height).toBe(512);
    expect(decodeQrFromPng(download.bytes)).toBe(content);
  });

  test('low contrast warns without blocking, and a palette restores contrast', async ({ page }) => {
    const studio = page.getByRole('region', { name: 'QR code builder' });
    await studio.locator('#qr-content').fill('https://epixtools.com');
    const foregroundHex = studio.locator('.color-field').nth(0).locator('.color-hex');
    await studio.locator('#qr-color-foreground').click();
    const picker = page.getByRole('dialog', { name: 'Choose a color' });
    await expect(picker).toBeVisible();
    await picker.getByLabel('Hex color').fill('#C9C9C9');
    await page.keyboard.press('Escape');
    await expect(picker).toHaveCount(0);
    await expect(foregroundHex).toHaveText('#c9c9c9');

    const warning = studio.locator('.status-chip');
    await expect(warning).toContainText('Low contrast');
    await expect(warning).toHaveClass(/is-warn/);
    await expect(studio.locator('.qr-output svg')).toBeVisible();
    await expect(studio.getByRole('button', { name: 'Download PNG', exact: true })).toBeEnabled();
    await expect(studio.locator('.palette-button[aria-pressed="true"]')).toHaveCount(0);

    await studio.getByRole('button', { name: 'Forest', exact: true }).click();
    await expect(warning).toContainText('Good contrast');
    await expect(foregroundHex).toHaveText('#0c4a36');
    await expect(studio.locator('.palette-button[aria-pressed="true"]')).toContainText('Forest');
  });

  test('too-long content shows a specific error and recovers when shortened', async ({ page }) => {
    const studio = page.getByRole('region', { name: 'QR code builder' });
    await studio.locator('#qr-content').fill('a'.repeat(3000));

    const alert = studio.locator('.qr-error');
    await expect(alert).toContainText('too long for a QR code');
    await expect(studio.locator('.qr-output svg')).toHaveCount(0);
    await expect(studio.getByRole('button', { name: 'Download PNG', exact: true })).toBeDisabled();
    await expect(studio.getByRole('button', { name: 'Download SVG', exact: true })).toBeDisabled();

    await studio.locator('#qr-content').fill('Short again');
    await expect(studio.locator('.qr-output svg')).toBeVisible();
    await expect(alert).toHaveCount(0);
    await expect(studio.getByRole('button', { name: 'Download PNG', exact: true })).toBeEnabled();
  });

  test('center logo forces maximum error correction, exports, and rejects bad uploads', async ({
    page,
  }) => {
    const studio = page.getByRole('region', { name: 'QR code builder' });
    const content = 'https://epixtools.com/logo-check';
    await studio.locator('#qr-content').fill(content);
    const maximum = studio.getByRole('button', { name: /^Maximum/ });
    const low = studio.getByRole('button', { name: /^Low/ });
    const medium = studio.getByRole('button', { name: /^Medium/ });
    const high = studio.getByRole('button', { name: /^High/ });
    await expect(maximum).toHaveAttribute('aria-pressed', 'false');

    const logoInput = studio.locator('input[type="file"]');
    await logoInput.setInputFiles(fixture('logo.png'));
    await expect(studio.locator('.logo-preview')).toBeVisible();
    await expect(studio.locator('.logo-preview')).toHaveAttribute('alt', 'Your logo');
    await expect(maximum).toHaveAttribute('aria-pressed', 'true');
    await expect(maximum).toBeEnabled();
    await expect(low).toBeDisabled();
    await expect(medium).toBeDisabled();
    await expect(high).toBeDisabled();
    await expect(studio.getByText('Maximum is on so your logo is less likely to stop the code from scanning.')).toBeVisible();

    const pngDownload = await clickAndDownload(page, () =>
      studio.getByRole('button', { name: 'Download PNG', exact: true }).click(),
    );
    expect(decodeQrFromPng(pngDownload.bytes)).toBe(content);

    const svgDownload = await clickAndDownload(page, () =>
      studio.getByRole('button', { name: 'Download SVG', exact: true }).click(),
    );
    expect(svgDownload.bytes.toString('utf8')).toContain('<image href="data:image/png;base64,');

    // A rejected replacement keeps the previous valid logo.
    await logoInput.setInputFiles(fixture('notes.txt'));
    await expect(studio.getByRole('alert')).toContainText('Choose a PNG, JPG, or WebP image.');
    await expect(studio.locator('.logo-preview')).toBeVisible();
    await logoInput.setInputFiles({
      name: 'too-big.png',
      mimeType: 'image/png',
      buffer: Buffer.alloc(2 * 1024 * 1024 + 1),
    });
    await expect(studio.getByRole('alert')).toContainText('Logo must be 2 MB or smaller.');
    await expect(studio.locator('.logo-preview')).toBeVisible();

    await studio.getByRole('button', { name: 'Remove logo' }).click();
    await expect(studio.locator('.logo-preview')).toHaveCount(0);
    await expect(low).toBeEnabled();
    await expect(studio.getByText('Add logo')).toBeVisible();
  });
});

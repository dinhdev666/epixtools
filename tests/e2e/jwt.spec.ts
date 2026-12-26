import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { expectLayoutFits, waitForIslandHydration } from './support';

const studioFor = (page: Page): Locator => page.getByRole('region', { name: 'JWT Decoder' });

async function openStudio(page: Page): Promise<Locator> {
  await page.goto('/tools/jwt-decoder/');
  const studio = studioFor(page);
  await expect(studio).toBeVisible();
  await waitForIslandHydration(page, '.jwt-studio .kit-action');
  return studio;
}

function encodeSegment(text: string): string {
  return Buffer.from(text, 'utf8').toString('base64url');
}

function base64UrlJson(value: unknown): string {
  return encodeSegment(JSON.stringify(value));
}

function makeJwt(header: unknown, payload: unknown, signature = 'c2lnbmF0dXJl'): string {
  return `${base64UrlJson(header)}.${base64UrlJson(payload)}.${signature}`;
}

function claimRow(studio: Locator, label: string): Locator {
  return studio.locator('.jwt-claim-row').filter({ hasText: label });
}

const HEADER = { alg: 'HS256', typ: 'JWT' };

test.describe('JWT Decoder', () => {
  test('starts empty with decode controls and an unverified-signature warning', async ({ page }) => {
    const studio = await openStudio(page);
    const input = studio.locator('#jwt-input');
    await expect(input).toBeVisible();
    await expect(input).toHaveValue('');
    await expect(input).toHaveAccessibleName('JSON Web Token');
    await expect(input).toHaveAttribute('placeholder', 'Paste a JWT or Bearer token…');
    await expect(input).toHaveAttribute('dir', 'ltr');
    await expect(studio.locator('#jwt-input-hint')).toContainText(
      'Accepts three Base64URL segments, optionally prefixed with Bearer.',
    );

    await expect(studio.getByRole('heading', { name: 'Decoded token' })).toBeVisible();
    await expect(studio.locator('.kit-empty-title')).toHaveText(
      'Your decoded token will appear here',
    );
    await expect(studio.locator('.kit-empty-body')).toContainText(
      'Paste a JWT and select Decode token',
    );
    await expect(studio.getByRole('button', { name: 'Decode token', exact: true })).toBeEnabled();
    await expect(studio.getByRole('button', { name: 'Clear', exact: true })).toBeDisabled();
    await expect(studio.locator('.jwt-json')).toHaveCount(0);

    const notice = studio.locator('.kit-notice');
    await expect(notice).toBeVisible();
    await expect(notice).toHaveClass(/notice-warning/);
    await expect(notice).toContainText('does not verify the signature or trust the token');
    await expect(notice).toContainText('never paste tokens you do not have permission to inspect');
    await expect(studio.locator('input[type="color"], input[type="date"], select')).toHaveCount(0);
  });

  test('decodes header, payload, signature, and registered claims', async ({ page }) => {
    const studio = await openStudio(page);
    const payload = {
      iss: 'epixtools',
      sub: 'user-42',
      aud: ['api', 'web'],
      iat: 1_700_000_000,
      exp: 4_102_444_800,
      nbf: 1_700_000_000,
      custom: 'still in the payload JSON',
    };
    const token = makeJwt(HEADER, payload);
    await studio.locator('#jwt-input').fill(token);
    await studio.getByRole('button', { name: 'Decode token', exact: true }).click();

    const jsonBlocks = studio.locator('pre.jwt-json');
    await expect(jsonBlocks).toHaveCount(2);
    await expect(jsonBlocks.nth(0)).toBeVisible();
    await expect(studio.getByRole('heading', { name: 'Header', exact: true })).toBeVisible();
    await expect(studio.getByRole('heading', { name: 'Payload', exact: true })).toBeVisible();
    expect(await jsonBlocks.nth(0).textContent()).toBe(JSON.stringify(HEADER, null, 2));
    expect(await jsonBlocks.nth(1).textContent()).toBe(JSON.stringify(payload, null, 2));
    await expect(studio.locator('.jwt-signature')).toHaveText('c2lnbmF0dXJl');
    await expect(studio.locator('.kit-empty')).toHaveCount(0);

    const claims = studio.locator('.jwt-claims');
    await expect(claims).toBeVisible();
    await expect(studio.getByRole('heading', { name: 'Registered claims' })).toBeVisible();

    await expect(claimRow(studio, 'Issuer (iss)').locator('dd')).toHaveText('epixtools');
    await expect(claimRow(studio, 'Subject (sub)').locator('dd')).toHaveText('user-42');
    await expect(claimRow(studio, 'Audience (aud)').locator('dd')).toHaveText('api, web');

    const expiresRow = claimRow(studio, 'Expires (exp)');
    await expect(expiresRow).toContainText('UTC date and time');
    await expect(expiresRow).toContainText('Local date and time');
    await expect(expiresRow).toContainText('2100-01-01 00:00:00');
    await expect(expiresRow.locator('.jwt-badge')).toHaveText('Not expired');
    await expect(expiresRow.locator('.jwt-badge')).toHaveClass(/is-success/);

    const issuedRow = claimRow(studio, 'Issued at (iat)');
    await expect(issuedRow).toContainText('2023-11-14 22:13:20');
    await expect(issuedRow.locator('.jwt-badge')).toHaveCount(0);

    const notBeforeRow = claimRow(studio, 'Not before (nbf)');
    await expect(notBeforeRow).toContainText('2023-11-14 22:13:20');
    await expect(notBeforeRow.locator('.jwt-badge')).toHaveText('Active now');
    await expect(notBeforeRow.locator('.jwt-badge')).toHaveClass(/is-success/);

    // A Bearer prefix is accepted and decoded like the bare compact token.
    await studio.locator('#jwt-input').fill(`Bearer ${token}`);
    await expect(studio.locator('.jwt-json')).toHaveCount(0);
    await studio.getByRole('button', { name: 'Decode token', exact: true }).click();
    await expect(studio.locator('pre.jwt-json')).toHaveCount(2);
    await expect(claimRow(studio, 'Issuer (iss)').locator('dd')).toHaveText('epixtools');
  });

  test('marks expired and not-yet-valid tokens and rejects invalid time claims', async ({
    page,
  }) => {
    const studio = await openStudio(page);
    const input = studio.locator('#jwt-input');
    const decode = studio.getByRole('button', { name: 'Decode token', exact: true });

    await input.fill(
      makeJwt(HEADER, {
        exp: 1_600_000_000,
        nbf: 4_102_444_800,
      }),
    );
    await decode.click();

    const expiredRow = claimRow(studio, 'Expires (exp)');
    await expect(expiredRow).toContainText('2020-09-13 12:26:40');
    await expect(expiredRow.locator('.jwt-badge')).toHaveText('Expired');
    await expect(expiredRow.locator('.jwt-badge')).toHaveClass(/is-danger/);

    const notYetRow = claimRow(studio, 'Not before (nbf)');
    await expect(notYetRow).toContainText('2100-01-01 00:00:00');
    await expect(notYetRow.locator('.jwt-badge')).toHaveText('Not active yet');
    await expect(notYetRow.locator('.jwt-badge')).toHaveClass(/is-warning/);

    await expect(claimRow(studio, 'Issued at (iat)').locator('dd')).toHaveText('Not set');
    await expect(claimRow(studio, 'Issuer (iss)').locator('dd')).toHaveText('Not set');
    await expect(claimRow(studio, 'Subject (sub)').locator('dd')).toHaveText('Not set');
    await expect(claimRow(studio, 'Audience (aud)').locator('dd')).toHaveText('Not set');

    // A present but non-numeric time claim is invalid rather than missing.
    await input.fill(
      makeJwt(HEADER, {
        exp: 'tomorrow',
        nbf: true,
        iat: null,
      }),
    );
    await decode.click();
    await expect(claimRow(studio, 'Expires (exp)').locator('dd')).toHaveText('Invalid value');
    await expect(claimRow(studio, 'Not before (nbf)').locator('dd')).toHaveText('Invalid value');
    await expect(claimRow(studio, 'Issued at (iat)').locator('dd')).toHaveText('Not set');
    await expect(studio.locator('.jwt-badge')).toHaveCount(0);
    await expect(studio.locator('.jwt-claim-value.is-missing')).toHaveCount(6);

    // A non-array, non-string audience falls back to JSON text.
    await input.fill(makeJwt(HEADER, { aud: 42 }));
    await decode.click();
    await expect(claimRow(studio, 'Audience (aud)').locator('dd')).toHaveText('42');
  });

  test('reports specific errors for malformed, oversized, and non-object tokens', async ({
    page,
  }) => {
    const studio = await openStudio(page);
    const input = studio.locator('#jwt-input');
    const decode = studio.getByRole('button', { name: 'Decode token', exact: true });
    const alert = studio.locator('.kit-error-box[role="alert"]');

    const cases: Array<{ token: string; message: string }> = [
      { token: '', message: 'Paste a JWT first.' },
      { token: 'a'.repeat(50_001), message: 'That token is longer than 50,000 characters.' },
      {
        token: 'abc.def',
        message: 'Enter a JWT with three dot-separated Base64URL segments.',
      },
      {
        token: `abcde.${base64UrlJson({})}.sig`,
        message: 'One of the token segments isn’t valid Base64URL.',
      },
      {
        token: `${encodeSegment('{not json')}.${base64UrlJson({})}.sig`,
        message: 'The token header or payload isn’t valid JSON.',
      },
      {
        token: `${encodeSegment('[1,2]')}.${base64UrlJson({})}.sig`,
        message: 'The JWT header must be a JSON object.',
      },
      {
        token: `${base64UrlJson(HEADER)}.${encodeSegment('[1,2]')}.sig`,
        message: 'The JWT payload must be a JSON object.',
      },
      {
        token: `${Buffer.from([0xff, 0xfe]).toString('base64url')}.${base64UrlJson({})}.sig`,
        message: 'The token segments contain bytes that aren’t valid UTF-8.',
      },
    ];

    for (const entry of cases) {
      await input.fill(entry.token);
      await decode.click();
      await expect(alert).toBeVisible();
      await expect(alert).toContainText(entry.message);
      await expect(studio.locator('pre.jwt-json')).toHaveCount(0);
      await expect(studio.locator('.kit-empty')).toHaveCount(0);
      await expect(studio.locator('.jwt-badge')).toHaveCount(0);
    }

    // Editing clears the error and restores the empty state.
    await input.fill('still-not-a-token');
    await expect(alert).toHaveCount(0);
    await expect(studio.locator('.kit-empty-title')).toBeVisible();
    await decode.click();
    await expect(alert).toContainText('three dot-separated Base64URL segments');
  });

  test('clears the token, result, error, and copy state on Clear and edits', async ({ page }) => {
    const studio = await openStudio(page);
    const input = studio.locator('#jwt-input');
    const decode = studio.getByRole('button', { name: 'Decode token', exact: true });
    const clear = studio.getByRole('button', { name: 'Clear', exact: true });

    const token = makeJwt(HEADER, { sub: 'clear-me' });
    await input.fill(token);
    await decode.click();
    await expect(studio.locator('pre.jwt-json')).toHaveCount(2);
    await expect(clear).toBeEnabled();

    await input.fill(`${token}x`);
    await expect(studio.locator('pre.jwt-json')).toHaveCount(0);
    await expect(studio.locator('.kit-empty-title')).toBeVisible();

    await input.fill('broken');
    await decode.click();
    await expect(studio.getByRole('alert')).toContainText('three dot-separated');
    await clear.click();
    await expect(input).toHaveValue('');
    await expect(studio.locator('[role="alert"]')).toHaveCount(0);
    await expect(studio.locator('.kit-empty-title')).toBeVisible();
    await expect(clear).toBeDisabled();
  });

  test.describe('copying', () => {
    test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

    test('copies header, payload, and signature exactly with feedback', async ({ page }) => {
      const studio = await openStudio(page);
      const payload = { iss: 'epixtools', exp: 4_102_444_800 };
      const token = makeJwt(HEADER, payload, 'c2lnbmF0dXJl');
      const status = studio.locator('.kit-status');

      await studio.locator('#jwt-input').fill(token);
      await studio.getByRole('button', { name: 'Decode token', exact: true }).click();
      await expect(status).toHaveText('');

      const copyHeader = studio.getByRole('button', { name: 'Copy header JSON', exact: true });
      await copyHeader.click();
      await expect(status).toHaveText('Copied');
      await expect(copyHeader).toHaveClass(/is-copied/);
      await expect
        .poll(() => page.evaluate(() => navigator.clipboard.readText()))
        .toBe(JSON.stringify(HEADER, null, 2));

      await studio.getByRole('button', { name: 'Copy payload JSON', exact: true }).click();
      await expect(status).toHaveText('Copied');
      await expect
        .poll(() => page.evaluate(() => navigator.clipboard.readText()))
        .toBe(JSON.stringify(payload, null, 2));

      await studio.getByRole('button', { name: 'Copy signature', exact: true }).click();
      await expect(status).toHaveText('Copied');
      await expect
        .poll(() => page.evaluate(() => navigator.clipboard.readText()))
        .toBe('c2lnbmF0dXJl');

      // Changing the token clears the result and the copied status.
      await studio.locator('#jwt-input').fill(`${token} `);
      await expect(status).toHaveText('');
      await expect(studio.locator('pre.jwt-json')).toHaveCount(0);
    });

    test('handles an empty signature and reports clipboard failures', async ({ page }) => {
      const studio = await openStudio(page);
      const input = studio.locator('#jwt-input');
      const decode = studio.getByRole('button', { name: 'Decode token', exact: true });

      await input.fill(makeJwt(HEADER, { sub: 'unsigned' }, ''));
      await decode.click();
      await expect(studio.locator('.jwt-signature')).toHaveText('—');
      await expect(
        studio.getByRole('button', { name: 'Copy signature', exact: true }),
      ).toBeDisabled();

      await page.evaluate(() => {
        Object.defineProperty(navigator, 'clipboard', { configurable: true, get: () => undefined });
        Document.prototype.execCommand = () => false;
      });
      await studio.getByRole('button', { name: 'Copy header JSON', exact: true }).click();
      const alert = studio.locator('.kit-error-box[role="alert"]');
      await expect(alert).toContainText(
        'Couldn’t copy automatically. Select the value and copy it manually.',
      );
      await expect(studio.locator('.kit-status')).toHaveText('');
      await expect(
        studio.getByRole('button', { name: 'Copy header JSON', exact: true }),
      ).not.toHaveClass(/is-copied/);
      await expect(studio.locator('pre.jwt-json')).toHaveCount(2);
    });
  });

  test.describe('mobile layout', () => {
    for (const width of [390, 320]) {
      test(`fits at ${width}px with a long decoded token`, async ({ page }) => {
        await page.setViewportSize({ width, height: 844 });
        const studio = await openStudio(page);
        await expectLayoutFits(page);

        const longValue = 'a-very-long-claim-value-that-should-wrap-safely-'.repeat(8);
        await studio.locator('#jwt-input').fill(
          makeJwt(HEADER, {
            iss: 'epixtools',
            sub: longValue,
            aud: ['api', 'web', longValue],
            iat: 1_700_000_000,
            exp: 4_102_444_800,
            nbf: 1_600_000_000,
          }),
        );
        await studio.getByRole('button', { name: 'Decode token', exact: true }).click();
        await expect(studio.locator('pre.jwt-json')).toHaveCount(2);
        await expectLayoutFits(page);
      });
    }
  });
});

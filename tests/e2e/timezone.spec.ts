import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import en from '../../src/i18n/en';
import { waitForIslandHydration } from './support';

const MESSAGES = en;
const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

async function openStudio(page: Page): Promise<Locator> {
  await page.goto('/tools/timezone-converter/');
  const studio = page.getByRole('region', { name: MESSAGES['tool.timezone.name'] });
  await expect(studio).toBeVisible();
  await waitForIslandHydration(page, '.timezone-studio');
  // Let the mount effect seed the local anchor zone and today's meeting date.
  await page.waitForTimeout(100);
  return studio;
}

async function chooseZone(page: Page, triggerId: string, zone: string): Promise<void> {
  await page.locator('#' + triggerId).click();
  await page.getByRole('option', { name: zone, exact: true }).click();
}

interface PickerTarget {
  year: number;
  /** Zero-based month, matching Date.UTC. */
  month: number;
  day: number;
  hour: string;
  minute: string;
  second: string;
}

async function pickDateTime(page: Page, studio: Locator, target: PickerTarget): Promise<void> {
  await studio.getByRole('button', { name: MESSAGES['timezone.dateLabel'], exact: true }).click();
  const dialog = page.getByRole('dialog', { name: MESSAGES['picker.dateTimeDialog'] });
  await expect(dialog).toBeVisible();
  for (let step = 0; step < 120; step += 1) {
    const label = (await dialog.locator('.calendar-month').innerText()).trim();
    const [monthName, yearText] = label.split(' ');
    const year = Number(yearText);
    const monthIndex = MONTHS.indexOf(monthName ?? '');
    if (year === target.year && monthIndex === target.month) break;
    if (year !== target.year) {
      const name = year > target.year ? MESSAGES['picker.previousYear'] : MESSAGES['picker.nextYear'];
      await dialog.getByRole('button', { name, exact: true }).click();
    } else {
      const name =
        monthIndex > target.month ? MESSAGES['picker.previousMonth'] : MESSAGES['picker.nextMonth'];
      await dialog.getByRole('button', { name, exact: true }).click();
    }
  }
  const dayLabel = new Intl.DateTimeFormat('en-US', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(target.year, target.month, target.day)));
  await dialog.getByRole('button', { name: dayLabel, exact: true }).click();
  await dialog.getByLabel(MESSAGES['picker.hour']).fill(target.hour);
  await dialog.getByLabel(MESSAGES['picker.minute']).fill(target.minute);
  await dialog.getByLabel(MESSAGES['picker.second']).fill(target.second);
  await dialog.getByRole('button', { name: MESSAGES['picker.done'], exact: true }).click();
  await expect(dialog).toHaveCount(0);
}

test.describe('Time Zone Converter & Meeting Planner', () => {
  test('converts across zones, reports DST gaps and folds, and copies results', async ({
    page,
    context,
  }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    const studio = await openStudio(page);

    await expect(studio.locator('.kit-empty-title')).toHaveText(MESSAGES['timezone.emptyTitle']);
    await chooseZone(page, 'timezone-anchor-zone', 'America/New_York');
    await pickDateTime(page, studio, {
      year: 2024,
      month: 2,
      day: 10,
      hour: '02',
      minute: '30',
      second: '00',
    });

    await studio.locator('#timezone-convert').click();
    await expect(studio.locator('.timezone-gap-note')).toHaveText(MESSAGES['timezone.gapNote']);
    await expect(studio.locator('.timezone-fold-note')).toHaveCount(0);
    await expect(studio.locator('.timezone-result-card')).toHaveCount(3);

    const newYorkCard = studio.locator('.timezone-result-card').filter({ hasText: 'America/New_York' });
    await expect(newYorkCard).toContainText('-04:00');
    await expect(newYorkCard).toContainText('2024-03-10 03:30:00');
    await expect(newYorkCard).toContainText('EDT');
    const tokyoCard = studio.locator('.timezone-result-card').filter({ hasText: 'Asia/Tokyo' });
    await expect(tokyoCard).toContainText('+09:00');
    await expect(studio.getByRole('status')).toHaveText(MESSAGES['timezone.statusReady']);

    await studio.locator('#timezone-copy').click();
    await expect
      .poll(() => page.evaluate(() => navigator.clipboard.readText()))
      .toContain('America/New_York');
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    expect(copied).toContain(MESSAGES['timezone.gapNote']);
    expect(copied).toContain('-04:00');
    expect(copied).toContain('2024-03-10 03:30:00');

    await pickDateTime(page, studio, {
      year: 2024,
      month: 10,
      day: 3,
      hour: '01',
      minute: '30',
      second: '00',
    });
    await studio.locator('#timezone-convert').click();
    await expect(studio.locator('.timezone-fold-note')).toHaveText(MESSAGES['timezone.foldNote']);
    await expect(studio.locator('.timezone-gap-note')).toHaveCount(0);
    const foldCard = studio.locator('.timezone-result-card').filter({ hasText: 'America/New_York' });
    await expect(foldCard).toContainText('2024-11-03 01:30:00');
    await expect(foldCard).toContainText('-04:00');
  });

  test('meeting planner finds overlapping slots and handles empty, no-overlap and invalid states', async ({
    page,
  }) => {
    const studio = await openStudio(page);
    await studio.getByRole('button', { name: MESSAGES['timezone.modeMeeting'], exact: true }).click();
    await expect(studio.locator('.kit-empty-title')).toHaveText(MESSAGES['timezone.meetingEmptyTitle']);

    await studio.locator('#timezone-add-participant').click();
    await chooseZone(page, 'timezone-participant-zone-1', 'UTC');
    await studio.locator('#timezone-add-participant').click();
    await chooseZone(page, 'timezone-participant-zone-2', 'Asia/Tokyo');

    await studio.locator('#timezone-find-meeting').click();
    await expect(studio.locator('.timezone-no-overlap')).toContainText(
      MESSAGES['timezone.meetingNoOverlap'],
    );

    await studio.locator('#timezone-participant-start-2').fill('18');
    await studio.locator('#timezone-participant-end-2').fill('24');
    await studio.locator('#timezone-find-meeting').click();
    await expect(studio.locator('.timezone-slot')).toHaveCount(1);
    const slot = studio.locator('.timezone-slot');
    await expect(slot.locator('.timezone-slot-title')).toContainText('UTC');
    const rows = slot.locator('.timezone-slot-row');
    await expect(rows).toHaveCount(2);
    await expect(rows.nth(0)).toContainText('UTC');
    await expect(rows.nth(0)).toContainText('9:00 AM–3:00 PM');
    await expect(rows.nth(1)).toContainText('Asia/Tokyo');
    await expect(rows.nth(1)).toContainText('+09:00');
    await expect(studio.getByRole('status')).toHaveText(MESSAGES['timezone.statusReady']);

    await studio.locator('#timezone-duration').fill('10');
    await studio.locator('#timezone-find-meeting').click();
    await expect(studio.getByRole('alert')).toContainText(MESSAGES['timezone.errorInvalidInput']);
    await expect(studio.locator('.timezone-slot')).toHaveCount(0);

    await studio.locator('#timezone-duration').fill('60');
    await studio.locator('#timezone-participant-start-2').fill('9');
    await studio.locator('#timezone-participant-end-2').fill('17');
    await studio.locator('#timezone-find-meeting').click();
    await expect(studio.locator('.timezone-no-overlap')).toContainText(
      MESSAGES['timezone.meetingNoOverlap'],
    );
  });
});

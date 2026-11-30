import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';

async function setLandingRequest(page: Page, value: string) {
  await page.getByRole('button', { name: 'Demo controls' }).click();
  await page.getByLabel('Landing page request').selectOption(value);
  await page.getByRole('button', { name: 'Done', exact: true }).click();
}

test('a landing-page timeout or unavailable result pauses the page and never declines it', async ({
  page,
}) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Your everyday, balanced.' })).toBeVisible();
  await expect(page.getByTestId('balance')).toHaveText('£12,480.50');

  for (const cause of ['timeout', 'unavailable']) {
    await setLandingRequest(page, cause);
    const outcome = page.getByTestId('landing-request-outcome');
    await expect(outcome).toHaveAttribute('data-outcome', 'temporary');
    await expect(outcome).toHaveAttribute('data-cause', cause);
    await expect(outcome).toContainText('Temporary pause');
    await expect(outcome).toContainText('This page is paused');
    await expect(outcome).toContainText(
      'There is a temporary problem loading this page. No decision has been made.',
    );
    await expect(outcome).toContainText('Try again now, or resume later.');
    await expect(outcome).not.toContainText('Request declined');
    await expect(outcome).not.toContainText('That decision stands');
    await expect(outcome).not.toContainText('Payment not completed');
    await expect(outcome).not.toContainText('Payment declined');
    await expect(page.getByTestId('balance')).toHaveCount(0);
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(outcome).toHaveAttribute('data-outcome', 'temporary');
    await expect(outcome).toContainText('Still paused. You can try again, or resume later.');
    await expect(outcome).not.toContainText('Request declined');
  }

  await page.getByRole('button', { name: 'Payments', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'A little closer. One payment away.' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Overview', exact: true }).click();
  const resumed = page.getByTestId('landing-request-outcome');
  await expect(resumed).toHaveAttribute('data-outcome', 'temporary');
  await expect(resumed).toHaveAttribute('data-cause', 'unavailable');
  await expect(resumed).not.toContainText('Request declined');

  await setLandingRequest(page, 'rejected');
  const declined = page.getByTestId('landing-request-outcome');
  await expect(declined).toHaveAttribute('data-outcome', 'rejected');
  await expect(declined).toHaveAttribute('data-cause', 'rejected');
  await expect(declined).toContainText('Declined');
  await expect(declined).toContainText('Request declined');
  await expect(declined).toContainText('That decision stands');
  await expect(declined).toContainText('There is nothing to resume.');
  await expect(declined).not.toContainText('This page is paused');
  await expect(declined).not.toContainText('temporary problem');
  await expect(declined).not.toContainText('resume later');
  await expect(declined).not.toContainText('Try again');
  await expect(page.getByRole('button', { name: 'Try again' })).toHaveCount(0);

  await setLandingRequest(page, 'ready');
  await expect(page.getByTestId('landing-request-outcome')).toHaveCount(0);
  await expect(page.getByTestId('balance')).toHaveText('£12,480.50');
});

test('reset clears a paused landing page', async ({ page }) => {
  await page.goto('/');
  await setLandingRequest(page, 'timeout');
  await expect(page.getByTestId('landing-request-outcome')).toHaveAttribute(
    'data-outcome',
    'temporary',
  );
  await page.getByRole('button', { name: 'Demo controls' }).click();
  await page.getByRole('button', { name: 'Reset demo data' }).click();
  await page.getByRole('button', { name: 'Reset everything' }).click();
  await expect(page.getByTestId('balance')).toHaveText('£12,480.50');
  await expect(page.getByTestId('landing-request-outcome')).toHaveCount(0);
});

for (const width of [1440, 390])
  for (const cause of ['timeout', 'rejected'] as const)
    test(`landing ${cause} at ${width}px has no WCAG AA violations`, async ({ page }) => {
      await page.setViewportSize({ width, height: 1000 });
      await page.goto('/');
      await setLandingRequest(page, cause);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
        true,
      );
      const result = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
        .analyze();
      expect(
        result.violations.map((item) => ({
          id: item.id,
          nodes: item.nodes.map((node) => ({ target: node.target, failure: node.failureSummary })),
        })),
      ).toEqual([]);
    });

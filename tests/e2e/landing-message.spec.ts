import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

async function chooseLanding(page: Page, value: string) {
  await page.getByRole('button', { name: 'Demo controls' }).click();
  await page.getByLabel('Landing page request').selectOption(value);
  await page.getByRole('button', { name: 'Done', exact: true }).click();
}

async function openLanding(page: Page) {
  await page.getByRole('button', { name: 'Apply', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Open an account' })).toBeVisible();
}

test('timeout and unavailable show a temporary error and never the decline', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('balance')).toHaveText('£12,480.50');

  for (const [value, detail] of [
    ['timeout', 'The landing page request timed out.'],
    ['unavailable', 'The landing page is temporarily unavailable.'],
  ] as const) {
    await chooseLanding(page, value);
    await openLanding(page);
    const message = page.getByTestId('landing-customer-message');
    await expect(message).toHaveAttribute('data-outcome', 'temporary_error');
    await expect(message).toHaveAttribute('data-appearance', 'warning');
    await expect(message).toContainText('This page is paused for a moment');
    await expect(message).toContainText('This is a temporary problem');
    await expect(message).toContainText('Your application is paused');
    await expect(message).toContainText('You can try again now, or resume later.');
    await expect(message).toContainText('Temporary pause');
    await expect(message).toContainText(detail);
    await expect(message).not.toContainText('Application declined');
    await expect(message).not.toContainText('That decision stands');
    await expect(message).not.toContainText('Payment declined');
    await expect(message).not.toContainText('Payment not completed');
    await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
    await page.getByRole('button', { name: 'Try again' }).click();
    const retry = page.getByTestId('landing-retry-status');
    await expect(retry).toContainText('This page is still paused');
    await expect(retry).toContainText('You can resume later.');
    await expect(retry).not.toContainText('Application declined');
    await expect(message).toHaveAttribute('data-outcome', 'temporary_error');
  }

  await page.getByRole('button', { name: 'Overview', exact: true }).click();
  await expect(page.getByTestId('balance')).toHaveText('£12,480.50');
});

test('a declined application stays distinct from the temporary pause', async ({ page }) => {
  await page.goto('/');
  await chooseLanding(page, 'rejected');
  await openLanding(page);
  const message = page.getByTestId('landing-customer-message');
  await expect(message).toHaveAttribute('data-outcome', 'rejected');
  await expect(message).toHaveAttribute('data-appearance', 'error');
  await expect(message).toContainText('Application declined');
  await expect(message).toContainText('That decision stands for this application.');
  await expect(message).toContainText('Declined');
  await expect(message).not.toContainText('This page is paused for a moment');
  await expect(message).not.toContainText('temporary problem');
  await expect(message).not.toContainText('resume later');
  await expect(message).not.toContainText('Temporary pause');
  await expect(page.getByRole('button', { name: 'Try again' })).toHaveCount(0);
  await expect(page.getByTestId('landing-retry-status')).toHaveCount(0);
});

test('a loaded landing page shows neither pause nor decline', async ({ page }) => {
  await page.goto('/');
  await openLanding(page);
  const message = page.getByTestId('landing-customer-message');
  await expect(message).toHaveAttribute('data-outcome', 'ready');
  await expect(message).toHaveAttribute('data-appearance', 'success');
  await expect(message).toContainText('Landing page available');
  await expect(message).toContainText('No application decision has been made.');
  await expect(message).not.toContainText('Application declined');
  await expect(message).not.toContainText('This page is paused for a moment');
  await expect(page.getByRole('button', { name: 'Try again' })).toHaveCount(0);
});

for (const width of [1440, 390])
  for (const [value, name] of [
    ['ready', 'available'],
    ['timeout', 'timeout'],
    ['unavailable', 'unavailable'],
    ['rejected', 'declined'],
  ] as const)
    test(`landing page ${name} at ${width}px has no WCAG AA violations`, async ({ page }) => {
      await page.setViewportSize({ width, height: 1000 });
      await page.goto('/');
      await chooseLanding(page, value);
      await openLanding(page);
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

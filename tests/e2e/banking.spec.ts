import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

async function startPayment(page: Page, amount = '25.99') {
  await page.getByRole('button', { name: 'Make a payment', exact: true }).first().click();
  await page.getByLabel('Amount (GBP)').fill(amount);
}
async function controls(page: Page, scenario: string) {
  await page.getByRole('button', { name: 'Demo controls' }).click();
  await page.getByLabel('Simulated payment outcome').selectOption(scenario);
  await page.getByRole('button', { name: 'Done', exact: true }).click();
}
async function identityControls(page: Page, scenario: string) {
  await page.getByRole('button', { name: 'Demo controls' }).click();
  await page.getByLabel('Simulated identity check').selectOption(scenario);
  await page.getByRole('button', { name: 'Done', exact: true }).click();
}
async function expectNoSeriousViolations(page: Page) {
  const result = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(result.violations).toEqual([]);
}

test('overview renders cleanly and payment persists exactly once', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('requestfailed', (request) => errors.push(`Failed request: ${request.url()}`));
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Your everyday, balanced.' })).toBeVisible();
  await expect(page.getByTestId('balance')).toHaveText('£12,480.50');
  await page.evaluate(() => document.fonts.ready);
  await startPayment(page);
  await page.getByLabel('Reference (optional)').fill('Friday essentials');
  await page.getByRole('button', { name: 'Review payment' }).click();
  await expect(page.getByText('Adyen (simulated)', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Confirm £25.99 payment' }).click();
  await expect(page.getByRole('heading', { name: 'A little thing, taken care of.' })).toBeVisible();
  await page.getByRole('button', { name: 'Back to overview' }).click();
  await expect(page.getByTestId('balance')).toHaveText('£12,454.51');
  await page.reload();
  await expect(page.getByTestId('balance')).toHaveText('£12,454.51');
  await page.getByRole('button', { name: 'Activity', exact: true }).click();
  await page.getByLabel('Search payments').fill('Friday essentials');
  await expect(page.locator('.transaction-row')).toHaveCount(1);
  await page.locator('.transaction-row').click();
  await expect(page.getByRole('dialog')).toContainText('Friday essentials');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('bank payment uses Worldpay and resets safely', async ({ page }) => {
  await page.goto('/');
  await startPayment(page, '48.00');
  await page.getByRole('radio', { name: /Bank payment/ }).check();
  await page.getByRole('button', { name: 'Review payment' }).click();
  await expect(page.getByText('Worldpay (simulated)', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Confirm £48.00 payment' }).click();
  await page.getByRole('button', { name: 'Back to overview' }).click();
  await expect(page.getByTestId('balance')).toHaveText('£12,432.50');
  await page.getByRole('button', { name: 'Demo controls' }).click();
  await page.getByRole('button', { name: 'Reset demo data' }).click();
  await page.getByRole('button', { name: 'Keep my changes' }).click();
  await expect(page.getByTestId('balance')).toHaveText('£12,432.50');
  await page.getByRole('button', { name: 'Demo controls' }).click();
  await page.getByRole('button', { name: 'Reset demo data' }).click();
  await page.getByRole('button', { name: 'Reset everything' }).click();
  await expect(page.getByTestId('balance')).toHaveText('£12,480.50');
});

for (const scenario of ['declined', 'unavailable'])
  test(`${scenario} leaves balance unchanged and can retry`, async ({ page }) => {
    await page.goto('/');
    await controls(page, scenario);
    await startPayment(page, '10.00');
    await page.getByRole('button', { name: 'Review payment' }).click();
    await page.getByRole('button', { name: 'Confirm £10.00 payment' }).click();
    await expect(page.getByRole('alert')).toContainText('No money has left your account');
    await controls(page, 'success');
    await page.getByRole('button', { name: 'Confirm £10.00 payment' }).click();
    await expect(
      page.getByRole('heading', { name: 'A little thing, taken care of.' }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Back to overview' }).click();
    await expect(page.getByTestId('balance')).toHaveText('£12,470.50');
  });

test('validation and budget editing work', async ({ page }) => {
  await page.goto('/');
  await startPayment(page, '1.999');
  await page.getByRole('button', { name: 'Review payment' }).click();
  await expect(page.getByRole('alert')).toContainText('2 decimal places');
  await page.getByLabel('Amount (GBP)').fill('0');
  await page.getByRole('button', { name: 'Review payment' }).click();
  await expect(page.getByRole('alert')).toContainText('greater than zero');
  await page.getByRole('button', { name: 'Budgets', exact: true }).click();
  await page.getByRole('button', { name: 'Edit Shopping budget' }).click();
  await page.getByLabel('Monthly limit (GBP)').fill('900.00');
  await page.getByRole('button', { name: 'Save budget' }).click();
  await expect(page.getByRole('status')).toContainText('Shopping budget updated');
  await expect(page.getByRole('progressbar', { name: 'Shopping budget used' })).toHaveAttribute(
    'aria-valuetext',
    /£900.00/,
  );
  await page.reload();
  await page.getByRole('button', { name: 'Budgets', exact: true }).click();
  await expect(page.getByRole('progressbar', { name: 'Shopping budget used' })).toHaveAttribute(
    'aria-valuetext',
    /£900.00/,
  );
});

test('corrupt or inaccessible storage recovers without blocking payments', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('meridian_bank_state', '{bad json'));
  await page.goto('/');
  await expect(page.getByText('Browser storage notice')).toBeVisible();
  await expect(page.getByTestId('balance')).toHaveText('£12,480.50');
  await startPayment(page, '15');
  await page.getByRole('button', { name: 'Review payment' }).click();
  await page.getByRole('button', { name: 'Confirm £15.00 payment' }).click();
  await expect(page.getByRole('heading', { name: 'A little thing, taken care of.' })).toBeVisible();
});

test('denied storage keeps app interactive', async ({ page }) => {
  await page.addInitScript(() => {
    Storage.prototype.getItem = () => {
      throw new Error('Storage denied');
    };
    Storage.prototype.setItem = () => {
      throw new Error('Storage denied');
    };
  });
  await page.goto('/');
  await expect(
    page.getByText('Changes are kept for this visit only.', { exact: false }),
  ).toBeVisible();
  await startPayment(page, '5');
  await page.getByRole('button', { name: 'Review payment' }).click();
  await page.getByRole('button', { name: 'Confirm £5.00 payment' }).click();
  await expect(page.getByRole('heading', { name: 'A little thing, taken care of.' })).toBeVisible();
});

test('mobile layout, keyboard dialog and empty search', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Your everyday, balanced.' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole('button', { name: 'Activity', exact: true }).click();
  await page.getByLabel('Search payments').fill('not a payment');
  await expect(page.getByRole('heading', { name: 'No matching payments' })).toBeVisible();
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(page.locator('.transaction-row')).toHaveCount(8);
  await startPayment(page, '12.50');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole('button', { name: 'Review payment' }).click();
  await page.getByRole('button', { name: 'Confirm £12.50 payment' }).click();
  await expect(page.getByRole('heading', { name: 'A little thing, taken care of.' })).toBeVisible();
  await page.getByRole('button', { name: 'View receipt' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'View receipt' })).toBeFocused();
});

test('identity timeout can be resumed and a rejection cannot', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Apply', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Open an account online' })).toBeVisible();
  await page.getByRole('radio', { name: /Saver account/ }).check();
  await identityControls(page, 'landing_timeout');
  await page.getByRole('button', { name: 'Start identity check' }).click();
  const opening = page.getByTestId('account-opening');
  await expect(opening.getByRole('alert')).toContainText('temporary problem');
  await expect(opening.getByRole('alert')).toContainText('has not been declined');
  await expect(opening).not.toContainText("We can't open this account");
  await expect(page.getByTestId('identity-outcome-code')).toHaveText('LANDING_TIMEOUT');
  await expect(page.getByRole('radio', { name: /Saver account/ })).toBeChecked();
  const reference = await page.getByTestId('application-ref').innerText();
  await expectNoSeriousViolations(page);

  await page.reload();
  await page.getByRole('button', { name: 'Apply', exact: true }).click();
  await expect(page.getByTestId('application-ref')).toHaveText(reference);
  await expect(page.getByTestId('identity-outcome-code')).toHaveText('LANDING_TIMEOUT');
  await identityControls(page, 'ready');
  await page.getByRole('button', { name: 'Resume identity check' }).click();
  await expect(opening).toContainText('Identity check completed');
  await expect(page.getByTestId('application-ref')).toHaveText(reference);
  await expect(page.getByRole('button', { name: 'Resume identity check' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Overview', exact: true }).click();
  await expect(page.getByTestId('balance')).toHaveText('£12,480.50');

  await page.getByRole('button', { name: 'Apply', exact: true }).click();
  await page.getByRole('button', { name: 'Start a new application' }).click();
  await identityControls(page, 'identity_timeout');
  await page.getByRole('button', { name: 'Start identity check' }).click();
  await expect(page.getByTestId('identity-outcome-code')).toHaveText('IDENTITY_TIMEOUT');
  await expect(opening.getByRole('alert')).toContainText('temporary problem');
  const secondReference = await page.getByTestId('application-ref').innerText();
  expect(secondReference).not.toBe(reference);

  await identityControls(page, 'rejected');
  await page.getByRole('button', { name: 'Resume identity check' }).click();
  await expect(opening.getByRole('alert')).toContainText("We can't open this account");
  await expect(page.getByTestId('identity-outcome-code')).toHaveText('IDENTITY_REJECTED');
  await expect(page.getByRole('button', { name: 'Resume identity check' })).toHaveCount(0);
  await identityControls(page, 'landing_timeout');
  await expect(opening.getByRole('alert')).toContainText('That result stands');
  await expect(page.getByTestId('identity-outcome-code')).toHaveText('IDENTITY_REJECTED');
  await expectNoSeriousViolations(page);

  await page.getByRole('button', { name: 'Start a new application' }).click();
  await expect(page.getByTestId('application-ref')).toHaveCount(0);
  await page.getByRole('button', { name: 'Start identity check' }).click();
  await expect(page.getByTestId('identity-outcome-code')).toHaveText('LANDING_TIMEOUT');
  await expect(page.getByTestId('application-ref')).not.toHaveText(secondReference);

  await page.getByRole('button', { name: 'Demo controls' }).click();
  await page.getByRole('button', { name: 'Reset demo data' }).click();
  await page.getByRole('button', { name: 'Reset everything' }).click();
  await page.getByRole('button', { name: 'Apply', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Start identity check' })).toBeVisible();
  await expect(page.getByTestId('application-ref')).toHaveCount(0);
});

test('account opening timeout fits on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await identityControls(page, 'identity_timeout');
  await page.getByRole('button', { name: 'Apply', exact: true }).click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
  await page.getByRole('button', { name: 'Start identity check' }).click();
  await expect(page.getByRole('button', { name: 'Resume identity check' })).toBeVisible();
  await expect(page.getByTestId('identity-outcome-code')).toHaveText('IDENTITY_TIMEOUT');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
});

import { expect, test } from '@playwright/test';

test.use({ trace: 'off', video: 'off', screenshot: 'off' });

test('@smoke isolated browser session signs in, restores the session and signs out', async ({ page }) => {
  test.skip(!process.env.E2E_STAFF_EMAIL || !process.env.E2E_STAFF_PASSWORD, 'E2E_STAFF_EMAIL and E2E_STAFF_PASSWORD are required');
  await page.goto('/login');
  await page.getByLabel('Work Email').fill(process.env.E2E_STAFF_EMAIL!);
  await page.getByLabel('Password', { exact: true }).fill(process.env.E2E_STAFF_PASSWORD!);
  await page.getByLabel('Password', { exact: true }).press('Enter');
  await expect(page).toHaveURL(/\/$/, { timeout: 15_000 });
  await page.goto('/settings');
  await expect(page.getByText('Log out', { exact: true }).last()).toBeVisible();
  await page.getByText('Log out', { exact: true }).last().click();
  await expect(page).toHaveURL(/\/login(?:\?|$)/);
  await page.goto('/settings');
  await expect(page).toHaveURL(/\/login(?:\?|$)/);
});

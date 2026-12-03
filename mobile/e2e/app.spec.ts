import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const publicRoutes = ['/login', '/forgot-password'];
const protectedRoutes = ['/', '/employees', '/departments', '/attendance', '/leave', '/payroll', '/recruitment', '/training', '/benefits', '/reports', '/notifications', '/settings'];

function captureRuntimeFailures(page: Page) {
  const failures: string[] = [];
  page.on('pageerror', (error) => failures.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error' && !/401|favicon/i.test(message.text())) failures.push(`console: ${message.text()}`);
  });
  page.on('requestfailed', (request) => failures.push(`request: ${request.method()} ${request.url()} (${request.failure()?.errorText})`));
  page.on('response', (response) => {
    if (response.status() >= 500) failures.push(`response: ${response.status()} ${response.url()}`);
  });
  return failures;
}

test('@smoke login renders without a blank screen or runtime failures', async ({ page }) => {
  const failures = captureRuntimeFailures(page);
  await page.goto('/login');
  await expect(page.getByText('Welcome back')).toBeVisible();
  await expect(page.getByLabel('Work Email')).toBeVisible();
  await expect(page.getByLabel('Password', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Sign in securely' })).toBeVisible();
  expect(failures).toEqual([]);
});

test('@smoke client validation rejects empty credentials', async ({ page }) => {
  await page.goto('/login');
  await page.getByRole('button', { name: 'Sign in securely' }).click();
  await expect(page.getByText('Enter a valid work email address.')).toBeVisible();
  await expect(page.getByText('Enter your password.')).toBeVisible();
});

for (const route of protectedRoutes) {
  test(`@smoke unauthenticated ${route} redirects to login`, async ({ page }) => {
    await page.goto(route);
    await expect(page).toHaveURL(/\/login(?:\?|$)/);
    await expect(page.getByText('Welcome back')).toBeVisible();
  });
}

for (const route of publicRoutes) {
  test(`@accessibility ${route} has no serious axe violations`, async ({ page }, testInfo) => {
    await page.goto(route);
    await page.waitForLoadState('networkidle');
    const results = await new AxeBuilder({ page }).analyze();
    const material = results.violations.filter((violation) => ['serious', 'critical'].includes(violation.impact || ''));
    await testInfo.attach('axe-results', { body: JSON.stringify(results, null, 2), contentType: 'application/json' });
    expect(material).toEqual([]);
  });
}


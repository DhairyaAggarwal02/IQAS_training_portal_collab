import { test, expect } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    window.turnstile = { render: (_element, options) => { setTimeout(() => options.callback('test-captcha'), 0); return 1; }, remove: () => {} };
  });
  await page.route('**/api/v1/auth/me', route => route.fulfill({ status: 401, json: { message: 'Not signed in' } }));
  await page.route('**/api/v1/auth/config', route => route.fulfill({ json: { data: { turnstileSiteKey: 'test-key' } } }));
});

test('participant login asks only for email, handles bad code and supports changing email', async ({ page }) => {
  await page.route('**/api/v1/auth/email-otp/request', route => route.fulfill({ json: { data: { challengeId: 'test-id' }, message: 'If this email is eligible, a code will be sent.' } }));
  await page.route('**/api/v1/auth/email-otp/verify', route => route.fulfill({ status: 400, json: { message: 'The code is incorrect or expired.' } }));
  await page.goto('/login/user');
  await expect(page.getByLabel('Password', { exact: true })).toHaveCount(0);
  await page.getByLabel('Email address', { exact: true }).fill('participant@example.test');
  await page.getByRole('button', { name: 'Send code', exact: true }).click();
  await expect(page.getByRole('button', { name: /Resend in/ })).toBeDisabled();
  await page.getByLabel('Six-digit email code').fill('123456');
  await page.getByRole('button', { name: 'Verify email', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('incorrect or expired');
  await expect(page).toHaveURL(/login\/user/);
  await page.getByRole('button', { name: 'Change email' }).click();
  await expect(page.getByLabel('Email address', { exact: true })).toBeEditable();
});

test('registration verifies email before showing password-free details', async ({ page }) => {
  await page.route('**/api/v1/auth/email-otp/request', route => route.fulfill({ json: { data: { challengeId: 'registration' } } }));
  await page.route('**/api/v1/auth/email-otp/verify', route => route.fulfill({ json: { data: { emailProof: 'test-proof', email: 'participant@example.test' } } }));
  await page.goto('/register');
  await page.getByLabel('Email address', { exact: true }).fill('participant@example.test');
  await page.getByRole('button', { name: 'Send code', exact: true }).click();
  await page.getByLabel('Six-digit email code').fill('123456');
  await page.getByRole('button', { name: 'Verify email', exact: true }).click();
  await expect(page.locator('#reg-email')).toHaveValue('participant@example.test');
  await expect(page.locator('#reg-email')).not.toBeEditable();
  await expect(page.locator('input[type="password"]')).toHaveCount(0);
});

test('assessor uses email OTP while trainer and administrator retain passwords', async ({ page }) => {
  await page.goto('/assessor/login');
  await expect(page.getByRole('button', { name: 'Send code', exact: true })).toBeVisible();
  await expect(page.locator('input[type="password"]')).toHaveCount(0);
  await page.goto('/login/trainer');
  await expect(page.getByLabel('Password', { exact: true })).toBeVisible();
  await page.goto('/login/admin');
  await expect(page.getByLabel('Password', { exact: true })).toBeVisible();
});

import { test, expect } from '@playwright/test';

const admin = { id: 99, firstName: 'Test', lastName: 'Admin', role: 'ADMIN', roles: ['ADMIN'], email: 'admin@example.test' };
const profile = { id: 7, firstName: 'Managed', lastName: 'Person', email: 'owner@example.test', accountType: 'INDIVIDUAL', role: 'USER', managementMode: 'ADMIN_MANAGED', managedById: 99, phone: '+919876543210', addressLine: 'Test Road', city: 'Delhi', state: 'Delhi', addressCountry: 'India', postalCode: '110001' };

test('managed workspace unlocks without participant OTP and keeps form data across route selection', async ({ page }) => {
  let ended = false;
  await page.route('**/api/v1/auth/me', route => route.fulfill({ json: { data: admin } }));
  await page.route('**/api/v1/users/7', route => route.fulfill({ json: { data: profile } }));
  await page.route('**/api/v1/managed-accounts/7/conversion', route => route.fulfill({ json: { data: null } }));
  await page.route('**/api/v1/managed-accounts/7/start', route => route.fulfill({ json: { data: { id: 'delegation', expiresAt: new Date(Date.now() + 900000).toISOString() } } }));
  await page.route('**/api/v1/managed-accounts/7', route => {
    expect(route.request().headers()['x-managed-access']).toBe('delegation');
    return route.fulfill({ json: { data: { profile, applications: [], trainings: [{ id: 11, title: 'Quality management' }], members: [], account: null, courses: [], administrators: [] } } });
  });
  await page.route('**/api/v1/managed-accounts/7/actions/end', route => { ended = true; return route.fulfill({ json: { data: {} } }); });
  await page.goto('/dashboard/admin/managed-accounts/7');
  await expect(page.getByRole('heading', { name: 'Unlock management workspace' })).toBeVisible();
  await page.getByLabel('Your authenticator code', { exact: true }).fill('123456');
  await page.getByRole('button', { name: 'Unlock for 15 minutes' }).click();
  await expect(page.getByText('Managing owner@example.test', { exact: true })).toBeVisible();
  await page.getByLabel('Training', { exact: true }).selectOption('11');
  await page.getByLabel('Registration route', { exact: true }).selectOption('late-registration');
  await expect(page.getByLabel('Training', { exact: true })).toHaveValue('11');
  await page.screenshot({ path: test.info().outputPath('workspace-light.png'), fullPage: true, animations: 'disabled' });
  await page.getByRole('button', { name: 'Switch to dark mode' }).click();
  await page.screenshot({ path: test.info().outputPath('workspace-dark.png'), fullPage: true, animations: 'disabled' });
  await page.getByRole('button', { name: 'Profile & members', exact: true }).click();
  await expect(page.getByLabel('First name', { exact: true })).toHaveValue('Managed');
  await page.getByRole('button', { name: 'End management', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Unlock management workspace' })).toBeVisible();
  await expect.poll(() => ended).toBe(true);
});

test('account conversion requires a separate Super Admin review and evidence', async ({ page }) => {
  const reviewer = { ...admin, id: 100, role: 'SUPER_ADMIN', roles: ['SUPER_ADMIN'] };
  const pending = { id: 'pending-request', requestedById: 99, contact: 'Owner by phone', reason: 'Owner requested assisted service', consent: 'Owner agreed during the recorded support call', expiresAt: new Date(Date.now() + 86400000).toISOString() };
  await page.route('**/api/v1/auth/me', route => route.fulfill({ json: { data: reviewer } }));
  await page.route('**/api/v1/users/7', route => route.fulfill({ json: { data: { ...profile, managementMode: 'SELF' } } }));
  await page.route('**/api/v1/managed-accounts/7/conversion', route => route.fulfill({ json: { data: pending } }));
  let approved;
  await page.route('**/api/v1/managed-accounts/7/conversion/approve', route => {
    approved = route.request().postDataJSON();
    return route.fulfill({ json: { data: { id: 7, managedById: 99 } } });
  });
  await page.goto('/dashboard/admin/managed-accounts/7');
  await expect(page.getByRole('heading', { name: 'Independent approval required' })).toBeVisible();
  await page.getByLabel("How did you independently verify the owner's authorisation?").fill('Called the owner at the independently verified contact number.');
  await page.getByLabel('Your authenticator code').fill('123456');
  await page.getByRole('button', { name: 'Approve conversion', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Unlock management workspace' })).toBeVisible();
  expect(approved.requestId).toBe('pending-request');
});

test('managed account creation has authorisation and TOTP but no password field', async ({ page }) => {
  await page.route('**/api/v1/auth/me', route => route.fulfill({ json: { data: admin } }));
  await page.goto('/dashboard/admin/managed-accounts/new');
  await expect(page.getByRole('heading', { name: 'Create managed account' })).toBeVisible();
  await page.getByLabel('Account type', { exact: true }).selectOption('ORGANISATION');
  await expect(page.getByLabel('Organisation name', { exact: true })).toBeVisible();
  await expect(page.getByLabel('Authorisation record: who agreed, when and how')).toHaveJSProperty('required', true);
  await expect(page.getByLabel('Your authenticator code')).toHaveJSProperty('required', true);
  await expect(page.locator('input[type="password"]')).toHaveCount(0);
  await expect(page.getByRole('checkbox', { name: /I have permission/ })).toHaveJSProperty('required', true);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: test.info().outputPath('create-mobile.png'), fullPage: true, animations: 'disabled' });
});

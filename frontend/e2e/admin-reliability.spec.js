import { test, expect } from '@playwright/test';

const admin = { id: 99, firstName: 'Test', lastName: 'Admin', role: 'ADMIN', roles: ['ADMIN'], email: 'admin@example.test' };

test('support access requires a reason and code, displays a read-only banner and ends explicitly', async ({ page }) => {
  const person = { id: 1, firstName: 'Support', lastName: 'Participant', role: 'USER', roles: ['USER'], email: 'person@example.test', isActive: true, accountType: 'INDIVIDUAL', createdAt: '2026-09-01' };
  const expiresAt = new Date(Date.now() + 900000).toISOString();
  let ended = false;
  await page.route('**/api/v1/auth/me', route => route.fulfill({ json: { data: admin } }));
  await page.route('**/api/v1/users/directory?*', route => route.fulfill({ json: { data: { users: [person], total: 1, totalAccounts: 1, page: 1, pageCount: 1, counts: { general: 1 } } } }));
  await page.route('**/api/v1/users/1', route => route.fulfill({ json: { data: person } }));
  await page.route('**/api/v1/auth/support/users/1/deliveries', route => route.fulfill({ json: { data: { requests: [], emails: [], assessorAvailable: true } } }));
  await page.route('**/api/v1/auth/support/users/1/start', route => route.fulfill({ json: { data: { id: 'support-1', expiresAt } } }));
  await page.route('**/api/v1/auth/support/sessions/support-1', route => route.fulfill({ json: { data: { name: 'Support Participant', email: person.email, portal: 'USER', expiresAt, records: [] } } }));
  await page.route('**/api/v1/auth/support/sessions/support-1/end', route => { ended = true; return route.fulfill({ json: {} }); });
  await page.goto('/dashboard/admin/users');
  await page.getByRole('button', { name: 'View Profile', exact: true }).click();
  const open = page.getByRole('button', { name: 'Open read-only support access' });
  await expect(open).toBeDisabled();
  await page.getByLabel('Reason for access').fill('Help participant find course status');
  await page.getByLabel('Your authenticator code').fill('123456');
  await open.click();
  await expect(page.getByText('Read-only support access · Support Participant')).toBeVisible();
  await expect(page.getByText('You are viewing this account as an administrator.', { exact: false })).toBeVisible();
  await page.getByRole('button', { name: 'End support access', exact: true }).click();
  await expect(open).toBeVisible();
  await expect.poll(() => ended).toBe(true);
});

test('an authentication outage keeps the protected URL and offers retry', async ({ page }) => {
  await page.route('**/api/v1/auth/me', route => route.fulfill({ status: 503, json: { message: 'Database unavailable' } }));
  await page.goto('/dashboard/admin/trainings');
  await expect(page.getByRole('alert')).toContainText('has not been signed out');
  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
  await expect(page).toHaveURL(/dashboard\/admin\/trainings/);
});

test('account search and pagination survive reload without downloading every account', async ({ page }) => {
  await page.route('**/api/v1/auth/me', route => route.fulfill({ json: { data: admin } }));
  await page.route('**/api/v1/users/directory?*', route => {
    const query = new URL(route.request().url()).searchParams;
    const current = Number(query.get('page') || 1);
    return route.fulfill({ json: { data: { users: [{ id: current, firstName: 'Person', lastName: String(current), roles: ['USER'], role: 'USER', isActive: true, createdAt: '2026-09-01' }], total: 30, totalAccounts: 30, page: current, pageSize: 25, pageCount: 2, counts: { general: 30 } } } });
  });
  await page.goto('/dashboard/admin/users');
  await page.getByPlaceholder('Search name, email, phone, or organisation').fill('Person');
  await expect(page.getByText('Page 1 of 2')).toBeVisible();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(page.getByText('Page 2 of 2')).toBeVisible();
  await page.reload();
  await expect(page.getByPlaceholder('Search name, email, phone, or organisation')).toHaveValue('Person');
  await expect(page.getByText('Page 2 of 2')).toBeVisible();
});

test('browser Back does not discard an unsaved training without confirmation', async ({ page }) => {
  await page.route('**/api/v1/auth/me', route => route.fulfill({ json: { data: admin } }));
  await page.route('**/api/v1/trainings/admin', route => route.fulfill({ json: { data: [] } }));
  await page.route('**/api/v1/users/trainers', route => route.fulfill({ json: { data: [] } }));
  await page.route('**/api/payments', route => route.fulfill({ json: { data: [] } }));
  await page.goto('/dashboard/admin/trainings');
  await page.getByRole('button', { name: /^Trainings Create and manage/ }).click();
  await page.locator('#create-training-btn').click();
  await page.locator('input[name="title"]').fill('Keep my unsaved title');
  const previous = page.url();
  page.once('dialog', dialog => dialog.dismiss());
  await page.goBack();
  await expect(page).toHaveURL(previous);
  await expect(page.locator('input[name="title"]')).toHaveValue('Keep my unsaved title');
});

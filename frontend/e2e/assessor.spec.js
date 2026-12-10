import { test, expect } from '@playwright/test';

const course = { id: 8, title: 'Medical testing course', pathway: 'ASSESSOR_TRAINING', applicationType: 'MEDICAL_TESTING', price: 200, priceUSD: 0, scheduleState: 'UPCOMING', status: 'PUBLISHED', registrationStatus: 'OPEN', scheduleType: 'TO_BE_ANNOUNCED' };
const account = {
  id: 1, firstName: 'Test', lastName: 'Participant', certificateName: 'Test Participant', email: 'test@example.test', dateOfBirth: '1990-01-01', applicationTypes: ['MEDICAL_TESTING'],
  applications: [{ id: 1, pathway: 'ASSESSOR_TRAINING', status: 'APPROVED', enrollments: [] }],
  preRegistrations: [{ id: 1, courseId: 8, course, status: 'PAYMENT_PENDING', paymentCurrency: 'INR', paymentAmount: 100, paymentReceived: 40, paymentStatus: 'SUCCESS', paymentSubmissions: [{ id: 1, createdAt: '2026-09-01', currency: 'INR', receivedAmount: 40, status: 'SUCCESS', transactionId: 'FIRST' }] }],
};

test.beforeEach(async ({ page }) => {
  await page.route('**/api/v1/auth/me', route => route.fulfill({ status: 401, json: { message: 'No general portal session' } }));
});

test('a service failure displays retry, not login or an empty programme', async ({ page }) => {
  let fail = true;
  await page.route('**/api/assessor-programme/me', route => route.fulfill({ status: fail ? 503 : 200, json: fail ? { message: 'Service temporarily unavailable' } : { data: account } }));
  await page.route('**/api/assessor-programme/courses', route => route.fulfill({ json: { data: [course] } }));
  await page.goto('/assessor/dashboard');
  await expect(page.getByRole('alert')).toContainText('Service temporarily unavailable');
  await expect(page).toHaveURL(/assessor\/dashboard/);
  fail = false;
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('heading', { name: 'My Assessor Programme' })).toBeVisible();
});

test('payment history uses the agreed fee and tab survives a reload', async ({ page }) => {
  await page.route('**/api/assessor-programme/me', route => route.fulfill({ json: { data: account } }));
  await page.route('**/api/assessor-programme/courses', route => route.fulfill({ json: { data: [course] } }));
  await page.goto('/assessor/dashboard');
  await page.getByRole('button', { name: 'Payments', exact: true }).click();
  await expect(page).toHaveURL(/tab=PAYMENTS/);
  await page.reload();
  await expect(page.locator('.assessor-payment-facts')).toContainText('₹100');
  await expect(page.locator('.assessor-payment-facts')).not.toContainText('₹200');
  await page.getByText('Payment history (1)').click();
  await expect(page.getByRole('cell', { name: 'FIRST', exact: true })).toBeVisible();
});

test('closing pre-registration removes the backdrop and restores scrolling', async ({ page }) => {
  await page.route('**/api/assessor-programme/me', route => route.fulfill({ json: { data: { ...account, preRegistrations: [] } } }));
  await page.route('**/api/assessor-programme/courses', route => route.fulfill({ json: { data: [course] } }));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/assessor/dashboard?tab=BROWSE');
  await page.getByRole('button', { name: 'Start pre-registration' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByRole('button', { name: 'Close dialog' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.locator('.modal-overlay')).toHaveCount(0);
  expect(await page.evaluate(() => document.body.style.overflow)).not.toBe('hidden');
});

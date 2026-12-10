const test = require('node:test');
const assert = require('node:assert/strict');

test('outbound email is always disabled in the test environment', async () => {
  const originalEnvironment = process.env.NODE_ENV;
  const originalMode = process.env.OUTBOUND_EMAIL_MODE;
  const originalUser = process.env.SMTP_USER;
  const originalPassword = process.env.SMTP_PASS;

  process.env.NODE_ENV = 'test';
  process.env.OUTBOUND_EMAIL_MODE = 'live';
  process.env.SMTP_USER = 'should-not-connect@example.test';
  process.env.SMTP_PASS = 'not-a-real-password';

  try {
    const { sendMail } = require('../src/services/mail.service');
    const result = await sendMail({
      to: 'nobody@example.test',
      subject: 'Test message',
      text: 'This must never leave the test process.',
    });
    assert.deepEqual(result, { skipped: true, reason: 'outbound-email-disabled' });
  } finally {
    if (originalEnvironment === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = originalEnvironment;
    if (originalMode === undefined) delete process.env.OUTBOUND_EMAIL_MODE;
    else process.env.OUTBOUND_EMAIL_MODE = originalMode;
    if (originalUser === undefined) delete process.env.SMTP_USER;
    else process.env.SMTP_USER = originalUser;
    if (originalPassword === undefined) delete process.env.SMTP_PASS;
    else process.env.SMTP_PASS = originalPassword;
  }
});

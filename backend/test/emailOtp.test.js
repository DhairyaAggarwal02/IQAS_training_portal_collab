const test = require('node:test');
const assert = require('node:assert/strict');
process.env.JWT_SECRET = 'email-otp-unit-test-secret-only';
const { digest, seal, unseal } = require('../src/services/emailOtp.service');

test('OTP digests are bound to their challenge and do not store the code', () => {
  assert.notEqual(digest('first', '123456'), digest('second', '123456'));
  assert.notEqual(digest('first', '123456'), digest('first', '654321'));
  assert.equal(digest('first', '123456').length, 64);
});
test('queued login email is encrypted with authenticated encryption', () => {
  const content = { text: 'Your code is 123456' };
  const first = seal(content);
  const second = seal(content);
  assert.notEqual(first, second);
  assert.deepEqual(unseal(first), content);
  const tampered = Buffer.from(first, 'base64');
  tampered[tampered.length - 1] ^= 1;
  assert.throws(() => unseal(tampered.toString('base64')));
});

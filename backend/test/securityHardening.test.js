const test = require('node:test');
const assert = require('node:assert/strict');
const net = require('node:net');
const { once } = require('node:events');
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'security-hardening-unit-test-secret-only';
const prisma = require('../src/db/prisma');
const { scanUpload } = require('../src/services/uploadScan.service');

test('production uploads fail closed when a scanner is not configured', async () => {
  const env = process.env.NODE_ENV, host = process.env.CLAMAV_HOST;
  process.env.NODE_ENV = 'production'; delete process.env.CLAMAV_HOST;
  try { await assert.rejects(scanUpload(Buffer.from('document')), error => error.statusCode === 503); }
  finally { process.env.NODE_ENV = env; if (host !== undefined) process.env.CLAMAV_HOST = host; }
});

test('scanner streams exact bytes and rejects infected, error and incomplete replies', async () => {
  const oldHost = process.env.CLAMAV_HOST, oldPort = process.env.CLAMAV_PORT;
  const document = Buffer.from('unchanged signed PDF test bytes');
  for (const verdict of ['stream: OK\0', 'stream: Test FOUND\0', 'stream: size limit ERROR\0', 'invalid']) {
    let received;
    const server = net.createServer(socket => {
      let data = Buffer.alloc(0);
      socket.on('data', chunk => {
        data = Buffer.concat([data, chunk]);
        if (data.length >= 10 + 4 + document.length + 4) {
          assert.equal(data.subarray(0, 10).toString(), 'zINSTREAM\0');
          assert.equal(data.readUInt32BE(10), document.length);
          received = data.subarray(14, 14 + document.length);
          socket.end(verdict);
        }
      });
    });
    server.listen(0, '127.0.0.1'); await once(server, 'listening');
    process.env.CLAMAV_HOST = '127.0.0.1'; process.env.CLAMAV_PORT = String(server.address().port);
    try {
      if (verdict === 'stream: OK\0') await scanUpload(document);
      else await assert.rejects(scanUpload(document), error => error.statusCode === (verdict.includes('FOUND') ? 400 : 503));
      assert.deepEqual(received, document);
    } finally { server.close(); await once(server, 'close'); }
  }
  if (oldHost === undefined) delete process.env.CLAMAV_HOST; else process.env.CLAMAV_HOST = oldHost;
  if (oldPort === undefined) delete process.env.CLAMAV_PORT; else process.env.CLAMAV_PORT = oldPort;
});

test('account TOTP budget is shared and failures persist outside authentication transactions', async () => {
  const original = prisma.$queryRaw;
  const events = prisma.operationalEvent.create;
  const seen = [];
  prisma.$queryRaw = async (...args) => { seen.push(args); return [{ count: 11 }]; };
  prisma.operationalEvent.create = async () => ({});
  try {
    const { consumeLimit } = require('../src/services/securityLimit.service');
    await assert.rejects(consumeLimit('totp', 42), error => error.statusCode === 429);
    assert.equal(seen.length, 1);
    prisma.$queryRaw = async () => { throw new Error('offline'); };
    await assert.rejects(consumeLimit('totp', 42), error => error.statusCode === 503);
  } finally { prisma.$queryRaw = original; prisma.operationalEvent.create = events; }
});

test('new mail jobs never persist plaintext reset links', async () => {
  const oldEnv = process.env.NODE_ENV, oldMode = process.env.OUTBOUND_EMAIL_MODE;
  const mail = require('../src/services/mail.service');
  const jobs = require('../src/services/backgroundJob.service');
  const original = { suppression: prisma.emailSuppression.findUnique, create: prisma.emailDelivery.create, enqueue: jobs.enqueue };
  process.env.NODE_ENV = 'development'; process.env.OUTBOUND_EMAIL_MODE = 'live';
  prisma.emailSuppression.findUnique = async () => null;
  prisma.emailDelivery.create = async () => ({ id: 'delivery-test' });
  let payload;
  jobs.enqueue = async input => { payload = input.payload; return { id: 'job-test' }; };
  try {
    await mail.sendMail({ to: 'test@example.com', subject: 'Reset', text: 'https://example.com/reset/SECRET', html: '<p>SECRET</p>' });
    assert.equal(payload.text, undefined); assert.equal(payload.html, undefined);
    assert.equal(JSON.stringify(payload).includes('SECRET'), false);
    assert.equal(require('../src/services/emailOtp.service').unseal(payload.sensitiveContent).text, 'https://example.com/reset/SECRET');
  } finally {
    prisma.emailSuppression.findUnique = original.suppression; prisma.emailDelivery.create = original.create; jobs.enqueue = original.enqueue;
    process.env.NODE_ENV = oldEnv; if (oldMode === undefined) delete process.env.OUTBOUND_EMAIL_MODE; else process.env.OUTBOUND_EMAIL_MODE = oldMode;
  }
});

test('public certificate downloads fail even with a verification token', async () => {
  await assert.rejects(require('../src/services/certificate.service').getPublicCertificateFile('token'), error => error.statusCode === 403);
});

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");

const {
  MARKER_CONTENT,
  MARKER_FILE,
  configuredRoot,
  preparePrivateStorage,
  validatePrivateStorage,
} = require("../src/services/storageHealth.service");
const { deliveryError, permanentRecipientFailure } = require("../src/services/mail.service");

test("production storage normalizes edge quotes and rejects malformed or unapproved roots", () => {
  assert.equal(configuredRoot({
    NODE_ENV: "production",
    PRIVATE_STORAGE_ROOT: '"\\"/app/uploads/private-storage"',
  }), "/app/uploads/private-storage");
  assert.throws(() => configuredRoot({
    NODE_ENV: "production",
    PRIVATE_STORAGE_ROOT: '/app/uploads/pri"vate-storage',
  }), /invalid/);
  assert.throws(() => configuredRoot({
    NODE_ENV: "production",
    PRIVATE_STORAGE_ROOT: "/tmp/private-storage",
    PRIVATE_STORAGE_ALLOWED_PREFIX: "/app/uploads",
  }), /child/);
});

test("storage preparation is idempotent and validation checks the marker", async () => {
  const prefix = await fs.mkdtemp(path.join(os.tmpdir(), "iqas-storage-test-"));
  const root = path.join(prefix, "private-storage");
  const environment = {
    NODE_ENV: "production",
    PRIVATE_STORAGE_ALLOWED_PREFIX: prefix,
    PRIVATE_STORAGE_ROOT: root,
  };

  try {
    await preparePrivateStorage(environment);
    await preparePrivateStorage(environment);
    assert.equal(await fs.readFile(path.join(root, MARKER_FILE), "utf8"), MARKER_CONTENT);
    assert.deepEqual(await validatePrivateStorage(environment), { root, healthy: true });
  } finally {
    await fs.rm(prefix, { recursive: true, force: true });
  }
});

test("SMTP recipient failures are permanent while network failures remain retryable", () => {
  const missing = Object.assign(new Error("550 5.1.1 user unknown"), { responseCode: 550 });
  assert.equal(permanentRecipientFailure(missing), true);
  assert.equal(deliveryError(missing).retryable, false);

  const timeout = Object.assign(new Error("Connection timed out"), { code: "ETIMEDOUT" });
  assert.equal(permanentRecipientFailure(timeout), false);
  assert.equal(deliveryError(timeout).retryable, true);
});

test('private storage preserves bytes, rejects traversal and supports WebP receipts', async () => {
  const store = require('../src/services/localFileStore');
  const uploads = require('../src/utils/uploadStorage');
  const temporary = await fs.mkdtemp(path.join(os.tmpdir(), 'iqas-file-store-test-'));
  try {
    const bytes = Buffer.from('RIFF0000WEBP');
    const key = await store.put(temporary, '.webp', bytes);
    assert.deepEqual(await fs.readFile(store.localPath(temporary, key)), bytes);
    assert.equal(store.localPath(temporary, '../other.pdf'), null);
    assert.equal(store.localPath(temporary, '..\\other.pdf'), null);
    assert.ok(uploads.resolvePaymentScreenshot(key).endsWith(key));
    assert.ok(uploads.resolveTrainerPayoutProof(key).endsWith(key));
    await store.remove(temporary, key);
    await assert.rejects(fs.stat(path.join(temporary, key)), { code: 'ENOENT' });
  } finally { await fs.rm(temporary, { recursive: true, force: true }); }
});

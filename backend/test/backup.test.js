const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');

test('backup decryption authenticates data and never overwrites existing output', async () => {
  const temporary = await fs.mkdtemp(path.join(os.tmpdir(), 'iqas-backup-test-'));
  try {
    const key = crypto.randomBytes(32), nonce = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, nonce);
    const plain = Buffer.from('test archive contents');
    const encrypted = Buffer.concat([Buffer.from('IQASBK01'), nonce, cipher.update(plain), cipher.final(), cipher.getAuthTag()]);
    const input = path.join(temporary, 'input.iqasbak'), output = path.join(temporary, 'output');
    await fs.writeFile(input, encrypted);
    const decrypt = secret => spawnSync(process.execPath, [path.resolve(__dirname, '../scripts/decrypt-backup.js'), input, output], { env: { ...process.env, BACKUP_ENCRYPTION_KEY: secret.toString('hex') }, encoding: 'utf8' });
    assert.notEqual(decrypt(crypto.randomBytes(32)).status, 0);
    await assert.rejects(fs.stat(output), { code: 'ENOENT' });
    assert.equal(decrypt(key).status, 0);
    assert.deepEqual(await fs.readFile(output), plain);
    assert.notEqual(decrypt(key).status, 0);
    assert.deepEqual(await fs.readFile(output), plain);
  } finally { await fs.rm(temporary, { recursive: true, force: true }); }
});

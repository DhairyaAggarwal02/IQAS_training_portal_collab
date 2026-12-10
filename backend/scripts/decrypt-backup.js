const fs = require('node:fs/promises');
const { createReadStream, createWriteStream } = require('node:fs');
const crypto = require('node:crypto');
const { pipeline } = require('node:stream/promises');

async function main() {
  const [input, output] = process.argv.slice(2);
  if (!input || !output || !/^[a-f0-9]{64}$/i.test(process.env.BACKUP_ENCRYPTION_KEY || '')) throw new Error('Usage: BACKUP_ENCRYPTION_KEY=<secret> node scripts/decrypt-backup.js backup.iqasbak new-output.tar.gz');
  const handle = await fs.open(input, 'r');
  let stream;
  try {
    const { size } = await handle.stat();
    if (size < 36) throw new Error('Invalid backup.');
    const header = Buffer.alloc(20), tag = Buffer.alloc(16);
    await handle.read(header, 0, 20, 0); await handle.read(tag, 0, 16, size - 16);
    if (header.subarray(0, 8).toString() !== 'IQASBK01') throw new Error('Unknown backup format.');
    const decipher = crypto.createDecipheriv('aes-256-gcm', Buffer.from(process.env.BACKUP_ENCRYPTION_KEY, 'hex'), header.subarray(8));
    decipher.setAuthTag(tag);
    // Exclusive creation prevents overwriting any existing file.
    const out = await fs.open(output, 'wx', 0o600);
    stream = out.createWriteStream();
    await pipeline(createReadStream(input, { start: 20, end: size - 17 }), decipher, stream);
    console.log('Backup authenticated and decrypted. Restore only into an isolated environment first.');
  } catch (error) {
    if (stream) await fs.unlink(output).catch(() => {});
    throw error;
  } finally { await handle.close(); }
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });

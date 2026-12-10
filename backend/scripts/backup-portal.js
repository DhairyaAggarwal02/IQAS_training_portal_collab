// Run on the backend host during a maintenance window. Nothing is uploaded or
// deleted from live storage. Store the resulting encrypted file off-host.
require('dotenv').config({ quiet: true });
const fs = require('node:fs/promises');
const { createReadStream, createWriteStream } = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const { promisify } = require('node:util');
const { execFile } = require('node:child_process');
const { pipeline } = require('node:stream/promises');
const run = promisify(execFile);
const { configuredRoot } = require('../src/services/storageHealth.service');

async function main() {
  if (process.env.BACKUP_MAINTENANCE_CONFIRMED !== 'yes') throw new Error('Pause portal writes and the worker, then set BACKUP_MAINTENANCE_CONFIRMED=yes.');
  if (!/^[a-f0-9]{64}$/i.test(process.env.BACKUP_ENCRYPTION_KEY || '')) throw new Error('Provide a separate 32-byte hex BACKUP_ENCRYPTION_KEY from your secret manager.');
  if (!path.isAbsolute(process.env.BACKUP_OUTPUT_DIR || '')) throw new Error('BACKUP_OUTPUT_DIR must be an existing absolute directory outside runtime storage.');
  const output = await fs.realpath(process.env.BACKUP_OUTPUT_DIR);
  const storage = await fs.realpath(configuredRoot());
  if (output === storage || output.startsWith(storage + path.sep)) throw new Error('Backup output must be outside runtime storage.');
  const database = new URL(process.env.DATABASE_URL);
  if (!['postgres:', 'postgresql:'].includes(database.protocol)) throw new Error('PostgreSQL DATABASE_URL is required.');
  const temporary = await fs.mkdtemp(path.join(os.tmpdir(), 'iqas-backup-'));
  let target;
  try {
    const dump = path.join(temporary, 'database.dump');
    await run('pg_dump', ['--format=custom', '--no-owner', '--file', dump], { env: {
      ...process.env, PGHOST: database.hostname, PGPORT: database.port || '5432', PGDATABASE: decodeURIComponent(database.pathname.slice(1)),
      PGUSER: decodeURIComponent(database.username), PGPASSWORD: decodeURIComponent(database.password),
      ...(database.searchParams.get('sslmode') ? { PGSSLMODE: database.searchParams.get('sslmode') } : {}),
    } });
    await run('pg_restore', ['--list', dump]);
    await fs.cp(storage, path.join(temporary, 'private-storage'), { recursive: true });
    const uploads = process.env.BACKUP_LEGACY_UPLOADS_ROOT || path.resolve(__dirname, '../uploads');
    if (!path.isAbsolute(uploads)) throw new Error('BACKUP_LEGACY_UPLOADS_ROOT must be absolute.');
    try { await fs.cp(uploads, path.join(temporary, 'uploads'), {
      recursive: true,
      // Production private storage often sits below uploads. Archive it once.
      filter: source => source !== storage && !source.startsWith(storage + path.sep),
    }); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
    await fs.writeFile(path.join(temporary, 'manifest.json'), JSON.stringify({ format: 1, createdAt: new Date().toISOString(), contents: ['database.dump', 'private-storage', 'uploads (if present)'], note: 'Environment secrets are excluded; retain those separately.' }, null, 2), { mode: 0o600 });
    const archive = path.join(temporary, 'bundle.tar.gz');
    const entries = (await fs.readdir(temporary)).filter(name => name !== 'bundle.tar.gz');
    await run('tar', ['-czf', archive, '-C', temporary, ...entries]);
    const nonce = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', Buffer.from(process.env.BACKUP_ENCRYPTION_KEY, 'hex'), nonce);
    target = path.join(output, `iqas-${new Date().toISOString().replace(/[:.]/g, '-')}-${crypto.randomUUID()}.iqasbak`);
    await fs.writeFile(target, Buffer.concat([Buffer.from('IQASBK01'), nonce]), { flag: 'wx', mode: 0o600 });
    await pipeline(createReadStream(archive), cipher, createWriteStream(target, { flags: 'a', mode: 0o600 }));
    await fs.appendFile(target, cipher.getAuthTag());
    console.log(`Encrypted database and file backup created: ${target}`);
  } catch (error) {
    if (target) await fs.unlink(target).catch(() => {});
    throw error;
  } finally { await fs.rm(temporary, { recursive: true, force: true }); }
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });

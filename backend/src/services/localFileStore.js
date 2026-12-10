// Storage boundary: database records retain opaque keys, never host-specific
// paths. An object-store implementation must also replace localPath consumers
// with streams; changing an environment variable alone is not sufficient.
const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const fsSync = require('node:fs');
const path = require('node:path');

const validKey = key => typeof key === 'string' && key.length > 0 && key !== '.' && key !== '..' && !/[\\/\0]/.test(key);
const localPath = (directory, key, legacyDirectory) => {
  if (!validKey(key)) return null;
  const current = path.join(directory, key);
  return legacyDirectory && !fsSync.existsSync(current) ? path.join(legacyDirectory, key) : current;
};
const put = async (directory, extension, buffer) => {
  if (!/^\.[a-z0-9]+$/i.test(extension)) throw new Error('Invalid storage extension.');
  await fs.mkdir(directory, { recursive: true });
  const key = `${crypto.randomUUID()}${extension}`;
  await fs.writeFile(localPath(directory, key), buffer, { flag: 'wx', mode: 0o600 });
  return key;
};
const remove = async (directory, key) => {
  if (!key) return;
  const file = localPath(directory, key);
  if (!file) throw new Error('Invalid storage key.');
  await fs.unlink(file).catch(error => { if (error.code !== 'ENOENT') throw error; });
};
module.exports = { put, localPath, remove };

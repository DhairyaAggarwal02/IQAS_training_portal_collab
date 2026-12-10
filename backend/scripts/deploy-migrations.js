require('dotenv').config();
const { spawnSync } = require('node:child_process');
const migrationUrl = process.env.MIGRATION_DATABASE_URL || (process.env.NODE_ENV !== 'production' ? process.env.DATABASE_URL : null);
if (!migrationUrl) throw new Error('Set MIGRATION_DATABASE_URL in the release job, not in the runtime service.');
const result = spawnSync(process.execPath, [require.resolve('prisma/build/index.js'), 'migrate', 'deploy'], {
  stdio: 'inherit', env: { ...process.env, DATABASE_URL: migrationUrl },
});
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;

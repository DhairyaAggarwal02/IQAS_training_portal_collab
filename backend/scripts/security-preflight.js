// Read-only: does not migrate, alter roles, send email or change records.
require('dotenv').config();
const prisma = require('../src/db/prisma');
const { scanUpload } = require('../src/services/uploadScan.service');
const failures = [];
const check = (ok, message) => { if (!ok) failures.push(message); };
const main = async () => {
  check(process.env.NODE_ENV === 'production', 'Use the actual production environment for preflight.');
  for (const name of ['JWT_SECRET', 'TOTP_ENCRYPTION_KEY']) check(process.env[name]?.length >= 32 && !/replace-with/i.test(process.env[name]), `${name} must be a strong, non-placeholder secret.`);
  check(process.env.JWT_SECRET !== process.env.TOTP_ENCRYPTION_KEY, 'Use separate authentication and TOTP encryption keys.');
  check(Boolean(process.env.CLAMAV_HOST), 'Configure a private malware scanner.');
  if (process.env.CLAMAV_HOST) {
    try { await scanUpload(Buffer.from('IQAS scanner connectivity check')); }
    catch { failures.push('Malware scanner did not return a clean response.'); }
  }
  check(process.env.TURNSTILE_SITE_KEY && process.env.TURNSTILE_SECRET_KEY && !process.env.TURNSTILE_SECRET_KEY.startsWith('1x000'), 'Configure production Turnstile keys, not test keys.');
  check(process.env.SMTP_USER && process.env.SMTP_PASS, 'Configure the transactional sending mailbox.');
  check(!process.env.OUTBOUND_EMAIL_MODE || process.env.OUTBOUND_EMAIL_MODE === 'live', 'Production email is disabled.');
  check(process.env.CORS_ORIGINS?.split(',').every(origin => /^https:\/\//.test(origin.trim()) && !origin.includes('*')), 'Set explicit HTTPS frontend origins.');
  check(/^https:\/\//.test(process.env.FRONTEND_URL || ''), 'Password-reset and invitation links require a production HTTPS frontend URL.');
  check(['true', 'false'].includes(process.env.TRUST_PROXY), 'Explicitly configure and test TRUST_PROXY for the hosting chain.');
  try {
    const [role] = await prisma.$queryRaw`SELECT rolsuper, rolcreatedb, rolcreaterole, rolbypassrls FROM pg_roles WHERE rolname = current_user`;
    check(role && !role.rolsuper && !role.rolcreatedb && !role.rolcreaterole && !role.rolbypassrls, 'Runtime database role is overprivileged. Use a restricted application role.');
    const [ddl] = await prisma.$queryRaw`SELECT has_schema_privilege(current_user, 'public', 'CREATE') AS can_create, EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tableowner = current_user) AS owns_tables`;
    check(!ddl.can_create && !ddl.owns_tables, 'Runtime database role must not own tables or create schema objects. Use a separate migration identity.');
    await require('../src/services/storageHealth.service').validatePrivateStorage();
  } catch { failures.push('Database or persistent private storage check failed.'); }
  if (failures.length) {
    console.error(failures.map(item => `FAIL: ${item}`).join('\n'));
    process.exitCode = 1;
  } else console.log('Automated checks passed. Still verify proxy IP handling, MFA, backup restoration, scanner signatures and privacy procedures manually.');
};
main().catch(() => { console.error('Preflight failed; inspect configuration securely.'); process.exitCode = 1; }).finally(() => prisma.$disconnect());

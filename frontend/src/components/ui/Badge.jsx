const modeMap   = { ONLINE: 'badge-online', OFFLINE: 'badge-offline', HYBRID: 'badge-hybrid' };
const statusMap  = { PENDING: 'badge-pending', APPROVED: 'badge-approved', REJECTED: 'badge-rejected', SUCCESS: 'badge-success', FAILED: 'badge-failed', ACTIVE: 'badge-active', CANCELLED: 'badge-cancelled', UPCOMING: 'badge-upcoming', ONGOING: 'badge-ongoing', COMPLETED: 'badge-completed' };
const roleMap    = { USER: 'badge-active', TRAINER: 'badge-hybrid', ADMIN: 'badge-violet', SUPER_ADMIN: 'badge-approved' };

export default function Badge({ value, type = 'status' }) {
  if (!value) return null;
  const map = type === 'mode' ? modeMap : type === 'role' ? roleMap : statusMap;
  const cls = map[value] || 'badge-pending';
  const label = String(value).replaceAll('_', ' ');
  return <span className={`badge ${cls}`} aria-label={`${type}: ${label}`}><span className="badge-marker" aria-hidden="true" />{label}</span>;
}

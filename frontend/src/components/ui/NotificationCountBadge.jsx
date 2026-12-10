export default function NotificationCountBadge({ count, label = 'records require attention' }) {
  const value = Math.max(0, Number(count) || 0);
  if (!value) return null;

  return (
    <span
      className="notification-count-badge"
      aria-label={`${value} ${label}`}
      title={`${value} ${label}`}
    >
      {value > 9 ? '9+' : value}
    </span>
  );
}

const toDate = (value) => typeof value === 'string' ? new Date(value) : value;

export const formatDate = (d, timezone) => {
  if (!d) return '—';
  try {
    return new Intl.DateTimeFormat('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      ...(timezone && { timeZone: timezone }),
    }).format(toDate(d));
  } catch { return '—'; }
};

export const formatDateTime = (d, timezone) => {
  if (!d) return '—';
  try {
    return new Intl.DateTimeFormat('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
      ...(timezone && { timeZone: timezone }),
    }).format(toDate(d));
  } catch { return '—'; }
};

export const formatTime = (d, timezone) => {
  if (!d) return '—';
  try {
    return new Intl.DateTimeFormat('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
      ...(timezone && { timeZone: timezone }),
    }).format(toDate(d));
  } catch { return '—'; }
};

export const formatCurrency = (amount, currency = 'INR') => {
  const n = Number(amount);
  if (isNaN(n)) return currency === 'USD' ? '$0' : '₹0';
  return new Intl.NumberFormat(currency === 'USD' ? 'en-US' : 'en-IN', {
    style: 'currency',
    currency,
    maximumFractionDigits: currency === 'USD' ? 2 : 0,
  }).format(n);
};

export const getInitials = (firstName, lastName) =>
  `${(firstName || '').charAt(0)}${(lastName || '').charAt(0)}`.toUpperCase();

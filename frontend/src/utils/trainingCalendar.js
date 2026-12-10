const monthValue = month => month.year * 12 + month.month;

export const compareMonths = (first, second) => monthValue(first) - monthValue(second);

export const shiftMonth = (month, amount) => {
  const date = new Date(Date.UTC(month.year, month.month + amount, 1));
  return { year: date.getUTCFullYear(), month: date.getUTCMonth() };
};

export const monthKey = month => `${month.year}-${String(month.month + 1).padStart(2, '0')}`;

export const monthLabel = (month, locale) => new Intl.DateTimeFormat(locale, {
  year: 'numeric',
  month: 'long',
  timeZone: 'UTC',
}).format(new Date(Date.UTC(month.year, month.month, 1)));

export const datePartsInTimeZone = (value, timeZone = 'UTC') => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      year: 'numeric', month: '2-digit', day: '2-digit', timeZone,
    }).formatToParts(date);
    const values = Object.fromEntries(parts.filter(part => part.type !== 'literal').map(part => [part.type, part.value]));
    return { year: Number(values.year), month: Number(values.month) - 1, day: Number(values.day) };
  } catch {
    return { year: date.getUTCFullYear(), month: date.getUTCMonth(), day: date.getUTCDate() };
  }
};

export const dateKeyForEvent = event => {
  const parts = datePartsInTimeZone(event.startTime, event.timezone);
  return parts ? `${parts.year}-${String(parts.month + 1).padStart(2, '0')}-${String(parts.day).padStart(2, '0')}` : null;
};

export const calendarCells = month => {
  const firstWeekday = new Date(Date.UTC(month.year, month.month, 1)).getUTCDay();
  const firstCell = new Date(Date.UTC(month.year, month.month, 1 - firstWeekday));
  return Array.from({ length: 42 }, (_, index) => {
    const date = new Date(firstCell);
    date.setUTCDate(firstCell.getUTCDate() + index);
    return {
      year: date.getUTCFullYear(),
      month: date.getUTCMonth(),
      day: date.getUTCDate(),
      key: date.toISOString().slice(0, 10),
      inMonth: date.getUTCMonth() === month.month,
    };
  });
};

export const calendarBounds = (events, now = new Date()) => {
  const current = { year: now.getFullYear(), month: now.getMonth() };
  let minimum = shiftMonth(current, -3);
  let maximum = current;

  for (const event of events) {
    const parts = datePartsInTimeZone(event.startTime, event.timezone);
    if (!parts) continue;
    const eventMonth = { year: parts.year, month: parts.month };
    if (compareMonths(eventMonth, minimum) < 0) minimum = eventMonth;
    if (compareMonths(eventMonth, maximum) > 0) maximum = eventMonth;
  }

  return { minimum, maximum, current };
};

export const clampMonth = (month, minimum, maximum) => {
  if (compareMonths(month, minimum) < 0) return minimum;
  if (compareMonths(month, maximum) > 0) return maximum;
  return month;
};

export const eventTimeLabel = (event, locale) => {
  if (!event.startTime) return 'Time to be announced';
  try {
    return new Intl.DateTimeFormat(locale, {
      hour: 'numeric', minute: '2-digit', timeZone: event.timezone || 'UTC',
    }).format(new Date(event.startTime));
  } catch {
    return new Date(event.startTime).toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit' });
  }
};

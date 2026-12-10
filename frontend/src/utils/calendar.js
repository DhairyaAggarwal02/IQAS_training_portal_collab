const escapeIcs = value => String(value || '').replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;');
const stamp = value => new Date(value).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

export const downloadCalendarEvent = ({ title, description, startTime, endTime, location, url }) => {
  if (!startTime || !endTime) return false;
  const content = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//IQAS//Professional Learning//EN', 'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT', `UID:${crypto.randomUUID()}@iqas`, `DTSTAMP:${stamp(new Date())}`,
    `DTSTART:${stamp(startTime)}`, `DTEND:${stamp(endTime)}`, `SUMMARY:${escapeIcs(title)}`,
    `DESCRIPTION:${escapeIcs(description)}`, location ? `LOCATION:${escapeIcs(location)}` : null,
    url ? `URL:${escapeIcs(url)}` : null, 'END:VEVENT', 'END:VCALENDAR',
  ].filter(Boolean).join('\r\n');
  const blob = new Blob([content], { type: 'text/calendar;charset=utf-8' });
  const anchor = document.createElement('a');
  anchor.href = URL.createObjectURL(blob);
  anchor.download = `${String(title || 'iqas-training').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}.ics`;
  anchor.click();
  URL.revokeObjectURL(anchor.href);
  return true;
};

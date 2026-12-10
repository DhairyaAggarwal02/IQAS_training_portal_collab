export const formatAssessorCourseDate = (course, locale) => {
  if (!course?.startTime) return 'Schedule unavailable';
  const date = new Date(course?.startTime);
  if (Number.isNaN(date.getTime())) return 'Schedule unavailable';

  try {
    return new Intl.DateTimeFormat(locale, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      timeZone: course?.timezone || 'UTC',
      timeZoneName: 'short',
    }).format(date);
  } catch {
    return date.toLocaleString(locale);
  }
};

export const formatAssessorCourseInput = (value, timezone = 'UTC') => {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  try {
    const parts = new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(date);
    const values = Object.fromEntries(parts.filter(part => part.type !== 'literal').map(part => [part.type, part.value]));
    return `${values.year}-${values.month}-${values.day}T${values.hour}:${values.minute}`;
  } catch { return date.toISOString().slice(0, 16); }
};

export const isAssessorCourseCompleted = course => course?.status === 'COMPLETED' || Boolean(course?.endTime && new Date(course.endTime) < new Date());

export const assessorCourseRegistration = course => {
  if (!course || course.status !== 'PUBLISHED') return { open: false, reason: 'This course is not published.' };
  if (course.registrationStatus !== 'OPEN') return { open: false, reason: course.registrationStatus === 'PAUSED' ? 'Registration is temporarily paused.' : 'Registration is closed.' };
  if (isAssessorCourseCompleted(course)) return { open: false, reason: 'This course has been completed.' };
  if (course.scheduleType === 'EXACT' && course.registrationDeadline && new Date(course.registrationDeadline) <= new Date()) return { open: false, reason: 'The registration deadline has passed.' };
  if (course.scheduleType === 'EXACT' && course.startTime && new Date(course.startTime) <= new Date()) return { open: false, reason: 'This course has already started.' };
  return { open: true, reason: '' };
};

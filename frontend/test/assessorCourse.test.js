import test from 'node:test';
import assert from 'node:assert/strict';
import { assessorCourseRegistration, formatAssessorCourseDate, formatAssessorCourseInput, isAssessorCourseCompleted } from '../src/utils/assessorCourse.js';

test('formats a past assessor course without throwing', () => {
  const result = formatAssessorCourseDate({
    startTime: '2026-08-08T12:30:00.000Z',
    timezone: 'Asia/Kolkata',
  }, 'en-US');

  assert.match(result, /Aug 8, 2026/);
  assert.match(result, /GMT\+5:30/);
});

test('handles incomplete historical course dates safely', () => {
  assert.equal(formatAssessorCourseDate({ startTime: null }, 'en-US'), 'Schedule unavailable');
});

test('edits a stored instant in the configured course timezone', () => {
  assert.equal(formatAssessorCourseInput('2026-08-08T04:30:00.000Z', 'Asia/Kolkata'), '2026-08-08T10:00');
});

test('closes registration after its deadline even when the course is still published', () => {
  const state = assessorCourseRegistration({ status: 'PUBLISHED', registrationStatus: 'OPEN', scheduleType: 'EXACT', registrationDeadline: '2020-01-01T00:00:00.000Z', startTime: '2099-01-01T00:00:00.000Z', endTime: '2099-01-01T02:00:00.000Z' });
  assert.equal(state.open, false);
  assert.match(state.reason, /deadline/i);
});

test('recognizes an ended course without a manually completed status', () => {
  assert.equal(isAssessorCourseCompleted({ status: 'PUBLISHED', endTime: '2020-01-01T00:00:00.000Z' }), true);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calendarBounds,
  calendarCells,
  compareMonths,
  dateKeyForEvent,
  shiftMonth,
} from '../src/utils/trainingCalendar.js';

test('calendar begins three months ago when no older programme exists', () => {
  const now = new Date('2026-08-23T12:00:00Z');
  const bounds = calendarBounds([{ startTime: '2026-09-10T04:30:00Z', timezone: 'Asia/Kolkata' }], now);
  assert.deepEqual(bounds.minimum, { year: 2026, month: 4 });
  assert.deepEqual(bounds.maximum, { year: 2026, month: 8 });
});

test('calendar extends to actual older and future training months', () => {
  const now = new Date('2026-08-23T12:00:00Z');
  const bounds = calendarBounds([
    { startTime: '2026-03-04T04:30:00Z', timezone: 'Asia/Kolkata' },
    { startTime: '2027-08-18T04:30:00Z', timezone: 'Asia/Kolkata' },
  ], now);
  assert.deepEqual(bounds.minimum, { year: 2026, month: 2 });
  assert.deepEqual(bounds.maximum, { year: 2027, month: 7 });
});

test('event dates follow the programme timezone', () => {
  assert.equal(dateKeyForEvent({ startTime: '2026-08-31T20:30:00Z', timezone: 'Asia/Kolkata' }), '2026-09-01');
});

test('month grid always contains six complete weeks', () => {
  const cells = calendarCells({ year: 2026, month: 7 });
  assert.equal(cells.length, 42);
  assert.equal(cells[0].key, '2026-07-26');
  assert.equal(cells.at(-1).key, '2026-09-05');
  assert.equal(compareMonths(shiftMonth({ year: 2026, month: 11 }, 1), { year: 2027, month: 0 }), 0);
});

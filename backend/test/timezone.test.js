const test = require("node:test");
const assert = require("node:assert/strict");

const {
  dateKeyInTimeZone,
  localDateTimeToUtc,
  validateTimeZone,
} = require("../src/utils/timezone");

test("converts India local training time to the correct UTC instant", () => {
  const result = localDateTimeToUtc(
    "2027-07-28T12:08",
    "Asia/Kolkata",
    "Start time"
  );
  assert.equal(result.toISOString(), "2027-07-28T06:38:00.000Z");
  assert.equal(dateKeyInTimeZone(result, "Asia/Kolkata"), "2027-07-28");
});

test("accounts for daylight-saving offsets in named timezones", () => {
  const summer = localDateTimeToUtc(
    "2027-07-28T12:00",
    "America/Vancouver",
    "Start time"
  );
  const winter = localDateTimeToUtc(
    "2027-12-28T12:00",
    "America/Vancouver",
    "Start time"
  );
  assert.equal(summer.toISOString(), "2027-07-28T19:00:00.000Z");
  assert.equal(winter.toISOString(), "2027-12-28T20:00:00.000Z");
});

test("rejects nonexistent daylight-saving local times", () => {
  assert.throws(
    () => localDateTimeToUtc(
      "2027-03-14T02:30",
      "America/Vancouver",
      "Start time"
    ),
    /daylight-saving transition/
  );
});

test("rejects invalid IANA timezone names", () => {
  assert.throws(() => validateTimeZone("India/Not-A-Zone"), /valid IANA timezone/);
});

test("preserves end-of-day millisecond precision", () => {
  const result = localDateTimeToUtc(
    "2027-07-27",
    "Asia/Kolkata",
    "Registration deadline",
    { hour: 23, minute: 59, second: 59, millisecond: 999 }
  );
  assert.equal(result.toISOString(), "2027-07-27T18:29:59.999Z");
});

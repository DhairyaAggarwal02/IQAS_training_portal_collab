const test = require("node:test");
const assert = require("node:assert/strict");
const { trainingDateText } = require("../src/utils/certificatePdf");

test("certificate prints one date when training starts and ends on the same local day", () => {
  assert.equal(
    trainingDateText(
      "2026-07-25T03:30:00.000Z",
      "2026-07-25T11:30:00.000Z",
      "Asia/Kolkata"
    ),
    "25 July 2026"
  );
});

test("certificate prints a date range for a multi-day training", () => {
  assert.equal(
    trainingDateText(
      "2026-07-22T03:30:00.000Z",
      "2026-07-25T11:30:00.000Z",
      "Asia/Kolkata"
    ),
    "22 July 2026 to 25 July 2026"
  );
});

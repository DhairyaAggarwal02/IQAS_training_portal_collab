const test = require("node:test");
const assert = require("node:assert/strict");

const { calculateFee } = require("../src/utils/feeCalculation");
const { validateTrainingDates } = require("../src/utils/trainingValidation");

test("INR fees include GST while international USD fees do not", () => {
  assert.deepEqual(calculateFee(1000, "INR"), {
    baseFee: 1000,
    gstRate: 18,
    gstAmount: 180,
    totalFee: 1180,
  });
  assert.deepEqual(calculateFee(25, "USD"), {
    baseFee: 25,
    gstRate: 0,
    gstAmount: 0,
    totalFee: 25,
  });
});

test("a training may end several days after it starts", () => {
  const result = validateTrainingDates(
    "2030-01-04",
    "2030-01-03T18:30",
    "2030-01-04T10:00",
    "2030-01-08T17:00",
    "Asia/Kolkata"
  );
  assert.ok(result.endTimeObj > result.startTimeObj);
  assert.equal(result.endTimeObj.toISOString(), "2030-01-08T11:30:00.000Z");
});

test("a registration deadline at or after the training start is rejected", () => {
  assert.throws(
    () => validateTrainingDates(
      "2030-01-04",
      "2030-01-04T10:00",
      "2030-01-04T10:00",
      "2030-01-08T17:00",
      "Asia/Kolkata"
    ),
    /before the training starts/
  );
});

test("a training cannot end before it starts", () => {
  assert.throws(
    () => validateTrainingDates(
      "2030-01-04",
      "2030-01-03T18:30",
      "2030-01-04T12:00",
      "2030-01-04T10:00",
      "Asia/Kolkata"
    ),
    /greater than start time/
  );
});

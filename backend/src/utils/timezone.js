const ApiError = require("./apiError");

const DEFAULT_TIMEZONE = "Asia/Kolkata";

const validateTimeZone = (value) => {
  const timezone = String(value || DEFAULT_TIMEZONE).trim();
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: timezone }).format();
  } catch {
    throw new ApiError(400, "Select a valid IANA timezone.");
  }
  return timezone;
};

const zonedParts = (date, timezone) => {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    fractionalSecondDigits: 3,
    hourCycle: "h23",
  }).formatToParts(date);
  return Object.fromEntries(
    parts
      .filter((part) => part.type !== "literal")
      .map((part) => [part.type, Number(part.value)])
  );
};

const dateKeyInTimeZone = (date, timezone) => {
  const { year, month, day } = zonedParts(new Date(date), timezone);
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
};

const parseLocalDateTime = (value, field, defaults = {}) => {
  if (value instanceof Date) return { instant: value };
  const text = String(value || "").trim();
  if (/Z$|[+-]\d{2}:\d{2}$/.test(text)) {
    const instant = new Date(text);
    if (Number.isNaN(instant.getTime())) throw new ApiError(400, `${field} must be valid.`);
    return { instant };
  }

  const match = text.match(
    /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?)?$/
  );
  if (!match) throw new ApiError(400, `${field} must be a local date or date and time.`);

  return {
    year: Number(match[1]),
    month: Number(match[2]),
    day: Number(match[3]),
    hour: match[4] === undefined ? (defaults.hour ?? 0) : Number(match[4]),
    minute: match[5] === undefined ? (defaults.minute ?? 0) : Number(match[5]),
    second: match[6] === undefined ? (defaults.second ?? 0) : Number(match[6]),
    millisecond: match[7] === undefined
      ? (defaults.millisecond ?? 0)
      : Number(match[7].padEnd(3, "0")),
  };
};

const localDateTimeToUtc = (value, timezone, field, defaults = {}) => {
  const local = parseLocalDateTime(value, field, defaults);
  if (local.instant) return local.instant;

  const guess = Date.UTC(
    local.year,
    local.month - 1,
    local.day,
    local.hour,
    local.minute,
    local.second,
    local.millisecond
  );
  const roundTrip = new Date(guess);
  if (
    roundTrip.getUTCFullYear() !== local.year ||
    roundTrip.getUTCMonth() + 1 !== local.month ||
    roundTrip.getUTCDate() !== local.day
  ) {
    throw new ApiError(400, `${field} contains an invalid calendar date.`);
  }

  let utcMillis = guess;
  for (let iteration = 0; iteration < 4; iteration += 1) {
    const actual = zonedParts(new Date(utcMillis), timezone);
    const representedAsUtc = Date.UTC(
      actual.year,
      actual.month - 1,
      actual.day,
      actual.hour,
      actual.minute,
      actual.second,
      actual.fractionalSecond
    );
    const difference = guess - representedAsUtc;
    if (difference === 0) break;
    utcMillis += difference;
  }

  const result = new Date(utcMillis);
  const verified = zonedParts(result, timezone);
  if (
    verified.year !== local.year ||
    verified.month !== local.month ||
    verified.day !== local.day ||
    verified.hour !== local.hour ||
    verified.minute !== local.minute ||
    verified.second !== local.second ||
    verified.fractionalSecond !== local.millisecond
  ) {
    throw new ApiError(400, `${field} does not exist in ${timezone} due to a daylight-saving transition.`);
  }
  return result;
};

module.exports = {
  DEFAULT_TIMEZONE,
  validateTimeZone,
  dateKeyInTimeZone,
  localDateTimeToUtc,
};

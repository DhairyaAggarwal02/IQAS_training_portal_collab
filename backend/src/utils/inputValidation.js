const ApiError = require("./apiError");

const requirePositiveInteger = (value, fieldName = "ID") => {
  const number = Number(value);
  if (!Number.isSafeInteger(number) || number <= 0) {
    throw new ApiError(400, `${fieldName} must be a positive integer.`);
  }
  return number;
};

const requireString = (value, fieldName, { min = 1, max = 255 } = {}) => {
  if (typeof value !== "string") {
    throw new ApiError(400, `${fieldName} is required.`);
  }
  const normalized = value.trim();
  if (normalized.length < min || normalized.length > max) {
    throw new ApiError(400, `${fieldName} must be between ${min} and ${max} characters.`);
  }
  return normalized;
};

const optionalUrl = (value, fieldName) => {
  if (value === undefined || value === null || value === "") return null;
  const normalized = requireString(value, fieldName, { max: 2048 });
  try {
    const url = new URL(normalized);
    if (!["http:", "https:"].includes(url.protocol)) throw new Error();
    return url.toString();
  } catch {
    throw new ApiError(400, `${fieldName} must be a valid HTTP or HTTPS URL.`);
  }
};

const requireEnum = (value, fieldName, allowedValues) => {
  if (!allowedValues.includes(value)) {
    throw new ApiError(400, `${fieldName} must be one of: ${allowedValues.join(", ")}.`);
  }
  return value;
};

const optionalGstNumber = (value) => {
  if (value === undefined || value === null || String(value).trim() === "") return null;
  const normalized = String(value).trim().toUpperCase();
  if (!/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(normalized)) {
    throw new ApiError(400, "GST number must be a valid 15-character Indian GSTIN.");
  }
  return normalized;
};

const optionalEmail = (value, fieldName = "Email") => {
  if (value === undefined || value === null || String(value).trim() === "") return null;
  const normalized = requireString(String(value), fieldName, { max: 254 }).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) {
    throw new ApiError(400, `${fieldName} must be a valid email address.`);
  }
  return normalized;
};

module.exports = {
  requirePositiveInteger,
  requireString,
  optionalUrl,
  requireEnum,
  optionalGstNumber,
  optionalEmail,
};

const ApiError = require('./apiError');

module.exports = value => {
  if (value === undefined || value === null || value === '') return undefined;
  const id = Number(value);
  if (!Number.isSafeInteger(id) || id <= 0) throw new ApiError(400, 'Invalid record ID.');
  return id;
};

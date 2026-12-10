const ApiError = require('../utils/apiError');
// Per-process bulkhead, in addition to per-user/IP and proxy limits.
let active = 0;
module.exports = (req, res, next) => {
  if (!req.is('multipart/form-data')) return next();
  if (active >= 4) return next(new ApiError(503, 'Uploads are busy. Please try again shortly.'));
  active++;
  let released = false;
  const release = () => { if (!released) { released = true; active--; } };
  res.once('finish', release);
  res.once('close', release);
  next();
};

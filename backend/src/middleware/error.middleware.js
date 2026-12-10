const { recordEvent } = require("../services/operations.service");
const { captureException } = require("../services/sentry.service");

const errorMiddleware = (err, req, res, next) => {
  let statusCode = err.statusCode || 500;
  let message = err.message || "Internal Server Error";

  if (["P1001", "P1002", "P1008", "P1017", "P2024", "ECONNREFUSED", "ETIMEDOUT"].includes(err.code)) {
    statusCode = 503;
    message = "The service is temporarily unavailable. Your session has not been ended. Please try again shortly.";
    res.setHeader("Retry-After", "5");
    captureException(err, req);
  } else if (err.code === "P2034") {
    statusCode = 409;
    message = "This record changed while you were working. Refresh it before trying again.";
  } else if (err.code === "P2002") {
    statusCode = 409;
    message = "A record with that value already exists.";
  } else if (err.code === "P2025") {
    statusCode = 404;
    message = "Requested record was not found.";
  } else if (err.name === "MulterError") {
    statusCode = 400;
    message = err.code === "LIMIT_FILE_SIZE"
      ? "The uploaded image is too large."
      : "The image upload could not be processed.";
  } else if (statusCode >= 500) {
    message = "Internal Server Error";
    if (process.env.NODE_ENV !== "test" || process.env.DEBUG_TEST_ERRORS === "true") {
      console.error(err);
    }
    recordEvent({
      level: "ERROR", source: "BACKEND", message: err.message,
      context: { method: req.method, path: require('../utils/safeRequestPath')(req), requestId: req.requestId || null },
    }).catch(() => null);
    captureException(err, req);
  }

  return res.status(statusCode).json({
    success: false,
    statusCode,
    message,
    requestId: req.requestId,
  });
};

module.exports = errorMiddleware;

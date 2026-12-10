const Sentry = require("@sentry/node");

const enabled = Boolean(process.env.SENTRY_DSN);

if (enabled) {
  Sentry.init({
    dsn: process.env.SENTRY_DSN,
    environment: process.env.SENTRY_ENVIRONMENT || process.env.NODE_ENV || "development",
    release: process.env.APP_RELEASE || undefined,
    sendDefaultPii: false,
    tracesSampleRate: Number(process.env.SENTRY_TRACES_SAMPLE_RATE || 0),
    beforeSend(event) {
      if (event.request) {
        delete event.request.cookies;
        delete event.request.data;
        delete event.request.query_string;
        delete event.request.url;
        if (event.request.headers) {
          for (const key of Object.keys(event.request.headers)) {
            if (['authorization', 'cookie', 'x-managed-access', 'x-iqas-email-secret'].includes(key.toLowerCase())) delete event.request.headers[key];
          }
        }
      }
      if (event.user) event.user = event.user.id ? { id: event.user.id } : undefined;
      return event;
    },
  });
}

const captureException = (error, request) => {
  if (!enabled) return;
  Sentry.captureException(error, {
    tags: { source: "backend" },
    contexts: {
      request: {
        method: request?.method,
        path: require('../utils/safeRequestPath')(request),
        requestId: request?.requestId || undefined,
      },
    },
  });
};

module.exports = { captureException, enabled };

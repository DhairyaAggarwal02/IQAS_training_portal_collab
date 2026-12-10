import * as Sentry from '@sentry/react';

const enabled = Boolean(import.meta.env.VITE_SENTRY_DSN);

if (enabled) {
  Sentry.init({
    dsn: import.meta.env.VITE_SENTRY_DSN,
    environment: import.meta.env.VITE_SENTRY_ENVIRONMENT || import.meta.env.MODE,
    release: import.meta.env.VITE_APP_RELEASE || undefined,
    sendDefaultPii: false,
    tracesSampleRate: Number(import.meta.env.VITE_SENTRY_TRACES_SAMPLE_RATE || 0),
    replaysSessionSampleRate: 0,
    replaysOnErrorSampleRate: 0,
    beforeSend(event) {
      if (event.request) {
        delete event.request.cookies;
        delete event.request.data;
        delete event.request.query_string;
        if (event.request.url) event.request.url = event.request.url.split('?')[0];
        if (event.request.headers) {
          delete event.request.headers.Authorization;
          delete event.request.headers.Cookie;
          delete event.request.headers.authorization;
          delete event.request.headers.cookie;
        }
      }
      delete event.user;
      return event;
    },
  });
}

export const captureException = (error, context = {}) => {
  if (!enabled) return;
  Sentry.captureException(error, { extra: context, tags: { source: 'frontend' } });
};

import * as Sentry from '@sentry/nextjs';

import {scrubSensitiveEvent} from './lib/admin/sentry-scrub';

export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    Sentry.init({
      dsn: process.env.NEXT_PUBLIC_SENTRY_DSN_URL,
      enabled: process.env.NODE_ENV === 'production',
      tracesSampleRate: 0.1,
      beforeSend: scrubSensitiveEvent,
      beforeSendTransaction: scrubSensitiveEvent,
      // Requests carry students' words and tokens: their bodies are never read.
      dataCollection: {httpBodies: [], databaseQueryData: false, mcp: {inputs: false, outputs: false}},
    });
  }
}

export const onRequestError = Sentry.captureRequestError;

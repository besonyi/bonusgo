import { buildApp } from './app';
import type { AdminAlerter, SmsProvider } from './auth/sms';
import { systemClock } from './clock';
import { loadConfig } from './config';
import { createDb } from './db/client';

const config = loadConfig();
const { db } = createDb(config.databaseUrl);

// Placeholders until Task 3 adds the real providers.
const sms: SmsProvider = {
  send: async (phone, text) => {
    console.log(`[sms] ${phone}: ${text}`);
  },
};
const alerter: AdminAlerter = {
  alert: async (message) => {
    console.warn(`[alert] ${message}`);
  },
};

const app = buildApp({ db, clock: systemClock, sms, alerter, config, logger: true });
const port = Number(process.env.PORT ?? 3000);
await app.listen({ port, host: '0.0.0.0' });
console.log(`api listening on :${port}`);

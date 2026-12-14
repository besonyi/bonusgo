import { buildApp } from './app';
import { ConsoleSmsProvider, LoggingAdminAlerter } from './auth/sms';
import { systemClock } from './clock';
import { loadConfig } from './config';
import { createDb } from './db/client';

const config = loadConfig();
const { db } = createDb(config.databaseUrl);

const sms = new ConsoleSmsProvider();
const alerter = new LoggingAdminAlerter(config.alertWebhookUrl);

const app = buildApp({ db, clock: systemClock, sms, alerter, config, logger: true });
const port = Number(process.env.PORT ?? 3000);
await app.listen({ port, host: '0.0.0.0' });
console.log(`api listening on :${port}`);

import Fastify, { type FastifyInstance } from 'fastify';
import type { AdminAlerter, SmsProvider } from './auth/sms';
import type { Clock } from './clock';
import type { Config } from './config';
import type { Db } from './db/client';
import { registerErrorHandling } from './http/errors';

export interface AppDeps {
  db: Db;
  clock: Clock;
  sms: SmsProvider;
  alerter: AdminAlerter;
  config: Config;
}

export function buildApp(deps: AppDeps): FastifyInstance {
  const app = Fastify({ logger: false, trustProxy: true });
  registerErrorHandling(app);
  app.decorate('deps', deps);

  app.get('/health', async () => ({ ok: true }));

  return app;
}

declare module 'fastify' {
  interface FastifyInstance {
    deps: AppDeps;
  }
}

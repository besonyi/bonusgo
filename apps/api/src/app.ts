import cookie from '@fastify/cookie';
import cors from '@fastify/cors';
import Fastify, { type FastifyInstance, type FastifyServerOptions } from 'fastify';
import { registerAdminRoutes } from './admin/routes';
import { registerAuthRoutes } from './auth/routes';
import type { AdminAlerter, SmsProvider } from './auth/sms';
import type { Clock } from './clock';
import type { Config } from './config';
import type { Db } from './db/client';
import { registerSessionCookieRefresh } from './http/auth';
import { registerBusinessRoutes } from './businesses/routes';
import { registerErrorHandling } from './http/errors';
import { createRateLimiter, type RateLimiter } from './http/rateLimiter';
import { registerMeRoutes } from './me/routes';
import { registerStampingRoutes } from './stamping/routes';

const HOUR_MS = 60 * 60 * 1000;

export interface AppDeps {
  db: Db;
  clock: Clock;
  sms: SmsProvider;
  alerter: AdminAlerter;
  config: Config;
  /** Fastify logger setting; off by default so test output stays quiet. */
  logger?: FastifyServerOptions['logger'];
}

export function buildApp(deps: AppDeps): FastifyInstance {
  const app = Fastify({ logger: deps.logger ?? false, trustProxy: deps.config.trustProxy });
  registerErrorHandling(app);
  app.decorate('deps', deps);
  app.decorate('lookupLimiter', createRateLimiter(deps.clock, 30, HOUR_MS));
  app.decorate('staffInviteLimiter', createRateLimiter(deps.clock, 20, HOUR_MS));
  app.register(cookie);
  // The web app calls with the session cookie; only its exact origin may read the answers.
  // The mobile app sends no Origin and is unaffected.
  app.register(cors, {
    origin: [deps.config.webOrigin], // a list is matched exactly; a bare string would be sent to everyone
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
    allowedHeaders: ['Content-Type', 'X-Device-Id', 'Authorization'],
  });
  registerSessionCookieRefresh(app);

  app.get('/health', async () => ({ ok: true }));

  registerAuthRoutes(app);
  registerMeRoutes(app);
  registerBusinessRoutes(app);
  registerAdminRoutes(app);
  registerStampingRoutes(app);

  return app;
}

declare module 'fastify' {
  interface FastifyInstance {
    deps: AppDeps;
    /** Phone lookups per staff member; in memory, so per app instance. */
    lookupLimiter: RateLimiter;
    /** Staff invites per owner; in memory, so per app instance. */
    staffInviteLimiter: RateLimiter;
  }
}

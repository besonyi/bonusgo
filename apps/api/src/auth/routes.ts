import { verifyCodeBody, type VerifyCodeResponse } from '@bonusgo/shared';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { authenticate, SESSION_COOKIE, sessionCookieOptions } from '../http/auth';
import { requestCode, verifyCode } from './otp';
import { revokeSession } from './sessions';

const requestCodeBody = z.object({ phone: z.string().max(64) });
const deviceHeader = z.object({ 'x-device-id': z.uuid() });

export function registerAuthRoutes(app: FastifyInstance): void {
  app.post('/auth/request-code', async (req, reply) => {
    const { phone } = requestCodeBody.parse(req.body);
    const deviceId = deviceHeader.parse(req.headers)['x-device-id'];
    await requestCode(app.deps, { phone, deviceId, ip: req.ip });
    return reply.status(204).send();
  });

  app.post('/auth/verify', async (req, reply) => {
    const { phone, code, client } = verifyCodeBody.parse(req.body);
    const deviceId = deviceHeader.parse(req.headers)['x-device-id'];
    const { token, isNewUser } = await verifyCode(app.deps, { phone, code, deviceId });
    if (client === 'web') {
      // The httpOnly cookie is the only copy: script on the page never sees the token.
      reply.setCookie(SESSION_COOKIE, token, sessionCookieOptions(app.deps.config.sessionDays));
      return reply.send({ isNewUser } satisfies VerifyCodeResponse);
    }
    return reply.send({ token, isNewUser } satisfies VerifyCodeResponse);
  });

  app.post('/auth/logout', async (req, reply) => {
    const { sessionId } = await authenticate(req);
    await revokeSession(app.deps, sessionId);
    // Authenticating may have queued a cookie renewal; the cookie is being cleared instead.
    req.refreshSessionCookie = undefined;
    const { path } = sessionCookieOptions(app.deps.config.sessionDays);
    reply.clearCookie(SESSION_COOKIE, { path });
    return reply.status(204).send();
  });
}

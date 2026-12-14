import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { requestCode } from './otp';

const requestCodeBody = z.object({ phone: z.string().max(64) });
const deviceHeader = z.object({ 'x-device-id': z.uuid() });

export function registerAuthRoutes(app: FastifyInstance): void {
  app.post('/auth/request-code', async (req, reply) => {
    const { phone } = requestCodeBody.parse(req.body);
    const deviceId = deviceHeader.parse(req.headers)['x-device-id'];
    await requestCode(app.deps, { phone, deviceId, ip: req.ip });
    return reply.status(204).send();
  });
}

import { lookupBody, redeemBody, stampBody, visitBody } from '@bonusgo/shared';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { AppError } from '../http/errors';
import { parseUuidParam, requireMember } from '../http/auth';
import { lookupCustomer, recordVisit, redeemReward, requireApprovedBusiness, stampCustomer, undoEvent } from './service';

const eventIdParam = z.uuid();

export function registerStampingRoutes(app: FastifyInstance): void {
  app.post('/businesses/:id/lookup', async (req) => {
    const { id } = req.params as { id: string };
    const { user } = await requireMember(req, id, ['owner', 'staff']);
    const businessId = parseUuidParam(id);
    await requireApprovedBusiness(app.deps.db, businessId);
    const body = lookupBody.parse(req.body);
    if ('phone' in body || 'code' in body) {
      // Counted whether or not the phone or code is found (malformed codes too), so they cannot be probed in bulk.
      const retryAfterSeconds = app.lookupLimiter.hit(user.id);
      if (retryAfterSeconds > 0) throw new AppError(429, 'rate_limited', { retryAfterSeconds });
    }
    return lookupCustomer(app.deps, user.id, businessId, body);
  });

  app.post('/businesses/:id/stamps', async (req) => {
    const { id } = req.params as { id: string };
    const { user } = await requireMember(req, id, ['owner', 'staff']);
    const businessId = parseUuidParam(id);
    await requireApprovedBusiness(app.deps.db, businessId);
    return stampCustomer(app.deps, user.id, businessId, stampBody.parse(req.body));
  });

  app.post('/businesses/:id/visits', async (req) => {
    const { id } = req.params as { id: string };
    const { user } = await requireMember(req, id, ['owner', 'staff']);
    const businessId = parseUuidParam(id);
    await requireApprovedBusiness(app.deps.db, businessId);
    return recordVisit(app.deps, user.id, businessId, visitBody.parse(req.body));
  });

  app.post('/businesses/:id/redemptions', async (req) => {
    const { id } = req.params as { id: string };
    const { user } = await requireMember(req, id, ['owner', 'staff']);
    const businessId = parseUuidParam(id);
    await requireApprovedBusiness(app.deps.db, businessId);
    return redeemReward(app.deps, user.id, businessId, redeemBody.parse(req.body));
  });

  app.post('/businesses/:id/events/:eventId/undo', async (req) => {
    const { id, eventId } = req.params as { id: string; eventId: string };
    const { user } = await requireMember(req, id, ['owner', 'staff']);
    const businessId = parseUuidParam(id);
    await requireApprovedBusiness(app.deps.db, businessId);
    // An unknown or malformed id gets the same answer as someone else's event.
    const parsed = eventIdParam.safeParse(eventId);
    if (!parsed.success) throw new AppError(403, 'undo_not_allowed');
    return undoEvent(app.deps, user.id, businessId, parsed.data);
  });
}

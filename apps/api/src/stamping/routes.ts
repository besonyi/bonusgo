import { lookupBody, stampBody } from '@bonusgo/shared';
import type { FastifyInstance } from 'fastify';
import { parseUuidParam, requireMember } from '../http/auth';
import { lookupCustomer, requireApprovedBusiness, stampCustomer } from './service';

export function registerStampingRoutes(app: FastifyInstance): void {
  app.post('/businesses/:id/lookup', async (req) => {
    const { id } = req.params as { id: string };
    const { user } = await requireMember(req, id, ['owner', 'staff']);
    const businessId = parseUuidParam(id);
    await requireApprovedBusiness(app.deps.db, businessId);
    return lookupCustomer(app.deps, user.id, businessId, lookupBody.parse(req.body));
  });

  app.post('/businesses/:id/stamps', async (req) => {
    const { id } = req.params as { id: string };
    const { user } = await requireMember(req, id, ['owner', 'staff']);
    const businessId = parseUuidParam(id);
    await requireApprovedBusiness(app.deps.db, businessId);
    return stampCustomer(app.deps, user.id, businessId, stampBody.parse(req.body));
  });
}

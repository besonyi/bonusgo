import { inviteStaffBody, signUpBusinessBody } from '@bonusgo/shared';
import type { FastifyInstance } from 'fastify';
import { parseUuidParam, requireMember, requireUser } from '../http/auth';
import { getBusiness, inviteStaff, listStaff, removeStaff, signUpBusiness } from './service';

export function registerBusinessRoutes(app: FastifyInstance): void {
  app.post('/businesses', async (req, reply) => {
    const user = await requireUser(req);
    const body = signUpBusinessBody.parse(req.body);
    return reply.status(201).send(await signUpBusiness(app.deps, user, body));
  });

  app.get('/businesses/:id', async (req) => {
    const { id } = req.params as { id: string };
    await requireMember(req, id, ['owner', 'staff']);
    return getBusiness(app.deps, id);
  });

  app.get('/businesses/:id/staff', async (req) => {
    const { id } = req.params as { id: string };
    await requireMember(req, id, ['owner']);
    return listStaff(app.deps, id);
  });

  app.post('/businesses/:id/staff', async (req, reply) => {
    const { id } = req.params as { id: string };
    await requireMember(req, id, ['owner']);
    const body = inviteStaffBody.parse(req.body);
    return reply.status(201).send(await inviteStaff(app.deps, id, body.phone));
  });

  app.delete('/businesses/:id/staff/:membershipId', async (req, reply) => {
    const { id, membershipId } = req.params as { id: string; membershipId: string };
    await requireMember(req, id, ['owner']);
    await removeStaff(app.deps, id, parseUuidParam(membershipId));
    return reply.status(204).send();
  });
}

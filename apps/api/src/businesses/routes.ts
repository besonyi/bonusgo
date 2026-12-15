import { inviteStaffBody, programSchema, programsSchema, signUpBusinessBody } from '@bonusgo/shared';
import type { FastifyInstance } from 'fastify';
import { AppError } from '../http/errors';
import { parseUuidParam, requireMember, requireUser } from '../http/auth';
import { requireApprovedBusiness } from '../stamping/service';
import { getPrograms, setPrograms } from '../programs/service';
import { getBusiness, getProgram, inviteStaff, listStaff, removeStaff, setProgram, signUpBusiness } from './service';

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
    const { user } = await requireMember(req, id, ['owner']);
    // An unvetted business could otherwise probe phones and enrol strangers as its staff.
    await requireApprovedBusiness(app.deps.db, id);
    // Counted whether or not the phone is registered or valid, so numbers cannot be probed in bulk.
    const retryAfterSeconds = app.staffInviteLimiter.hit(user.id);
    if (retryAfterSeconds > 0) throw new AppError(429, 'rate_limited', { retryAfterSeconds });
    const body = inviteStaffBody.parse(req.body);
    return reply.status(201).send(await inviteStaff(app.deps, id, body.phone));
  });

  app.delete('/businesses/:id/staff/:membershipId', async (req, reply) => {
    const { id, membershipId } = req.params as { id: string; membershipId: string };
    await requireMember(req, id, ['owner']);
    await removeStaff(app.deps, id, parseUuidParam(membershipId));
    return reply.status(204).send();
  });

  app.put('/businesses/:id/program', async (req) => {
    const { id } = req.params as { id: string };
    await requireMember(req, id, ['owner']);
    return setProgram(app.deps, id, programSchema.parse(req.body));
  });

  app.get('/businesses/:id/program', async (req) => {
    const { id } = req.params as { id: string };
    await requireMember(req, id, ['owner', 'staff']);
    const program = await getProgram(app.deps.db, id);
    if (!program) throw new AppError(404, 'no_program');
    return program;
  });

  app.get('/businesses/:id/programs', async (req) => {
    const { id } = req.params as { id: string };
    await requireMember(req, id, ['owner', 'staff']);
    return getPrograms(app.deps.db, id);
  });

  app.put('/businesses/:id/programs', async (req) => {
    const { id } = req.params as { id: string };
    await requireMember(req, id, ['owner']);
    return setPrograms(app.deps, id, programsSchema.parse(req.body));
  });
}

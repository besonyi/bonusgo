import type { MembershipRole } from '@bonusgo/shared';
import { and, eq, inArray, isNotNull, isNull } from 'drizzle-orm';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { memberships, type users } from '../db/schema';
import { findSession } from '../auth/sessions';
import { AppError } from './errors';

export const SESSION_COOKIE = 'bg_session';
const SAFE_METHODS = new Set(['GET', 'HEAD']);

type User = typeof users.$inferSelect;

export interface Authenticated {
  user: User;
  sessionId: string;
}

export function sessionCookieOptions(sessionDays: number) {
  return {
    httpOnly: true,
    secure: true,
    sameSite: 'lax' as const,
    path: '/',
    maxAge: sessionDays * 24 * 60 * 60,
  };
}

/**
 * Reads the session from `Authorization: Bearer` or the `bg_session` cookie. A request that
 * relies on the cookie and is not a GET must come from the web app's origin (CSRF guard).
 */
export async function authenticate(request: FastifyRequest): Promise<Authenticated> {
  const { db, clock, config } = request.server.deps;
  const header = request.headers.authorization;
  let token: string | undefined;
  let viaCookie = false;
  if (header?.startsWith('Bearer ')) {
    token = header.slice('Bearer '.length).trim();
  } else {
    token = request.cookies[SESSION_COOKIE];
    viaCookie = true;
  }
  if (!token) throw new AppError(401, 'unauthenticated');

  if (viaCookie && !SAFE_METHODS.has(request.method) && request.headers.origin !== config.webOrigin) {
    throw new AppError(403, 'forbidden');
  }

  const found = await findSession({ db, clock, sessionDays: config.sessionDays }, token);
  if (!found || found.user.status !== 'active') throw new AppError(401, 'unauthenticated');
  if (found.extended && viaCookie) request.refreshSessionCookie = token;
  return { user: found.user, sessionId: found.sessionId };
}

export async function requireUser(request: FastifyRequest): Promise<User> {
  return (await authenticate(request)).user;
}

/** Keeps the browser cookie's max-age in step with the extended session. */
export function registerSessionCookieRefresh(app: FastifyInstance): void {
  app.decorateRequest('refreshSessionCookie', undefined);
  app.addHook('onSend', async (request: FastifyRequest, reply: FastifyReply, payload) => {
    if (request.refreshSessionCookie) {
      reply.setCookie(SESSION_COOKIE, request.refreshSessionCookie, sessionCookieOptions(app.deps.config.sessionDays));
    }
    return payload;
  });
}

declare module 'fastify' {
  interface FastifyRequest {
    refreshSessionCookie?: string;
  }
}

const uuidSchema = z.uuid();

/** Route parameters that are not UUIDs can match nothing: 404, never a database error. */
export function parseUuidParam(value: unknown): string {
  const parsed = uuidSchema.safeParse(value);
  if (!parsed.success) throw new AppError(404, 'not_found');
  return parsed.data;
}

/** The user must hold an accepted, non-removed membership of the business with one of the roles. */
export async function requireMember(
  request: FastifyRequest,
  businessId: string,
  roles: MembershipRole[],
): Promise<{ user: User; role: MembershipRole }> {
  const user = await requireUser(request);
  const id = parseUuidParam(businessId);
  const rows = await request.server.deps.db
    .select({ role: memberships.role })
    .from(memberships)
    .where(
      and(
        eq(memberships.businessId, id),
        eq(memberships.userId, user.id),
        isNull(memberships.removedAt),
        isNotNull(memberships.acceptedAt),
        inArray(memberships.role, roles),
      ),
    )
    .limit(1);
  if (rows.length === 0) throw new AppError(403, 'forbidden');
  return { user, role: rows[0].role };
}

export async function requireAdmin(request: FastifyRequest): Promise<User> {
  const user = await requireUser(request);
  if (!request.server.deps.config.platformAdminPhones.includes(user.phone)) throw new AppError(403, 'forbidden');
  return user;
}

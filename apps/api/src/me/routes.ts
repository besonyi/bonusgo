import {
  formatQr,
  updateProfileBody,
  type MeResponse,
  type QrRegenerateResponse,
} from '@bonusgo/shared';
import { and, asc, eq, inArray, isNotNull, isNull } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { randomToken } from '../auth/sessions';
import { businesses, locations, memberships, users } from '../db/schema';
import { requireUser } from '../http/auth';

type User = typeof users.$inferSelect;

async function buildMe(app: FastifyInstance, user: User): Promise<MeResponse> {
  const { db, config } = app.deps;
  const rows = await db
    .select({
      businessId: businesses.id,
      businessName: businesses.name,
      businessStatus: businesses.status,
      role: memberships.role,
    })
    .from(memberships)
    .innerJoin(businesses, eq(businesses.id, memberships.businessId))
    .where(and(eq(memberships.userId, user.id), isNull(memberships.removedAt), isNotNull(memberships.acceptedAt)))
    .orderBy(asc(businesses.name), asc(businesses.id));

  const locs = rows.length
    ? await db
        .select({ id: locations.id, businessId: locations.businessId, address: locations.address })
        .from(locations)
        .where(inArray(locations.businessId, rows.map((r) => r.businessId)))
        .orderBy(asc(locations.createdAt), asc(locations.id))
    : [];

  return {
    user: {
      id: user.id,
      phone: user.phone,
      firstName: user.firstName,
      birthday: user.birthday,
      locale: user.locale as 'ro' | 'ru',
      qr: formatQr(user.qrToken),
    },
    memberships: rows.map((r) => ({
      ...r,
      locations: locs.filter((l) => l.businessId === r.businessId).map(({ id, address }) => ({ id, address })),
    })),
    isPlatformAdmin: config.platformAdminPhones.includes(user.phone),
  };
}

export function registerMeRoutes(app: FastifyInstance): void {
  app.get('/me', async (req) => buildMe(app, await requireUser(req)));

  app.patch('/me', async (req) => {
    const user = await requireUser(req);
    const body = updateProfileBody.parse(req.body);
    const set: Partial<typeof users.$inferInsert> = {};
    if (body.firstName !== undefined) set.firstName = body.firstName;
    if (body.birthday !== undefined) set.birthday = body.birthday;
    if (body.locale !== undefined) set.locale = body.locale;
    const [updated] = Object.keys(set).length
      ? await app.deps.db.update(users).set(set).where(eq(users.id, user.id)).returning()
      : [user];
    return buildMe(app, updated);
  });

  app.post('/me/qr/regenerate', async (req) => {
    const user = await requireUser(req);
    const token = randomToken();
    await app.deps.db.update(users).set({ qrToken: token }).where(eq(users.id, user.id));
    return { qr: formatQr(token) } satisfies QrRegenerateResponse;
  });
}

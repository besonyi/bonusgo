import {
  formatQr,
  type Locale,
  updateProfileBody,
  type MeResponse,
  type MyCard,
  type QrRegenerateResponse,
} from '@bonusgo/shared';
import { and, asc, eq, inArray, isNotNull, isNull, max } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { ensureMemberCode, withFreshCode } from '../auth/memberCode';
import { randomToken } from '../auth/sessions';
import { businesses, cards, locations, memberships, stampEvents, stampPrograms, users } from '../db/schema';
import { requireUser } from '../http/auth';
import { summarize, type CardState } from '../stamping/engine';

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

  const memberCode = await ensureMemberCode(db, user);
  return {
    user: {
      id: user.id,
      phone: user.phone,
      firstName: user.firstName,
      birthday: user.birthday,
      locale: user.locale as Locale,
      qr: formatQr(user.qrToken),
      memberCode,
    },
    memberships: rows.map((r) => ({
      ...r,
      locations: locs.filter((l) => l.businessId === r.businessId).map(({ id, address }) => ({ id, address })),
    })),
    isPlatformAdmin: config.platformAdminPhones.includes(user.phone),
  };
}

/** One entry per approved business where the user has a card; three queries however many businesses. */
async function buildMyCards(app: FastifyInstance, userId: string): Promise<MyCard[]> {
  const { db } = app.deps;
  const rows = await db
    .select({
      id: cards.id,
      businessId: cards.businessId,
      stamps: cards.stamps,
      target: cards.target,
      status: cards.status,
      createdAt: cards.createdAt,
      businessName: businesses.name,
      category: businesses.category,
      stampName: stampPrograms.stampName,
      stampsRequired: stampPrograms.stampsRequired,
      rewardTextRo: stampPrograms.rewardTextRo,
      rewardTextRu: stampPrograms.rewardTextRu,
      rewardTextEn: stampPrograms.rewardTextEn,
    })
    .from(cards)
    .innerJoin(businesses, eq(businesses.id, cards.businessId))
    .innerJoin(stampPrograms, eq(stampPrograms.businessId, cards.businessId))
    .where(and(eq(cards.userId, userId), eq(businesses.status, 'approved')))
    .orderBy(asc(cards.createdAt), asc(cards.id));
  if (rows.length === 0) return [];

  const businessIds = [...new Set(rows.map((r) => r.businessId))];
  const lastStamps = await db
    .select({ businessId: stampEvents.businessId, at: max(stampEvents.createdAt) })
    .from(stampEvents)
    .where(
      and(
        eq(stampEvents.customerId, userId),
        eq(stampEvents.type, 'stamp'),
        isNull(stampEvents.undoneAt),
        inArray(stampEvents.businessId, businessIds),
      ),
    )
    .groupBy(stampEvents.businessId);
  const lastByBusiness = new Map(lastStamps.map((l) => [l.businessId, l.at]));

  const byBusiness = new Map<string, typeof rows>();
  for (const r of rows) byBusiness.set(r.businessId, [...(byBusiness.get(r.businessId) ?? []), r]);

  const entries = [...byBusiness.values()].map((group) => {
    const first = group[0];
    const states: CardState[] = group.map(({ id, stamps, target, status, createdAt }) => ({ id, stamps, target, status, createdAt }));
    const newestCard = group[group.length - 1].createdAt;
    return {
      businessId: first.businessId,
      businessName: first.businessName,
      category: first.category,
      stampName: first.stampName,
      rewardTextRo: first.rewardTextRo,
      rewardTextRu: first.rewardTextRu,
      rewardTextEn: first.rewardTextEn,
      progress: summarize(states, first.stampsRequired),
      lastStampAt: lastByBusiness.get(first.businessId) ?? newestCard,
    };
  });

  const ready = (e: { progress: { readyRewards: number } }) => (e.progress.readyRewards > 0 ? 0 : 1);
  entries.sort(
    (x, y) =>
      ready(x) - ready(y) ||
      y.lastStampAt.getTime() - x.lastStampAt.getTime() ||
      (x.businessName < y.businessName ? -1 : x.businessName > y.businessName ? 1 : 0) ||
      (x.businessId < y.businessId ? -1 : 1),
  );
  return entries.map((e) => ({ ...e, lastStampAt: e.lastStampAt.toISOString() }));
}

export function registerMeRoutes(app: FastifyInstance): void {
  app.get('/me', async (req) => buildMe(app, await requireUser(req)));

  app.get('/me/cards', async (req) => buildMyCards(app, (await requireUser(req)).id));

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
    // Token and code change in one statement, so the old pair is never half-valid.
    const memberCode = await withFreshCode(app.deps.db, async (code) => {
      await app.deps.db.update(users).set({ qrToken: token, memberCode: code }).where(eq(users.id, user.id));
      return code;
    });
    return { qr: formatQr(token), memberCode } satisfies QrRegenerateResponse;
  });
}

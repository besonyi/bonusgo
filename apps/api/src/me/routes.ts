import {
  formatQr,
  type Locale,
  updateProfileBody,
  type MeResponse,
  type RewardHistoryItem,
  type ShopCard,
  type QrRegenerateResponse,
} from '@bonusgo/shared';
import { and, asc, desc, eq, exists, inArray, isNotNull, isNull, max, or } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { ensureMemberCode, withFreshCode } from '../auth/memberCode';
import { randomToken } from '../auth/sessions';
import { businesses, cards, locations, memberships, rewardWallets, stampEvents, stampPrograms, users } from '../db/schema';
import { requireUser } from '../http/auth';
import { resolveInk } from '../programs/service';
import { buildSummaries } from '../rewards/summary';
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

const byText = (x: string, y: string) => (x < y ? -1 : x > y ? 1 : 0);

/** One entry per approved business where the user has a card or a wallet; seven queries however many businesses. */
async function buildShopCards(app: FastifyInstance, userId: string): Promise<ShopCard[]> {
  const { db, clock } = app.deps;
  const shops = await db
    .select({
      id: businesses.id,
      name: businesses.name,
      category: businesses.category,
      inkColor: businesses.inkColor,
    })
    .from(businesses)
    .where(
      and(
        eq(businesses.status, 'approved'),
        or(
          exists(db.select({ one: cards.id }).from(cards).where(and(eq(cards.businessId, businesses.id), eq(cards.userId, userId)))),
          exists(
            db
              .select({ one: rewardWallets.businessId })
              .from(rewardWallets)
              .where(and(eq(rewardWallets.businessId, businesses.id), eq(rewardWallets.userId, userId))),
          ),
        ),
      ),
    );
  if (shops.length === 0) return [];
  const ids = shops.map((s) => s.id);

  const summaries = await buildSummaries(db, ids, userId, clock.now());
  const [events, cardTimes, walletTimes] = await Promise.all([
    db
      .select({ businessId: stampEvents.businessId, at: max(stampEvents.createdAt) })
      .from(stampEvents)
      .where(
        and(
          eq(stampEvents.customerId, userId),
          inArray(stampEvents.type, ['stamp', 'visit', 'redeem']),
          isNull(stampEvents.undoneAt),
          inArray(stampEvents.businessId, ids),
        ),
      )
      .groupBy(stampEvents.businessId),
    db
      .select({ businessId: cards.businessId, at: max(cards.createdAt) })
      .from(cards)
      .where(and(eq(cards.userId, userId), inArray(cards.businessId, ids)))
      .groupBy(cards.businessId),
    db
      .select({ businessId: rewardWallets.businessId, at: rewardWallets.lastPurchaseAt })
      .from(rewardWallets)
      .where(and(eq(rewardWallets.userId, userId), inArray(rewardWallets.businessId, ids))),
  ]);
  const eventAt = new Map(events.map((e) => [e.businessId, e.at]));
  const fallbackAt = new Map<string, Date>();
  for (const r of [...cardTimes, ...walletTimes]) {
    const prev = fallbackAt.get(r.businessId);
    if (r.at && (!prev || r.at > prev)) fallbackAt.set(r.businessId, r.at);
  }

  const entries = shops.map((s) => ({
    shop: s,
    summary: summaries.get(s.id)!,
    at: eventAt.get(s.id) ?? fallbackAt.get(s.id) ?? new Date(0),
  }));
  const ready = (e: (typeof entries)[number]) => ((e.summary.stamps?.progress.readyRewards ?? 0) > 0 ? 0 : 1);
  entries.sort((x, y) => ready(x) - ready(y) || y.at.getTime() - x.at.getTime() || byText(x.shop.name, y.shop.name) || byText(x.shop.id, y.shop.id));
  return entries.map(({ shop, summary, at }) => ({
    businessId: shop.id,
    businessName: shop.name,
    category: shop.category as ShopCard['category'],
    inkColor: resolveInk(shop.category, shop.inkColor),
    summary,
    lastActivityAt: at.toISOString(),
  }));
}

/** The customer's last 20 redemptions that still stand, newest first. */
async function buildRewardHistory(app: FastifyInstance, userId: string): Promise<RewardHistoryItem[]> {
  const rows = await app.deps.db
    .select({
      businessId: stampEvents.businessId,
      businessName: businesses.name,
      rewardTextRo: stampPrograms.rewardTextRo,
      rewardTextRu: stampPrograms.rewardTextRu,
      rewardTextEn: stampPrograms.rewardTextEn,
      redeemedAt: stampEvents.createdAt,
    })
    .from(stampEvents)
    .innerJoin(businesses, eq(businesses.id, stampEvents.businessId))
    .innerJoin(stampPrograms, eq(stampPrograms.businessId, stampEvents.businessId))
    .where(and(eq(stampEvents.customerId, userId), eq(stampEvents.type, 'redeem'), isNull(stampEvents.undoneAt)))
    .orderBy(desc(stampEvents.createdAt), desc(stampEvents.id))
    .limit(20);
  return rows.map((r) => ({ ...r, redeemedAt: r.redeemedAt.toISOString() }));
}

export function registerMeRoutes(app: FastifyInstance): void {
  app.get('/me', async (req) => buildMe(app, await requireUser(req)));

  app.get('/me/shop-cards', async (req) => buildShopCards(app, (await requireUser(req)).id));

  app.get('/me/rewards/history', async (req) => buildRewardHistory(app, (await requireUser(req)).id));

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

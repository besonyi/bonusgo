import { adminBusinessesQuery, type AdminBusiness } from '@bonusgo/shared';
import { and, asc, eq, inArray, isNull } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { toBusiness } from '../businesses/service';
import { businesses, memberships } from '../db/schema';
import { parseUuidParam, requireAdmin } from '../http/auth';
import { AppError } from '../http/errors';

const FROM: Record<'approve' | 'reject', (typeof businesses.$inferSelect)['status'][]> = {
  approve: ['pending', 'rejected'],
  reject: ['pending'],
};
const TO = { approve: 'approved', reject: 'rejected' } as const;

export function registerAdminRoutes(app: FastifyInstance): void {
  app.get('/admin/businesses', async (req): Promise<AdminBusiness[]> => {
    await requireAdmin(req);
    const { status } = adminBusinessesQuery.parse(req.query);
    const rows = await app.deps.db
      .select({ business: businesses, ownerPhone: memberships.invitedPhone })
      .from(businesses)
      .leftJoin(
        memberships,
        and(eq(memberships.businessId, businesses.id), eq(memberships.role, 'owner'), isNull(memberships.removedAt)),
      )
      .where(status ? eq(businesses.status, status) : undefined)
      .orderBy(asc(businesses.createdAt), asc(businesses.name), asc(businesses.id));
    return rows.map(({ business, ownerPhone }) => ({
      ...toBusiness(business),
      ownerName: business.ownerName,
      email: business.email,
      ownerPhone,
      createdAt: business.createdAt.toISOString(),
    }));
  });

  for (const action of ['approve', 'reject'] as const) {
    app.post(`/admin/businesses/:id/${action}`, async (req) => {
      await requireAdmin(req);
      const id = parseUuidParam((req.params as { id: string }).id);
      const db = app.deps.db;
      const [updated] = await db
        .update(businesses)
        .set({ status: TO[action] })
        .where(and(eq(businesses.id, id), inArray(businesses.status, FROM[action])))
        .returning();
      if (updated) return toBusiness(updated);
      const [exists] = await db.select({ id: businesses.id }).from(businesses).where(eq(businesses.id, id));
      throw new AppError(exists ? 400 : 404, exists ? 'validation' : 'not_found');
    });
  }
}

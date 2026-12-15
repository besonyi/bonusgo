import type { Business, BusinessDetail, Program, SignUpBusinessBody, StaffMember } from '@bonusgo/shared';
import { and, asc, eq, isNull, sql } from 'drizzle-orm';
import type { AppDeps } from '../app';
import type { Db } from '../db/client';
import { normalizePhone } from '../auth/phone';
import { businesses, locations, memberships, stampPrograms, users } from '../db/schema';
import { AppError } from '../http/errors';

type Deps = Pick<AppDeps, 'db' | 'clock' | 'config'>;
type BusinessRow = typeof businesses.$inferSelect;

export function toBusiness(row: BusinessRow): Business {
  return { id: row.id, name: row.name, category: row.category, city: row.city, status: row.status, plan: row.plan };
}

/** Business, its first location and the owner's membership are created together. */
export async function signUpBusiness(
  deps: Deps,
  owner: { id: string; phone: string },
  input: SignUpBusinessBody,
): Promise<Business> {
  const { db, clock } = deps;
  return db.transaction(async (tx) => {
    const now = clock.now();
    const [business] = await tx
      .insert(businesses)
      .values({
        name: input.name,
        category: input.category,
        city: input.city,
        ownerName: input.ownerName,
        email: input.email,
        createdAt: now,
      })
      .returning();
    await tx.insert(locations).values({ businessId: business.id, address: input.address, createdAt: now });
    await tx.insert(memberships).values({
      businessId: business.id,
      userId: owner.id,
      invitedPhone: owner.phone,
      role: 'owner',
      acceptedAt: now,
      createdAt: now,
    });
    return toBusiness(business);
  });
}

export async function getBusiness(deps: Deps, businessId: string): Promise<BusinessDetail> {
  const { db } = deps;
  const [business] = await db.select().from(businesses).where(eq(businesses.id, businessId));
  if (!business) throw new AppError(404, 'not_found');
  const locs = await db
    .select({ id: locations.id, address: locations.address })
    .from(locations)
    .where(eq(locations.businessId, businessId))
    .orderBy(asc(locations.createdAt), asc(locations.id));
  return { ...toBusiness(business), locations: locs };
}

const staffColumns = {
  id: memberships.id,
  phone: memberships.invitedPhone,
  firstName: users.firstName,
  role: memberships.role,
  acceptedAt: memberships.acceptedAt,
};

function toStaffMember(row: { id: string; phone: string; firstName: string | null; role: StaffMember['role']; acceptedAt: Date | null }): StaffMember {
  return { id: row.id, phone: row.phone, firstName: row.firstName, role: row.role, accepted: row.acceptedAt !== null };
}

export async function listStaff(deps: Deps, businessId: string): Promise<StaffMember[]> {
  const rows = await deps.db
    .select(staffColumns)
    .from(memberships)
    .leftJoin(users, eq(users.id, memberships.userId))
    .where(and(eq(memberships.businessId, businessId), isNull(memberships.removedAt)))
    .orderBy(sql`${memberships.role} = 'owner' desc`, asc(memberships.createdAt), asc(memberships.id));
  return rows.map(toStaffMember);
}

/**
 * Invites a phone as staff. An existing user is accepted at once; anyone else is accepted on
 * first login. A phone that already has a live membership (including the owner's) keeps it.
 */
export async function inviteStaff(deps: Deps, businessId: string, rawPhone: string): Promise<StaffMember> {
  const { db, clock, config } = deps;
  const phone = normalizePhone(rawPhone, config.defaultCountry);
  if (!phone) throw new AppError(400, 'invalid_phone');

  const [existingUser] = await db.select({ id: users.id }).from(users).where(eq(users.phone, phone));
  const now = clock.now();
  // The partial unique index (business, phone) among live memberships makes this idempotent.
  await db
    .insert(memberships)
    .values({
      businessId,
      invitedPhone: phone,
      role: 'staff',
      userId: existingUser?.id ?? null,
      acceptedAt: existingUser ? now : null,
      createdAt: now,
    })
    .onConflictDoNothing();

  const [row] = await db
    .select(staffColumns)
    .from(memberships)
    .leftJoin(users, eq(users.id, memberships.userId))
    .where(and(eq(memberships.businessId, businessId), eq(memberships.invitedPhone, phone), isNull(memberships.removedAt)));
  return toStaffMember(row);
}

export async function removeStaff(deps: Deps, businessId: string, membershipId: string): Promise<void> {
  const { db, clock } = deps;
  const [row] = await db
    .select({ role: memberships.role })
    .from(memberships)
    .where(and(eq(memberships.id, membershipId), eq(memberships.businessId, businessId), isNull(memberships.removedAt)));
  if (!row) throw new AppError(404, 'not_found');
  if (row.role === 'owner') throw new AppError(403, 'forbidden');
  await db
    .update(memberships)
    .set({ removedAt: clock.now() })
    .where(and(eq(memberships.id, membershipId), isNull(memberships.removedAt)));
}

export async function getProgram(db: Pick<Db, 'select'>, businessId: string): Promise<Program | null> {
  const [row] = await db
    .select({
      stampName: stampPrograms.stampName,
      stampsRequired: stampPrograms.stampsRequired,
      rewardTextRo: stampPrograms.rewardTextRo,
      rewardTextRu: stampPrograms.rewardTextRu,
      rewardTextEn: stampPrograms.rewardTextEn,
      welcomeBonus: stampPrograms.welcomeBonus,
    })
    .from(stampPrograms)
    .where(eq(stampPrograms.businessId, businessId));
  return row ?? null;
}

/** Creates or replaces the business's one stamp card. */
export async function setProgram(deps: Deps, businessId: string, program: Program): Promise<Program> {
  // The old stamps-only form: it switches the stamps part on and leaves stampPer as it was.
  const values = { ...program, enabled: true, updatedAt: deps.clock.now() };
  await deps.db
    .insert(stampPrograms)
    .values({ businessId, ...values })
    .onConflictDoUpdate({ target: stampPrograms.businessId, set: values });
  return program;
}

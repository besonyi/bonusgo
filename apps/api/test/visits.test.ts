import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { asc, eq, sql } from 'drizzle-orm';
import { cards } from '../src/db/schema';
import { createApprovedBusiness, createTestApp, loginAs } from './helpers';

type T = Awaited<ReturnType<typeof createTestApp>>;
let t: T;

/** The statements of one migration file, as drizzle's migrator splits them. */
function migrationStatements(file: string): string[] {
  const path = fileURLToPath(new URL(`../drizzle/${file}`, import.meta.url));
  return readFileSync(path, 'utf8')
    .split('--> statement-breakpoint')
    .map((part) =>
      part
        .split('\n')
        .filter((line) => !line.trim().startsWith('--'))
        .join('\n')
        .trim(),
    )
    .filter(Boolean);
}

describe('ruling 17: the migration to "ready after N − 1 stamps"', () => {
  beforeEach(async () => {
    t = await createTestApp();
  });

  test('marks in-progress cards with stamps ≥ target − 1 as ready and leaves every other card alone', async () => {
    const { businessId } = await createApprovedBusiness(t.app, '069000001');
    const customers = await Promise.all(['069555551', '069555552', '069555553', '069555554', '069555555'].map((p) => loginAs(t.app, p)));
    const seed = [
      { name: 'active 8/10', userId: customers[0].userId, stamps: 8, target: 10, status: 'active' as const },
      { name: 'active 9/10', userId: customers[1].userId, stamps: 9, target: 10, status: 'active' as const },
      { name: 'active 10/10', userId: customers[2].userId, stamps: 10, target: 10, status: 'active' as const },
      { name: 'active 1/2', userId: customers[3].userId, stamps: 1, target: 2, status: 'active' as const },
      { name: 'active 0/2', userId: customers[4].userId, stamps: 0, target: 2, status: 'active' as const },
      { name: 'ready 10/10', userId: customers[0].userId, stamps: 10, target: 10, status: 'ready' as const },
      { name: 'redeemed 9/10', userId: customers[0].userId, stamps: 9, target: 10, status: 'redeemed' as const },
    ];
    const ids = new Map<string, string>();
    for (const [i, c] of seed.entries()) {
      const [row] = await t.db
        .insert(cards)
        .values({ userId: c.userId, businessId, stamps: c.stamps, target: c.target, status: c.status, createdAt: new Date(1_000 * i) })
        .returning({ id: cards.id });
      ids.set(c.name, row.id);
    }

    const statements = migrationStatements('0004_ready_after_n_minus_one.sql');
    expect(statements.length).toBeGreaterThan(0);
    for (const statement of statements) await t.db.execute(sql.raw(statement));

    const rows = await t.db.select().from(cards).where(eq(cards.businessId, businessId)).orderBy(asc(cards.createdAt));
    const status = (name: string) => rows.find((r) => r.id === ids.get(name))!;
    expect(status('active 8/10')).toMatchObject({ status: 'active', stamps: 8 });
    expect(status('active 9/10')).toMatchObject({ status: 'ready', stamps: 9 });
    expect(status('active 10/10')).toMatchObject({ status: 'ready', stamps: 10 });
    expect(status('active 1/2')).toMatchObject({ status: 'ready', stamps: 1 });
    expect(status('active 0/2')).toMatchObject({ status: 'active', stamps: 0 });
    expect(status('ready 10/10')).toMatchObject({ status: 'ready', stamps: 10, redeemedAt: null });
    expect(status('redeemed 9/10')).toMatchObject({ status: 'redeemed', stamps: 9 });
  });
});

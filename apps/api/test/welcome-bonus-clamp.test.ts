import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { eq, sql } from 'drizzle-orm';
import { stampPrograms } from '../src/db/schema';
import { createApprovedBusiness, createTestApp } from './helpers';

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

describe('the migration that clamps saved welcome bonuses to stampsRequired − 2', () => {
  test('lowers only bonuses above the limit, never below 0', async () => {
    const t = await createTestApp();
    const seed = [
      { phone: '069000011', stampsRequired: 2, welcomeBonus: 1, expected: 0 },
      { phone: '069000012', stampsRequired: 3, welcomeBonus: 2, expected: 1 },
      { phone: '069000013', stampsRequired: 4, welcomeBonus: 2, expected: 2 },
      { phone: '069000014', stampsRequired: 10, welcomeBonus: 1, expected: 1 },
      { phone: '069000015', stampsRequired: 2, welcomeBonus: 0, expected: 0 },
    ];
    const ids: string[] = [];
    for (const s of seed) {
      const { businessId } = await createApprovedBusiness(t.app, s.phone);
      const row = {
        businessId,
        stampName: 'cafea',
        stampsRequired: s.stampsRequired,
        rewardTextRo: 'O cafea',
        rewardTextRu: 'Кофе',
        welcomeBonus: s.welcomeBonus,
        enabled: false,
      };
      await t.db
        .insert(stampPrograms)
        .values(row)
        .onConflictDoUpdate({ target: stampPrograms.businessId, set: row });
      ids.push(businessId);
    }

    const statements = migrationStatements('0006_clamp_welcome_bonus.sql');
    expect(statements.length).toBeGreaterThan(0);
    for (const statement of statements) await t.db.execute(sql.raw(statement));

    for (const [i, s] of seed.entries()) {
      const [row] = await t.db.select().from(stampPrograms).where(eq(stampPrograms.businessId, ids[i]));
      expect({ stampsRequired: row.stampsRequired, welcomeBonus: row.welcomeBonus }).toEqual({
        stampsRequired: s.stampsRequired,
        welcomeBonus: s.expected,
      });
    }
  });
});

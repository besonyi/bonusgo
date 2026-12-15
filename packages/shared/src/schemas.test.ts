import { describe, expect, it } from 'vitest';
import { discountProgramSchema, lookupBody, programSchema, programsSchema, stampsProgramSchema, visitBody } from './schemas';

const customerId = '11111111-1111-4111-8111-111111111111';
const locationId = '22222222-2222-4222-8222-222222222222';
const idempotencyKey = '33333333-3333-4333-8333-333333333333';

describe('discountProgramSchema', () => {
  it('needs spend and percent strictly increasing', () => {
    expect(discountProgramSchema.safeParse({ enabled: true, levels: [{ spendMinor: 500_000, percent: 5 }, { spendMinor: 100_000, percent: 3 }], validityMonths: null }).success).toBe(false);
    expect(discountProgramSchema.safeParse({ enabled: true, levels: [{ spendMinor: 100_000, percent: 3 }, { spendMinor: 500_000, percent: 3 }], validityMonths: 12 }).success).toBe(false);
    expect(discountProgramSchema.safeParse({ enabled: true, levels: [{ spendMinor: 100_000, percent: 3 }, { spendMinor: 500_000, percent: 5 }], validityMonths: 12 }).success).toBe(true);
  });
});

describe('visitBody', () => {
  it('needs stamps or a bill, and points only with a bill', () => {
    expect(visitBody.safeParse({ customerId, locationId, idempotencyKey, stamps: 0 }).success).toBe(false);
    expect(visitBody.safeParse({ customerId, locationId, idempotencyKey, stamps: 1, pointsToUse: 5 }).success).toBe(false);
    expect(visitBody.safeParse({ customerId, locationId, idempotencyKey, stamps: 0, billMinor: 4500, pointsToUse: 5 }).success).toBe(true);
  });
});

describe('lookupBody', () => {
  it('accepts a member code', () => {
    expect(lookupBody.safeParse({ code: '482-177' }).success).toBe(true);
  });
});

describe('stampsProgramSchema', () => {
  it('defaults stampPer to visit', () => {
    const base = { stampName: 's', stampsRequired: 5, rewardTextRo: 'a', rewardTextRu: 'b', welcomeBonus: 0, enabled: true };
    expect(stampsProgramSchema.parse(base).stampPer).toBe('visit');
    expect(stampsProgramSchema.parse({ ...base, stampPer: 'item' }).stampPer).toBe('item');
  });
});

describe('welcome bonus (M1)', () => {
  const base = { stampName: 's', stampsRequired: 5, rewardTextRo: 'a', rewardTextRu: 'b', welcomeBonus: 0, enabled: true };

  it('is at most stampsRequired − 2, so the first visit never fills a card', () => {
    expect(stampsProgramSchema.safeParse({ ...base, stampsRequired: 4, welcomeBonus: 2 }).success).toBe(true);
    expect(stampsProgramSchema.safeParse({ ...base, stampsRequired: 3, welcomeBonus: 1 }).success).toBe(true);
    expect(stampsProgramSchema.safeParse({ ...base, stampsRequired: 2, welcomeBonus: 0 }).success).toBe(true);
    expect(programSchema.safeParse({ ...base, stampsRequired: 3, welcomeBonus: 2 }).success).toBe(false);
  });

  it('reports the issue on the welcome bonus field', () => {
    const parsed = programsSchema.safeParse({
      stamps: { ...base, stampsRequired: 2, welcomeBonus: 1 },
      discount: null,
      points: null,
      maxBillMinor: 1_000_000,
      inkColor: null,
    });
    expect(parsed.success).toBe(false);
    expect(parsed.error?.issues.map((i) => i.path)).toEqual([['stamps', 'welcomeBonus']]);
  });
});

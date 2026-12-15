import { z } from 'zod';
import { BUSINESS_STATUSES, CATEGORIES, CITIES, INK_COLORS, LIMITS, LOCALES, MEMBERSHIP_ROLES } from './constants';

export const requestCodeBody = z.object({
  phone: z.string().max(64),
  /** The app's current language; the login SMS is written in it. Without it the stored profile language, then ro. */
  locale: z.enum(LOCALES).optional(),
});
export type RequestCodeBody = z.infer<typeof requestCodeBody>;

export const verifyCodeBody = z.object({
  phone: z.string().max(64),
  code: z.string().regex(/^\d{6}$/),
  client: z.enum(['app', 'web']),
});
export type VerifyCodeBody = z.infer<typeof verifyCodeBody>;

export const verifyCodeResponse = z.object({
  /** The session token, for `client: 'app'` only; the web client gets it solely as an httpOnly cookie. */
  token: z.string().optional(),
  isNewUser: z.boolean(),
});
export type VerifyCodeResponse = z.infer<typeof verifyCodeResponse>;

export const updateProfileBody = z.object({
  firstName: z.string().trim().min(1).max(40).optional(),
  birthday: z.iso.date().nullable().optional(),
  locale: z.enum(LOCALES).optional(),
});
export type UpdateProfileBody = z.infer<typeof updateProfileBody>;

export const meResponse = z.object({
  user: z.object({
    id: z.string(),
    phone: z.string(),
    firstName: z.string().nullable(),
    birthday: z.string().nullable(),
    locale: z.enum(LOCALES),
    qr: z.string(),
    /** Six digits, the fallback for the QR; empty until it is issued. */
    memberCode: z.string(),
  }),
  memberships: z.array(
    z.object({
      businessId: z.string(),
      businessName: z.string(),
      businessStatus: z.enum(BUSINESS_STATUSES),
      role: z.enum(MEMBERSHIP_ROLES),
      locations: z.array(z.object({ id: z.string(), address: z.string() })),
    }),
  ),
  isPlatformAdmin: z.boolean(),
});
export type MeResponse = z.infer<typeof meResponse>;

export const qrRegenerateResponse = z.object({ qr: z.string(), memberCode: z.string() });
export type QrRegenerateResponse = z.infer<typeof qrRegenerateResponse>;

export const businessStatus = z.enum(BUSINESS_STATUSES);
export type BusinessStatus = z.infer<typeof businessStatus>;
export const membershipRole = z.enum(MEMBERSHIP_ROLES);
export type MembershipRole = z.infer<typeof membershipRole>;

export const signUpBusinessBody = z.object({
  name: z.string().trim().min(2).max(80),
  category: z.enum(CATEGORIES),
  city: z.enum(CITIES),
  ownerName: z.string().trim().min(1).max(80),
  email: z.email(),
  address: z.string().trim().min(3).max(200),
});
export type SignUpBusinessBody = z.infer<typeof signUpBusinessBody>;

export const businessResponse = z.object({
  id: z.string(),
  name: z.string(),
  category: z.string(),
  city: z.string(),
  status: businessStatus,
  plan: z.string(),
});
export type Business = z.infer<typeof businessResponse>;

export const businessDetailResponse = businessResponse.extend({
  locations: z.array(z.object({ id: z.string(), address: z.string() })),
});
export type BusinessDetail = z.infer<typeof businessDetailResponse>;

export const staffMemberResponse = z.object({
  id: z.string(),
  phone: z.string(),
  firstName: z.string().nullable(),
  role: membershipRole,
  accepted: z.boolean(),
});
export type StaffMember = z.infer<typeof staffMemberResponse>;

export const inviteStaffBody = z.object({ phone: z.string().max(64) });
export type InviteStaffBody = z.infer<typeof inviteStaffBody>;

export const adminBusinessesQuery = z.object({ status: businessStatus.optional() });
export type AdminBusinessesQuery = z.infer<typeof adminBusinessesQuery>;

export const adminBusinessResponse = businessResponse.extend({
  ownerName: z.string(),
  email: z.string(),
  ownerPhone: z.string().nullable(),
  createdAt: z.string(),
});
export type AdminBusiness = z.infer<typeof adminBusinessResponse>;

const programFields = z.object({
  stampName: z.string().trim().min(1).max(30),
  stampsRequired: z.number().int().min(LIMITS.stampsRequiredMin).max(LIMITS.stampsRequiredMax),
  rewardTextRo: z.string().trim().min(1).max(120),
  rewardTextRu: z.string().trim().min(1).max(120),
  /** Optional: blank or left out is stored as null, and English readers then see the Romanian text. */
  rewardTextEn: z
    .string()
    .trim()
    .max(80)
    .nullish()
    .transform((text) => text || null),
  welcomeBonus: z.number().int().min(0).max(LIMITS.welcomeBonusMax),
});

/**
 * A welcome bonus may not fill a card on the first visit: a card is ready after N − 1 stamps
 * (ruling 10), so the bonus and the first stamp must stay below that.
 */
const welcomeBonusFits = <T extends { stampsRequired: number; welcomeBonus: number }>(schema: z.ZodType<T>) =>
  schema.refine((p) => p.welcomeBonus <= p.stampsRequired - 2, {
    message: 'the welcome bonus must be at most stampsRequired − 2',
    path: ['welcomeBonus'],
  });

export const programSchema = welcomeBonusFits(programFields);
export type Program = z.infer<typeof programSchema>;

export const progressSchema = z.object({
  stamps: z.number().int().min(0),
  target: z.number().int().min(1),
  readyRewards: z.number().int().min(0),
});
export type Progress = z.infer<typeof progressSchema>;

export const stampsProgramSchema = welcomeBonusFits(
  programFields.extend({
    enabled: z.boolean(),
    stampPer: z.enum(['visit', 'item']).default('visit'),
  }),
);
export type StampsProgram = z.infer<typeof stampsProgramSchema>;

export const discountLevelSchema = z.object({
  spendMinor: z.number().int().min(100),
  percent: z.number().int().min(LIMITS.discountPercentMin).max(LIMITS.discountPercentMax),
});
export type DiscountLevel = z.infer<typeof discountLevelSchema>;

const strictlyIncreasing = (values: number[]) => values.every((v, i) => i === 0 || v > values[i - 1]!);

export const discountProgramSchema = z.object({
  enabled: z.boolean(),
  levels: z
    .array(discountLevelSchema)
    .min(1)
    .max(LIMITS.discountLevelsMax)
    .refine(
      (levels) => strictlyIncreasing(levels.map((l) => l.spendMinor)) && strictlyIncreasing(levels.map((l) => l.percent)),
      'levels must increase in both spend and percent',
    ),
  validityMonths: z.number().int().min(1).max(LIMITS.validityMonthsMax).nullable(),
});
export type DiscountProgram = z.infer<typeof discountProgramSchema>;

export const pointsProgramSchema = z.object({
  enabled: z.boolean(),
  percent: z.number().int().min(LIMITS.pointsPercentMin).max(LIMITS.pointsPercentMax),
});
export type PointsProgram = z.infer<typeof pointsProgramSchema>;

/** A business's programmes: the GET response and the PUT body. */
export const programsSchema = z.object({
  stamps: stampsProgramSchema.nullable(),
  discount: discountProgramSchema.nullable(),
  points: pointsProgramSchema.nullable(),
  maxBillMinor: z.number().int().min(LIMITS.maxBillMinorMin).max(LIMITS.maxBillMinorMax),
  inkColor: z.enum(INK_COLORS).nullable(),
});
export type Programs = z.infer<typeof programsSchema>;

/** What one customer holds at one business, per programme. */
export const customerSummarySchema = z.object({
  stamps: z
    .object({
      enabled: z.boolean(),
      progress: progressSchema,
      stampName: z.string(),
      rewardTextRo: z.string(),
      rewardTextRu: z.string(),
      rewardTextEn: z.string().nullable(),
    })
    .nullable(),
  discount: z
    .object({
      enabled: z.boolean(),
      percent: z.number().int().min(0),
      spentMinor: z.number().int().min(0),
      levels: z.array(discountLevelSchema),
      nextLevel: discountLevelSchema.nullable(),
      endsAt: z.string().nullable(),
    })
    .nullable(),
  points: z
    .object({
      enabled: z.boolean(),
      balance: z.number().int().min(0),
      percent: z.number().int(),
    })
    .nullable(),
});
export type CustomerSummary = z.infer<typeof customerSummarySchema>;

/** The customer after an undo. `progress` is null when the business has no stamp programme. */
export const undoResponse = z.object({ progress: progressSchema.nullable(), summary: customerSummarySchema });
export type UndoResult = z.infer<typeof undoResponse>;

/** Exactly one of `qr` (the scanned text), `phone` (any local or E.164 form) or `code` (the member code). */
export const lookupBody = z.union([
  z.strictObject({ qr: z.string().max(512) }),
  z.strictObject({ phone: z.string().max(64) }),
  z.strictObject({ code: z.string().max(16) }),
]);
export type LookupBody = z.infer<typeof lookupBody>;

/**
 * The cooldown per kind (the server's seconds, counted from its own setting). Stamps wait while an
 * event that gave stamps is inside the window; a bill waits while an event with a bill is.
 * `cooldownSecondsLeft` is the stamps' (its name predates the bill's).
 */
const cooldownFields = {
  cooldownSecondsLeft: z.number().int().min(0),
  billCooldownSecondsLeft: z.number().int().min(0),
};

/** Which kind a 429 `cooldown` refused: `bill` when the bill is cooling, else `stamps`. */
export const COOLDOWN_KINDS = ['stamps', 'bill'] as const;
export type CooldownKind = (typeof COOLDOWN_KINDS)[number];

export const lookupResponse = z.object({
  customer: z.object({ id: z.string(), firstName: z.string().nullable(), phoneTail: z.string() }),
  /** Null when the business has no stamp programme. */
  progress: progressSchema.nullable(),
  summary: customerSummarySchema,
  ...cooldownFields,
});
export type Lookup = z.infer<typeof lookupResponse>;

export const stampBody = z.object({
  customerId: z.uuid(),
  amount: z.number().int().min(1).max(LIMITS.maxStampsPerScan),
  locationId: z.uuid(),
  idempotencyKey: z.uuid(),
});
export type StampBody = z.infer<typeof stampBody>;

export const actionResult = z.object({
  eventId: z.string(),
  progress: progressSchema,
  /** ISO time until which the staff member may undo this action. */
  undoUntil: z.string(),
});
export type ActionResult = z.infer<typeof actionResult>;

export const redeemBody = z.object({
  customerId: z.uuid(),
  locationId: z.uuid(),
  idempotencyKey: z.uuid(),
});
export type RedeemBody = z.infer<typeof redeemBody>;



export const visitBody = z
  .object({
    customerId: z.uuid(),
    locationId: z.uuid(),
    idempotencyKey: z.uuid(),
    stamps: z.number().int().min(0).max(LIMITS.maxStampsPerScan),
    billMinor: z.number().int().min(1).optional(),
    pointsToUse: z.number().int().min(0).optional(),
  })
  .refine((v) => v.stamps > 0 || v.billMinor !== undefined, 'a visit needs stamps or a bill')
  .refine((v) => v.pointsToUse === undefined || v.billMinor !== undefined, 'points need a bill');
export type VisitBody = z.infer<typeof visitBody>;

export const receiptSchema = z.object({
  billMinor: z.number().int().min(0),
  discountPercent: z.number().int().min(0),
  discountMinor: z.number().int().min(0),
  pointsUsed: z.number().int().min(0),
  payMinor: z.number().int().min(0),
  pointsEarned: z.number().int().min(0),
});
export type Receipt = z.infer<typeof receiptSchema>;

export const visitResult = z.object({
  eventId: z.string(),
  undoUntil: z.string(),
  summary: customerSummarySchema,
  receipt: receiptSchema.nullable(),
  rewardEarned: z.boolean(),
  /** The customer's cooldowns once this visit is recorded (for a replay: as they stand now). */
  ...cooldownFields,
});
export type VisitResult = z.infer<typeof visitResult>;

export const shopCardSchema = z.object({
  businessId: z.string(),
  businessName: z.string(),
  category: z.enum(CATEGORIES),
  inkColor: z.enum(INK_COLORS),
  summary: customerSummarySchema,
  lastActivityAt: z.string(),
});
export type ShopCard = z.infer<typeof shopCardSchema>;

export const rewardHistoryItem = z.object({
  businessId: z.string(),
  businessName: z.string(),
  rewardTextRo: z.string(),
  rewardTextRu: z.string(),
  rewardTextEn: z.string().nullable(),
  redeemedAt: z.string(),
});
export type RewardHistoryItem = z.infer<typeof rewardHistoryItem>;

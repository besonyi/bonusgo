import { z } from 'zod';
import { BUSINESS_STATUSES, CATEGORIES, CITIES, LIMITS, LOCALES, MEMBERSHIP_ROLES } from './constants';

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

export const qrRegenerateResponse = z.object({ qr: z.string() });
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

export const programSchema = z.object({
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
export type Program = z.infer<typeof programSchema>;

export const progressSchema = z.object({
  stamps: z.number().int().min(0),
  target: z.number().int().min(1),
  readyRewards: z.number().int().min(0),
});
export type Progress = z.infer<typeof progressSchema>;

export const myCardSchema = z.object({
  businessId: z.string(),
  businessName: z.string(),
  category: z.string(),
  stampName: z.string(),
  rewardTextRo: z.string(),
  rewardTextRu: z.string(),
  rewardTextEn: z.string().nullable(),
  progress: progressSchema,
  lastStampAt: z.string(),
});
export type MyCard = z.infer<typeof myCardSchema>;

/** Exactly one of `qr` (the scanned text) or `phone` (any local or E.164 form). */
export const lookupBody = z.union([
  z.strictObject({ qr: z.string().max(512) }),
  z.strictObject({ phone: z.string().max(64) }),
]);
export type LookupBody = z.infer<typeof lookupBody>;

export const lookupResponse = z.object({
  customer: z.object({ id: z.string(), firstName: z.string().nullable() }),
  progress: progressSchema,
  cooldownSecondsLeft: z.number().int().min(0),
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

export const undoResponse = z.object({ progress: progressSchema });
export type UndoResult = z.infer<typeof undoResponse>;

import { z } from 'zod';
import { LOCALES } from './constants';

export const verifyCodeBody = z.object({
  phone: z.string().max(64),
  code: z.string().regex(/^\d{6}$/),
  client: z.enum(['app', 'web']),
});
export type VerifyCodeBody = z.infer<typeof verifyCodeBody>;

export const verifyCodeResponse = z.object({
  token: z.string(),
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
      businessStatus: z.enum(['pending', 'approved', 'rejected', 'suspended']),
      role: z.enum(['owner', 'staff']),
      locations: z.array(z.object({ id: z.string(), address: z.string() })),
    }),
  ),
  isPlatformAdmin: z.boolean(),
});
export type MeResponse = z.infer<typeof meResponse>;

export const qrRegenerateResponse = z.object({ qr: z.string() });
export type QrRegenerateResponse = z.infer<typeof qrRegenerateResponse>;

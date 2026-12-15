import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  date,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

const id = () => uuid('id').primaryKey().defaultRandom();
const createdAt = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow();
const ts = (name: string) => timestamp(name, { withTimezone: true });

export const users = pgTable('users', {
  id: id(),
  phone: text('phone').notNull().unique(),
  firstName: text('first_name'),
  birthday: date('birthday'),
  locale: text('locale').notNull().default('ro'),
  qrToken: text('qr_token').notNull().unique(),
  memberCode: text('member_code').unique(),
  status: text('status', { enum: ['active', 'suspended'] }).notNull().default('active'),
  createdAt: createdAt(),
});

export const otpCodes = pgTable('otp_codes', {
  id: id(),
  phone: text('phone').notNull(),
  codeHash: text('code_hash').notNull(),
  deviceId: text('device_id').notNull(),
  ip: text('ip').notNull(),
  attempts: integer('attempts').notNull().default(0),
  expiresAt: ts('expires_at').notNull(),
  consumedAt: ts('consumed_at'),
  createdAt: createdAt(),
});

export const smsDaily = pgTable('sms_daily', {
  day: date('day').primaryKey(),
  count: integer('count').notNull(),
  alertedAt: ts('alerted_at'),
});

export const sessions = pgTable('sessions', {
  id: id(),
  userId: uuid('user_id').notNull().references(() => users.id),
  tokenHash: text('token_hash').notNull().unique(),
  deviceId: text('device_id').notNull(),
  expiresAt: ts('expires_at').notNull(),
  revokedAt: ts('revoked_at'),
  createdAt: createdAt(),
  lastUsedAt: ts('last_used_at').notNull().defaultNow(),
});

export const businesses = pgTable('businesses', {
  id: id(),
  name: text('name').notNull(),
  category: text('category').notNull(),
  city: text('city').notNull(),
  ownerName: text('owner_name').notNull(),
  email: text('email').notNull(),
  status: text('status', { enum: ['pending', 'approved', 'rejected', 'suspended'] })
    .notNull()
    .default('pending'),
  plan: text('plan').notNull().default('free'),
  inkColor: text('ink_color'),
  maxBillMinor: integer('max_bill_minor').notNull().default(1_000_000),
  createdAt: createdAt(),
});

export const locations = pgTable('locations', {
  id: id(),
  businessId: uuid('business_id').notNull().references(() => businesses.id),
  address: text('address').notNull(),
  createdAt: createdAt(),
});

export const memberships = pgTable(
  'memberships',
  {
    id: id(),
    businessId: uuid('business_id').notNull().references(() => businesses.id),
    userId: uuid('user_id').references(() => users.id),
    invitedPhone: text('invited_phone').notNull(),
    role: text('role', { enum: ['owner', 'staff'] }).notNull(),
    acceptedAt: ts('accepted_at'),
    removedAt: ts('removed_at'),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('memberships_business_phone_active')
      .on(t.businessId, t.invitedPhone)
      .where(sql`${t.removedAt} is null`),
  ],
);

export const stampPrograms = pgTable('stamp_programs', {
  businessId: uuid('business_id').primaryKey().references(() => businesses.id),
  stampName: text('stamp_name').notNull(),
  stampsRequired: integer('stamps_required').notNull(),
  rewardTextRo: text('reward_text_ro').notNull(),
  rewardTextRu: text('reward_text_ru').notNull(),
  rewardTextEn: text('reward_text_en'),
  welcomeBonus: integer('welcome_bonus').notNull().default(0),
  enabled: boolean('enabled').notNull().default(true),
  stampPer: text('stamp_per', { enum: ['visit', 'item'] }).notNull().default('visit'),
  updatedAt: ts('updated_at').notNull().defaultNow(),
});

export const discountPrograms = pgTable('discount_programs', {
  businessId: uuid('business_id').primaryKey().references(() => businesses.id),
  enabled: boolean('enabled').notNull(),
  levels: jsonb('levels').$type<{ spendMinor: number; percent: number }[]>().notNull(),
  validityMonths: integer('validity_months'),
  updatedAt: ts('updated_at').notNull().defaultNow(),
});

export const pointsPrograms = pgTable('points_programs', {
  businessId: uuid('business_id').primaryKey().references(() => businesses.id),
  enabled: boolean('enabled').notNull(),
  percent: integer('percent').notNull(),
  updatedAt: ts('updated_at').notNull().defaultNow(),
});

export const rewardWallets = pgTable(
  'reward_wallets',
  {
    userId: uuid('user_id').notNull().references(() => users.id),
    businessId: uuid('business_id').notNull().references(() => businesses.id),
    spentMinor: bigint('spent_minor', { mode: 'number' }).notNull().default(0),
    points: integer('points').notNull().default(0),
    lastPurchaseAt: ts('last_purchase_at'),
  },
  (t) => [primaryKey({ columns: [t.userId, t.businessId] })],
);

export const cards = pgTable(
  'cards',
  {
    id: id(),
    userId: uuid('user_id').notNull().references(() => users.id),
    businessId: uuid('business_id').notNull().references(() => businesses.id),
    stamps: integer('stamps').notNull().default(0),
    target: integer('target').notNull(),
    status: text('status', { enum: ['active', 'ready', 'redeemed'] }).notNull().default('active'),
    createdAt: createdAt(),
    redeemedAt: ts('redeemed_at'),
  },
  (t) => [
    uniqueIndex('cards_user_business_active')
      .on(t.userId, t.businessId)
      .where(sql`${t.status} = 'active'`),
  ],
);

export const stampEvents = pgTable(
  'stamp_events',
  {
    id: id(),
    businessId: uuid('business_id').notNull().references(() => businesses.id),
    locationId: uuid('location_id').notNull().references(() => locations.id),
    customerId: uuid('customer_id').notNull().references(() => users.id),
    staffId: uuid('staff_id').notNull().references(() => users.id),
    type: text('type', { enum: ['stamp', 'redeem', 'undo', 'visit'] }).notNull(),
    amount: integer('amount').notNull(),
    bonus: integer('bonus').notNull().default(0),
    billMinor: integer('bill_minor'),
    discountMinor: integer('discount_minor').notNull().default(0),
    /** The percent the receipt applied; with the money columns it is the recorded receipt of a visit. */
    discountPercent: integer('discount_percent').notNull().default(0),
    pointsUsed: integer('points_used').notNull().default(0),
    pointsEarned: integer('points_earned').notNull().default(0),
    walletDelta: jsonb('wallet_delta'),
    deltas: jsonb('deltas').notNull(),
    idempotencyKey: text('idempotency_key').notNull(),
    undoesEventId: uuid('undoes_event_id'),
    undoneAt: ts('undone_at'),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('stamp_events_business_key').on(t.businessId, t.idempotencyKey)],
);

export const allTables = [
  stampEvents,
  cards,
  rewardWallets,
  pointsPrograms,
  discountPrograms,
  stampPrograms,
  memberships,
  locations,
  businesses,
  sessions,
  smsDaily,
  otpCodes,
  users,
];

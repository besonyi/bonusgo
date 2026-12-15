export const CATEGORIES = ['coffee', 'restaurant', 'barber', 'beauty', 'car_wash', 'shop', 'fitness', 'health', 'other'] as const;
export type Category = (typeof CATEGORIES)[number];

export const INK_COLORS = ['#7A4A2B', '#2F4BA8', '#B03A6E', '#0E7490', '#5B6B1F', '#6D3FA0', '#B4471F', '#16181D'] as const;
export type InkColor = (typeof INK_COLORS)[number];

/** The card colour a business gets until its owner picks another. */
export const CATEGORY_INK: Record<Category, InkColor> = {
  coffee: '#7A4A2B',
  restaurant: '#B4471F',
  barber: '#2F4BA8',
  beauty: '#B03A6E',
  car_wash: '#0E7490',
  shop: '#5B6B1F',
  fitness: '#6D3FA0',
  health: '#0E7490',
  other: '#16181D',
};
export const CITIES = ['chisinau'] as const;
export const LOCALES = ['ro', 'ru', 'en'] as const;

export const LIMITS = {
  stampsRequiredMin: 2,
  stampsRequiredMax: 20,
  welcomeBonusMax: 2,
  maxStampsPerScan: 5,
  cooldownSeconds: 120,
  undoWindowSeconds: 600,
  discountLevelsMax: 5,
  discountPercentMin: 1,
  discountPercentMax: 50,
  pointsPercentMin: 1,
  pointsPercentMax: 20,
  validityMonthsMax: 36,
  maxBillMinorMin: 100_000,
  maxBillMinorMax: 10_000_000,
  maxBillMinorDefault: 1_000_000,
  minorPerPoint: 100,
} as const;

export const QR_PREFIX = 'bg1:';

export const BUSINESS_STATUSES = ['pending', 'approved', 'rejected', 'suspended'] as const;
export const MEMBERSHIP_ROLES = ['owner', 'staff'] as const;

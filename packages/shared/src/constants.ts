export const CATEGORIES = ['coffee', 'barber', 'beauty', 'car_wash', 'other'] as const;
export const CITIES = ['chisinau'] as const;
export const LOCALES = ['ro', 'ru', 'en'] as const;

export const LIMITS = {
  stampsRequiredMin: 2,
  stampsRequiredMax: 20,
  welcomeBonusMax: 2,
  maxStampsPerScan: 5,
  cooldownSeconds: 120,
  undoWindowSeconds: 600,
} as const;

export const QR_PREFIX = 'bg1:';

export const BUSINESS_STATUSES = ['pending', 'approved', 'rejected', 'suspended'] as const;
export const MEMBERSHIP_ROLES = ['owner', 'staff'] as const;

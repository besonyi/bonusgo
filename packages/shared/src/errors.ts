export const ERROR_CODES = [
  'invalid_phone',
  'country_not_allowed',
  'rate_limited',
  'sms_cap_reached',
  'code_invalid',
  'code_expired',
  'too_many_attempts',
  'unauthenticated',
  'forbidden',
  'not_found',
  'validation',
  'business_not_approved',
  'unknown_card',
  'cooldown',
  'self_stamp_forbidden',
  'no_reward_ready',
  'undo_not_allowed',
  'undo_conflict',
  'no_program',
  'internal',
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];

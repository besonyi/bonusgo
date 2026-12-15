import { LIMITS } from '@bonusgo/shared';
import { loadConfig } from '../src/config';

const base = { DATABASE_URL: 'postgres://x' };

test('platform admin phones are normalized to E.164', () => {
  const config = loadConfig({ ...base, PLATFORM_ADMIN_PHONES: '069 123 456, 373 69123457 ,+37369123458' });
  expect(config.platformAdminPhones).toEqual(['+37369123456', '+37369123457', '+37369123458']);
});

test('no admin phones is an empty list', () => {
  expect(loadConfig(base).platformAdminPhones).toEqual([]);
});

test('an invalid admin phone fails config loading with a clear error', () => {
  expect(() => loadConfig({ ...base, PLATFORM_ADMIN_PHONES: '069123456,not-a-phone' })).toThrow(
    /PLATFORM_ADMIN_PHONES.*not-a-phone/,
  );
});

test('the stamp cooldown defaults to the shared limit', () => {
  expect(loadConfig(base).stampCooldownSeconds).toBe(LIMITS.cooldownSeconds);
});

test('STAMP_COOLDOWN_SECONDS overrides the cooldown', () => {
  expect(loadConfig({ ...base, STAMP_COOLDOWN_SECONDS: '3' }).stampCooldownSeconds).toBe(3);
});

test('a cooldown that is not a positive whole number fails config loading', () => {
  expect(() => loadConfig({ ...base, STAMP_COOLDOWN_SECONDS: '0' })).toThrow();
  expect(() => loadConfig({ ...base, STAMP_COOLDOWN_SECONDS: 'soon' })).toThrow();
});

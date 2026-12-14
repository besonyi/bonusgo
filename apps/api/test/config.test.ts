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

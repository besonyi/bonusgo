import { createRateLimiter } from '../src/http/rateLimiter';
import { FakeClock } from './helpers';

const HOUR_MS = 60 * 60 * 1000;

test('allows 30 calls per key in a rolling hour, then reports the wait', () => {
  const clock = new FakeClock();
  const limiter = createRateLimiter(clock, 30, HOUR_MS);
  expect(limiter.hit('a')).toBe(0);
  clock.advance(100);
  for (let i = 0; i < 29; i++) expect(limiter.hit('a')).toBe(0);
  expect(limiter.hit('a')).toBe(3500);
  expect(limiter.hit('b')).toBe(0);
  clock.advance(3499.5);
  expect(limiter.hit('a')).toBe(1); // rounded up
  clock.advance(0.5); // exactly an hour after the first call
  expect(limiter.hit('a')).toBe(0);
  expect(limiter.hit('a')).toBe(100);
});

test('refused calls do not count', () => {
  const clock = new FakeClock();
  const limiter = createRateLimiter(clock, 30, HOUR_MS);
  for (let i = 0; i < 30; i++) limiter.hit('a');
  for (let i = 0; i < 10; i++) expect(limiter.hit('a')).toBe(3600);
  clock.advance(3600);
  for (let i = 0; i < 30; i++) expect(limiter.hit('a')).toBe(0);
  expect(limiter.hit('a')).toBe(3600);
});

test('the limit and the window come from the caller', () => {
  const clock = new FakeClock();
  const limiter = createRateLimiter(clock, 2, 60_000);
  expect(limiter.hit('a')).toBe(0);
  clock.advance(15);
  expect(limiter.hit('a')).toBe(0);
  expect(limiter.hit('a')).toBe(45);
  clock.advance(45);
  expect(limiter.hit('a')).toBe(0);
  expect(limiter.hit('a')).toBe(15);
});

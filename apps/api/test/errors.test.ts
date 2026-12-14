import Fastify from 'fastify';
import { z } from 'zod';
import { AppError, registerErrorHandling } from '../src/http/errors';

function build() {
  const app = Fastify();
  registerErrorHandling(app);
  app.get('/limited', async () => {
    throw new AppError(429, 'rate_limited', { retryAfterSeconds: 30 });
  });
  app.get('/forbidden', async () => {
    throw new AppError(403, 'forbidden');
  });
  app.get('/zod', async () => {
    z.object({ a: z.string() }).parse({});
  });
  return app;
}

test('AppError becomes the error shape with retryAfterSeconds', async () => {
  const res = await build().inject({ method: 'GET', url: '/limited' });
  expect(res.statusCode).toBe(429);
  expect(res.json()).toEqual({ error: 'rate_limited', retryAfterSeconds: 30 });
});

test('AppError without extra has no retryAfterSeconds', async () => {
  const res = await build().inject({ method: 'GET', url: '/forbidden' });
  expect(res.statusCode).toBe(403);
  expect(res.json()).toEqual({ error: 'forbidden' });
});

test('zod failure maps to 400 validation', async () => {
  const res = await build().inject({ method: 'GET', url: '/zod' });
  expect(res.statusCode).toBe(400);
  expect(res.json()).toEqual({ error: 'validation' });
});

describe('unhandled errors', () => {
  async function run(logger: boolean | { level: string; stream: { write(s: string): void } }) {
    const { buildApp } = await import('../src/app');
    const { FakeAlerter, FakeClock, FakeSms, testConfig } = await import('./helpers');
    const app = buildApp({
      db: {} as never,
      clock: new FakeClock(),
      sms: new FakeSms(),
      alerter: new FakeAlerter(),
      config: testConfig,
      logger,
    });
    app.get('/boom', async () => {
      throw new Error('kaboom-secret-detail');
    });
    return app.inject({ method: 'GET', url: '/boom' });
  }

  test('are logged when logging is on, and the body stays generic', async () => {
    const lines: string[] = [];
    const res = await run({ level: 'error', stream: { write: (s) => void lines.push(s) } });
    expect(res.statusCode).toBe(500);
    expect(res.json()).toEqual({ error: 'internal' });
    expect(lines.join('')).toContain('kaboom-secret-detail');
  });

  test('logging is off by default', async () => {
    const res = await run(false);
    expect(res.statusCode).toBe(500);
    expect(res.json()).toEqual({ error: 'internal' });
  });
});

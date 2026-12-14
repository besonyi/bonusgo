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

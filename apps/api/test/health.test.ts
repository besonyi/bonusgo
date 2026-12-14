import { createTestApp } from './helpers';

test('GET /health', async () => {
  const { app } = await createTestApp();
  const res = await app.inject({ method: 'GET', url: '/health' });
  expect(res.statusCode).toBe(200);
  expect(res.json()).toEqual({ ok: true });
});

test('unknown route returns the error shape', async () => {
  const { app } = await createTestApp();
  const res = await app.inject({ method: 'GET', url: '/nope' });
  expect(res.statusCode).toBe(404);
  expect(res.json()).toEqual({ error: 'not_found' });
});

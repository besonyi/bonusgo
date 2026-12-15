import { createTestApp, testConfig } from './helpers';

function preflight(origin: string) {
  return {
    method: 'OPTIONS' as const,
    url: '/businesses',
    headers: {
      origin,
      'access-control-request-method': 'POST',
      'access-control-request-headers': 'content-type,x-device-id',
    },
  };
}

test('preflight from the web origin is allowed with credentials', async () => {
  const { app } = await createTestApp();

  const res = await app.inject(preflight(testConfig.webOrigin));

  expect(res.statusCode).toBe(204);
  expect(res.headers['access-control-allow-origin']).toBe(testConfig.webOrigin);
  expect(res.headers['access-control-allow-credentials']).toBe('true');
  expect(String(res.headers['access-control-allow-methods'])).toContain('POST');
  expect(String(res.headers['access-control-allow-headers']).toLowerCase()).toContain('x-device-id');
});

test('another origin is not allowed', async () => {
  const { app } = await createTestApp();

  const res = await app.inject(preflight('https://evil.example'));

  expect(res.headers['access-control-allow-origin']).toBeUndefined();
});

test('a simple request from the web origin gets the CORS headers; one without Origin (the app) is untouched', async () => {
  const { app } = await createTestApp();

  const fromWeb = await app.inject({ method: 'GET', url: '/health', headers: { origin: testConfig.webOrigin } });
  const fromApp = await app.inject({ method: 'GET', url: '/health' });

  expect(fromWeb.headers['access-control-allow-origin']).toBe(testConfig.webOrigin);
  expect(fromWeb.headers['access-control-allow-credentials']).toBe('true');
  expect(fromApp.statusCode).toBe(200);
  expect(fromApp.json()).toEqual({ ok: true });
});

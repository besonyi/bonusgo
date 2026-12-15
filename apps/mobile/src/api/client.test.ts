import { api, ApiError, setUnauthorizedHandler } from './client';
import { setToken } from './credentials';

type FakeResponse = { status: number; ok: boolean; text: () => Promise<string> };

function respond(status: number, body?: unknown): FakeResponse {
  return {
    status,
    ok: status >= 200 && status < 300,
    text: async () => (body === undefined ? '' : JSON.stringify(body)),
  };
}

const fetchMock = jest.fn<Promise<FakeResponse>, [string, RequestInit]>();

beforeEach(() => {
  fetchMock.mockReset();
  globalThis.fetch = fetchMock as unknown as typeof fetch;
  setUnauthorizedHandler(null);
});

function headersOf(call: number): Record<string, string> {
  return fetchMock.mock.calls[call][1].headers as Record<string, string>;
}

test('maps an error body to ApiError', async () => {
  fetchMock.mockResolvedValue(respond(429, { error: 'cooldown', retryAfterSeconds: 90, kind: 'bill' }));

  const error = await api('/stamp', { method: 'POST', body: {} }).catch((e: unknown) => e);

  expect(error).toBeInstanceOf(ApiError);
  expect(error).toMatchObject({ code: 'cooldown', retryAfterSeconds: 90, cooldownKind: 'bill' });
});

test('bill_too_high carries the ceiling the server named', async () => {
  fetchMock.mockResolvedValue(respond(400, { error: 'bill_too_high', maxBillMinor: 300_000 }));

  const error = await api('/visits', { method: 'POST', body: {} }).catch((e: unknown) => e);

  expect(error).toMatchObject({ code: 'bill_too_high', maxBillMinor: 300_000 });
});

test('a failed fetch becomes code network', async () => {
  fetchMock.mockRejectedValue(new TypeError('Network request failed'));

  const error = await api('/me').catch((e: unknown) => e);

  expect(error).toBeInstanceOf(ApiError);
  expect(error).toMatchObject({ code: 'network' });
});

test('an error body that is not one of ours becomes code generic', async () => {
  fetchMock.mockResolvedValue({ status: 502, ok: false, text: async () => '<html>Bad gateway</html>' });

  await expect(api('/me')).rejects.toMatchObject({ code: 'generic' });
});

test('sends the token and a stable device id', async () => {
  await setToken('secret-token');
  fetchMock.mockResolvedValue(respond(200, { ok: true }));

  await api('/me');
  await api('/me/shop-cards');

  const first = headersOf(0);
  const second = headersOf(1);
  expect(first.Authorization).toBe('Bearer secret-token');
  expect(first['X-Device-Id']).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  expect(second['X-Device-Id']).toBe(first['X-Device-Id']);
  expect(fetchMock.mock.calls[0][0]).toBe('http://api.test/me');
});

test('sends a JSON body and returns the parsed response; 204 returns undefined', async () => {
  fetchMock.mockResolvedValueOnce(respond(200, { token: 't', isNewUser: true }));
  fetchMock.mockResolvedValueOnce(respond(204));

  await expect(api('/auth/verify', { method: 'POST', body: { phone: '069123456' } })).resolves.toEqual({
    token: 't',
    isNewUser: true,
  });
  await expect(api('/auth/request-code', { method: 'POST', body: {} })).resolves.toBeUndefined();

  const [, init] = fetchMock.mock.calls[0];
  expect(init.method).toBe('POST');
  expect(init.body).toBe(JSON.stringify({ phone: '069123456' }));
  expect(headersOf(0)['Content-Type']).toBe('application/json');
  expect(headersOf(0).Authorization).toBeUndefined();
});

test('a 401 on an authenticated call notifies the unauthorized handler', async () => {
  await setToken('expired');
  const onUnauthorized = jest.fn();
  setUnauthorizedHandler(onUnauthorized);
  fetchMock.mockResolvedValue(respond(401, { error: 'unauthenticated' }));

  await expect(api('/me')).rejects.toMatchObject({ code: 'unauthenticated' });
  expect(onUnauthorized).toHaveBeenCalledTimes(1);
});

test('a call that outlives its timeout is aborted and becomes code network', async () => {
  jest.useFakeTimers();
  try {
    fetchMock.mockImplementation(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init.signal?.addEventListener('abort', () => reject(new Error('Aborted')));
        }),
    );

    const pending = api('/slow', { timeoutMs: 15000 }).catch((e: unknown) => e);
    await jest.advanceTimersByTimeAsync(15000);

    expect(await pending).toMatchObject({ code: 'network' });
  } finally {
    jest.useRealTimers();
  }
});

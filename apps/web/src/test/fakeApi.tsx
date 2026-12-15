import type { MeResponse } from '@bonusgo/shared';
import { QueryClient } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router';
import { vi } from 'vitest';
import { App } from '../App';

type Reply = { status: number; body?: unknown };
type Route = Reply | ((request: { body: unknown }) => Reply | Promise<Reply>);

export interface Call {
  method: string;
  path: string;
  body: unknown;
  headers: Record<string, string>;
  credentials?: RequestCredentials;
}

/**
 * Replaces fetch with a small fake API keyed by "METHOD /path" (the query string included when
 * the key has one). Unknown routes answer 404 not_found, as the real API does.
 */
export function fakeApi(routes: Record<string, Route>) {
  const calls: Call[] = [];
  const fetchMock = vi.fn(async (url: string, init: RequestInit = {}) => {
    const { pathname, search } = new URL(url);
    const method = init.method ?? 'GET';
    const body = typeof init.body === 'string' ? JSON.parse(init.body) : undefined;
    calls.push({
      method,
      path: pathname + search,
      body,
      headers: (init.headers ?? {}) as Record<string, string>,
      credentials: init.credentials,
    });
    const route = routes[`${method} ${pathname}${search}`] ?? routes[`${method} ${pathname}`];
    const reply = route === undefined ? { status: 404, body: { error: 'not_found' } } : typeof route === 'function' ? await route({ body }) : route;
    return new Response(reply.body === undefined ? null : JSON.stringify(reply.body), { status: reply.status });
  });
  vi.stubGlobal('fetch', fetchMock);
  return {
    calls,
    routes,
    callsTo: (method: string, path: string) => calls.filter((c) => c.method === method && c.path === path),
  };
}

export function me(overrides: Partial<MeResponse> & { firstName?: string | null } = {}): MeResponse {
  const { firstName = 'Ana', ...rest } = overrides;
  return {
    user: { id: 'u1', phone: '+37369123456', firstName, birthday: null, locale: 'ro', qr: 'bg1:x', memberCode: '' },
    memberships: [],
    isPlatformAdmin: false,
    ...rest,
  };
}

export function ownerOf(
  businessId: string,
  businessName: string,
  businessStatus: MeResponse['memberships'][number]['businessStatus'] = 'approved',
): MeResponse['memberships'][number] {
  return { businessId, businessName, businessStatus, role: 'owner', locations: [{ id: `${businessId}-l1`, address: 'str. Test 1' }] };
}

/** Renders the whole app at `path` with a fresh query cache; `location()` reads the current path. */
export function renderApp(path: string) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const current = { pathname: path };
  function Probe() {
    Object.assign(current, useLocation());
    return null;
  }
  const user = userEvent.setup();
  render(
    <MemoryRouter initialEntries={[path]}>
      <App queryClient={queryClient} />
      <Probe />
    </MemoryRouter>,
  );
  return { user, location: () => current.pathname };
}

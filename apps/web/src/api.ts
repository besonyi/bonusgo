import { ERROR_CODES, type ErrorCode } from '@bonusgo/shared';

/** Server error codes plus the client-only ones: no connection, and an answer we can't read. */
export type ClientErrorCode = ErrorCode | 'network' | 'generic';

export class ApiError extends Error {
  readonly code: ClientErrorCode;
  readonly retryAfterSeconds?: number;

  constructor(code: ClientErrorCode, retryAfterSeconds?: number) {
    super(code);
    this.name = 'ApiError';
    this.code = code;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export function toApiError(error: unknown): ApiError {
  return error instanceof ApiError ? error : new ApiError('generic');
}

let onUnauthorized: (() => void) | null = null;

/** The app registers here so that a 401 from any call sends the user to the login page. */
export function setUnauthorizedHandler(handler: (() => void) | null): void {
  onUnauthorized = handler;
}

const DEVICE_KEY = 'bonusgo.deviceId';

/** A random id for this browser, sent with login requests for the per-device SMS limit. Not a secret. */
export function deviceId(): string {
  let id = localStorage.getItem(DEVICE_KEY);
  if (!id) {
    id = crypto.randomUUID();
    localStorage.setItem(DEVICE_KEY, id);
  }
  return id;
}

function baseUrl(): string {
  return (import.meta.env.VITE_API_URL || 'http://localhost:3000').replace(/\/+$/, '');
}

function isErrorCode(value: unknown): value is ErrorCode {
  return typeof value === 'string' && (ERROR_CODES as readonly string[]).includes(value);
}

function parse(text: string): unknown {
  if (!text) return undefined;
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/**
 * Calls the API with the session cookie. The cookie is httpOnly: this code never sees the
 * session token, and the token that /auth/verify also returns is ignored.
 */
export async function api<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (path.startsWith('/auth/')) headers['X-Device-Id'] = deviceId();
  if (init.body !== undefined) headers['Content-Type'] = 'application/json';

  let response: Response;
  try {
    response = await fetch(`${baseUrl()}${path}`, {
      method: init.method ?? 'GET',
      headers,
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      credentials: 'include',
    });
  } catch {
    throw new ApiError('network');
  }

  const body = parse(await response.text().catch(() => ''));
  if (response.ok) return body as T;

  const { error, retryAfterSeconds } = (body ?? {}) as { error?: unknown; retryAfterSeconds?: unknown };
  if (response.status === 401) onUnauthorized?.();
  throw new ApiError(
    isErrorCode(error) ? error : 'generic',
    typeof retryAfterSeconds === 'number' ? retryAfterSeconds : undefined,
  );
}

import { COOLDOWN_KINDS, ERROR_CODES, type CooldownKind, type ErrorCode } from '@bonusgo/shared';
import { getDeviceId, getToken } from './credentials';

/** Server error codes plus the client-only ones: no connection, and an answer we can't read. */
export type ClientErrorCode = ErrorCode | 'network' | 'generic';

export class ApiError extends Error {
  constructor(
    readonly code: ClientErrorCode,
    readonly retryAfterSeconds?: number,
    /** With `bill_too_high`: the business's ceiling, in bani. */
    readonly maxBillMinor?: number,
    /** With `cooldown`: which kind the server refused. */
    readonly cooldownKind?: CooldownKind,
  ) {
    super(code);
    this.name = 'ApiError';
  }
}

let onUnauthorized: (() => void) | null = null;

/** The session registers here so that a 401 from any call signs the user out. */
export function setUnauthorizedHandler(handler: (() => void) | null): void {
  onUnauthorized = handler;
}

function baseUrl(): string {
  const url = process.env.EXPO_PUBLIC_API_URL;
  if (!url) throw new Error('EXPO_PUBLIC_API_URL is not set');
  return url.replace(/\/+$/, '');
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

/** `timeoutMs`: give up after this long and report `network`, so no screen waits for ever on a dead connection. */
export async function api<T>(path: string, init: { method?: string; body?: unknown; timeoutMs?: number } = {}): Promise<T> {
  const [token, deviceId] = await Promise.all([getToken(), getDeviceId()]);
  const headers: Record<string, string> = { Accept: 'application/json', 'X-Device-Id': deviceId };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (init.body !== undefined) headers['Content-Type'] = 'application/json';

  const abort = init.timeoutMs === undefined ? null : new AbortController();
  const timer = abort ? setTimeout(() => abort.abort(), init.timeoutMs) : undefined;
  let response: Response;
  try {
    response = await fetch(`${baseUrl()}${path}`, {
      method: init.method ?? 'GET',
      headers,
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      signal: abort?.signal,
    });
  } catch {
    throw new ApiError('network');
  } finally {
    clearTimeout(timer);
  }

  const body = parse(await response.text().catch(() => ''));
  if (response.ok) return body as T;

  const { error, retryAfterSeconds, maxBillMinor, kind } = (body ?? {}) as { error?: unknown; retryAfterSeconds?: unknown; maxBillMinor?: unknown; kind?: unknown };
  if (response.status === 401 && token) onUnauthorized?.();
  throw new ApiError(
    isErrorCode(error) ? error : 'generic',
    typeof retryAfterSeconds === 'number' ? retryAfterSeconds : undefined,
    typeof maxBillMinor === 'number' ? maxBillMinor : undefined,
    (COOLDOWN_KINDS as readonly unknown[]).includes(kind) ? (kind as CooldownKind) : undefined,
  );
}

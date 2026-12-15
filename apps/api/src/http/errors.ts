import type { CooldownKind, ErrorCode } from '@bonusgo/shared';
import type { FastifyInstance } from 'fastify';
import { ZodError } from 'zod';

export class AppError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: ErrorCode,
    public readonly extra: { retryAfterSeconds?: number; maxBillMinor?: number; kind?: CooldownKind } = {},
  ) {
    super(code);
  }
}

export interface ErrorBody {
  error: ErrorCode;
  retryAfterSeconds?: number;
  maxBillMinor?: number;
  /** With `cooldown`: which kind was refused. */
  kind?: CooldownKind;
}

export function registerErrorHandling(app: FastifyInstance): void {
  app.setNotFoundHandler((_req, reply) => {
    reply.status(404).send({ error: 'not_found' } satisfies ErrorBody);
  });

  app.setErrorHandler((err, req, reply) => {
    if (err instanceof AppError) {
      const body: ErrorBody = { error: err.code };
      if (err.extra.retryAfterSeconds !== undefined) {
        body.retryAfterSeconds = err.extra.retryAfterSeconds;
      }
      if (err.extra.maxBillMinor !== undefined) {
        body.maxBillMinor = err.extra.maxBillMinor;
      }
      if (err.extra.kind !== undefined) {
        body.kind = err.extra.kind;
      }
      return reply.status(err.status).send(body);
    }
    const status = (err as { statusCode?: number }).statusCode;
    if (err instanceof ZodError || (err as { validation?: unknown }).validation) {
      return reply.status(400).send({ error: 'validation' } satisfies ErrorBody);
    }
    if (status && status >= 400 && status < 500) {
      return reply.status(status).send({ error: 'validation' } satisfies ErrorBody);
    }
    req.log.error(err);
    return reply.status(500).send({ error: 'internal' } satisfies ErrorBody);
  });
}

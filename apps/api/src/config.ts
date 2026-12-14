import { z } from 'zod';

export interface Config {
  databaseUrl: string;
  defaultCountry: string;
  smsAllowedPrefixes: string[];
  smsDailyCap: number;
  platformAdminPhones: string[];
  webOrigin: string;
  sessionDays: number;
  alertWebhookUrl?: string;
  /** True when the API sits behind a proxy whose X-Forwarded-For can be trusted. */
  trustProxy: boolean;
}

const list = (value: string) =>
  value
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

const envSchema = z.object({
  DATABASE_URL: z.string().min(1),
  DEFAULT_COUNTRY: z.string().default('MD'),
  SMS_ALLOWED_PREFIXES: z.string().default('+373'),
  SMS_DAILY_CAP: z.coerce.number().int().positive().default(500),
  PLATFORM_ADMIN_PHONES: z.string().default(''),
  WEB_ORIGIN: z.string().default('http://localhost:5173'),
  ALERT_WEBHOOK_URL: z.string().optional(),
  TRUST_PROXY: z.enum(['true', 'false']).default('false'),
});

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const e = envSchema.parse(env);
  return {
    databaseUrl: e.DATABASE_URL,
    defaultCountry: e.DEFAULT_COUNTRY,
    smsAllowedPrefixes: list(e.SMS_ALLOWED_PREFIXES),
    smsDailyCap: e.SMS_DAILY_CAP,
    platformAdminPhones: list(e.PLATFORM_ADMIN_PHONES),
    webOrigin: e.WEB_ORIGIN,
    sessionDays: 180,
    alertWebhookUrl: e.ALERT_WEBHOOK_URL || undefined,
    trustProxy: e.TRUST_PROXY === 'true',
  };
}

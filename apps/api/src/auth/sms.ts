import type { Locale } from '@bonusgo/shared';

/** The login SMS in the user's language; Romanian is the default for numbers we do not know yet. */
export function codeSmsText(code: string, locale: Locale): string {
  if (locale === 'ru') return `BonusGo: код ${code}`;
  if (locale === 'en') return `BonusGo: code ${code}`;
  return `BonusGo: ${code}`;
}

export interface SmsProvider {
  send(phone: string, text: string): Promise<void>;
}

export interface AdminAlerter {
  alert(message: string): Promise<void>;
}

export class ConsoleSmsProvider implements SmsProvider {
  async send(phone: string, text: string): Promise<void> {
    console.log(`[sms] ${phone}: ${text}`);
  }
}

/** Logs at error level and, if a webhook URL is set, POSTs `{ text }` to it. */
export class LoggingAdminAlerter implements AdminAlerter {
  constructor(private readonly webhookUrl?: string) {}

  async alert(message: string): Promise<void> {
    console.error(`[alert] ${message}`);
    if (!this.webhookUrl) return;
    try {
      const res = await fetch(this.webhookUrl, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ text: message }),
        signal: AbortSignal.timeout(5000),
      });
      if (!res.ok) console.error(`[alert] webhook answered ${res.status}`);
    } catch (err) {
      // An unreachable webhook must never break the request that raised the alert.
      console.error('[alert] webhook failed', err);
    }
  }
}

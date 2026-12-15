import {
  LIMITS,
  parseBillInput,
  programsSchema,
  type DiscountProgram,
  type InkColor,
  type PointsProgram,
  type Programs,
  type StampsProgram,
} from '@bonusgo/shared';
import type { z } from 'zod';

/**
 * The programmes page as typed: every number is the text in its field until the owner saves, so a
 * half-typed value is never lost or reformatted. Money fields hold MDL text ("1500,50").
 */
export interface StampsForm {
  enabled: boolean;
  stampName: string;
  stampsRequired: string;
  welcomeBonus: string;
  rewardTextRo: string;
  rewardTextRu: string;
  rewardTextEn: string;
  stampPer: 'visit' | 'item';
}

export interface LevelForm {
  /** Stable React key: rows are added and removed in the middle. */
  key: number;
  spend: string;
  percent: string;
}

export interface DiscountForm {
  enabled: boolean;
  levels: LevelForm[];
  /** '' is forever. */
  validityMonths: string;
}

export interface PointsForm {
  enabled: boolean;
  percent: string;
}

export interface ProgramsForm {
  stamps: StampsForm;
  discount: DiscountForm;
  points: PointsForm;
  maxBill: string;
  inkColor: InkColor | null;
}

/** Error messages keyed by field id: 'stamps.stampName', 'discount.levels.1.spend', 'maxBill'… */
export type FormErrors = Record<string, string>;

export const VALIDITY_CHOICES = [3, 6, 12, 24] as const;

let nextKey = 1;
export const newLevel = (spend = '', percent = ''): LevelForm => ({ key: nextKey++, spend, percent });

/** Bani as the owner would type them: "1000", "1000,5" → "1000,50". No grouping, so it parses back. */
export function minorToInput(minor: number): string {
  const lei = Math.floor(minor / 100);
  const bani = minor % 100;
  return bani === 0 ? String(lei) : `${lei},${String(bani).padStart(2, '0')}`;
}

/** MDL text to bani; spaces (thousands typed as "10 000") are ignored. NaN when it isn't an amount. */
export function inputToMinor(text: string): number {
  return parseBillInput(text.replace(/\s/g, '')) ?? Number.NaN;
}

/** An empty number field is missing, not zero. */
const toNumber = (value: string) => (value.trim() === '' ? Number.NaN : Number(value));

export function toForm(p: Programs): ProgramsForm {
  const s = p.stamps;
  const d = p.discount;
  return {
    stamps: s
      ? {
          enabled: s.enabled,
          stampName: s.stampName,
          stampsRequired: String(s.stampsRequired),
          welcomeBonus: String(s.welcomeBonus),
          rewardTextRo: s.rewardTextRo,
          rewardTextRu: s.rewardTextRu,
          rewardTextEn: s.rewardTextEn ?? '',
          stampPer: s.stampPer,
        }
      : { enabled: false, stampName: '', stampsRequired: '10', welcomeBonus: '0', rewardTextRo: '', rewardTextRu: '', rewardTextEn: '', stampPer: 'visit' },
    discount: d
      ? {
          enabled: d.enabled,
          levels: d.levels.map((l) => newLevel(minorToInput(l.spendMinor), String(l.percent))),
          validityMonths: d.validityMonths === null ? '' : String(d.validityMonths),
        }
      : { enabled: false, levels: [newLevel('1000', '3')], validityMonths: '' },
    points: p.points ? { enabled: p.points.enabled, percent: String(p.points.percent) } : { enabled: false, percent: '5' },
    maxBill: minorToInput(p.maxBillMinor),
    inkColor: p.inkColor,
  };
}

/** The form with level keys left out, for "has anything changed?". */
export function comparable(form: ProgramsForm): string {
  return JSON.stringify({ ...form, discount: { ...form.discount, levels: form.discount.levels.map(({ spend, percent }) => [spend, percent]) } });
}

/**
 * The PUT body before validation. A programme switched on is sent as typed. One switched off keeps
 * its last saved settings and is sent with `enabled: false` (ruling 6); one that never existed stays null.
 */
export function toBody(form: ProgramsForm, saved: Programs): unknown {
  const s = form.stamps;
  const d = form.discount;
  const stamps = s.enabled
    ? {
        enabled: true,
        stampName: s.stampName,
        stampsRequired: toNumber(s.stampsRequired),
        welcomeBonus: toNumber(s.welcomeBonus),
        rewardTextRo: s.rewardTextRo,
        rewardTextRu: s.rewardTextRu,
        rewardTextEn: s.rewardTextEn,
        stampPer: s.stampPer,
      }
    : saved.stamps && ({ ...saved.stamps, enabled: false } satisfies StampsProgram);
  const discount = d.enabled
    ? {
        enabled: true,
        levels: d.levels.map((l) => ({ spendMinor: inputToMinor(l.spend), percent: toNumber(l.percent) })),
        validityMonths: d.validityMonths === '' ? null : Number(d.validityMonths),
      }
    : saved.discount && ({ ...saved.discount, enabled: false } satisfies DiscountProgram);
  const points = form.points.enabled
    ? { enabled: true, percent: toNumber(form.points.percent) }
    : saved.points && ({ ...saved.points, enabled: false } satisfies PointsProgram);
  return { stamps, discount, points, maxBillMinor: inputToMinor(form.maxBill), inkColor: form.inkColor };
}

export interface Messages {
  stamps: Record<'stampName' | 'stampsRequired' | 'welcomeBonus' | 'rewardTextRo' | 'rewardTextRu' | 'rewardTextEn', string>;
  /** The welcome bonus is in range but would fill a card of `required` stamps on the first visit (M1). */
  welcomeBonusTooHigh: (required: number) => string;
  spend: string;
  percent: string;
  spendOrder: (previous: number) => string;
  percentOrder: (previous: number) => string;
  pointsPercent: string;
  maxBill: string;
}

/**
 * Validates with the shared schema and turns its issues into one message per field. The levels'
 * order rule is reported on the first row that breaks it, naming the value it must beat.
 */
export function validate(body: unknown, messages: Messages): { data: Programs } | { errors: FormErrors } {
  const parsed = programsSchema.safeParse(body);
  if (parsed.success) return { data: parsed.data };
  return { errors: issuesToErrors(parsed.error, body as Parameters<typeof issuesToErrors>[1], messages) };
}

function issuesToErrors(
  error: z.ZodError,
  body: { stamps?: { stampsRequired: number } | null; discount?: { levels: { spendMinor: number; percent: number }[] } | null },
  messages: Messages,
): FormErrors {
  const errors: FormErrors = {};
  const put = (id: string, message: string) => {
    if (!(id in errors)) errors[id] = message;
  };
  for (const issue of error.issues) {
    const [part, field, index, leaf] = issue.path;
    if (part === 'stamps' && field === 'welcomeBonus' && issue.code === 'custom' && body.stamps) {
      put('stamps.welcomeBonus', messages.welcomeBonusTooHigh(body.stamps.stampsRequired));
    } else if (part === 'stamps' && typeof field === 'string' && field in messages.stamps) {
      put(`stamps.${field}`, messages.stamps[field as keyof Messages['stamps']]);
    } else if (part === 'discount' && field === 'levels' && typeof index === 'number') {
      put(`discount.levels.${index}.${leaf === 'spendMinor' ? 'spend' : 'percent'}`, leaf === 'spendMinor' ? messages.spend : messages.percent);
    } else if (part === 'discount' && field === 'levels') {
      const levels = body.discount?.levels ?? [];
      const i = levels.findIndex((l, n) => n > 0 && (l.spendMinor <= levels[n - 1]!.spendMinor || l.percent <= levels[n - 1]!.percent));
      if (i > 0) {
        const previous = levels[i - 1]!;
        if (levels[i]!.spendMinor <= previous.spendMinor) put(`discount.levels.${i}.spend`, messages.spendOrder(previous.spendMinor));
        else put(`discount.levels.${i}.percent`, messages.percentOrder(previous.percent));
      }
    } else if (part === 'points') {
      put('points.percent', messages.pointsPercent);
    } else if (part === 'maxBillMinor') {
      put('maxBill', messages.maxBill);
    }
  }
  return errors;
}

export const canAddLevel = (form: ProgramsForm) => form.discount.levels.length < LIMITS.discountLevelsMax;

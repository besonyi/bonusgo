export type BirthdayFields = { day: string; month: string; year: string };

/**
 * The optional birthday as typed in three fields. All empty means no birthday;
 * anything partial, impossible, before 1900 or in the future is invalid.
 */
export function parseBirthday(
  { day, month, year }: BirthdayFields,
  today: Date = new Date(),
): { ok: true; value: string | null } | { ok: false } {
  const parts = [day, month, year].map((p) => p.trim());
  if (parts.every((p) => p === '')) return { ok: true, value: null };
  const [d, m, y] = parts;
  if (!/^\d{1,2}$/.test(d) || !/^\d{1,2}$/.test(m) || !/^\d{4}$/.test(y)) return { ok: false };

  const [dd, mm, yyyy] = [Number(d), Number(m), Number(y)];
  const date = new Date(yyyy, mm - 1, dd);
  const real = date.getFullYear() === yyyy && date.getMonth() === mm - 1 && date.getDate() === dd;
  const endOfToday = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  if (!real || yyyy < 1900 || date > endOfToday) return { ok: false };

  const pad = (n: number) => String(n).padStart(2, '0');
  return { ok: true, value: `${yyyy}-${pad(mm)}-${pad(dd)}` };
}

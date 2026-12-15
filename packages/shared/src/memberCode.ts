/** '482177' as '482-177'. */
export function formatMemberCode(code: string): string {
  return `${code.slice(0, 3)}-${code.slice(3)}`;
}

/** The six digits from what a person typed ("482177", "482-177", "482 177"); null otherwise. */
export function parseMemberCode(text: string): string | null {
  const match = /^(\d{3})[\s-]?(\d{3})$/.exec(text.trim());
  return match ? `${match[1]}${match[2]}` : null;
}

/** Codes too easy to guess: one repeated digit, or a run going up or down by one (wrapping 9 to 0). */
export function isEasyMemberCode(code: string): boolean {
  if (!/^\d{6}$/.test(code)) return false;
  const digits = [...code].map(Number);
  const steps = digits.slice(1).map((d, i) => (d - digits[i]! + 10) % 10);
  return steps.every((s) => s === 0) || steps.every((s) => s === 1) || steps.every((s) => s === 9);
}

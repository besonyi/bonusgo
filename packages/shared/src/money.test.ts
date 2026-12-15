import { describe, expect, it } from 'vitest';
import { formatMdl, parseBillInput } from './money';

describe('formatMdl', () => {
  it('groups thousands with a no-break space and shows decimals only when not whole', () => {
    expect(formatMdl(100_000, 'ro')).toBe('1 000 MDL');
    expect(formatMdl(43_650, 'ru')).toBe('436,50 MDL');
    expect(formatMdl(0, 'ro')).toBe('0 MDL');
    expect(formatMdl(123_456_705, 'en')).toBe('1 234 567,05 MDL');
  });
});

describe('parseBillInput', () => {
  it('reads digits with at most two decimals into bani', () => {
    expect(parseBillInput('450')).toBe(45_000);
    expect(parseBillInput('450,5')).toBe(45_050);
    expect(parseBillInput('450.50')).toBe(45_050);
    expect(parseBillInput('0450')).toBe(45_000);
  });
  it('refuses everything else', () => {
    expect(parseBillInput('450,505')).toBeNull();
    expect(parseBillInput('')).toBeNull();
    expect(parseBillInput('0')).toBeNull();
    expect(parseBillInput('4a0')).toBeNull();
    expect(parseBillInput('4,5,0')).toBeNull();
  });
});

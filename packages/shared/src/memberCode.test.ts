import { describe, expect, it } from 'vitest';
import { formatMemberCode, isEasyMemberCode, parseMemberCode } from './memberCode';

describe('member code', () => {
  it('formats with a hyphen', () => {
    expect(formatMemberCode('482177')).toBe('482-177');
  });
  it('parses the usual ways of typing it', () => {
    expect(parseMemberCode(' 482-177 ')).toBe('482177');
    expect(parseMemberCode('482 177')).toBe('482177');
    expect(parseMemberCode('482177')).toBe('482177');
    expect(parseMemberCode('48217')).toBeNull();
    expect(parseMemberCode('4821777')).toBeNull();
    expect(parseMemberCode('48a177')).toBeNull();
  });
  it('flags easy-to-guess codes', () => {
    for (const c of ['000000', '777777', '123456', '012345', '654321', '987654', '567890', '109876']) {
      expect(isEasyMemberCode(c)).toBe(true);
    }
    expect(isEasyMemberCode('482177')).toBe(false);
  });
});

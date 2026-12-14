import { parsePhoneNumberFromString, type CountryCode } from 'libphonenumber-js';

/** Returns the number in E.164, or null when the input is not a valid phone number. */
export function normalizePhone(input: string, defaultCountry: string): string | null {
  const parsed = parsePhoneNumberFromString(input, defaultCountry as CountryCode);
  return parsed?.isValid() ? parsed.number : null;
}

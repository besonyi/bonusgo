/** "4 8 2 1 7 7": a screen reader says a member code digit by digit, not as a number. */
export const spokenDigits = (code: string) => [...code].join(' ');

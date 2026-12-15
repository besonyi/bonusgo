import { programSchema } from './schemas';
import { rewardText } from './reward-text';

const texts = { rewardTextRo: 'O cafea gratuită', rewardTextRu: 'Бесплатный кофе' };

test('each locale picks its own text', () => {
  const program = { ...texts, rewardTextEn: 'A free coffee' };
  expect(rewardText(program, 'ro')).toBe('O cafea gratuită');
  expect(rewardText(program, 'ru')).toBe('Бесплатный кофе');
  expect(rewardText(program, 'en')).toBe('A free coffee');
});

test('English falls back to Romanian when its text is empty or missing', () => {
  expect(rewardText({ ...texts, rewardTextEn: null }, 'en')).toBe('O cafea gratuită');
  expect(rewardText({ ...texts, rewardTextEn: '  ' }, 'en')).toBe('O cafea gratuită');
  expect(rewardText(texts, 'en')).toBe('O cafea gratuită');
});

const base = { stampName: 'cafea', stampsRequired: 10, welcomeBonus: 0, ...texts };

test('programSchema: rewardTextEn is optional on input, trimmed, max 80, and becomes null when blank', () => {
  expect(programSchema.parse(base).rewardTextEn).toBeNull();
  expect(programSchema.parse({ ...base, rewardTextEn: null }).rewardTextEn).toBeNull();
  expect(programSchema.parse({ ...base, rewardTextEn: '   ' }).rewardTextEn).toBeNull();
  expect(programSchema.parse({ ...base, rewardTextEn: ' A free coffee ' }).rewardTextEn).toBe('A free coffee');
  expect(programSchema.safeParse({ ...base, rewardTextEn: 'x'.repeat(81) }).success).toBe(false);
  expect(programSchema.safeParse({ ...base, rewardTextEn: 'x'.repeat(80) }).success).toBe(true);
});

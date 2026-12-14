import { ERROR_CODES } from '@bonusgo/shared';
import ro from './ro.json';
import ru from './ru.json';

function flatKeys(obj: object, prefix = ''): string[] {
  return Object.entries(obj)
    .flatMap(([key, value]) =>
      typeof value === 'object' && value !== null ? flatKeys(value, `${prefix}${key}.`) : [`${prefix}${key}`],
    )
    .sort();
}

test('ro and ru have the same keys', () => expect(flatKeys(ru)).toEqual(flatKeys(ro)));

test('every ErrorCode has a message in both languages', () => {
  const codes = [...ERROR_CODES, 'network', 'generic'];
  for (const messages of [ro.errors, ru.errors] as Record<string, unknown>[]) {
    const missing = codes.filter((code) => typeof messages[code] !== 'string' || messages[code] === '');
    expect(missing).toEqual([]);
  }
});

test('no translation is empty', () => {
  for (const file of [ro, ru]) {
    const empty = flatKeys(file).filter((key) => {
      const value = key.split('.').reduce<unknown>((node, part) => (node as Record<string, unknown>)[part], file);
      return typeof value !== 'string' || value.trim() === '';
    });
    expect(empty).toEqual([]);
  }
});

test('Russian addresses the user formally throughout (вы, not ты)', () => {
  const informal = /(^|[^а-яё])(ты|тебя|тебе|тобой|твой|твоя|твоё|твои|твоего|твоей|привет)([^а-яё]|$)/i;
  const strings = flatKeys(ru).map((key) =>
    key.split('.').reduce<unknown>((node, part) => (node as Record<string, unknown>)[part], ru),
  );
  expect(strings.filter((text) => informal.test(String(text)))).toEqual([]);
});

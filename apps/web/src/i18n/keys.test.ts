import { ERROR_CODES } from '@bonusgo/shared';
import en from './en.json';
import ro from './ro.json';
import ru from './ru.json';

function flatKeys(obj: object, prefix = ''): string[] {
  return Object.entries(obj)
    .flatMap(([key, value]) =>
      typeof value === 'object' && value !== null ? flatKeys(value, `${prefix}${key}.`) : [`${prefix}${key}`],
    )
    .sort();
}

test('ro, ru and en have the same keys', () => {
  expect(flatKeys(ru)).toEqual(flatKeys(ro));
  expect(flatKeys(en)).toEqual(flatKeys(ro));
});

test('en keeps every interpolation placeholder of ro', () => {
  const placeholders = (text: unknown) => (String(text).match(/\{\{\w+\}\}/g) ?? []).sort();
  const value = (file: object, key: string) =>
    key.split('.').reduce<unknown>((node, part) => (node as Record<string, unknown>)[part], file);
  const changed = flatKeys(ro).filter((key) => placeholders(value(en, key)).join() !== placeholders(value(ro, key)).join());
  expect(changed).toEqual([]);
});

test('every ErrorCode has a message in every language', () => {
  const codes = [...ERROR_CODES, 'network', 'generic'];
  for (const messages of [ro.errors, ru.errors, en.errors] as Record<string, unknown>[]) {
    const missing = codes.filter((code) => typeof messages[code] !== 'string' || messages[code] === '');
    expect(missing).toEqual([]);
  }
});

test('no translation is empty', () => {
  for (const file of [ro, ru, en]) {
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

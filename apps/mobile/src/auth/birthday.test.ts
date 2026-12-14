import { parseBirthday } from './birthday';

const today = new Date(2026, 11, 14);

test('all three fields empty means no birthday', () => {
  expect(parseBirthday({ day: '', month: '', year: '' }, today)).toEqual({ ok: true, value: null });
});

test('a real date becomes an ISO date', () => {
  expect(parseBirthday({ day: '5', month: '3', year: '1990' }, today)).toEqual({ ok: true, value: '1990-03-05' });
  expect(parseBirthday({ day: '29', month: '02', year: '2000' }, today)).toEqual({ ok: true, value: '2000-02-29' });
});

test.each([
  ['incomplete', { day: '5', month: '', year: '1990' }],
  ['31 February', { day: '31', month: '2', year: '1990' }],
  ['29 February in a non-leap year', { day: '29', month: '2', year: '2001' }],
  ['month 13', { day: '1', month: '13', year: '1990' }],
  ['day 0', { day: '0', month: '1', year: '1990' }],
  ['two-digit year', { day: '1', month: '1', year: '90' }],
  ['before 1900', { day: '1', month: '1', year: '1899' }],
  ['in the future', { day: '15', month: '12', year: '2026' }],
  ['not digits', { day: 'a', month: '1', year: '1990' }],
])('rejects %s', (_label, fields) => {
  expect(parseBirthday(fields, today)).toEqual({ ok: false });
});

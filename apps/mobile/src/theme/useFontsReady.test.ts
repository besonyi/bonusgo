import { act, renderHook } from '@testing-library/react-native';
import { useFonts } from 'expo-font';
import { FONT_WAIT_MS, useFontsReady } from './useFontsReady';

jest.mock('expo-font', () => ({ useFonts: jest.fn() }));
const useFontsMock = jest.mocked(useFonts);

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

test('ready as soon as the fonts load', async () => {
  useFontsMock.mockReturnValue([true, null]);
  expect((await renderHook(() => useFontsReady({}))).result.current).toBe(true);
});

test('ready when the fonts fail, so the app opens in the system face', async () => {
  useFontsMock.mockReturnValue([false, new Error('no font')]);
  expect((await renderHook(() => useFontsReady({}))).result.current).toBe(true);
});

test('a load that never settles stops holding the splash after the bounded wait', async () => {
  useFontsMock.mockReturnValue([false, null]);
  const { result } = await renderHook(() => useFontsReady({}));
  expect(FONT_WAIT_MS).toBe(3000);
  expect(result.current).toBe(false);

  await act(async () => jest.advanceTimersByTime(FONT_WAIT_MS - 1));
  expect(result.current).toBe(false);
  await act(async () => jest.advanceTimersByTime(1));
  expect(result.current).toBe(true);
});

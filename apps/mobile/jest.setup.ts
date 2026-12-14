// In-memory stand-ins for the native modules the app uses; reset before every test.
const mockSecureStore = new Map<string, string>();

jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(async (key: string) => mockSecureStore.get(key) ?? null),
  setItemAsync: jest.fn(async (key: string, value: string) => {
    mockSecureStore.set(key, value);
  }),
  deleteItemAsync: jest.fn(async (key: string) => {
    mockSecureStore.delete(key);
  }),
}));

jest.mock('expo-crypto', () => ({
  randomUUID: () => globalThis.crypto.randomUUID(),
}));

jest.mock('expo-localization', () => ({
  getLocales: jest.fn(() => [{ languageCode: 'ro', languageTag: 'ro-MD' }]),
}));

jest.mock('expo-brightness', () => ({
  getBrightnessAsync: jest.fn(async () => 0.5),
  setBrightnessAsync: jest.fn(async () => undefined),
}));

jest.mock('expo-keep-awake', () => ({ useKeepAwake: jest.fn() }));

// A host element that keeps the props, so tests can read the encoded value.
jest.mock('react-native-qrcode-svg', () => {
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  const { createElement } = jest.requireActual<typeof import('react')>('react');
  return (props: object) => createElement(View, props);
});

process.env.EXPO_PUBLIC_API_URL = 'http://api.test';

beforeEach(() => {
  mockSecureStore.clear();
});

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

jest.mock('expo-haptics', () => ({
  NotificationFeedbackType: { Success: 'success', Warning: 'warning', Error: 'error' },
  ImpactFeedbackStyle: { Light: 'light', Medium: 'medium', Heavy: 'heavy' },
  notificationAsync: jest.fn(async () => undefined),
  impactAsync: jest.fn(async () => undefined),
}));

/**
 * The camera as a host element that keeps its props (tests call `onBarcodeScanned` themselves),
 * and a permission that tests set with `__setCameraPermission(now, afterAsking)`. Granted by default.
 */
type MockCameraPermission = { granted: boolean; canAskAgain: boolean; status: string };
const mockCameraGranted: MockCameraPermission = { granted: true, canAskAgain: true, status: 'granted' };
const mockCamera = { now: mockCameraGranted, afterAsking: mockCameraGranted };

jest.mock('expo-camera', () => {
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  const { createElement, useState } = jest.requireActual<typeof import('react')>('react');
  return {
    CameraView: (props: object) => createElement(View, props),
    useCameraPermissions: () => {
      const [permission, setPermission] = useState(mockCamera.now);
      const request = async () => {
        mockCamera.now = mockCamera.afterAsking;
        setPermission(mockCamera.now);
        return mockCamera.now;
      };
      const get = async () => {
        setPermission(mockCamera.now);
        return mockCamera.now;
      };
      return [permission, request, get];
    },
    __setCameraPermission: (now: MockCameraPermission, afterAsking: MockCameraPermission = now) => {
      mockCamera.now = now;
      mockCamera.afterAsking = afterAsking;
    },
  };
});

process.env.EXPO_PUBLIC_API_URL = 'http://api.test';

beforeEach(() => {
  mockSecureStore.clear();
  mockCamera.now = mockCameraGranted;
  mockCamera.afterAsking = mockCameraGranted;
});

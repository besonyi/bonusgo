import { randomUUID } from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';

const TOKEN_KEY = 'bonusgo.token';
const DEVICE_ID_KEY = 'bonusgo.deviceId';

export function getToken(): Promise<string | null> {
  return SecureStore.getItemAsync(TOKEN_KEY);
}

export function setToken(token: string): Promise<void> {
  return SecureStore.setItemAsync(TOKEN_KEY, token);
}

export function clearToken(): Promise<void> {
  return SecureStore.deleteItemAsync(TOKEN_KEY);
}

let pendingDeviceId: Promise<string> | null = null;

/** A uuid created on first use and kept for the life of the install. */
export function getDeviceId(): Promise<string> {
  pendingDeviceId ??= (async () => {
    const stored = await SecureStore.getItemAsync(DEVICE_ID_KEY);
    if (stored) return stored;
    const id = randomUUID();
    await SecureStore.setItemAsync(DEVICE_ID_KEY, id);
    return id;
  })().catch((error: unknown) => {
    pendingDeviceId = null;
    throw error;
  });
  return pendingDeviceId;
}

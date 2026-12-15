import { randomUUID } from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';

const TOKEN_KEY = 'bonusgo.token';
const DEVICE_ID_KEY = 'bonusgo.deviceId';
const MODE_KEY = 'bonusgo.mode';

/** How the user signed in on this phone: as a customer, or as staff ("Casier" on the sign-in page). */
export type AppMode = 'customer' | 'staff';

export function getToken(): Promise<string | null> {
  return SecureStore.getItemAsync(TOKEN_KEY);
}

export function setToken(token: string): Promise<void> {
  return SecureStore.setItemAsync(TOKEN_KEY, token);
}

export function clearToken(): Promise<void> {
  return SecureStore.deleteItemAsync(TOKEN_KEY);
}

/** Anything but a stored "staff" is the customer side, so an old install opens as before. */
export async function getMode(): Promise<AppMode> {
  return (await SecureStore.getItemAsync(MODE_KEY)) === 'staff' ? 'staff' : 'customer';
}

export function setMode(mode: AppMode): Promise<void> {
  return SecureStore.setItemAsync(MODE_KEY, mode);
}

export function clearMode(): Promise<void> {
  return SecureStore.deleteItemAsync(MODE_KEY);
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

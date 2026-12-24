import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';

/**
 * Storage adapter for the Supabase session, backed by the device keychain/keystore.
 * SecureStore caps a value at ~2 KB and a session is larger, so values are split into chunks.
 * Existing sessions stored in AsyncStorage by earlier versions are moved over on first read, so nobody is signed out.
 * If the keychain is unavailable for any reason it falls back to AsyncStorage rather than locking the user out.
 */
const CHUNK = 1800;
const opts = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK }; // readable for background token refresh
const part = (key: string, i: number) => `${key}.${i}`;
const count = (key: string) => `${key}.n`;

async function secureGet(key: string): Promise<string | null> {
  const n = Number(await SecureStore.getItemAsync(count(key), opts));
  if (!n) return null;
  const parts: string[] = [];
  for (let i = 0; i < n; i++) {
    const p = await SecureStore.getItemAsync(part(key, i), opts);
    if (p == null) return null; // incomplete write → treat as signed out
    parts.push(p);
  }
  return parts.join('');
}
async function secureRemove(key: string) {
  const n = Number(await SecureStore.getItemAsync(count(key), opts)) || 0;
  await SecureStore.deleteItemAsync(count(key), opts);
  for (let i = 0; i < n; i++) await SecureStore.deleteItemAsync(part(key, i), opts);
}
async function secureSet(key: string, value: string) {
  const prev = Number(await SecureStore.getItemAsync(count(key), opts)) || 0;
  const chunks = Math.ceil(value.length / CHUNK) || 1;
  for (let i = 0; i < chunks; i++) await SecureStore.setItemAsync(part(key, i), value.slice(i * CHUNK, (i + 1) * CHUNK), opts);
  await SecureStore.setItemAsync(count(key), String(chunks), opts); // written last, so a half-finished write is never read
  for (let i = chunks; i < prev; i++) await SecureStore.deleteItemAsync(part(key, i), opts);
}

export const secureSessionStorage = {
  async getItem(key: string): Promise<string | null> {
    try {
      const v = await secureGet(key);
      if (v != null) return v;
      const legacy = await AsyncStorage.getItem(key); // pre-keychain session
      if (legacy != null) { await secureSet(key, legacy); await AsyncStorage.removeItem(key); }
      return legacy;
    } catch { return AsyncStorage.getItem(key); }
  },
  async setItem(key: string, value: string): Promise<void> {
    try { await secureSet(key, value); await AsyncStorage.removeItem(key); }
    catch { await AsyncStorage.setItem(key, value); }
  },
  async removeItem(key: string): Promise<void> {
    try { await secureRemove(key); } catch { /* fall through */ }
    await AsyncStorage.removeItem(key);
  },
};

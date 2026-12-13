/**
 * Armazenamento seguro para tokens de sessão.
 * - iOS: Keychain · Android: Keystore (via expo-secure-store), só neste aparelho, sem backup.
 * - Web: não existe cofre equivalente; cai para o armazenamento do navegador.
 * Valores grandes são divididos em partes porque o SecureStore recomenda até ~2 KB por chave.
 */
import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import AsyncStorage from '@react-native-async-storage/async-storage';

const CHUNK = 1800;
const OPTIONS: SecureStore.SecureStoreOptions = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY };
const isWeb = Platform.OS === 'web';

/** Chaves do SecureStore aceitam apenas letras, números, ".", "-" e "_". */
function safeKey(key: string): string {
  return key.replace(/[^A-Za-z0-9._-]/g, '_');
}

export const secureStorage = {
  async getItem(key: string): Promise<string | null> {
    if (isWeb) return AsyncStorage.getItem(key);
    const k = safeKey(key);
    const count = Number(await SecureStore.getItemAsync(`${k}.n`, OPTIONS));
    if (!count) return null;
    const parts: string[] = [];
    for (let i = 0; i < count; i++) {
      const part = await SecureStore.getItemAsync(`${k}.${i}`, OPTIONS);
      if (part === null) return null;
      parts.push(part);
    }
    return parts.join('');
  },

  async setItem(key: string, value: string): Promise<void> {
    if (isWeb) return AsyncStorage.setItem(key, value);
    const k = safeKey(key);
    const previous = Number(await SecureStore.getItemAsync(`${k}.n`, OPTIONS)) || 0;
    const count = Math.max(1, Math.ceil(value.length / CHUNK));
    for (let i = 0; i < count; i++) await SecureStore.setItemAsync(`${k}.${i}`, value.slice(i * CHUNK, (i + 1) * CHUNK), OPTIONS);
    for (let i = count; i < previous; i++) await SecureStore.deleteItemAsync(`${k}.${i}`, OPTIONS);
    await SecureStore.setItemAsync(`${k}.n`, String(count), OPTIONS);
  },

  async removeItem(key: string): Promise<void> {
    if (isWeb) return AsyncStorage.removeItem(key);
    const k = safeKey(key);
    const count = Number(await SecureStore.getItemAsync(`${k}.n`, OPTIONS)) || 0;
    for (let i = 0; i < count; i++) await SecureStore.deleteItemAsync(`${k}.${i}`, OPTIONS);
    await SecureStore.deleteItemAsync(`${k}.n`, OPTIONS);
  },
};

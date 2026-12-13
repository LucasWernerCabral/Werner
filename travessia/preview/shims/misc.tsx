/** Substitutos de módulos nativos do Expo para a PRÉVIA WEB. */
import { useEffect, useState, type ReactNode } from 'react';
import { View } from './react-native';

// react-native-safe-area-context — lê env(safe-area-inset-*) do navegador (notch e barra inferior quando instalado como app)
export function SafeAreaProvider({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
export const SafeAreaView = View;
type Insets = { top: number; right: number; bottom: number; left: number };
const ZERO: Insets = { top: 0, right: 0, bottom: 0, left: 0 };
function readInsets(): Insets {
  if (typeof document === 'undefined' || !document.body) return ZERO;
  // Na moldura de desktop o app não ocupa a tela inteira: sem recuos.
  if (window.matchMedia('(min-width: 720px)').matches) return ZERO;
  const probe = document.createElement('div');
  probe.style.cssText =
    'position:fixed;visibility:hidden;pointer-events:none;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)';
  document.body.appendChild(probe);
  const cs = getComputedStyle(probe);
  const v = { top: parseFloat(cs.paddingTop) || 0, right: parseFloat(cs.paddingRight) || 0, bottom: parseFloat(cs.paddingBottom) || 0, left: parseFloat(cs.paddingLeft) || 0 };
  probe.remove();
  return v;
}
const same = (a: Insets, b: Insets) => a.top === b.top && a.right === b.right && a.bottom === b.bottom && a.left === b.left;
export function useSafeAreaInsets(): Insets {
  const [insets, setInsets] = useState(readInsets);
  useEffect(() => {
    const update = () => setInsets((prev) => {
      const next = readInsets();
      return same(prev, next) ? prev : next;
    });
    window.addEventListener('resize', update);
    window.addEventListener('orientationchange', update);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('orientationchange', update);
    };
  }, []);
  return insets;
}

// expo-status-bar
export function StatusBar(_: { style?: string }) {
  return null;
}

// expo-font + @expo-google-fonts/plus-jakarta-sans (a fonte vem do Google Fonts no HTML)
export const useFonts = (_: Record<string, unknown>): [boolean, Error | null] => [true, null];
export const PlusJakartaSans_400Regular = 'PlusJakartaSans_400Regular';
export const PlusJakartaSans_500Medium = 'PlusJakartaSans_500Medium';
export const PlusJakartaSans_600SemiBold = 'PlusJakartaSans_600SemiBold';
export const PlusJakartaSans_700Bold = 'PlusJakartaSans_700Bold';
export const PlusJakartaSans_800ExtraBold = 'PlusJakartaSans_800ExtraBold';

// expo-clipboard
export async function setStringAsync(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const area = document.createElement('textarea');
    area.value = text;
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    return ok;
  }
}

// @react-native-async-storage/async-storage — localStorage com fallback em memória
const memory = new Map<string, string>();
const AsyncStorage = {
  async getItem(key: string): Promise<string | null> {
    try {
      return window.localStorage.getItem(key);
    } catch {
      return memory.get(key) ?? null;
    }
  },
  async setItem(key: string, value: string): Promise<void> {
    memory.set(key, value);
    try {
      window.localStorage.setItem(key, value);
    } catch {
      /* armazenamento indisponível: fica em memória */
    }
  },
  async removeItem(key: string): Promise<void> {
    memory.delete(key);
    try {
      window.localStorage.removeItem(key);
    } catch {
      /* ignora */
    }
  },
};
export default AsyncStorage;

// expo-status-bar (imperativo)
export function setStatusBarStyle(_: 'light' | 'dark' | 'auto') {
  /* sem efeito no navegador */
}

// expo-secure-store — no navegador não há Keychain/Keystore; usa o mesmo armazenamento da prévia
export type SecureStoreOptions = { keychainAccessible?: number };
export const AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY = 1;
export const getItemAsync = (key: string, _?: SecureStoreOptions) => AsyncStorage.getItem(key);
export const setItemAsync = (key: string, value: string, _?: SecureStoreOptions) => AsyncStorage.setItem(key, value);
export const deleteItemAsync = (key: string, _?: SecureStoreOptions) => AsyncStorage.removeItem(key);

// expo-local-authentication — sem biometria no navegador
export const hasHardwareAsync = async () => false;
export const isEnrolledAsync = async () => false;
export const authenticateAsync = async (_: { promptMessage?: string; cancelLabel?: string; disableDeviceFallback?: boolean }) => ({ success: true as boolean });

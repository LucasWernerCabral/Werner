/**
 * Confirmação de identidade antes de operações com dinheiro (pagamento e estorno):
 * Face ID / Touch ID / digital ou o código do aparelho. Sem biometria ou bloqueio de tela
 * cadastrado, segue com a sessão autenticada (a API continua exigindo o token válido).
 * Na web não há equivalente: segue direto.
 */
import { Platform } from 'react-native';
import * as LocalAuthentication from 'expo-local-authentication';

export async function confirmIdentity(reason: string): Promise<boolean> {
  if (Platform.OS === 'web') return true;
  try {
    const [hardware, enrolled] = await Promise.all([LocalAuthentication.hasHardwareAsync(), LocalAuthentication.isEnrolledAsync()]);
    if (!hardware || !enrolled) return true;
    const result = await LocalAuthentication.authenticateAsync({ promptMessage: reason, cancelLabel: 'Cancelar', disableDeviceFallback: false });
    return result.success;
  } catch {
    return true;
  }
}

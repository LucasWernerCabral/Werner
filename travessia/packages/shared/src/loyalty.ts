/**
 * Contas de programas de fidelidade (DEMONSTRATIVO).
 * Em produção, o saldo e o débito vêm da integração contratada com cada programa (adaptador LoyaltyProvider).
 * A plataforma só usa milhas do próprio cliente, na conta dele; não compra nem revende milhas.
 */
import { hashString } from './random';

export const LOYALTY_ACCOUNT_RE = /^\d{8,12}$/;

export function normalizeLoyaltyAccount(input: string): string {
  return input.replace(/\D/g, '');
}

export function maskLoyaltyAccount(input: string): string {
  const digits = normalizeLoyaltyAccount(input);
  return `•••• ${digits.slice(-4)}`;
}

/**
 * Saldo fictício e estável por conta: entre 40 mil e 300 mil milhas.
 * Contas terminadas em 0 têm 500 mil milhas, para testar um resgate que sempre cabe no saldo.
 */
export function demoMilesBalance(programId: string, account: string): number {
  const digits = normalizeLoyaltyAccount(account);
  if (digits.endsWith('0')) return 500_000;
  return (40 + (hashString(`${programId}:${digits}`) % 261)) * 1000;
}

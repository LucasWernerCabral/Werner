/**
 * Dinheiro sempre em unidades menores (centavos) + moeda ISO 4217.
 * Nunca usar ponto flutuante para valores monetários persistidos.
 */
export const CURRENCIES = ['BRL', 'EUR', 'GBP', 'CAD', 'AUD', 'NZD', 'USD'] as const;
export type CurrencyCode = (typeof CURRENCIES)[number];

export interface Money {
  /** Valor em unidades menores (centavos). */
  amount: number;
  currency: CurrencyCode;
}

export const money = (amount: number, currency: CurrencyCode): Money => ({
  amount: Math.round(amount),
  currency,
});

export const brl = (amount: number): Money => money(amount, 'BRL');

/** Reais por 1 unidade da moeda (ex.: EUR → 6.2). Taxa de referência registrada junto do item. */
export type FxTable = Record<CurrencyCode, number>;

export function convertToBRL(value: Money, rate: number): number {
  if (value.currency === 'BRL') return value.amount;
  return Math.round(value.amount * rate);
}

export function multiply(value: Money, factor: number): Money {
  return money(value.amount * factor, value.currency);
}

export function sum(values: number[]): number {
  return values.reduce((acc, v) => acc + v, 0);
}

/** Aplica pontos-base (1 bp = 0,01%) com arredondamento comercial. */
export function applyBps(amount: number, bps: number): number {
  return Math.round((amount * bps) / 10_000);
}

const formatters = new Map<string, Intl.NumberFormat>();

export function formatMoney(amount: number, currency: CurrencyCode = 'BRL'): string {
  const key = currency;
  let f = formatters.get(key);
  if (!f) {
    f = new Intl.NumberFormat('pt-BR', { style: 'currency', currency, minimumFractionDigits: 2 });
    formatters.set(key, f);
  }
  return f.format(amount / 100);
}

/** Formato curto para listas: "R$ 12.480" (sem centavos). */
export function formatMoneyShort(amount: number, currency: CurrencyCode = 'BRL'): string {
  const key = `${currency}:short`;
  let f = formatters.get(key);
  if (!f) {
    f = new Intl.NumberFormat('pt-BR', { style: 'currency', currency, maximumFractionDigits: 0 });
    formatters.set(key, f);
  }
  return f.format(Math.round(amount / 100));
}

export function formatPercent(value: number, digits = 2): string {
  return `${(value * 100).toLocaleString('pt-BR', { minimumFractionDigits: digits, maximumFractionDigits: digits })}%`;
}

/** Converte texto digitado ("1.234,56" ou "1234.56") para centavos. Retorna null se inválido. */
export function parseMoneyInput(text: string): number | null {
  const cleaned = text.replace(/[^\d,.-]/g, '').trim();
  if (!cleaned) return null;
  let normalized = cleaned;
  if (cleaned.includes(',')) normalized = cleaned.replace(/\./g, '').replace(',', '.');
  const value = Number(normalized);
  if (!Number.isFinite(value) || value < 0) return null;
  return Math.round(value * 100);
}

/** Formato compacto para calendários e chips: "R$ 870", "R$ 4,9 mil", "R$ 12 mil". */
export function formatMoneyCompact(amount: number): string {
  const reais = amount / 100;
  if (reais < 1000) return `R$ ${Math.round(reais)}`;
  const mil = reais / 1000;
  const digits = mil < 10 ? 1 : 0;
  return `R$ ${mil.toLocaleString('pt-BR', { minimumFractionDigits: digits, maximumFractionDigits: digits })} mil`;
}

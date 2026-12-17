import Big from 'big.js'

export const brl = (v: Big | number | string) =>
  Number(new Big(v).toFixed(2)).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

/** Preço médio com até 4 casas, como nas corretoras. */
export const brl4 = (v: Big) =>
  Number(v.toFixed(4)).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: 2, maximumFractionDigits: 4 })

export const qtd = (v: Big | number | string) =>
  Number(new Big(v).toString()).toLocaleString('pt-BR', { maximumFractionDigits: 6 })

export const dataBr = (iso: string) => iso.split('-').reverse().join('/')

/** Converte "1.234,56" ou "1234.56" em string decimal "1234.56"; null se inválido. */
export function lerDecimal(s: string): string | null {
  let t = s.trim().replace(/\s|R\$/g, '')
  if (!t) return null
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.')
  if (!/^\d+(\.\d+)?$/.test(t)) return null
  return t
}

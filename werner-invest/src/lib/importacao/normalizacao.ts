/** Normalização de valores vindos de planilhas (formatos BR e US). Base: engine.js da carteira manual. */
import Big from 'big.js'

/** Minúsculas, sem acento e sem símbolos (para comparar cabeçalhos). */
export const chave = (s: unknown) =>
  String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '')

/**
 * Converte número em texto decimal canônico ("1234.56"). Aceita "R$ 1.234,56", "1,234.56", "(10,00)".
 * Devolve null se vazio ou inválido. Nunca usa ponto flutuante.
 */
export function lerNumero(v: unknown, inteiroComMilhar = false): string | null {
  let s = String(v ?? '').replace(/R\$|US\$|\s|\u00a0/g, '')
  if (!s || s === '-') return null
  let neg = false
  if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1) }
  if (s.startsWith('-')) { neg = !neg; s = s.slice(1) }
  const lc = s.lastIndexOf(','), ld = s.lastIndexOf('.')
  if (lc >= 0 && ld >= 0) s = lc > ld ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '')
  else if (lc >= 0) s = (s.match(/,/g)!.length > 1) ? s.replace(/,/g, '') : s.replace(',', '.')
  else if (ld >= 0 && ((s.match(/\./g)!.length > 1) || (inteiroComMilhar && /^\d{1,3}\.\d{3}$/.test(s)))) s = s.replace(/\./g, '')
  if (!/^\d+(\.\d+)?$/.test(s) && !/^\d*\.\d+(e-?\d+)?$/i.test(s) && !/^\d+(\.\d+)?e-?\d+$/i.test(s)) return null
  try {
    const b = new Big(s)
    return (neg ? b.times(-1) : b).toString()
  } catch { return null }
}

/** Data em AAAA-MM-DD. Aceita dd/mm/aaaa, dd-mm-aa, ISO e número de série do Excel (base 1900 ou 1904). */
export function lerData(v: unknown, datas1904 = false): string | null {
  const s = String(v ?? '').trim()
  if (!s) return null
  let m: RegExpMatchArray | null
  if (/^\d{5}(\.\d+)?$/.test(s)) {
    const n = Number(s)
    const base = datas1904 ? 24107 : 25569 // dias entre a época do Excel e 01/01/1970
    if (n > 20000 && n < 80000) {
      const d = new Date(Math.round((Math.floor(n) - base) * 864e5))
      return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`
    }
  }
  let r: string | null = null
  if ((m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))) r = `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`
  else if ((m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/))) {
    const a = m[3].length === 2 ? '20' + m[3] : m[3]
    r = `${a}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`
  }
  if (!r) return null
  const [a, mes, d] = r.split('-').map(Number)
  const dt = new Date(Date.UTC(a, mes - 1, d))
  return dt.getUTCFullYear() === a && dt.getUTCMonth() === mes - 1 && dt.getUTCDate() === d ? r : null
}

export function lerTipoOperacao(v: unknown): 'compra' | 'venda' | null {
  const s = chave(v)
  if (/^(c|compra|buy|credito)$/.test(s) || s.startsWith('compra')) return 'compra'
  if (/^(v|venda|sell|debito)$/.test(s) || s.startsWith('venda')) return 'venda'
  return null
}

export function lerTipoAtivo(v: unknown): 'acao' | 'fii' | 'etf' | 'bdr' | null {
  const s = chave(v)
  if (!s) return null
  if (/fii|imobili|fiagro/.test(s)) return 'fii'
  if (/etf|indice/.test(s)) return 'etf'
  if (/bdr/.test(s)) return 'bdr'
  if (/acao|acoes|unit|stock/.test(s)) return 'acao'
  return null
}

export function lerTipoProvento(v: unknown) {
  const s = chave(v)
  if (/jcp|juros/.test(s)) return 'jcp' as const
  if (/amortiz/.test(s)) return 'amortizacao' as const
  if (/restitu/.test(s)) return 'restituicao_capital' as const
  if (/rendimento/.test(s) && /etf/.test(s)) return 'rendimento_etf' as const
  if (/rendimento/.test(s) && /bdr/.test(s)) return 'rendimento_bdr' as const
  if (/rendimento/.test(s)) return 'rendimento_fii' as const
  if (/dividend/.test(s)) return 'dividendo' as const
  if (/outro/.test(s)) return 'outros' as const
  return null
}

/** Localiza colunas pelo nome, aceitando apelidos. */
export function mapearCabecalho<K extends string>(cabecalho: string[], apelidos: Record<K, string[]>): Partial<Record<K, number>> {
  const mapa: Partial<Record<K, number>> = {}
  cabecalho.forEach((h, i) => {
    const k = chave(h)
    for (const campo of Object.keys(apelidos) as K[]) {
      if (mapa[campo] === undefined && apelidos[campo].includes(k)) { mapa[campo] = i; break }
    }
  })
  return mapa
}

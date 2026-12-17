/**
 * Werner Invest — simulador de evolução patrimonial e renda passiva (Fase 06).
 * Porte do simulador v1 (HTML) para o app. Implementação: Claude. Premissas a validar com o ChatGPT.
 * Cálculo mês a mês em valores de hoje (reais); nominal = real × inflação acumulada.
 * Projeções são estimativas, não promessa de rentabilidade.
 */
export type Premissas = {
  idade: number; aposentadoria: number
  patrimonioInicial: number; aporteMensal: number; aporteExtraAnual: number; aumentoRealAporte: number // % a.a.
  ipca: number; custos: number // % a.a. e % do rendimento nominal (só quando as taxas são brutas)
  reinvestir: boolean
  /** Rentabilidade real anual por cenário (% a.a.). Padrão aprovado: líquida, -2/0/2/4/6 (D-036 revisada). */
  cenarios: number[]
  /** true: os cenários já são líquidos (custos não se aplicam). false: brutos, descontando "custos". */
  taxasLiquidas: boolean
  /** true: aporte corrigido pela inflação (constante em valores de hoje). false: aporte fixo nominal (perde valor real). */
  aporteCorrigido: boolean
}

export const NOMES_CENARIOS = ['Negativo', 'Estagnado', 'Conservador', 'Moderado', 'Otimista'] as const
export const METAS = [100, 250, 500, 1000, 2500, 5000, 10000]
export const PADRAO: Premissas = {
  idade: 34, aposentadoria: 60, patrimonioInicial: 0, aporteMensal: 500, aporteExtraAnual: 0, aumentoRealAporte: 0,
  ipca: 4.5, custos: 0, reinvestir: true, cenarios: [-2, 0, 2, 4, 6], taxasLiquidas: true, aporteCorrigido: true,
}
/** Cenário destacado por padrão (Conservador). */
export const CENARIO_PADRAO = 2
const IDADE_MAX = 100

/** Taxa líquida real anual: custo descontado do ganho nominal. */
export function taxaLiquidaReal(brutoReal: number, p: Pick<Premissas, 'ipca' | 'custos'> & { taxasLiquidas?: boolean }): number {
  if (p.taxasLiquidas) return brutoReal / 100
  const i = p.ipca / 100
  const nominal = (1 + brutoReal / 100) * (1 + i) - 1
  const liquido = nominal * (1 - p.custos / 100)
  return (1 + liquido) / (1 + i) - 1
}

/** Aporte do mês em valores de hoje: corrigido (cresce só pelo aumento real) ou fixo nominal (corroído pela inflação). */
function aporteReal(p: Premissas, aporte: number, ano: number, mes: number): number {
  const v = aporte * Math.pow(1 + p.aumentoRealAporte / 100, ano)
  return p.aporteCorrigido === false ? v / Math.pow(1 + p.ipca / 100, mes / 12) : v
}

function simular(p: Premissas, taxaAnual: number, aporte: number, inicial: number, extra: number) {
  const rm = Math.pow(1 + taxaAnual, 1 / 12) - 1
  const cresce = p.reinvestir ? rm : rm / 2
  const meses = (IDADE_MAX - p.idade) * 12
  const caminho = [inicial]
  let P = inicial
  for (let m = 1; m <= meses; m++) {
    const ano = Math.floor((m - 1) / 12)
    const ativo = p.idade + ano < p.aposentadoria
    P = P * (1 + cresce) + (ativo ? aporteReal(p, aporte, ano, m) : 0)
    if (m % 12 === 0 && ativo) P += extra
    caminho.push(P)
  }
  return { caminho, rm }
}

export type Cenario = {
  nome: string; taxaLiquidaReal: number; caminho: number[]; renda: number[]
  idadeMeta: (number | null)[]; aporteNecessario: (number | null)[]
  patrimonioFinal: number; rendaFinal: number; totalAportado: number; fatorInflacao: number
}

export function projetar(entrada: Premissas): Cenario[] {
  const p = { ...entrada, aposentadoria: Math.max(entrada.aposentadoria, entrada.idade + 1) }
  const n = (p.aposentadoria - p.idade) * 12
  return p.cenarios.map((bruto, i) => {
    const t = taxaLiquidaReal(bruto, p)
    const r = simular(p, t, p.aporteMensal, p.patrimonioInicial, p.aporteExtraAnual)
    // renda que preserva o poder de compra; com rentabilidade real zero ou negativa não há renda perpétua
    const renda = r.caminho.map((P) => (r.rm > 0 ? P * r.rm : 0))
    const idadeMeta = METAS.map((meta) => { const k = renda.findIndex((x) => x >= meta); return k < 0 ? null : p.idade + k / 12 })
    const base = simular(p, t, 0, p.patrimonioInicial, p.aporteExtraAnual).caminho[n]
    const unidade = simular(p, t, 1, 0, 0).caminho[n]
    const aporteNecessario = METAS.map((meta) => (r.rm > 0 ? Math.max(0, (meta / r.rm - base) / unidade) : null))
    let pago = p.patrimonioInicial
    for (let m = 1; m <= n; m++) pago += aporteReal(p, p.aporteMensal, Math.floor((m - 1) / 12), m)
    pago += p.aporteExtraAnual * (p.aposentadoria - p.idade)
    return {
      nome: NOMES_CENARIOS[i] ?? `Cenário ${i + 1}`, taxaLiquidaReal: t, caminho: r.caminho, renda, idadeMeta, aporteNecessario,
      patrimonioFinal: r.caminho[n], rendaFinal: renda[n], totalAportado: pago, fatorInflacao: Math.pow(1 + p.ipca / 100, p.aposentadoria - p.idade),
    }
  })
}

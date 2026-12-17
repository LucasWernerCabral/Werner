/**
 * Werner Score — metodologia inicial do PDF (seção 7).
 * Os pesos são configuráveis e DEVEM passar por backtest antes de uso efetivo.
 * O score não é garantia de segurança ou rentabilidade.
 */
export type CriterioScore =
  | 'estabilidade'
  | 'dividendos'
  | 'endividamento'
  | 'lucros'
  | 'caixa'
  | 'preco'
  | 'governanca'
  | 'setor'

export const PESOS_PADRAO: Record<CriterioScore, number> = {
  estabilidade: 25,
  dividendos: 20,
  endividamento: 15,
  lucros: 15,
  caixa: 10,
  preco: 5,
  governanca: 5,
  setor: 5,
}

export const ROTULOS_CRITERIO: Record<CriterioScore, string> = {
  estabilidade: 'Estabilidade histórica das ações',
  dividendos: 'Consistência dos dividendos',
  endividamento: 'Saúde financeira e endividamento',
  lucros: 'Consistência dos lucros',
  caixa: 'Geração de caixa',
  preco: 'Avaliação do preço da ação',
  governanca: 'Governança corporativa',
  setor: 'Estabilidade do setor econômico',
}

/**
 * Calcula o score 0–100 a partir de notas 0–100 por critério.
 * Lança erro se faltar nota ou se os pesos não somarem 100 (evita score enganoso).
 */
export function calcularWernerScore(
  notas: Record<CriterioScore, number>,
  pesos: Record<CriterioScore, number> = PESOS_PADRAO,
): number {
  const soma = Object.values(pesos).reduce((a, b) => a + b, 0)
  if (Math.abs(soma - 100) > 1e-9) throw new Error(`Pesos somam ${soma}, esperado 100`)
  let total = 0
  for (const c of Object.keys(pesos) as CriterioScore[]) {
    const n = notas[c]
    if (n === undefined || Number.isNaN(n)) throw new Error(`Nota ausente: ${c}`)
    if (n < 0 || n > 100) throw new Error(`Nota fora de 0–100: ${c}`)
    total += (n * pesos[c]) / 100
  }
  return Math.round(total * 10) / 10
}

export function classificarScore(score: number): { faixa: string; nivel: 'otimo' | 'bom' | 'medio' | 'atencao' | 'baixo' | 'incompativel' } {
  if (score >= 90) return { faixa: 'Excelente aderência aos critérios', nivel: 'otimo' }
  if (score >= 80) return { faixa: 'Alta aderência', nivel: 'bom' }
  if (score >= 70) return { faixa: 'Aderência moderada', nivel: 'medio' }
  if (score >= 60) return { faixa: 'Requer atenção', nivel: 'atencao' }
  if (score >= 40) return { faixa: 'Baixa aderência', nivel: 'baixo' }
  return { faixa: 'Incompatível com os critérios', nivel: 'incompativel' }
}

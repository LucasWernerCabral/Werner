/** Tarifa B3 estimada (PDF seção 11). Atualizar conforme tabela oficial vigente. */
export const TAXA_B3_ESTIMADA = 0.0003 // 0,030%

export function taxaB3(valorOperacao: number, taxa = TAXA_B3_ESTIMADA): number {
  if (valorOperacao < 0) throw new Error('Valor da operação não pode ser negativo')
  return Math.round(valorOperacao * taxa * 100) / 100
}

export const brl = (v: number) =>
  v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

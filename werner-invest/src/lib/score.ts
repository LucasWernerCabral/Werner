/**
 * Werner Score automatizado (v0.11.0): tipos e regras de exibição. O cálculo roda na coleta
 * (coleta/werner_coleta/score.py) com os parâmetros versionados `score-v1` e fica gravado por execução.
 * Metodologia: ChatGPT (validação da v0.10.0) · Implementação: Claude · Decisão final: Lucas.
 * Mede aderência à metodologia conservadora; não é garantia de segurança ou rentabilidade nem recomendação de compra.
 */
export type CriterioAuto = 'estabilidade' | 'dividendos' | 'saude_financeira' | 'lucros' | 'caixa' | 'valuation' | 'governanca' | 'setor'
export type SituacaoScore = 'definitivo' | 'provisorio' | 'em_conferencia' | 'nao_calculado'
export type Classificacao = 'excelente' | 'alta' | 'moderada' | 'atencao' | 'baixa' | 'incompativel' | 'inelegivel'
export type TipoSubscore = 'dividend' | 'stability' | 'safety'
export type Ranking = 'werner' | TipoSubscore

export const CRITERIOS_AUTO: CriterioAuto[] = ['estabilidade', 'dividendos', 'saude_financeira', 'lucros', 'caixa', 'valuation', 'governanca', 'setor']
export const ROTULO_CRITERIO_AUTO: Record<CriterioAuto, string> = {
  estabilidade: 'Estabilidade do preço', dividendos: 'Consistência dos dividendos', saude_financeira: 'Saúde financeira e endividamento',
  lucros: 'Consistência dos lucros', caixa: 'Geração de caixa', valuation: 'Valuation', governanca: 'Governança (avaliação preliminar)',
  setor: 'Estabilidade setorial',
}
export const ESSENCIAIS: CriterioAuto[] = ['estabilidade', 'dividendos', 'saude_financeira', 'lucros']
export const ROTULO_CLASSIFICACAO: Record<Classificacao, string> = {
  excelente: 'Excelente', alta: 'Alta', moderada: 'Moderada', atencao: 'Atenção', baixa: 'Baixa', incompativel: 'Incompatível', inelegivel: 'Inelegível',
}
/** Classe de cor já usada no app (.ponto.otimo etc.). */
export const NIVEL_CLASSIFICACAO: Record<Classificacao, string> = {
  excelente: 'otimo', alta: 'bom', moderada: 'medio', atencao: 'atencao', baixa: 'baixo', incompativel: 'incompativel', inelegivel: 'incompativel',
}
export const ROTULO_SITUACAO_SCORE: Record<SituacaoScore, string> = {
  definitivo: 'Definitivo na metodologia (sem backtesting)', provisorio: 'Provisório', em_conferencia: 'Em conferência', nao_calculado: 'Não calculado',
}

export type IndicadorScore = { indicador: string; rotulo: string; valor: number | string | null; peso: number; nota: number | null; fonte: string; data: string }
export type DetalheCriterio = { peso: number; indicadores: IndicadorScore[]; cobertura_pct: number; nota: number | null; pontos: number; motivo?: string; rotulo?: string }
export type ComponenteSubscore = { componente: string; rotulo: string; peso: number; nota: number | null; cobertura_pct: number; pontos: number }
export type Subscore = {
  tipo: TipoSubscore; score: number | null; cobertura: number; pontuacao_maxima_possivel: number | null; situacao: SituacaoScore
  classificacao_matematica: Classificacao | null; classificacao: Classificacao | null; elegivel_ranking: boolean
  componentes: ComponenteSubscore[]; impedimentos: string[]; motivos: string[]
}
export const ROTULO_RANKING: Record<Ranking, string> = { werner: 'Werner Score', dividend: 'Dividend Score', stability: 'Stability Score', safety: 'Safety Score' }
export const FINALIDADE_RANKING: Record<Ranking, string> = {
  werner: 'Aderência geral ao perfil conservador', dividend: 'Consistência e sustentabilidade dos dividendos',
  stability: 'Menor oscilação histórica (exige liquidez e negociação frequente)', safety: 'Saúde financeira e risco relativo (não é garantia de segurança)',
}
export type ResultadoScore = {
  ticker: string; data_referencia: string; versao_metodologia: string; score: number | null; cobertura: number
  pontuacao_maxima_possivel: number | null; situacao: SituacaoScore; classificacao: Classificacao | null
  classificacao_matematica?: Classificacao | null; elegivel_ranking?: boolean; subscores?: Partial<Record<TipoSubscore, Subscore>>
  categoria_contabil: 'nao_financeira' | 'banco' | 'seguradora' | null; impedimentos: string[]; motivos: string[]
  componentes: { criterios: Partial<Record<CriterioAuto, DetalheCriterio>>; indicadores: Record<string, number | string | null> }
}
export type ExecucaoScore = {
  id: number; data_referencia: string; versao_metodologia: string; status: 'valido' | 'defasado' | 'falha'
  observacoes: string | null; universo: number; criado_em: string; fontes: Record<string, string>
}
export type PainelScore = { execucao: ExecucaoScore; resultados: ResultadoScore[] }

export type AbaScore = 'ranking' | 'provisorios' | 'conferencia' | 'nao_calculados'
export const ABAS_SCORE: { id: AbaScore; titulo: string }[] = [
  { id: 'ranking', titulo: 'Ranking (definitivos)' },
  { id: 'provisorios', titulo: 'Provisórios ou fora do ranking' },
  { id: 'conferencia', titulo: 'Em conferência' },
  { id: 'nao_calculados', titulo: 'Não calculados' },
]

const num = (v: unknown) => (v === null || v === undefined ? null : Number(v))

/** Normaliza o que vem do banco (numeric chega como texto). */
export function normalizarScore(r: Record<string, unknown>): ResultadoScore {
  return { ...(r as ResultadoScore), score: num(r.score), cobertura: Number(r.cobertura), pontuacao_maxima_possivel: num(r.pontuacao_maxima_possivel) }
}
export function normalizarSubscore(r: Record<string, unknown>): Subscore {
  return { ...(r as Subscore), score: num(r.score), cobertura: Number(r.cobertura), pontuacao_maxima_possivel: num(r.pontuacao_maxima_possivel) }
}

/** Visão de um ranking: o Werner Score ou um sub-score, no mesmo formato (para a mesma lista). */
export function visaoRanking(r: ResultadoScore, ranking: Ranking): ResultadoScore | null {
  if (ranking === 'werner') return r
  const s = r.subscores?.[ranking]
  if (!s) return null
  return { ...r, score: s.score, cobertura: s.cobertura, pontuacao_maxima_possivel: s.pontuacao_maxima_possivel, situacao: s.situacao,
    classificacao: s.classificacao, classificacao_matematica: s.classificacao_matematica, elegivel_ranking: s.elegivel_ranking,
    motivos: s.motivos, impedimentos: s.impedimentos }
}

/** Provisórios, em conferência e não calculados NUNCA entram no ranking principal (revisão v0.10.0). */
export function filtrarAbaScore(rs: ResultadoScore[], aba: AbaScore): ResultadoScore[] {
  const porScore = (a: ResultadoScore, b: ResultadoScore) => (b.score ?? -1) - (a.score ?? -1) || a.ticker.localeCompare(b.ticker)
  switch (aba) {
    // ranking: definitivo, sem impedimento grave e (Stability) com liquidez e negociação frequentes
    case 'ranking': return rs.filter((r) => r.situacao === 'definitivo' && (r.elegivel_ranking ?? r.impedimentos.length === 0)).sort(porScore)
    case 'provisorios': return rs.filter((r) => r.situacao === 'provisorio' || (r.situacao === 'definitivo' && !(r.elegivel_ranking ?? r.impedimentos.length === 0))).sort(porScore)
    case 'conferencia': return rs.filter((r) => r.situacao === 'em_conferencia').sort(porScore)
    default: return rs.filter((r) => r.situacao === 'nao_calculado').sort((a, b) => a.ticker.localeCompare(b.ticker))
  }
}

/** Texto da pontuação sem esconder a parte não avaliada: "72,4 (pode chegar a 80,1; cobertura 92%)". */
export function textoPontuacao(r: Pick<ResultadoScore, 'score' | 'pontuacao_maxima_possivel' | 'cobertura'>): string {
  if (r.score === null) return 'sem pontuação'
  const f = (v: number) => v.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
  const max = r.pontuacao_maxima_possivel
  const cob = `cobertura ${Math.round(r.cobertura)}%`
  return max !== null && max - r.score >= 0.05 ? `${f(r.score)} (pode chegar a ${f(max)}; ${cob})` : `${f(r.score)} (${cob})`
}

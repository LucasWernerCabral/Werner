/**
 * Radar diário (v0.10.0): tipos e regras de exibição. O cálculo roda na coleta (coleta/werner_coleta/radar.py)
 * e fica gravado por execução. Aqui só se lê, filtra e compara com a execução anterior.
 * Critérios: ChatGPT (validação da v0.9.0). Candidatos para análise, nunca recomendação de compra.
 */
import { diasUteisEntre } from './alertas'

export type SituacaoRadar = 'elegivel' | 'monitoramento' | 'conferencia' | 'inelegivel' | 'metodologia_pendente'
export type GrupoRadar = 'dividendos' | 'baixa_volatilidade' | 'dividendos_estabilidade'
export type CriterioRadar = { grupo: string; criterio: string; valor: number | null; limiar: string; atendido: boolean; sem_dado: boolean; essencial: boolean; fonte: string; data: string }
export type ResultadoRadar = {
  ticker: string; tipo_ativo: 'acao' | 'fii' | 'etf' | 'bdr'; situacao: SituacaoRadar; grupos: GrupoRadar[]
  indicadores: Record<string, number | string | null>; criterios: CriterioRadar[]; motivos: string[]; sinais: string[]
}
export type ExecucaoRadar = {
  id: number; data_referencia: string; versao_parametros: string; parametros: Record<string, unknown>
  fontes: Record<string, string>; ultimo_pregao: string | null; status: 'valido' | 'defasado' | 'falha'; observacoes: string | null; universo: number; criado_em: string
}
export type Radar = { execucao: ExecucaoRadar; resultados: ResultadoRadar[]; anterior: { data_referencia: string; principais: string[] } | null }

export type Aba = 'principal' | 'dividendos' | 'baixa_volatilidade' | 'monitoramento' | 'universo'
export const ABAS: { id: Aba; titulo: string }[] = [
  { id: 'principal', titulo: 'Dividendos + Estabilidade' },
  { id: 'dividendos', titulo: 'Dividendos consistentes' },
  { id: 'baixa_volatilidade', titulo: 'Baixa volatilidade' },
  { id: 'monitoramento', titulo: 'Em monitoramento' },
  { id: 'universo', titulo: 'Universo B3' },
]
export const ROTULO_SITUACAO: Record<SituacaoRadar, string> = {
  elegivel: 'Elegível', monitoramento: 'Em monitoramento', conferencia: 'Em conferência', inelegivel: 'Inelegível', metodologia_pendente: 'Metodologia própria pendente',
}

export function filtrarAba(rs: ResultadoRadar[], aba: Aba): ResultadoRadar[] {
  const ordem = (a: ResultadoRadar, b: ResultadoRadar) => a.ticker.localeCompare(b.ticker)
  switch (aba) {
    case 'principal': return rs.filter((r) => r.grupos.includes('dividendos_estabilidade')).sort(ordem)
    case 'dividendos': return rs.filter((r) => r.grupos.includes('dividendos')).sort(ordem)
    case 'baixa_volatilidade': return rs.filter((r) => r.grupos.includes('baixa_volatilidade')).sort(ordem)
    case 'monitoramento': return rs.filter((r) => r.situacao === 'monitoramento' || r.situacao === 'conferencia').sort(ordem)
    default: return [...rs].sort(ordem)
  }
}

/** Defasagem do Radar mostrado em relação a hoje (dias úteis), para avisar quando o último válido está velho. */
export function defasagemRadar(execucao: Pick<ExecucaoRadar, 'ultimo_pregao' | 'data_referencia'>, hoje: string): number {
  return Math.max(0, diasUteisEntre(execucao.ultimo_pregao ?? execucao.data_referencia, hoje))
}

/** Quem entrou e quem saiu da lista principal desde a execução anterior. */
export function evolucao(rs: ResultadoRadar[], anteriores: string[] | null) {
  if (!anteriores) return null
  const agora = new Set(filtrarAba(rs, 'principal').map((r) => r.ticker))
  const antes = new Set(anteriores)
  return { entraram: [...agora].filter((t) => !antes.has(t)).sort(), sairam: [...antes].filter((t) => !agora.has(t)).sort() }
}

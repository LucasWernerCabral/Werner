/**
 * Acesso a dados da carteira. Duas implementações com a mesma interface:
 *  - Supabase (real): RLS e validação de posição no banco (migração 0002).
 *  - Memória (somente modo demonstração em desenvolvimento): nada é salvo.
 */
import { modoDemo, supabase } from './supabase'
import { normCnpj } from './proventos'
import type { EventoCorporativo, Operacao, TipoAtivo, Transferencia } from './carteira'
import type { ClasseEtf, ControleMensal, RetencaoEtfRf, SaldoFiscalInicial } from './apuracaoIR'
import type { AliquotaIR, Provento, Recebimento } from './proventos'
import type { Radar, ResultadoRadar } from './radar'
import { normalizarScore, normalizarSubscore, type PainelScore, type Subscore, type TipoSubscore } from './score'
import { PARAMETROS_COMPAT_PADRAO, type AtivoMercado, type ParametrosCompat } from './compatibilidade'
import { PARAMETROS_APORTE_PADRAO, type ParametrosAporteInteligente, type ResultadoAporte } from './aporteInteligente'
import { PARAMETROS_PADRAO, type MudancasAlertas, type AlertaGravado, type ParametrosAlertas } from './alertas'

export type Importacao = {
  id: string; carteira_id: string; instituicao: string | null; origem: string; nome_arquivo: string; hash_sha256: string
  versao_parser: string; status: 'confirmada' | 'revertida'; periodo_inicio: string | null; periodo_fim: string | null
  total_linhas: number; total_importadas: number; total_conciliadas: number; total_ignoradas: number
  total_pendentes: number; total_erros: number; criado_em: string; revertido_em: string | null
}
export type CabecalhoImportacao = Pick<Importacao, 'carteira_id' | 'instituicao' | 'origem' | 'nome_arquivo' | 'hash_sha256' | 'versao_parser' | 'periodo_inicio' | 'periodo_fim'>
export type ItemImportacaoPayload = {
  linha: number; tipo_registro: string; status: string; acao: string; mensagens: string[]
  identificador_externo: string | null; fingerprint: string | null; dados: Record<string, string | null>
  vinculo_operacao_id: string | null; vinculo_provento_id: string | null
}

export type Carteira = { id: string; nome: string; instituicao: string | null }
/** Perfil do investidor (tabela perfis, 0001 + 0010). Sincronizado entre dispositivos. */
export type PerfilInvestidor = {
  nome: string | null; perfil_risco: string; aporte_mensal: number; idade_inicial: number | null; idade_meta: number | null
  metas_alocacao: Record<'acao' | 'fii' | 'etf' | 'bdr' | 'rf', number>; limite_por_ativo: number; reserva_meta: number | null
  premissas_simulador: Record<string, unknown> | null
  /** Saldos informados pelo titular (0011); nulos = não informados. */
  reserva_saldo: number | null; saldo_renda_fixa: number | null
  parametros_alertas: ParametrosAlertas
  /** Limites e mínimos da compatibilidade com a carteira (0017). */
  parametros_compatibilidade: ParametrosCompat
  /** Parâmetros do Aporte Inteligente (0018). */
  parametros_aporte: ParametrosAporteInteligente
  /** Assistente (0019): IA externa desligada; ligar exige consentimento registrado. */
  assistente_parametros: ParametrosAssistente
}
export type ParametrosAssistente = {
  ia_externa: boolean; consentimento_em: string | null; fornecedor: string | null; finalidade: string | null; versao_termo: string | null; revogado_em: string | null
  limite_perguntas_mes: number; guardar_historico: boolean
}
export const ASSISTENTE_PADRAO: ParametrosAssistente = { ia_externa: false, consentimento_em: null, fornecedor: null, finalidade: null, versao_termo: null, revogado_em: null,
  limite_perguntas_mes: 100, guardar_historico: false }
export type SituacaoSimulacao = 'salva' | 'descartada' | 'realizada'
export type MovimentoReserva = {
  classe: 'acao' | 'fii' | 'etf' | 'bdr'; tipo_movimento: 'reserva' | 'utilizacao' | 'liberacao' | 'ajuste'; valor: number
  origem: 'aporte' | 'provento' | 'ajuste_manual'; simulacao_id?: string | null; operacao_id?: string | null; observacao?: string | null
}
/** Simulação do Aporte Inteligente salva no histórico (0018). Registro informativo: nunca é ordem. */
export type SimulacaoSalva = {
  id: string; criado_em: string; versao_metodologia: string; versao_score: string | null; data_referencia: string | null
  valor: number; resultado: ResultadoAporte; justificativa: string[]
  itens: { ticker: string; quantidade: number; preco: number; valor: number; taxa: number }[]
  acumulado: Record<string, number>; parametros: Record<string, unknown>; resumo: Record<string, unknown>; observacao: string | null
  situacao: SituacaoSimulacao; situacao_em: string | null
}
export type NovaSimulacao = Omit<SimulacaoSalva, 'id' | 'criado_em' | 'situacao' | 'situacao_em'>
export const PERFIL_PADRAO: PerfilInvestidor = {
  nome: null, perfil_risco: 'extremamente_conservador', aporte_mensal: 500, idade_inicial: 34, idade_meta: 60,
  metas_alocacao: { acao: 10, fii: 5, etf: 5, bdr: 0, rf: 80 }, limite_por_ativo: 15, reserva_meta: null, premissas_simulador: null,
  reserva_saldo: null, saldo_renda_fixa: null, parametros_alertas: { ...PARAMETROS_PADRAO }, parametros_compatibilidade: { ...PARAMETROS_COMPAT_PADRAO },
  parametros_aporte: { ...PARAMETROS_APORTE_PADRAO },
  assistente_parametros: { ...ASSISTENTE_PADRAO },
}
export type Emissor = { id: string; cnpj: string; razao_social: string; nome_curto?: string | null }
export type AtivoCadastro = { id: string; ticker: string; tipo_ativo: TipoAtivo; nome?: string | null; classe_etf?: ClasseEtf | null; unit?: boolean | null; emissor: Emissor | null }
export type NovoAtivoCadastro = { ticker: string; tipo_ativo: TipoAtivo; nome?: string | null; classe_etf?: ClasseEtf | null; unit?: boolean | null; cnpj: string | null; razao_social: string | null }
export type NovoEvento = Omit<EventoCorporativo, 'id' | 'criado_em'> & { id?: string }
export type NovaTransferencia = Omit<Transferencia, 'id' | 'criado_em'> & { id?: string }
export type ResultadoReversao = { removidos: Record<string, number>; preservados: { entidade: string; id: string; motivo: string }[]; primeira_competencia?: string | null }
/** Prévia da reversão (0009): ids que sairão, preservados com motivo e token do estado da carteira. */
export type PreviaReversao = { token: string; remover: { operacoes: string[]; proventos: string[]; recebimentos: string[] }; preservados: { entidade: string; id: string; motivo: string }[] }
export type ReversaoRegistrada = { id: string; importacao_id: string; carteira_id: string; revertido_em: string; primeira_competencia: string | null }
export type NovaOperacao = Omit<Operacao, 'id' | 'criado_em'> & { id?: string }
/** valor_irrf null = estimar pela alíquota no banco. */
export type NovoProvento = Omit<Provento, 'id' | 'criado_em' | 'valor_liquido' | 'valor_irrf'> & { id?: string; valor_irrf: string | number | null }
export type NovoRecebimento = Omit<Recebimento, 'id'>

export interface RepositorioCarteira {
  readonly demonstracao: boolean
  obterPerfil(): Promise<PerfilInvestidor>
  salvarPerfil(p: Partial<PerfilInvestidor>): Promise<void>
  listarCarteiras(): Promise<Carteira[]>
  criarCarteira(nome: string): Promise<Carteira>
  /** Só funciona com a carteira vazia (o banco recusa se houver qualquer registro). */
  excluirCarteira(id: string): Promise<void>
  listarOperacoes(carteiraId: string): Promise<Operacao[]>
  salvarOperacao(op: NovaOperacao): Promise<void>
  excluirOperacao(id: string): Promise<void>
  listarProventos(carteiraId: string): Promise<Provento[]>
  listarRecebimentos(carteiraId: string): Promise<Recebimento[]>
  listarAliquotas(): Promise<AliquotaIR[]>
  salvarProvento(p: NovoProvento): Promise<void>
  excluirProvento(id: string): Promise<void>
  registrarRecebimento(r: NovoRecebimento): Promise<void>
  excluirRecebimento(id: string): Promise<void>
  /** Proventos de todas as carteiras do titular (limite mensal por empresa, Lei 15.270/2025). */
  listarProventosTitular(): Promise<Provento[]>
  listarImportacoes(carteiraId: string): Promise<Importacao[]>
  confirmarImportacao(cab: CabecalhoImportacao, itens: ItemImportacaoPayload[]): Promise<string>
  previaReversao(id: string): Promise<PreviaReversao>
  /** token: o da prévia; a reversão é recusada se a carteira mudou desde então. */
  reverterImportacao(id: string, token?: string): Promise<ResultadoReversao>
  listarReversoes(): Promise<ReversaoRegistrada[]>
  obterSaldoFiscalInicial(): Promise<SaldoFiscalInicial | null>
  salvarSaldoFiscalInicial(s: SaldoFiscalInicial | null): Promise<void>
  listarControlesApuracao(): Promise<ControleMensal[]>
  salvarControleApuracao(c: ControleMensal): Promise<void>
  /** Identificadores externos já usados na carteira (referências múltiplas, D-023). */
  listarReferencias(carteiraId: string): Promise<string[]>
  listarAtivosCadastro(): Promise<AtivoCadastro[]>
  salvarAtivoCadastro(a: NovoAtivoCadastro): Promise<void>
  listarEventos(carteiraId: string): Promise<EventoCorporativo[]>
  salvarEvento(e: NovoEvento): Promise<void>
  excluirEvento(id: string): Promise<void>
  listarTransferencias(carteiraId: string): Promise<Transferencia[]>
  salvarTransferencia(t: NovaTransferencia): Promise<void>
  excluirTransferencia(id: string): Promise<void>
  /** IR retido em vendas de ETF de renda fixa, registrado por venda (0011). */
  listarRetencoesEtfRf(): Promise<RetencaoEtfRf[]>
  salvarRetencaoEtfRf(r: Omit<RetencaoEtfRf, 'id'> & { id?: string }): Promise<void>
  excluirRetencaoEtfRf(id: string): Promise<void>
  /** Central de alertas internos (0011). */
  listarAlertas(): Promise<AlertaGravado[]>
  aplicarAlertas(m: MudancasAlertas): Promise<void>
  atualizarAlerta(id: string, mud: Partial<Pick<AlertaGravado, 'lido_em' | 'adiado_ate' | 'status' | 'resolvido_em'>>): Promise<void>
  /** Último Radar válido ou defasado (base pública, 0014). null = ainda não há Radar (nada é inventado). */
  obterRadar(): Promise<Radar | null>
  /** Último Werner Score calculado (base pública, 0015). null = ainda não há Score (nada é inventado). */
  obterScore(): Promise<PainelScore | null>
  /** Cadastro público, última cotação e séries de preço (até 756 pregões) dos códigos pedidos (0017, serie_precos). */
  obterMercadoCompat(tickers: string[]): Promise<{ mercado: Record<string, AtivoMercado>; ultimoPregao: string | null }>
  /** Histórico do Aporte Inteligente (0018), mais recentes primeiro. */
  listarSimulacoesAporte(): Promise<SimulacaoSalva[]>
  salvarSimulacaoAporte(s: NovaSimulacao): Promise<string>
  excluirSimulacaoAporte(id: string): Promise<void>
  /** Marca a simulação como descartada ou realizada (uma vez; o conteúdo não muda). Realizada = o titular informou que fez o aporte. */
  marcarSimulacaoAporte(id: string, situacao: Exclude<SituacaoSimulacao, 'salva'>): Promise<void>
  /** Saldos confirmados das reservas por classe (0019). */
  obterReservasClasses(): Promise<Partial<Record<'acao' | 'fii' | 'etf' | 'bdr', number>>>
  registrarMovimentoReserva(m: MovimentoReserva): Promise<void>
}

const COLUNAS = 'id, carteira_id, instituicao, ticker, tipo_ativo, tipo_operacao, data, quantidade, preco_unitario, taxa_b3, corretagem, outras_taxas, origem_taxa_b3, observacoes, criado_em, origem, importacao_id, identificador_externo, fingerprint'

function erro(e: { message: string } | null): void {
  if (e) throw new Error(e.message)
}

function repositorioSupabase(): RepositorioCarteira {
  const sb = supabase!
  return {
    demonstracao: false,
    async obterPerfil() {
      const { data, error } = await sb.from('perfis').select('nome, perfil_risco, aporte_mensal, idade_inicial, idade_meta, metas_alocacao, limite_por_ativo, reserva_meta, premissas_simulador, reserva_saldo, saldo_renda_fixa, parametros_alertas, parametros_compatibilidade, parametros_aporte, assistente_parametros').maybeSingle()
      erro(error)
      if (!data) return { ...PERFIL_PADRAO }
      return { ...PERFIL_PADRAO, ...data, aporte_mensal: Number(data.aporte_mensal), limite_por_ativo: Number(data.limite_por_ativo),
        reserva_meta: data.reserva_meta === null ? null : Number(data.reserva_meta), metas_alocacao: data.metas_alocacao ?? PERFIL_PADRAO.metas_alocacao,
        reserva_saldo: data.reserva_saldo == null ? null : Number(data.reserva_saldo), saldo_renda_fixa: data.saldo_renda_fixa == null ? null : Number(data.saldo_renda_fixa),
        parametros_alertas: { ...PARAMETROS_PADRAO, ...(data.parametros_alertas ?? {}) },
        parametros_compatibilidade: { ...PARAMETROS_COMPAT_PADRAO, ...(data.parametros_compatibilidade ?? {}) },
        parametros_aporte: { ...PARAMETROS_APORTE_PADRAO, ...(data.parametros_aporte ?? {}) },
        assistente_parametros: { ...ASSISTENTE_PADRAO, ...(data.assistente_parametros ?? {}) } } as PerfilInvestidor
    },
    async salvarPerfil(p) {
      const { data: u } = await sb.auth.getUser()
      erro((await sb.from('perfis').update(p).eq('id', u.user!.id)).error)
    },
    async listarCarteiras() {
      const { data, error } = await sb.from('carteiras').select('id, nome, instituicao').order('criado_em')
      erro(error); return data ?? []
    },
    async criarCarteira(nome) {
      const { data: u } = await sb.auth.getUser()
      const { data, error } = await sb.from('carteiras').insert({ nome, dono_id: u.user!.id }).select('id, nome, instituicao').single()
      erro(error); return data!
    },
    async excluirCarteira(id) {
      const { error } = await sb.from('carteiras').delete().eq('id', id)
      if (error?.message.includes('carteira_nao_vazia')) throw new Error('A carteira só pode ser excluída quando estiver vazia.')
      erro(error)
    },
    async listarOperacoes(carteiraId) {
      const { data, error } = await sb.from('operacoes').select(COLUNAS).eq('carteira_id', carteiraId)
      erro(error); return (data ?? []) as Operacao[]
    },
    async salvarOperacao({ id, ...campos }) {
      const { error } = id
        ? await sb.from('operacoes').update(campos).eq('id', id)
        : await sb.from('operacoes').insert(campos)
      erro(error)
    },
    async excluirOperacao(id) {
      const { error } = await sb.from('operacoes').delete().eq('id', id)
      erro(error)
    },
    async listarProventos(carteiraId) {
      const { data, error } = await sb.from('proventos').select('*').eq('carteira_id', carteiraId)
      erro(error); return (data ?? []) as Provento[]
    },
    async listarRecebimentos(carteiraId) {
      const { data, error } = await sb.from('recebimentos_proventos')
        .select('id, provento_id, data_recebimento, valor_bruto, valor_irrf, outras_deducoes, observacoes, importacao_id, identificador_externo, fingerprint, proventos!inner(carteira_id)')
        .eq('proventos.carteira_id', carteiraId)
      erro(error)
      return (data ?? []).map(({ proventos: _p, ...r }) => r) as Recebimento[]
    },
    async listarAliquotas() {
      const { data, error } = await sb.from('aliquotas_ir_proventos')
        .select('tipo_provento, tipo_ativo, vigencia_inicio, vigencia_fim, aliquota, limite_mensal_por_fonte, incidencia_limite, fundamento, condicoes, fonte_oficial, validado_em, aplicacao_automatica')
      erro(error); return (data ?? []) as AliquotaIR[]
    },
    async salvarProvento({ id, ...campos }) {
      const { error } = id ? await sb.from('proventos').update(campos).eq('id', id) : await sb.from('proventos').insert(campos)
      erro(error)
    },
    async excluirProvento(id) {
      const { error } = await sb.from('proventos').delete().eq('id', id)
      erro(error)
    },
    async registrarRecebimento(r) {
      const { error } = await sb.from('recebimentos_proventos').insert(r)
      erro(error)
    },
    async excluirRecebimento(id) {
      const { error } = await sb.from('recebimentos_proventos').delete().eq('id', id)
      erro(error)
    },
    async listarProventosTitular() {
      const { data, error } = await sb.from('proventos').select('*') // o RLS limita às carteiras do próprio titular
      erro(error); return (data ?? []) as Provento[]
    },
    async listarImportacoes(carteiraId) {
      const { data, error } = await sb.from('importacoes').select('*').eq('carteira_id', carteiraId).order('criado_em', { ascending: false })
      erro(error); return (data ?? []) as Importacao[]
    },
    async confirmarImportacao(cab, itens) {
      const { data, error } = await sb.rpc('confirmar_importacao', { p_importacao: cab, p_itens: itens })
      erro(error); return data as string
    },
    async previaReversao(id) {
      const { data, error } = await sb.rpc('previa_reversao', { p_id: id })
      erro(error); return data as PreviaReversao
    },
    async reverterImportacao(id, token) {
      const { data, error } = await sb.rpc('reverter_importacao', { p_id: id, p_token: token ?? null })
      erro(error); return data as ResultadoReversao
    },
    async listarReversoes() {
      const { data, error } = await sb.from('reversoes_do_titular').select('id, importacao_id, carteira_id, revertido_em, primeira_competencia')
      erro(error); return (data ?? []) as ReversaoRegistrada[]
    },
    async obterSaldoFiscalInicial() {
      const { data, error } = await sb.from('saldos_fiscais_iniciais').select('competencia_inicial, prejuizo_comum, prejuizo_fii, darf_acumulado, irrf_a_compensar').maybeSingle()
      erro(error); return (data ?? null) as SaldoFiscalInicial | null
    },
    async salvarSaldoFiscalInicial(s) {
      if (!s) { erro((await sb.from('saldos_fiscais_iniciais').delete().not('dono_id', 'is', null)).error); return }
      const { data: u } = await sb.auth.getUser()
      erro((await sb.from('saldos_fiscais_iniciais').upsert({ ...s, dono_id: u.user!.id }, { onConflict: 'dono_id' })).error)
    },
    async listarControlesApuracao() {
      const { data, error } = await sb.from('apuracoes_controle').select('mes, irrf_retido, darf_pago_valor, darf_pago_data')
      erro(error); return (data ?? []) as ControleMensal[]
    },
    async salvarControleApuracao(c) {
      const { data: u } = await sb.auth.getUser()
      erro((await sb.from('apuracoes_controle').upsert({ ...c, dono_id: u.user!.id }, { onConflict: 'dono_id,mes' })).error)
    },
    async listarReferencias(carteiraId) {
      const { data, error } = await sb.from('referencias_externas').select('identificador').eq('carteira_id', carteiraId)
      erro(error); return (data ?? []).map((r) => r.identificador as string)
    },
    async listarAtivosCadastro() {
      const { data, error } = await sb.from('ativos').select('id, ticker, tipo_ativo, nome, classe_etf, unit, emissor:emissores(id, cnpj, razao_social, nome_curto)').order('ticker')
      erro(error); return (data ?? []) as unknown as AtivoCadastro[]
    },
    async salvarAtivoCadastro(a) {
      let emissorId: string | null = null
      if (a.cnpj) {
        const cnpj = normCnpj(a.cnpj)
        const { data: ex, error: e1 } = await sb.from('emissores').select('id').eq('cnpj', cnpj).maybeSingle()
        erro(e1)
        if (ex) {
          emissorId = ex.id
          if (a.razao_social) erro((await sb.from('emissores').update({ razao_social: a.razao_social }).eq('id', ex.id)).error)
        } else {
          const { data: novo, error: e2 } = await sb.from('emissores').insert({ cnpj, razao_social: a.razao_social || cnpj }).select('id').single()
          erro(e2); emissorId = novo!.id
        }
      }
      const { error } = await sb.from('ativos').upsert({ ticker: a.ticker, tipo_ativo: a.tipo_ativo, nome: a.nome ?? null, emissor_id: emissorId,
        classe_etf: a.tipo_ativo === 'etf' ? (a.classe_etf ?? null) : null, unit: a.tipo_ativo === 'acao' ? (a.unit ?? null) : null },
        { onConflict: 'dono_id,ticker' })
      erro(error)
    },
    async listarEventos(carteiraId) {
      const { data, error } = await sb.from('eventos_corporativos').select('*').eq('carteira_id', carteiraId)
      erro(error); return (data ?? []) as EventoCorporativo[]
    },
    async salvarEvento({ id, ...campos }) {
      const { error } = id ? await sb.from('eventos_corporativos').update(campos).eq('id', id) : await sb.from('eventos_corporativos').insert(campos)
      erro(error)
    },
    async excluirEvento(id) { erro((await sb.from('eventos_corporativos').delete().eq('id', id)).error) },
    async listarTransferencias(carteiraId) {
      const { data, error } = await sb.from('transferencias_custodia').select('*').eq('carteira_id', carteiraId)
      erro(error); return (data ?? []) as Transferencia[]
    },
    async salvarTransferencia({ id, ...campos }) {
      const { error } = id ? await sb.from('transferencias_custodia').update(campos).eq('id', id) : await sb.from('transferencias_custodia').insert(campos)
      erro(error)
    },
    async excluirTransferencia(id) { erro((await sb.from('transferencias_custodia').delete().eq('id', id)).error) },
    async listarRetencoesEtfRf() {
      const { data, error } = await sb.from('retencoes_etf_rf').select('*, itens:retencoes_etf_rf_operacoes(operacao_id)').order('data')
      erro(error)
      return (data ?? []).map(({ itens, ...r }) => ({ ...r, operacao_ids: (itens as { operacao_id: string }[]).map((i) => i.operacao_id) })) as RetencaoEtfRf[]
    },
    async salvarRetencaoEtfRf(r) {
      const { operacao_ids, id, ...dados } = r
      const { data: u } = await sb.auth.getUser()
      const linha = { ...dados, dono_id: u.user!.id }
      const { data, error } = id ? await sb.from('retencoes_etf_rf').update(linha).eq('id', id).select('id').single()
        : await sb.from('retencoes_etf_rf').insert(linha).select('id').single()
      erro(error)
      const rid = data!.id as string
      erro((await sb.from('retencoes_etf_rf_operacoes').delete().eq('retencao_id', rid)).error)
      if (operacao_ids.length) erro((await sb.from('retencoes_etf_rf_operacoes').insert(operacao_ids.map((o) => ({ retencao_id: rid, operacao_id: o })))).error)
    },
    async excluirRetencaoEtfRf(id) { erro((await sb.from('retencoes_etf_rf').delete().eq('id', id)).error) },
    async listarAlertas() {
      const { data, error } = await sb.from('alertas').select('*').order('criado_em', { ascending: false }).limit(500)
      erro(error); return (data ?? []) as AlertaGravado[]
    },
    async aplicarAlertas(m) {
      const { data: u } = await sb.auth.getUser()
      if (m.inserir.length) erro((await sb.from('alertas').upsert(m.inserir.map((a) => ({ ...a, dono_id: u.user!.id })), { onConflict: 'dono_id,chave_deduplicacao', ignoreDuplicates: true })).error)
      for (const x of m.atualizar) erro((await sb.from('alertas').update(x.mudancas).eq('id', x.id)).error)
    },
    async atualizarAlerta(id, mud) { erro((await sb.from('alertas').update(mud).eq('id', id)).error) },
    async obterRadar() {
      const { data: ex, error } = await sb.from('radar_execucoes').select('*').in('status', ['valido', 'defasado'])
        .order('data_referencia', { ascending: false }).order('id', { ascending: false }).limit(2)
      erro(error)
      if (!ex?.length) return null
      const { data: rs, error: e2 } = await sb.from('radar_resultados').select('ticker, tipo_ativo, situacao, grupos, indicadores, criterios, motivos, sinais').eq('execucao_id', ex[0].id).limit(5000)
      erro(e2)
      let anterior: Radar['anterior'] = null
      if (ex[1]) {
        const { data: pr, error: e3 } = await sb.from('radar_resultados').select('ticker').eq('execucao_id', ex[1].id).contains('grupos', ['dividendos_estabilidade'])
        erro(e3); anterior = { data_referencia: ex[1].data_referencia, principais: (pr ?? []).map((x) => x.ticker as string) }
      }
      return { execucao: ex[0], resultados: (rs ?? []) as ResultadoRadar[], anterior } as Radar
    },
    async obterMercadoCompat(tickers) {
      const unicos = [...new Set(tickers)]
      if (!unicos.length) return { mercado: {}, ultimoPregao: null }
      const { data: at, error } = await sb.from('mercado_ativos').select('ticker, tipo_ativo, classe_etf, cnpj_emissor, mercado_emissores(setor, grupo_economico)').in('ticker', unicos)
      erro(error)
      const mercado: Record<string, AtivoMercado> = {}
      for (const a of at ?? []) {
        const em = (Array.isArray(a.mercado_emissores) ? a.mercado_emissores[0] : a.mercado_emissores) as { setor?: string | null; grupo_economico?: string | null } | null
        mercado[a.ticker as string] = { ticker: a.ticker as string, tipo: a.tipo_ativo as AtivoMercado['tipo'], classeEtf: a.classe_etf as AtivoMercado['classeEtf'],
          cnpj: a.cnpj_emissor as string | null, setor: em?.setor ?? null, grupo: em?.grupo_economico ?? null }
      }
      const { data: ss, error: e2 } = await sb.rpc('serie_precos', { p_tickers: unicos, p_pregoes: 757 })
      erro(e2)
      let ultimoPregao: string | null = null
      for (const x of (ss ?? []) as { ticker: string; datas: string[]; precos: (string | number)[]; ultima_data: string; ultimo_fechamento: string | number }[]) {
        const m = mercado[x.ticker] ?? (mercado[x.ticker] = { ticker: x.ticker, tipo: 'acao' })
        m.serie = { datas: x.datas, precos: x.precos.map(Number) }
        m.preco = Number(x.ultimo_fechamento); m.dataPreco = x.ultima_data
        if (!ultimoPregao || x.ultima_data > ultimoPregao) ultimoPregao = x.ultima_data
      }
      return { mercado, ultimoPregao }
    },
    async listarSimulacoesAporte() {
      const { data, error } = await sb.from('aporte_simulacoes').select('id, criado_em, versao_metodologia, versao_score, data_referencia, valor, resultado, justificativa, itens, acumulado, parametros, resumo, observacao, situacao, situacao_em')
        .order('criado_em', { ascending: false }).limit(60)
      erro(error)
      return (data ?? []).map((x) => ({ ...x, valor: Number(x.valor) })) as SimulacaoSalva[]
    },
    async salvarSimulacaoAporte(s) {
      const { data, error } = await sb.from('aporte_simulacoes').insert(s).select('id').single()
      erro(error); return data!.id as string
    },
    async excluirSimulacaoAporte(id) { erro((await sb.from('aporte_simulacoes').delete().eq('id', id)).error) },
    async marcarSimulacaoAporte(id, situacao) { erro((await sb.from('aporte_simulacoes').update({ situacao }).eq('id', id)).error) },
    async obterReservasClasses() {
      const { data, error } = await sb.from('aporte_reservas_saldos').select('classe, saldo')
      erro(error)
      return Object.fromEntries((data ?? []).filter((x) => Number(x.saldo) > 0).map((x) => [x.classe, Number(x.saldo)]))
    },
    async registrarMovimentoReserva(m) {
      const { error } = await sb.from('aporte_reservas_classes').insert(m)
      // idempotência (0020): o mesmo movimento da mesma simulação e classe já registrado não é repetido
      if (error && (error as { code?: string }).code === '23505' && m.simulacao_id) return
      erro(error)
    },
    async obterScore() {
      const { data: ex, error } = await sb.from('score_execucoes').select('id, data_referencia, versao_metodologia, status, observacoes, universo, criado_em, fontes')
        .in('status', ['valido', 'defasado']).order('data_referencia', { ascending: false }).order('id', { ascending: false }).limit(1)
      erro(error)
      if (!ex?.length) return null
      const { data: rs, error: e2 } = await sb.from('mercado_scores').select('ticker, data_referencia, versao_metodologia, score, cobertura, pontuacao_maxima_possivel, situacao, classificacao, classificacao_matematica, elegivel_ranking, categoria_contabil, impedimentos, motivos, componentes')
        .eq('execucao_id', ex[0].id).limit(5000)
      erro(e2)
      const { data: subs, error: e3 } = await sb.from('mercado_subscores').select('ticker, tipo, score, cobertura, pontuacao_maxima_possivel, situacao, classificacao_matematica, classificacao, elegivel_ranking, componentes, impedimentos, motivos')
        .eq('execucao_id', ex[0].id).limit(15000)
      erro(e3)
      const porTicker = new Map<string, Partial<Record<TipoSubscore, Subscore>>>()
      for (const x of subs ?? []) {
        const m = porTicker.get(x.ticker as string) ?? {}
        m[x.tipo as TipoSubscore] = normalizarSubscore(x); porTicker.set(x.ticker as string, m)
      }
      return { execucao: ex[0], resultados: (rs ?? []).map((r) => ({ ...normalizarScore(r), subscores: porTicker.get(r.ticker as string) ?? {} })) } as PainelScore
    },
  }
}

function repositorioMemoria(): RepositorioCarteira {
  let carteiras: Carteira[] = []
  let ops: Operacao[] = []
  let provs: Provento[] = []
  let recs: Recebimento[] = []
  const imps: Importacao[] = []
  let eventos: EventoCorporativo[] = []
  let transfs: Transferencia[] = []
  const ativos: AtivoCadastro[] = []
  const reversoes: ReversaoRegistrada[] = []
  let saldoIni: SaldoFiscalInicial | null = null
  let controles: ControleMensal[] = []
  let perfil: PerfilInvestidor = { ...PERFIL_PADRAO }
  let retencoes: RetencaoEtfRf[] = []
  let alertas: AlertaGravado[] = []
  let simulacoes: SimulacaoSalva[] = []
  const reservas: Record<string, number> = {}
  const movimentosSimulacao = new Set<string>()
  const novoId = () => crypto.randomUUID()
  // Versão simplificada das regras do banco (0003), só para o modo demonstração.
  const sincronizar = (pid: string) => {
    const p = provs.find((x) => x.id === pid)
    if (!p) return
    const total = recs.filter((r) => r.provento_id === pid).reduce((s, r) => s + Number(r.valor_bruto), 0)
    if (total > Number(p.valor_bruto) + 1e-9) throw new Error('Créditos excedem o valor bruto do provento.')
    const datas = recs.filter((r) => r.provento_id === pid).map((r) => r.data_recebimento).sort()
    p.data_recebimento = datas.at(-1) ?? null
    p.status = total === 0 ? (['recebido', 'parcialmente_recebido'].includes(p.status) ? 'anunciado' : p.status)
      : total < Number(p.valor_bruto) - 1e-9 ? 'parcialmente_recebido' : 'recebido'
  }
  const estado = () => JSON.stringify([ops, provs, recs, eventos, transfs]).length + ':' + ops.length + ':' + provs.length + ':' + recs.length + ':' + eventos.length + ':' + transfs.length
  return {
    demonstracao: true,
    async obterPerfil() { return { ...perfil, metas_alocacao: { ...perfil.metas_alocacao } } },
    async salvarPerfil(p) {
      if (p.metas_alocacao && Math.abs(Object.values(p.metas_alocacao).reduce((a, b) => a + b, 0) - 100) > 0.001) throw new Error('As metas de alocação precisam somar 100%.')
      perfil = { ...perfil, ...p }
    },
    async listarCarteiras() { return [...carteiras] },
    async criarCarteira(nome) { const c = { id: novoId(), nome, instituicao: null }; carteiras.push(c); return c },
    async excluirCarteira(id) {
      if (ops.some((o) => o.carteira_id === id) || provs.some((p) => p.carteira_id === id)) throw new Error('A carteira só pode ser excluída quando estiver vazia.')
      carteiras = carteiras.filter((c) => c.id !== id)
    },
    async listarOperacoes(id) { return ops.filter((o) => o.carteira_id === id) },
    async salvarOperacao(op) {
      if (op.id) ops = ops.map((o) => (o.id === op.id ? { ...o, ...op, id: o.id } : o))
      else ops.push({ ...op, id: novoId(), criado_em: new Date().toISOString() })
    },
    async excluirOperacao(id) { ops = ops.filter((o) => o.id !== id) },
    async listarProventos(id) { return provs.filter((p) => p.carteira_id === id).map((p) => ({ ...p })) },
    async listarRecebimentos() { return recs.map((r) => ({ ...r })) },
    async listarAliquotas() {
      return [
        { tipo_provento: 'jcp', tipo_ativo: null, vigencia_inicio: '1996-01-01', vigencia_fim: '2025-12-31', aliquota: '15', limite_mensal_por_fonte: null, fundamento: 'Lei 9.249/1995, art. 9º, §2º', aplicacao_automatica: true },
        { tipo_provento: 'jcp', tipo_ativo: null, vigencia_inicio: '2026-01-01', vigencia_fim: null, aliquota: '17.5', limite_mensal_por_fonte: null, fundamento: 'LC 224/2025', aplicacao_automatica: true },
        { tipo_provento: 'dividendo', tipo_ativo: null, vigencia_inicio: '2026-01-01', vigencia_fim: null, aliquota: '10', limite_mensal_por_fonte: '50000', incidencia_limite: 'total_quando_excede', fundamento: 'Lei 9.250/1995, art. 6º-A (Lei 15.270/2025)', aplicacao_automatica: true,
          condicoes: 'Acima de R$ 50 mil no mês pela mesma pessoa jurídica (CNPJ): 10% sobre o total, recalculado a cada pagamento; exceção para lucros até 2025.' },
        { tipo_provento: 'rendimento_fii', tipo_ativo: 'fii', vigencia_inicio: '2023-12-12', vigencia_fim: null, aliquota: '0', limite_mensal_por_fonte: null, fundamento: 'Lei 11.033/2004, art. 3º (redação da Lei 14.754/2023)', aplicacao_automatica: false,
          condicoes: 'Isenção só para pessoa física se: negociação só em bolsa/balcão; ao menos 100 cotistas; cotista com menos de 10% das cotas e até 10% dos rendimentos; pessoas ligadas com menos de 30% das cotas e até 30% dos rendimentos.' },
        { tipo_provento: 'rendimento_fii', tipo_ativo: 'fii', vigencia_inicio: '1993-07-01', vigencia_fim: null, aliquota: '20', limite_mensal_por_fonte: null, fundamento: 'Lei 8.668/1993, art. 17 (redação da Lei 9.779/1999)', aplicacao_automatica: false,
          condicoes: '20% quando não cumprir as condições de isenção.' },
      ]
    },
    async salvarProvento(p) {
      const irrf = p.valor_irrf ?? (p.aliquota_ir == null ? 0 : Math.round(Number(p.valor_bruto) * Number(p.aliquota_ir)) / 100)
      const linha = { ...p, valor_irrf: irrf } as Provento
      if (p.id) provs = provs.map((x) => (x.id === p.id ? { ...x, ...linha, id: x.id } : x))
      else { linha.id = novoId(); linha.criado_em = new Date().toISOString(); provs.push(linha) }
      if (linha.status === 'recebido') {
        const ja = recs.filter((r) => r.provento_id === linha.id).reduce((s, r) => s + Number(r.valor_bruto), 0)
        const falta = Number(linha.valor_bruto) - ja
        if (falta > 0) recs.push({ id: novoId(), provento_id: linha.id, data_recebimento: linha.data_recebimento!, valor_bruto: falta, valor_irrf: irrf, outras_deducoes: linha.outras_deducoes })
      }
      sincronizar(linha.id)
    },
    async excluirProvento(id) { provs = provs.filter((p) => p.id !== id); recs = recs.filter((r) => r.provento_id !== id) },
    async registrarRecebimento(r) { recs.push({ ...r, id: novoId() }); try { sincronizar(r.provento_id) } catch (e) { recs.pop(); throw e } },
    async excluirRecebimento(id) { const r = recs.find((x) => x.id === id); recs = recs.filter((x) => x.id !== id); if (r) sincronizar(r.provento_id) },
    async listarProventosTitular() { return provs.map((p) => ({ ...p })) },
    async listarImportacoes(id) { return imps.filter((i) => i.carteira_id === id).map((i) => ({ ...i })).reverse() },
    async confirmarImportacao(cab, itens) {
      // Versão simplificada da função do banco, só para demonstração (sem transação real).
      if (imps.some((i) => i.carteira_id === cab.carteira_id && i.hash_sha256 === cab.hash_sha256 && i.status === 'confirmada')) throw new Error('Este arquivo já foi importado nesta carteira.')
      const id = novoId()
      const conta = (a: string) => itens.filter((i) => i.acao === a).length
      for (const it of itens.filter((i) => i.acao === 'importado')) {
        const d = it.dados
        if (it.tipo_registro === 'operacao') {
          ops.push({ ...(d as unknown as Operacao), id: novoId(), carteira_id: cab.carteira_id, origem: 'importacao', importacao_id: id,
            identificador_externo: it.identificador_externo, fingerprint: it.fingerprint, criado_em: new Date().toISOString() })
        } else if (it.tipo_registro === 'provento_credito' && it.vinculo_provento_id) {
          recs.push({ id: novoId(), provento_id: it.vinculo_provento_id, data_recebimento: d.data_recebimento!, valor_bruto: d.valor_bruto!,
            valor_irrf: d.valor_irrf ?? '0', outras_deducoes: d.outras_deducoes ?? '0', importacao_id: id, identificador_externo: it.identificador_externo })
          sincronizar(it.vinculo_provento_id)
        } else {
          await this.salvarProvento({ ...(d as unknown as NovoProvento), carteira_id: cab.carteira_id, origem: 'importacao',
            status: it.tipo_registro === 'provento_credito' ? 'recebido' : ((d.status as Provento['status']) ?? 'anunciado'),
            identificador_externo: it.identificador_externo, importacao_id: id, fingerprint: it.fingerprint } as NovoProvento)
        }
      }
      imps.push({ ...cab, id, status: 'confirmada', total_linhas: itens.length, total_importadas: conta('importado'), total_conciliadas: conta('conciliado'),
        total_ignoradas: itens.filter((i) => i.acao === 'ignorado' && i.status !== 'erro').length, total_pendentes: conta('mantido_pendente'),
        total_erros: itens.filter((i) => i.status === 'erro').length, criado_em: new Date().toISOString(), revertido_em: null })
      return id
    },
    async previaReversao(id) {
      const imp = imps.find((i) => i.id === id)
      if (!imp || imp.status !== 'confirmada') throw new Error('Importação não encontrada ou já revertida.')
      const provIds = provs.filter((p) => p.importacao_id === id).map((p) => p.id)
      return { token: estado(), preservados: [], remover: {
        operacoes: ops.filter((o) => o.importacao_id === id).map((o) => o.id), proventos: provIds,
        recebimentos: recs.filter((r) => r.importacao_id === id || provIds.includes(r.provento_id)).map((r) => r.id!) } }
    },
    async listarReversoes() { return reversoes.map((r) => ({ ...r })) },
    async obterSaldoFiscalInicial() { return saldoIni ? { ...saldoIni } : null },
    async salvarSaldoFiscalInicial(x) { saldoIni = x ? { ...x } : null },
    async listarControlesApuracao() { return controles.map((c) => ({ ...c })) },
    async salvarControleApuracao(c) { controles = [...controles.filter((x) => x.mes !== c.mes), { ...c }] },
    async reverterImportacao(id, token) {
      const imp = imps.find((i) => i.id === id)
      if (!imp || imp.status !== 'confirmada') throw new Error('Importação não encontrada ou já revertida.')
      if (token && token !== estado()) throw new Error('A carteira mudou desde a prévia. Gere a prévia de novo antes de reverter.')
      const datas = [...ops.filter((o) => o.importacao_id === id).map((o) => o.data), ...provs.filter((p) => p.importacao_id === id).map((p) => p.data_com)].sort()
      reversoes.push({ id: novoId(), importacao_id: id, carteira_id: imp.carteira_id, revertido_em: new Date().toISOString(), primeira_competencia: datas[0]?.slice(0, 7) ?? null })
      ops = ops.filter((o) => o.importacao_id !== id)
      const afetados = recs.filter((r) => r.importacao_id === id).map((r) => r.provento_id)
      recs = recs.filter((r) => r.importacao_id !== id)
      const removidos = provs.filter((p) => p.importacao_id === id).map((p) => p.id)
      provs = provs.filter((p) => p.importacao_id !== id)
      recs = recs.filter((r) => !removidos.includes(r.provento_id))
      afetados.forEach(sincronizar)
      imp.status = 'revertida'; imp.revertido_em = new Date().toISOString()
      return { removidos: {}, preservados: [] }
    },
    async listarReferencias(carteiraId) {
      return [...ops, ...provs].filter((x) => x.carteira_id === carteiraId && x.identificador_externo).map((x) => x.identificador_externo!)
    },
    async listarAtivosCadastro() { return ativos.map((a) => ({ ...a })) },
    async salvarAtivoCadastro(a) {
      const emissor = a.cnpj ? { id: novoId(), cnpj: normCnpj(a.cnpj), razao_social: a.razao_social || normCnpj(a.cnpj) } : null
      const i = ativos.findIndex((x) => x.ticker === a.ticker)
      const novo = { id: i >= 0 ? ativos[i].id : novoId(), ticker: a.ticker, tipo_ativo: a.tipo_ativo, nome: a.nome ?? null, classe_etf: a.tipo_ativo === 'etf' ? (a.classe_etf ?? null) : null, unit: a.tipo_ativo === 'acao' ? (a.unit ?? null) : null, emissor }
      if (i >= 0) ativos[i] = novo; else ativos.push(novo)
      if (emissor) provs.filter((p) => p.ticker === a.ticker && !p.cnpj_pagador).forEach((p) => { p.cnpj_pagador = emissor.cnpj })
    },
    async listarEventos(id) { return eventos.filter((e) => e.carteira_id === id).map((e) => ({ ...e })) },
    async salvarEvento(e) {
      if (e.id) eventos = eventos.map((x) => (x.id === e.id ? { ...x, ...e, id: x.id } : x))
      else eventos.push({ ...e, id: novoId(), criado_em: new Date().toISOString() })
    },
    async excluirEvento(id) { eventos = eventos.filter((e) => e.id !== id) },
    async listarTransferencias(id) { return transfs.filter((t) => t.carteira_id === id).map((t) => ({ ...t })) },
    async salvarTransferencia(t) {
      if (t.id) transfs = transfs.map((x) => (x.id === t.id ? { ...x, ...t, id: x.id } : x))
      else transfs.push({ ...t, id: novoId(), criado_em: new Date().toISOString() })
    },
    async excluirTransferencia(id) { transfs = transfs.filter((t) => t.id !== id) },
    async listarRetencoesEtfRf() { return retencoes.map((r) => ({ ...r, operacao_ids: [...r.operacao_ids] })) },
    async salvarRetencaoEtfRf(r) {
      const outras = retencoes.filter((x) => x.id !== r.id)
      if (r.operacao_ids.some((o) => outras.some((x) => x.operacao_ids.includes(o)))) throw new Error('Esta venda já está em outra retenção: o imposto não pode ser contado duas vezes.')
      const nova = { ...r, id: r.id ?? novoId() } as RetencaoEtfRf
      retencoes = [...outras, nova]
    },
    async excluirRetencaoEtfRf(id) { retencoes = retencoes.filter((r) => r.id !== id) },
    async listarAlertas() { return alertas.map((a) => ({ ...a })) },
    async aplicarAlertas(m) {
      const agora = new Date().toISOString()
      for (const c of m.inserir) if (!alertas.some((a) => a.chave_deduplicacao === c.chave_deduplicacao))
        alertas.unshift({ ...c, id: novoId(), status: 'aberto', ocorrencias: 1, criado_em: agora, atualizado_em: agora, lido_em: null, resolvido_em: null, adiado_ate: null })
      for (const x of m.atualizar) alertas = alertas.map((a) => (a.id === x.id ? { ...a, ...x.mudancas, atualizado_em: agora } : a))
    },
    // Demonstração: sem base pública, não há Radar (dados fictícios nunca aparecem como reais).
    async obterRadar() { return null },
    async obterScore() { return null },
    async obterMercadoCompat() { return { mercado: {}, ultimoPregao: null } },
    async listarSimulacoesAporte() { return simulacoes.map((x) => ({ ...x })) },
    async salvarSimulacaoAporte(s) { const id = novoId(); simulacoes.unshift({ ...s, id, criado_em: new Date().toISOString(), situacao: 'salva', situacao_em: null }); return id },
    async excluirSimulacaoAporte(id) { simulacoes = simulacoes.filter((x) => x.id !== id) },
    async marcarSimulacaoAporte(id, situacao) {
      const s = simulacoes.find((x) => x.id === id)
      if (!s || s.situacao !== 'salva') throw new Error('Só uma simulação salva pode ser marcada, uma vez.')
      s.situacao = situacao; s.situacao_em = new Date().toISOString()
    },
    async obterReservasClasses() { return Object.fromEntries(Object.entries(reservas).filter(([, v]) => v > 0)) },
    async registrarMovimentoReserva(m) {
      const chave = m.simulacao_id && (m.tipo_movimento === 'reserva' || m.tipo_movimento === 'utilizacao') ? `${m.simulacao_id}|${m.classe}|${m.tipo_movimento}` : null
      if (chave && movimentosSimulacao.has(chave)) return
      const ef = m.tipo_movimento === 'reserva' || m.tipo_movimento === 'ajuste' ? m.valor : -m.valor
      const novo = (reservas[m.classe] ?? 0) + ef
      const total = Object.values(reservas).reduce((a, b) => a + b, 0) + ef
      if (novo < 0) throw new Error('Saldo reservado ficaria negativo.')
      if (ef > 0 && (perfil.saldo_renda_fixa === null || total > perfil.saldo_renda_fixa)) throw new Error('Total reservado passaria do saldo de renda fixa informado.')
      reservas[m.classe] = Math.round(novo * 100) / 100
      if (chave) movimentosSimulacao.add(chave)
    },
    async atualizarAlerta(id, mud) {
      const a = alertas.find((x) => x.id === id)
      if (a && mud.adiado_ate && a.gravidade === 'critico') throw new Error('Alertas críticos não podem ser adiados.')
      alertas = alertas.map((x) => (x.id === id ? { ...x, ...mud, atualizado_em: new Date().toISOString() } : x))
    },
  }
}

/** Depois de gravar dados que mudam alertas, avisa o app (evento "werner:alterado"; ver useAlertas). */
const ALTERA = /^(salvar|excluir|registrar|confirmar|reverter)/
function comAviso(r: RepositorioCarteira): RepositorioCarteira {
  return new Proxy(r, {
    get(alvo, nome, rec) {
      const v = Reflect.get(alvo, nome, rec)
      if (typeof v !== 'function' || typeof nome !== 'string' || !ALTERA.test(nome)) return v
      return async (...args: unknown[]) => {
        const res = await (v as (...a: unknown[]) => Promise<unknown>).apply(alvo, args)
        if (typeof window !== 'undefined') window.dispatchEvent(new Event('werner:alterado'))
        return res
      }
    },
  })
}

export const repositorio: RepositorioCarteira | null =
  supabase ? comAviso(repositorioSupabase()) : modoDemo ? comAviso(repositorioMemoria()) : null

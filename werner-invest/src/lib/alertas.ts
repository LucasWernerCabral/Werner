/**
 * Central de alertas internos (v0.8.2). Implementação: Claude · Revisão conceitual: ChatGPT (validação da v0.8.1).
 *
 * gerarAlertas() olha o estado atual (carteiras, apuração do IR, perfil) e devolve os alertas que deveriam existir.
 * sincronizarAlertas() compara com os já gravados: cria os novos, mantém os abertos (sem duplicar), resolve sozinho
 * o que deixou de existir e reabre o que voltou. Ler um alerta não o resolve. Só alertas não críticos podem ser adiados.
 * Nada aqui envia e-mail/WhatsApp (Fase 07); a estrutura já guarda o necessário para isso.
 */
import Big from 'big.js'
import { diaUtil, type MesApurado } from './apuracaoIR'
import { calcularCarteira, type EventoCorporativo, type Operacao, type TipoAtivo, type Transferencia } from './carteira'
import { resumirProventos, type Provento, type Recebimento } from './proventos'
import { METAS } from './simulador'

export type Gravidade = 'info' | 'atencao' | 'critico'
export type TipoAlerta =
  | 'divergencia_custodia' | 'transito_prolongado' | 'ir_incompleto' | 'darf_a_vencer' | 'darf_vencido'
  | 'provento_sem_credito' | 'fracoes_a_confirmar' | 'reserva_abaixo' | 'concentracao_ativo'
  | 'concentracao_emissor' | 'classe_fora_meta' | 'importacao_pendente' | 'relatorio_revertido' | 'meta_atingida'

export const GRAVIDADE_PADRAO: Record<TipoAlerta, Gravidade> = {
  divergencia_custodia: 'atencao', transito_prolongado: 'atencao', ir_incompleto: 'atencao', darf_a_vencer: 'atencao',
  darf_vencido: 'critico', provento_sem_credito: 'atencao', fracoes_a_confirmar: 'atencao', reserva_abaixo: 'atencao',
  concentracao_ativo: 'atencao', concentracao_emissor: 'atencao', classe_fora_meta: 'info', importacao_pendente: 'atencao',
  relatorio_revertido: 'critico', meta_atingida: 'info',
}
export const ROTULO_TIPO_ALERTA: Record<TipoAlerta, string> = {
  divergencia_custodia: 'Divergência de custódia', transito_prolongado: 'Transferência em trânsito', ir_incompleto: 'Apuração do IR incompleta',
  darf_a_vencer: 'DARF a vencer', darf_vencido: 'DARF vencido sem pagamento registrado', provento_sem_credito: 'Provento sem crédito registrado',
  fracoes_a_confirmar: 'Frações a confirmar', reserva_abaixo: 'Reserva abaixo da meta', concentracao_ativo: 'Concentração por ativo',
  concentracao_emissor: 'Concentração por emissor', classe_fora_meta: 'Classe fora da meta', importacao_pendente: 'Importação com pendências',
  relatorio_revertido: 'Relatório afetado por reversão', meta_atingida: 'Meta de renda atingida',
}
export const ROTULO_GRAVIDADE: Record<Gravidade, string> = { info: 'Informação', atencao: 'Atenção', critico: 'Crítico' }

/** Tipos que não se resolvem nem reabrem sozinhos: saem quando o titular marca como conferido (reversão)
 *  ou ficam como histórico de conquista (meta de renda: não repete se a média cair e voltar). */
export const RESOLUCAO_MANUAL: TipoAlerta[] = ['relatorio_revertido', 'meta_atingida']

/** Prazos de acompanhamento (não são prazos legais). Configuráveis no perfil. */
export type ParametrosAlertas = {
  dias_transito: number; tolerancia_proventos: number; dias_aviso_darf: number; limite_por_emissor: number; tolerancia_classe: number
}
export const PARAMETROS_PADRAO: ParametrosAlertas = { dias_transito: 5, tolerancia_proventos: 2, dias_aviso_darf: 5, limite_por_emissor: 20, tolerancia_classe: 5 }

export type AlertaCandidato = {
  tipo: TipoAlerta; gravidade: Gravidade; titulo: string; mensagem: string; origem: string
  referencia_id: string | null; carteira_id: string | null; link: string; chave_deduplicacao: string
}
export type AlertaGravado = AlertaCandidato & {
  id: string; status: 'aberto' | 'resolvido'; ocorrencias: number; criado_em: string; atualizado_em: string
  lido_em: string | null; resolvido_em: string | null; adiado_ate: string | null
}

export type CarteiraParaAlertas = {
  id: string; nome: string
  operacoes: Operacao[]; eventos: EventoCorporativo[]; transferencias: Transferencia[]
  proventos: Provento[]; recebimentos: Recebimento[]
  importacoes: { id: string; nome_arquivo: string; status: string; total_pendentes: number; criado_em: string }[]
}
export type ContextoAlertas = {
  hoje: string
  carteiras: CarteiraParaAlertas[]
  /** Apuração do IR de todas as carteiras (apurarIR / auxiliarAnual). */
  meses: MesApurado[]
  reversoes: { id: string; importacao_id: string; carteira_id: string; revertido_em: string; primeira_competencia: string | null }[]
  perfil: {
    metas_alocacao: Record<'acao' | 'fii' | 'etf' | 'bdr' | 'rf', number>; limite_por_ativo: number
    reserva_meta: number | null; reserva_saldo: number | null; saldo_renda_fixa: number | null
    parametros_alertas?: Partial<ParametrosAlertas> | null
  }
  /** Emissor (CNPJ ou razão social) por código, do cadastro de ativos. Sem emissor, o ativo fica fora da concentração por emissor. */
  emissorDe: Record<string, string | null | undefined>
}

const brl = (v: Big | number) => new Big(v).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.')
const dataBr = (iso: string) => iso.split('-').reverse().join('/')
const nomeMes = (m: string) => `${m.slice(5, 7)}/${m.slice(0, 4)}`

/** Dias úteis (calendário bancário nacional) depois de `de` até `ate`, inclusive. Negativo se `ate` < `de`. */
export function diasUteisEntre(de: string, ate: string): number {
  if (ate === de) return 0
  const sinal = ate > de ? 1 : -1
  const [a, b] = sinal > 0 ? [de, ate] : [ate, de]
  const d = new Date(a + 'T00:00:00Z')
  let n = 0
  while (true) {
    d.setUTCDate(d.getUTCDate() + 1)
    const iso = d.toISOString().slice(0, 10)
    if (iso > b) break
    if (diaUtil(iso)) n++
  }
  return n * sinal
}
/** Soma `n` dias úteis a uma data. */
export function somarDiasUteis(de: string, n: number): string {
  const d = new Date(de + 'T00:00:00Z')
  let k = 0
  while (k < n) { d.setUTCDate(d.getUTCDate() + 1); if (diaUtil(d.toISOString().slice(0, 10))) k++ }
  return d.toISOString().slice(0, 10)
}

export function gerarAlertas(ctx: ContextoAlertas): AlertaCandidato[] {
  const par = { ...PARAMETROS_PADRAO, ...(ctx.perfil.parametros_alertas ?? {}) }
  const out: AlertaCandidato[] = []
  const add = (a: Omit<AlertaCandidato, 'gravidade'> & { gravidade?: Gravidade }) => {
    if (out.some((x) => x.chave_deduplicacao === a.chave_deduplicacao)) return
    out.push({ ...a, gravidade: a.gravidade ?? GRAVIDADE_PADRAO[a.tipo] })
  }
  const custoPorTicker = new Map<string, { custo: Big; tipo: TipoAtivo }>()

  for (const c of ctx.carteiras) {
    const calc = calcularCarteira(c.operacoes, { eventos: c.eventos, transferencias: c.transferencias })
    for (const p of calc.posicoes.filter((x) => x.quantidade.gt(0))) {
      const atual = custoPorTicker.get(p.ticker)
      custoPorTicker.set(p.ticker, { custo: (atual?.custo ?? new Big(0)).plus(p.custoTotal), tipo: p.tipoAtivo })
    }
    for (const al of calc.alertas) {
      if (al.codigo === 'instituicao' || al.codigo === 'transferencia') {
        add({ tipo: 'divergencia_custodia', titulo: `Divergência de custódia em ${c.nome}`, mensagem: `${al.mensagem} O aviso continua até as quantidades por instituição baterem.`,
          origem: 'carteira', referencia_id: al.operacaoId ?? null, carteira_id: c.id, link: '/carteira',
          chave_deduplicacao: `divergencia_custodia:${c.id}:${al.operacaoId ?? al.mensagem}` })
      } else if (al.codigo === 'fracoes_natureza' || al.codigo === 'fracoes') {
        add({ tipo: 'fracoes_a_confirmar', titulo: al.codigo === 'fracoes' ? 'Leilão de frações pendente' : 'Natureza fiscal das frações a confirmar',
          mensagem: al.mensagem, origem: 'eventos', referencia_id: al.operacaoId ?? null, carteira_id: c.id, link: '/carteira',
          chave_deduplicacao: `fracoes_a_confirmar:${al.codigo}:${al.operacaoId ?? al.mensagem}` })
      }
    }
    for (const t of c.transferencias) {
      if (t.status !== 'em_transito') continue
      const dias = diasUteisEntre(t.data, ctx.hoje)
      if (dias <= par.dias_transito) continue
      add({ tipo: 'transito_prolongado', titulo: `${t.ticker} em trânsito há ${dias} dias úteis`,
        mensagem: `Transferência de ${t.instituicao_origem} para ${t.instituicao_destino} em ${dataBr(t.data)} ainda não marcada como concluída. Confira se as ações já aparecem no destino (prazo de acompanhamento: ${par.dias_transito} dias úteis, não é prazo legal).`,
        origem: 'transferencias', referencia_id: t.id, carteira_id: c.id, link: '/carteira', chave_deduplicacao: `transito_prolongado:${t.id}` })
    }
    const recebido = new Map<string, Big>()
    for (const r of c.recebimentos) recebido.set(r.provento_id, (recebido.get(r.provento_id) ?? new Big(0)).plus(r.valor_bruto))
    for (const p of c.proventos) {
      if (!['anunciado', 'parcialmente_recebido'].includes(p.status) || !p.data_pagamento_prevista) continue
      if (new Big(p.valor_bruto).minus(recebido.get(p.id) ?? 0).lte(0)) continue
      if (ctx.hoje <= somarDiasUteis(p.data_pagamento_prevista, par.tolerancia_proventos)) continue
      add({ tipo: 'provento_sem_credito', titulo: `${p.ticker}: pagamento previsto sem crédito registrado`,
        mensagem: `Pagamento previsto para ${dataBr(p.data_pagamento_prevista)} e nenhum crédito registrado (ou registrado só em parte). Isso não significa que não foi pago: confira o extrato e registre o crédito.`,
        origem: 'proventos', referencia_id: p.id, carteira_id: c.id, link: '/carteira', chave_deduplicacao: `provento_sem_credito:${p.id}` })
    }
    for (const imp of c.importacoes) {
      if (imp.status !== 'confirmada' || !(imp.total_pendentes > 0)) continue
      add({ tipo: 'importacao_pendente', titulo: `Importação com ${imp.total_pendentes} linha(s) pendente(s)`,
        mensagem: `O arquivo ${imp.nome_arquivo} (${dataBr(imp.criado_em.slice(0, 10))}) tem linhas mantidas pendentes para conferência em ${c.nome}.`,
        origem: 'importacoes', referencia_id: imp.id, carteira_id: c.id, link: '/carteira', chave_deduplicacao: `importacao_pendente:${imp.id}` })
    }
  }

  for (const m of ctx.meses) {
    if (m.situacao === 'incompleta') {
      add({ tipo: 'ir_incompleto', titulo: `Apuração de ${nomeMes(m.mes)} incompleta`, mensagem: `${m.pendencias.slice(0, 3).join(' ')}${m.pendencias.length > 3 ? ` (+${m.pendencias.length - 3})` : ''} Sem DARF definitivo até resolver.`,
        origem: 'apuracao_ir', referencia_id: m.mes, carteira_id: null, link: '/relatorios', chave_deduplicacao: `ir_incompleto:${m.mes}` })
    }
    const pago = m.darfPago !== null && m.darfPago.gte(m.darf) && m.darfPago.gt(0)
    if (m.situacaoDarf === 'nao_definitivo') {
      // Apuração incompleta: nunca apresentar como dívida confirmada nem com valor definitivo (revisão v0.8.2).
      if (pago) continue
      if (ctx.hoje > m.vencimento) {
        add({ tipo: 'darf_vencido', titulo: `${nomeMes(m.mes)}: prazo encerrado com apuração incompleta — conferência fiscal urgente`,
          mensagem: 'O prazo regular de recolhimento desta competência terminou. A apuração está incompleta e pode existir imposto devido. Realize a conferência tributária.',
          origem: 'apuracao_ir', referencia_id: m.mes, carteira_id: null, link: '/relatorios', chave_deduplicacao: `darf_vencido:${m.mes}` })
      } else if (diasUteisEntre(ctx.hoje, m.vencimento) <= par.dias_aviso_darf) {
        add({ tipo: 'darf_a_vencer', titulo: `${nomeMes(m.mes)}: prazo em ${dataBr(m.vencimento)} com apuração incompleta`,
          mensagem: 'A apuração desta competência está incompleta: resolva as pendências antes do prazo para saber se há imposto a pagar. Nenhum valor é definitivo por enquanto.',
          origem: 'apuracao_ir', referencia_id: m.mes, carteira_id: null, link: '/relatorios', chave_deduplicacao: `darf_a_vencer:${m.mes}` })
      }
      continue
    }
    const devePagar = m.darf.gt(0) && (m.darfPago === null || m.darfPago.lt(m.darf))
    if (!devePagar) continue
    if (ctx.hoje > m.vencimento) {
      add({ tipo: 'darf_vencido', titulo: `DARF de ${nomeMes(m.mes)} vencido sem pagamento registrado`,
        mensagem: `Venceu em ${dataBr(m.vencimento)} (R$ ${brl(m.darf)}). Se já pagou, informe valor e data nos Relatórios; senão, o pagamento em atraso tem multa e juros (Selic).`,
        origem: 'apuracao_ir', referencia_id: m.mes, carteira_id: null, link: '/relatorios', chave_deduplicacao: `darf_vencido:${m.mes}` })
    } else if (diasUteisEntre(ctx.hoje, m.vencimento) <= par.dias_aviso_darf) {
      add({ tipo: 'darf_a_vencer', titulo: `DARF de ${nomeMes(m.mes)} vence em ${dataBr(m.vencimento)}`,
        mensagem: `Valor apurado R$ ${brl(m.darf)} (código 6015). A plataforma não paga nada: o pagamento é feito por você no banco.`,
        origem: 'apuracao_ir', referencia_id: m.mes, carteira_id: null, link: '/relatorios', chave_deduplicacao: `darf_a_vencer:${m.mes}` })
    }
  }

  for (const r of ctx.reversoes) {
    if (!r.primeira_competencia) continue
    add({ tipo: 'relatorio_revertido', titulo: `Reversão afeta o IR desde ${nomeMes(r.primeira_competencia)}`,
      mensagem: `Uma importação foi revertida em ${dataBr(r.revertido_em.slice(0, 10))}. Relatórios, DARFs e declarações a partir de ${nomeMes(r.primeira_competencia)} podem ter mudado: confira e marque como conferido.`,
      origem: 'importacoes', referencia_id: r.id, carteira_id: r.carteira_id, link: '/relatorios', chave_deduplicacao: `relatorio_revertido:${r.id}` })
  }

  const pf = ctx.perfil
  if (pf.reserva_meta != null && pf.reserva_meta > 0 && pf.reserva_saldo != null && pf.reserva_saldo < pf.reserva_meta) {
    add({ tipo: 'reserva_abaixo', titulo: 'Reserva de emergência abaixo da meta',
      mensagem: `Saldo informado R$ ${brl(pf.reserva_saldo)} de uma meta de R$ ${brl(pf.reserva_meta)}. O Aporte do mês completa a reserva antes de investir.`,
      origem: 'perfil', referencia_id: null, carteira_id: null, link: '/aportes', chave_deduplicacao: 'reserva_abaixo' })
  }

  // Concentração e classes: só com o saldo de renda fixa informado (sem ele o total seria inventado). Avaliação pelo custo.
  if (pf.saldo_renda_fixa != null) {
    const rv = [...custoPorTicker.values()].reduce((s, x) => s.plus(x.custo), new Big(0))
    const total = rv.plus(pf.saldo_renda_fixa)
    if (total.gt(0)) {
      const pct = (v: Big) => v.div(total).times(100)
      for (const [t, x] of custoPorTicker) {
        const p = pct(x.custo)
        if (p.gt(pf.limite_por_ativo)) add({ tipo: 'concentracao_ativo', titulo: `${t} acima do limite por ativo`,
          mensagem: `${t} representa ${p.toFixed(1).replace('.', ',')}% do patrimônio (pelo custo, indicador provisório até haver cotações), acima do limite de ${pf.limite_por_ativo}%. O Aporte do mês deixa de sugerir este ativo; nunca é sugerida venda.`,
          origem: 'carteira', referencia_id: t, carteira_id: null, link: '/carteira', chave_deduplicacao: `concentracao_ativo:${t}` })
      }
      const porEmissor = new Map<string, { custo: Big; tickers: string[] }>()
      for (const [t, x] of custoPorTicker) {
        const e = ctx.emissorDe[t]; if (!e) continue
        const a = porEmissor.get(e) ?? { custo: new Big(0), tickers: [] }
        porEmissor.set(e, { custo: a.custo.plus(x.custo), tickers: [...a.tickers, t] })
      }
      for (const [e, x] of porEmissor) {
        const p = pct(x.custo)
        if (p.gt(par.limite_por_emissor)) add({ tipo: 'concentracao_emissor', titulo: `Emissor acima do limite (${x.tickers.join(', ')})`,
          mensagem: `${e}: ${p.toFixed(1).replace('.', ',')}% do patrimônio (pelo custo, indicador provisório até haver cotações), acima do limite de ${par.limite_por_emissor}% por emissor.`,
          origem: 'carteira', referencia_id: e, carteira_id: null, link: '/carteira', chave_deduplicacao: `concentracao_emissor:${e}` })
      }
      const classe: Record<'acao' | 'fii' | 'etf' | 'bdr' | 'rf', Big> = { acao: new Big(0), fii: new Big(0), etf: new Big(0), bdr: new Big(0), rf: new Big(pf.saldo_renda_fixa) }
      for (const x of custoPorTicker.values()) classe[x.tipo] = classe[x.tipo].plus(x.custo)
      const nomes = { acao: 'Ações', fii: 'FIIs', etf: 'ETFs', bdr: 'BDRs', rf: 'Renda fixa' }
      for (const k of Object.keys(classe) as (keyof typeof classe)[]) {
        const p = pct(classe[k]); const meta = pf.metas_alocacao[k] ?? 0
        if (p.minus(meta).abs().gt(par.tolerancia_classe)) add({ tipo: 'classe_fora_meta', titulo: `${nomes[k]} fora da meta`,
          mensagem: `${nomes[k]}: ${p.toFixed(1).replace('.', ',')}% do patrimônio (pelo custo) para meta de ${meta}% (tolerância ${par.tolerancia_classe} pontos). Rebalanceamento matemático, não recomendação.`,
          origem: 'perfil', referencia_id: k, carteira_id: null, link: '/aportes', chave_deduplicacao: `classe_fora_meta:${k}` })
      }
    }
  }

  // Meta de renda passiva (créditos efetivos, média dos 12 meses completos, líquida): só o maior nível alcançado.
  const provs = ctx.carteiras.flatMap((c) => c.proventos), recs = ctx.carteiras.flatMap((c) => c.recebimentos)
  if (recs.length) {
    const media = resumirProventos(provs, recs, ctx.hoje).medias.completosLiquido
    const nivel = [...METAS].reverse().find((m) => media.gte(m))
    const primeiro = recs.map((r) => r.data_recebimento).sort()[0]
    const inicioJanela = `${Number(ctx.hoje.slice(0, 4)) - 1}-${ctx.hoje.slice(5, 7)}-01`
    const curto = primeiro > inicioJanela ? ' Histórico com menos de 12 meses completos: a média considera meses sem registro como zero.' : ''
    if (nivel) add({ tipo: 'meta_atingida', titulo: `Renda passiva de R$ ${brl(nivel)}/mês atingida`,
      mensagem: `Média líquida dos últimos 12 meses completos: R$ ${brl(media)}/mês (só créditos recebidos, sem amortizações).${curto}`, origem: 'proventos', referencia_id: String(nivel),
      carteira_id: null, link: '/', chave_deduplicacao: `meta_atingida:${nivel}` })
  }
  return out
}

export type MudancasAlertas = {
  inserir: AlertaCandidato[]
  atualizar: { id: string; mudancas: Partial<AlertaGravado> }[]
}

/** Deduplicação, resolução automática e reabertura. `agora` em ISO. */
export function sincronizarAlertas(gravados: AlertaGravado[], candidatos: AlertaCandidato[], agora: string): MudancasAlertas {
  const porChave = new Map(gravados.map((g) => [g.chave_deduplicacao, g]))
  const vistos = new Set<string>()
  const res: MudancasAlertas = { inserir: [], atualizar: [] }
  for (const c of candidatos) {
    vistos.add(c.chave_deduplicacao)
    const g = porChave.get(c.chave_deduplicacao)
    if (!g) { res.inserir.push(c); continue }
    if (g.status === 'resolvido') {
      if (RESOLUCAO_MANUAL.includes(g.tipo)) continue
      res.atualizar.push({ id: g.id, mudancas: { ...c, status: 'aberto', resolvido_em: null, lido_em: null, adiado_ate: null, ocorrencias: g.ocorrencias + 1 } })
    } else if (g.titulo !== c.titulo || g.mensagem !== c.mensagem || g.gravidade !== c.gravidade) {
      res.atualizar.push({ id: g.id, mudancas: { titulo: c.titulo, mensagem: c.mensagem, gravidade: c.gravidade, ...(c.gravidade === 'critico' ? { adiado_ate: null } : {}) } })
    }
  }
  for (const g of gravados) {
    if (g.status === 'aberto' && !vistos.has(g.chave_deduplicacao) && !RESOLUCAO_MANUAL.includes(g.tipo)) {
      res.atualizar.push({ id: g.id, mudancas: { status: 'resolvido', resolvido_em: agora, adiado_ate: null } })
    }
  }
  return res
}

/** Aberto e não adiado: entra no contador do sino. */
export const alertaAtivo = (a: AlertaGravado, agora: string) => a.status === 'aberto' && (!a.adiado_ate || a.adiado_ate <= agora)

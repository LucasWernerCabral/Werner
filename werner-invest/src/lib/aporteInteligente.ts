/**
 * Aporte Inteligente (v0.14.0; ajustes da validação da v0.14.0 na v0.15.0). Implementação: Claude · Metodologia: ChatGPT · Decisão final: Lucas.
 *
 * SIMULAÇÃO EXPERIMENTAL de apoio à decisão (metodologia sem backtesting). Nunca executa compra, nunca sugere venda,
 * nunca envia ordem. Roda só no app, com o login do titular (dados pessoais nunca vão para a coleta pública).
 *
 * Ordem obrigatória (revisão da v0.13.0):
 *  1. Validação financeira: aporte indisponível, dados patrimoniais incompletos ou divergentes → não comprar;
 *     reserva abaixo da meta → priorizar reserva (sem renda variável); cotações desatualizadas → renda variável suspensa.
 *  2. Rebalanceamento estratégico 80/10/5/5 sobre o patrimônio acumulado (referência, não divisão mensal obrigatória).
 *     FIIs, ETFs e BDRs ainda sem metodologia própria: o valor da classe fica acumulado em renda fixa.
 *  3. Seleção de ações pela ordem de prioridade (impedimentos → scores mínimos → compatibilidade → Dividendos + Estabilidade
 *     → desvio de alocação → concentração → Werner → Safety → volatilidade → custo relativo).
 *  4. Um ativo (preferencial) ou dois (só com benefício demonstrável); unidades inteiras; sem forçar o uso integral.
 *  5. Cinco resultados possíveis; "não comprar" é um resultado válido, não uma falha.
 */
import { CLASSES, ROTULO_CLASSE, type Classe } from './aporte'
import {
  avaliarCandidato, avaliarCarteira, classeDe, volatilidadeRv, type EntradaCompat, type ResultadoCompat,
} from './compatibilidade'
import type { ResultadoScore } from './score'
import type { GrupoRadar } from './radar'

export type ParametrosAporteInteligente = {
  /** Quantidade preferencial de ativos por mês (1) e máxima (2). */
  ativos_preferencial: number; ativos_maximo: number
  /** Dois ativos só se a concentração por emissor (HHI) cair pelo menos este % relativo frente a um ativo só. */
  beneficio_minimo_hhi_pct: number
  /** Soma ao valor do aporte só os proventos efetivamente recebidos e ainda disponíveis (não incluídos no saldo de renda fixa). */
  reinvestir_dividendos: boolean
  /** Corretagem e outros custos fixos por ordem cadastrados pelo titular (R$; Inter = 0). */
  custo_fixo_por_ordem: number
  /** Candidatos avaliados (os de maior Werner Score com cotação carregada). */
  limite_candidatos: number
}
export const VERSAO_APORTE = 'aporte-v1'
export const PARAMETROS_APORTE_PADRAO: ParametrosAporteInteligente = {
  ativos_preferencial: 1, ativos_maximo: 2, beneficio_minimo_hhi_pct: 10, reinvestir_dividendos: false, limite_candidatos: 40, custo_fixo_por_ordem: 0,
}

export type ResultadoAporte = 'priorizar_reserva' | 'aportar_rf' | 'um_ativo' | 'dois_ativos' | 'nao_comprar'
export const ROTULO_RESULTADO: Record<ResultadoAporte, string> = {
  priorizar_reserva: 'Priorizar reserva de emergência',
  aportar_rf: 'Aportar em renda fixa',
  um_ativo: 'Simular aquisição de um ativo',
  dois_ativos: 'Simular aquisição de dois ativos',
  nao_comprar: 'Não comprar neste momento',
}

export type EntradaAporteInteligente = {
  /** Mesma entrada da compatibilidade; `aporte` é o valor disponível (dinheiro novo). */
  base: EntradaCompat
  /** Werner Score das ações candidatas (base pública). */
  candidatos: ResultadoScore[]
  /** Grupos do último Radar por código. */
  gruposRadar: Record<string, GrupoRadar[]>
  /** Saldo CONFIRMADO das reservas por classe (controle aporte_reservas_classes, D-072). Nunca vem de simulação. */
  reservasClasses: Partial<Record<Classe, number>>
  /** Proventos efetivamente recebidos e disponíveis, fora do saldo de renda fixa informado (só usados com reinvestir_dividendos). */
  proventosDisponiveis: number
  /** Divergências abertas que exigem conferência (ex.: custódia). */
  divergencias: string[]
  /** Confirmação expressa do titular para candidatos com ressalva de carteira em formação (só ela; falta de dado não se confirma). */
  confirmaRessalvas: boolean
  params: ParametrosAporteInteligente
}

/** taxa = taxa B3 estimada + custo fixo por ordem (corretagem e outros custos cadastrados). */
export type ItemAporte = { ticker: string; quantidade: number; preco: number; valor: number; taxa: number; compat: ResultadoCompat }
export type MovimentoSugerido = { classe: Classe; tipo: 'reserva' | 'utilizacao'; valor: number }
export type Exclusao = { ticker: string; motivo: string }
export type Distribuicao = Record<Classe, number>
export type SimulacaoAporte = {
  versao: string; experimental: true
  resultado: ResultadoAporte; justificativa: string[]
  valor: number; reserva: number
  /** Dinheiro novo que vai para renda fixa (inclui o que fica acumulado para classes). */
  rendaFixa: number
  /** Parte da reserva CONFIRMADA de ações que esta simulação usaria. */
  usadoDoAcumulado: number
  destino: Distribuicao | null; orcamentoAcoes: number
  /** Saldo das reservas por classe se os movimentos sugeridos forem confirmados (informação simulada até confirmar). */
  acumuladoDepois: Partial<Record<Classe, number>>
  /** Movimentos que o titular pode confirmar no controle de reservas por classe. */
  movimentosSugeridos: MovimentoSugerido[]
  /** Proventos somados ao valor (reinvestimento ligado). */
  proventosSomados: number
  /** Comparação com o mesmo orçamento: valor efetivamente investido e custos de um e de dois ativos. */
  alternativas: { ativos: number; investido: number; custos: number; hhi: number }[]
  itens: ItemAporte[]; custos: number
  excluidos: Exclusao[]; analiseManual: Exclusao[]; pendentesConfirmacao: string[]
  /** % por classe sobre o patrimônio sem a reserva: atual, projetado e na alternativa de manter tudo em renda fixa. */
  classesAntes: Distribuicao | null; classesDepois: Distribuicao | null; classesSoRf: Distribuicao | null
  distanciaAntes: number | null; distanciaDepois: number | null; distanciaSoRf: number | null
  concentracao: { hhiAntes: number; hhiDepois: number; maiorEmissorDepois: number } | null
  avisos: string[]
}

const r2 = (v: number) => Math.round(v * 100) / 100
const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const zero = (): Distribuicao => Object.fromEntries(CLASSES.map((c) => [c, 0])) as Distribuicao

function percentuais(v: Distribuicao): Distribuicao {
  const tot = CLASSES.reduce((s, c) => s + v[c], 0)
  return Object.fromEntries(CLASSES.map((c) => [c, tot > 0 ? r2((v[c] / tot) * 100) : 0])) as Distribuicao
}
const distancia = (c: Distribuicao, metas: Record<Classe, number>) => r2(CLASSES.reduce((s, k) => s + Math.abs(c[k] - (metas[k] ?? 0)), 0) / 2)

/** Ordem de prioridade da revisão da v0.13.0 (itens 4 a 10; 1 a 3 são filtros). Menor = melhor. */
export function compararCandidatos(a: ResultadoCompat, b: ResultadoCompat, grupos: Record<string, GrupoRadar[]>): number {
  const ambos = (r: ResultadoCompat) => (grupos[r.ticker]?.includes('dividendos_estabilidade') ? 0 : 1)
  const ia = a.impacto!, ib = b.impacto!
  const vol = (r: ResultadoCompat) => (r.impacto!.volRvDepois ?? Infinity) - (r.impacto!.volRvAntes ?? 0)
  const custo = (r: ResultadoCompat) => (r.compra && r.compra.valor > 0 ? r.compra.taxa / r.compra.valor : Infinity)
  const novo = (r: ResultadoCompat) => (r.impacto!.antes.emissor === 0 ? 0 : 1)
  return ambos(a) - ambos(b)
    || (ia.distanciaDepois ?? Infinity) - (ib.distanciaDepois ?? Infinity)
    || ia.hhiDepois - ib.hhiDepois
    || novo(a) - novo(b)
    || (b.scores.werner ?? -1) - (a.scores.werner ?? -1)
    || (b.scores.safety ?? -1) - (a.scores.safety ?? -1)
    || vol(a) - vol(b)
    || custo(a) - custo(b)
    || a.ticker.localeCompare(b.ticker)
}

/** Elegibilidade pela tabela do item 4 da revisão da v0.13.0. */
export function elegibilidade(r: ResultadoCompat, confirma: boolean): { ok: true } | { ok: false; motivo: string; manual?: boolean; pendente?: boolean } {
  if (r.classificacao === 'incompativel') return { ok: false, motivo: `Incompatível com o perfil: ${r.bloqueios[0] ?? ''}`.trim() }
  if (r.ambiente === 'preliminar') return { ok: false, motivo: 'Score provisório: em monitoramento, não selecionado.' }
  if (r.ambiente !== 'completa') return { ok: false, motivo: 'Não avaliado (score não calculado, em conferência ou sem cotação).' }
  if (!r.cotacaoAtual) return { ok: false, motivo: 'Cotação desatualizada (mais de 3 pregões).' }
  if (r.inviavel) return { ok: false, motivo: r.inviavel }
  const t = r.tiposRessalva
  if (t.includes('reserva')) return { ok: false, motivo: 'Reserva de emergência abaixo da meta: renda variável não é selecionada.' }
  if (t.includes('liquidez')) return { ok: false, motivo: 'Baixa liquidez: não selecionado.' }
  if (t.includes('sem_cnpj')) return { ok: false, motivo: 'Emissor sem CNPJ identificado: não selecionado (falta informação essencial).' }
  if (t.includes('correlacao')) return { ok: false, manual: true, motivo: 'Correlação elevada com a carteira: só como alternativa para análise manual.' }
  if (t.includes('sem_grupo') || t.includes('sem_setor')) return { ok: false, manual: true, motivo: 'Grupo econômico ou setor não identificado: só para análise manual (a confirmação não substitui informação de risco).' }
  if (t.includes('alocacao') || t.includes('volatilidade')) return { ok: false, manual: true, motivo: 'Ressalva de alocação ou volatilidade: só para análise manual.' }
  if (t.includes('formacao') && !confirma) return { ok: false, pendente: true, motivo: 'Carteira em formação: exige confirmação expressa.' }
  return { ok: true }
}

/**
 * Avalia o candidato com o orçamento todo; se só os limites de concentração impedem (pelo tamanho da compra),
 * procura a maior quantidade inteira que os respeita. O aporte não é forçado a ser usado por inteiro.
 */
function ajustarQuantidade(c: ResultadoScore, e: EntradaCompat, base: ReturnType<typeof avaliarCarteira>, taxa: number): ResultadoCompat {
  // recalcula TODOS os indicadores com a quantidade menor; nunca contorna impedimento, mínimos ou falta de dado
  const r = avaliarCandidato(c, e, base)
  if (!r.bloqueioSoQuantidade || !r.compra || r.compra.quantidade <= 1) return r
  const custoUn = r.compra.preco * (1 + taxa)
  let lo = 1, hi = r.compra.quantidade - 1, melhor: ResultadoCompat | null = null
  while (lo <= hi) {
    const q = (lo + hi) >> 1
    const t = avaliarCandidato(c, { ...e, aporte: q * custoUn + 0.001 }, base)
    if (t.classificacao !== 'incompativel') { melhor = t; lo = q + 1 } else hi = q - 1
  }
  if (!melhor) return r
  melhor.motivos.unshift(`Quantidade limitada a ${melhor.compra!.quantidade} un. para respeitar os limites de concentração (o restante fica em renda fixa).`)
  return melhor
}

type Compra = { ticker: string; valor: number; taxa: number }
/** Pesos por emissor/ativo/setor/grupo sobre a renda variável depois de um conjunto de compras. */
function concentracaoDepois(valoresRv: Record<string, number>, compras: Compra[], e: EntradaCompat) {
  const vs = { ...valoresRv }
  for (const c of compras) vs[c.ticker] = (vs[c.ticker] ?? 0) + c.valor
  const base = Object.values(vs).reduce((s, v) => s + v, 0)
  const agrupa = (f: (t: string) => string | null) => {
    const out: Record<string, number> = {}
    for (const [t, v] of Object.entries(vs)) { const k = f(t); if (k) out[k] = (out[k] ?? 0) + v }
    return out
  }
  const chEmissor = (t: string) => (e.mercado[t]?.cnpj ? `cnpj:${e.mercado[t]!.cnpj}` : `ticker:${t}`)
  const chSetor = (t: string) => e.mercado[t]?.setor ?? null, chGrupo = (t: string) => e.mercado[t]?.grupo ?? null
  const emissor = agrupa(chEmissor), setor = agrupa(chSetor), grupo = agrupa(chGrupo)
  const pct = (v: number | undefined) => (base > 0 ? ((v ?? 0) / base) * 100 : 0)
  // só a exposição dos ativos comprados conta para os limites (concentração antiga não se corrige com venda)
  const doComprado = (f: (t: string) => number) => Math.max(0, ...compras.map((c) => f(c.ticker)))
  return {
    base,
    hhi: r2(Object.values(emissor).reduce((s, v) => s + (pct(v) / 100) ** 2, 0) * 10000),
    maxEmissorGeral: Math.max(0, ...Object.values(emissor).map(pct)),
    ativo: doComprado((t) => pct(vs[t])), emissor: doComprado((t) => pct(emissor[chEmissor(t)])),
    setor: doComprado((t) => (chSetor(t) ? pct(setor[chSetor(t)!]) : 0)), grupo: doComprado((t) => (chGrupo(t) ? pct(grupo[chGrupo(t)!]) : 0)),
  }
}

function rvDe(valores: Record<string, number>, e: EntradaCompat): Record<string, number> {
  return Object.fromEntries(Object.entries(valores).filter(([t]) =>
    classeDe(e.mercado[t] ?? { tipo: e.posicoes.find((x) => x.ticker === t)?.tipo ?? 'acao' }) !== 'rf'))
}

export function simularAporteInteligente(x: EntradaAporteInteligente): SimulacaoAporte {
  const e0 = x.base, p = e0.params
  const proventos = x.params.reinvestir_dividendos ? Math.max(0, x.proventosDisponiveis) : 0
  const e: EntradaCompat = { ...e0, aporte: e0.aporte + proventos }
  const valor = e.aporte
  const taxa = (e.taxaB3 ?? p.taxa_b3_pct / 100)
  const fixo = Math.max(0, x.params.custo_fixo_por_ordem || 0)
  const sim: SimulacaoAporte = {
    versao: VERSAO_APORTE, experimental: true, resultado: 'nao_comprar', justificativa: [], valor: r2(Math.max(0, valor)), reserva: 0, rendaFixa: 0, usadoDoAcumulado: 0,
    destino: null, orcamentoAcoes: 0, acumuladoDepois: { ...x.reservasClasses }, movimentosSugeridos: [], proventosSomados: r2(proventos), alternativas: [],
    itens: [], custos: 0, excluidos: [], analiseManual: [], pendentesConfirmacao: [],
    classesAntes: null, classesDepois: null, classesSoRf: null, distanciaAntes: null, distanciaDepois: null, distanciaSoRf: null, concentracao: null,
    avisos: ['Simulação experimental: metodologia sem backtesting. Não é recomendação de investimento e nada é executado.'],
  }
  if (proventos > 0) sim.justificativa.push(`Inclui ${brl(proventos)} de proventos recebidos e disponíveis (reinvestimento ligado; não devem estar no saldo de renda fixa informado).`)
  // ---------- Etapa 1: validação financeira
  if (!(valor > 0)) { sim.justificativa.push('Aporte indisponível: informe um valor maior que zero.'); return sim }
  const faltam: string[] = []
  if (e.reservaMeta === null) faltam.push('meta da reserva de emergência')
  if (e.reservaSaldo === null) faltam.push('saldo da reserva')
  if (e.saldoRendaFixa === null) faltam.push('saldo de renda fixa de investimento')
  if (faltam.length) { sim.justificativa.push(`Informações patrimoniais incompletas (${faltam.join(', ')}): sem seleção definitiva. Preencha em Configurações.`); return sim }
  if (x.divergencias.length) { sim.justificativa.push(`Dados divergentes aguardando conferência: ${x.divergencias.join('; ')}.`); return sim }

  const { valores, aval } = avaliarCarteira(e)
  const atual = zero()
  for (const [t, v] of Object.entries(valores)) atual[classeDe(e.mercado[t] ?? { tipo: e.posicoes.find((q) => q.ticker === t)?.tipo ?? 'acao' })] += v
  atual.rf += e.saldoRendaFixa!  // as reservas por classe fazem parte da renda fixa: nunca são somadas de novo
  sim.classesAntes = percentuais(atual); sim.distanciaAntes = distancia(sim.classesAntes, e.metas)
  const soRf = { ...atual, rf: atual.rf + valor }
  sim.classesSoRf = percentuais(soRf); sim.distanciaSoRf = distancia(sim.classesSoRf, e.metas)
  if (e.ultimoPregao && !(e.pregoes?.length)) sim.avisos.push('Pregões contados pelo calendário estimado (provisório) até haver o calendário oficial da B3 na base.')

  const faltaReserva = Math.max(0, e.reservaMeta! - e.reservaSaldo!)
  if (faltaReserva > 0.005) {
    sim.resultado = 'priorizar_reserva'
    sim.reserva = r2(Math.min(valor, faltaReserva))
    sim.rendaFixa = r2(valor - sim.reserva)
    sim.justificativa.push(`Reserva de emergência abaixo da meta: faltam ${brl(faltaReserva)}. ${sim.reserva >= valor ? 'Todo o aporte' : brl(sim.reserva)} vai para a reserva (liquidez diária) antes de qualquer investimento.`)
    if (sim.rendaFixa > 0) sim.justificativa.push(`O restante (${brl(sim.rendaFixa)}) fica em renda fixa: renda variável não é selecionada enquanto a reserva não estiver completa.`)
    sim.classesDepois = percentuais({ ...atual, rf: atual.rf + sim.rendaFixa }); sim.distanciaDepois = distancia(sim.classesDepois, e.metas)
    return sim
  }
  const rvSuspensa = aval.avisos.filter((a) => a.includes('pregões'))
  if (rvSuspensa.length) sim.avisos.push(`Cotações desatualizadas na carteira: seleção de renda variável suspensa. ${rvSuspensa.join(' ')}`)

  // ---------- Etapa 2: rebalanceamento estratégico
  const total = CLASSES.reduce((s, c) => s + atual[c], 0), totalDepois = total + valor
  const falta = Object.fromEntries(CLASSES.map((c) => [c, Math.max(0, ((e.metas[c] ?? 0) / 100) * totalDepois - atual[c])])) as Distribuicao
  const somaFalta = CLASSES.reduce((s, c) => s + falta[c], 0)
  const destino = zero()
  if (somaFalta >= valor) for (const c of CLASSES) destino[c] = somaFalta > 0 ? (valor * falta[c]) / somaFalta : 0
  else for (const c of CLASSES) destino[c] = falta[c] + ((valor - somaFalta) * (e.metas[c] ?? 0)) / 100
  sim.destino = Object.fromEntries(CLASSES.map((c) => [c, r2(destino[c])])) as Distribuicao
  for (const c of ['fii', 'etf', 'bdr'] as Classe[]) {
    if (destino[c] > 0.005) {
      sim.acumuladoDepois[c] = r2((x.reservasClasses[c] ?? 0) + destino[c])
      sim.movimentosSugeridos.push({ classe: c, tipo: 'reserva', valor: r2(destino[c]) })
      sim.justificativa.push(`${ROTULO_CLASSE[c]}: ${brl(destino[c])} ficam em renda fixa (ainda sem metodologia própria de avaliação; sem seleção automática). Pode ser reservado para a classe se você confirmar.`)
    }
  }
  // só a reserva CONFIRMADA de ações entra no orçamento; reservas de FII/ETF nunca migram para ações
  const acumAcao = Math.min(x.reservasClasses.acao ?? 0, e.saldoRendaFixa!)
  const orcamento = r2(destino.acao + acumAcao)
  sim.orcamentoAcoes = orcamento

  // ---------- Etapa 3: seleção dos candidatos (ações)
  let compras: ItemAporte[] = []
  if (orcamento - fixo > 0.005 && !rvSuspensa.length) {
    // a parte do aporte que não vai para ações (renda fixa e reservas de FII/ETF/BDR) já conta na renda fixa "depois";
    // sem isso a classe de ações parecia passar da meta em toda compra (D-084, achado do backtesting)
    const restoNaRendaFixa = valor - destino.acao
    const entrada: EntradaCompat = { ...e, aporte: orcamento - fixo, origem: 'novo', saldoRendaFixa: e.saldoRendaFixa! + restoNaRendaFixa - acumAcao }
    const base = avaliarCarteira(entrada)
    const avaliados = x.candidatos
      .filter((c) => (e.mercado[c.ticker]?.tipo ?? 'acao') === 'acao' && e.mercado[c.ticker])
      .sort((a, b) => (b.score ?? -1) - (a.score ?? -1)).slice(0, x.params.limite_candidatos)
      .map((c) => ajustarQuantidade(c, entrada, base, taxa))
    const elegiveis: ResultadoCompat[] = []
    for (const r of avaliados) {
      const el = elegibilidade(r, x.confirmaRessalvas)
      if (el.ok) elegiveis.push(r)
      else if (el.manual) sim.analiseManual.push({ ticker: r.ticker, motivo: el.motivo })
      else { sim.excluidos.push({ ticker: r.ticker, motivo: el.motivo }); if (el.pendente) sim.pendentesConfirmacao.push(r.ticker) }
    }
    // não usar a exceção de carteira em formação para aumentar de novo uma concentração já excessiva, havendo alternativa
    const semAgravar = elegiveis.filter((r) => !r.formacaoAgrava)
    const finais = semAgravar.length ? semAgravar : elegiveis
    for (const r of elegiveis) if (!finais.includes(r)) sim.excluidos.push({ ticker: r.ticker, motivo: 'Aumentaria uma concentração já acima do limite e há alternativa adequada (carteira em formação).' })
    finais.sort((a, b) => compararCandidatos(a, b, x.gruposRadar))

    // ---------- Etapa 4: um ativo (preferencial) ou dois (benefício demonstrável, D-070)
    const valoresRv = rvDe(base.valores, entrada)
    const item = (r: ResultadoCompat, q: number): ItemAporte => {
      const preco = e.mercado[r.ticker]!.preco!, v = r2(q * preco)
      return { ticker: r.ticker, quantidade: q, preco, valor: v, taxa: r2(v * taxa + fixo), compat: r }
    }
    const distAcoes = (investido: number) => distancia(percentuais({ ...atual, acao: atual.acao + investido, rf: atual.rf + valor - investido }), e.metas)
    const volCom = (its: ItemAporte[]) => {
      const vs = { ...valoresRv }
      for (const i of its) vs[i.ticker] = (vs[i.ticker] ?? 0) + i.valor
      return volatilidadeRv(vs, e.mercado, p.correlacao_janela, p.correlacao_minimo_obs)
    }
    if (finais.length) {
      const melhor = finais[0]
      compras = [item(melhor, melhor.compra!.quantidade)]
      const umSo = concentracaoDepois(valoresRv, compras, e)
      const invUm = compras[0].valor
      sim.alternativas.push({ ativos: 1, investido: invUm, custos: compras[0].taxa, hhi: umSo.hhi })
      if (x.params.ativos_maximo >= 2) {
        let melhorPar: { itens: ItemAporte[]; hhi: number } | null = null
        const top = finais.slice(0, 5)
        const volUm = volCom(compras)
        for (let i = 0; i < top.length; i++) for (let j = i + 1; j < top.length; j++) {
          const a = top[i], b = top[j]
          if (e.mercado[a.ticker]?.cnpj && e.mercado[a.ticker]?.cnpj === e.mercado[b.ticker]?.cnpj) continue
          const pa = e.mercado[a.ticker]!.preco!, pb = e.mercado[b.ticker]!.preco!
          const disponivel = orcamento - 2 * fixo
          const qa = Math.floor(disponivel / 2 / (pa * (1 + taxa)))
          const qb = Math.floor((disponivel - qa * pa * (1 + taxa)) / (pb * (1 + taxa)))
          if (qa < 1 || qb < 1) continue
          const par = [item(a, qa), item(b, qb)]
          const c = concentracaoDepois(valoresRv, par, e)
          const formacao = c.base < p.base_minima_concentracao
          if (!formacao && (c.ativo > p.limite_ativo_pct || c.emissor > p.limite_emissor_pct || c.setor > p.limite_setor_pct || c.grupo > p.limite_grupo_pct)) continue
          const invPar = par[0].valor + par[1].valor
          if (distAcoes(invPar) > distAcoes(invUm) + 0.05) continue                       // alocação não pode piorar
          const vp = volCom(par)
          if (volUm !== null && vp !== null && vp > volUm * (1 + p.limite_aumento_vol_relativo_pct / 100)) continue  // sem deterioração relevante
          if (!melhorPar || c.hhi < melhorPar.hhi) melhorPar = { itens: par, hhi: c.hhi }
        }
        if (melhorPar) sim.alternativas.push({ ativos: 2, investido: r2(melhorPar.itens[0].valor + melhorPar.itens[1].valor), custos: r2(melhorPar.itens[0].taxa + melhorPar.itens[1].taxa), hhi: melhorPar.hhi })
        if (melhorPar && melhorPar.hhi <= umSo.hhi * (1 - x.params.beneficio_minimo_hhi_pct / 100)) {
          compras = melhorPar.itens
          const [a1, a2] = sim.alternativas
          sim.justificativa.push(`Dois ativos: concentração por emissor (HHI) ${a2.hhi} contra ${a1.hhi} com um só (redução de pelo menos ${x.params.beneficio_minimo_hhi_pct}%), sem piorar a alocação nem a volatilidade. Mesmo orçamento: investe ${brl(a2.investido)} com custos de ${brl(a2.custos)}, contra ${brl(a1.investido)} e ${brl(a1.custos)} com um ativo.`)
        }
      }
      const c = concentracaoDepois(valoresRv, compras, e)
      const antes = concentracaoDepois(valoresRv, [], e)
      sim.concentracao = { hhiAntes: antes.hhi, hhiDepois: c.hhi, maiorEmissorDepois: r2(c.maxEmissorGeral) }
    }
  }

  // ---------- Etapa 5: resultado
  sim.itens = compras
  const gasto = r2(compras.reduce((s, i) => s + i.valor + i.taxa, 0))
  sim.custos = r2(compras.reduce((s, i) => s + i.taxa, 0))
  sim.usadoDoAcumulado = r2(Math.max(0, gasto - destino.acao))
  sim.rendaFixa = r2(valor - Math.min(gasto, destino.acao))
  const sobraAcoes = r2(Math.max(0, orcamento - gasto))
  const reservaAcoes = r2(sobraAcoes - acumAcao)   // >0: reservar mais; <0: utilização da reserva confirmada
  if (reservaAcoes > 0.005) sim.movimentosSugeridos.unshift({ classe: 'acao', tipo: 'reserva', valor: reservaAcoes })
  else if (reservaAcoes < -0.005) sim.movimentosSugeridos.unshift({ classe: 'acao', tipo: 'utilizacao', valor: -reservaAcoes })
  sim.acumuladoDepois.acao = sobraAcoes
  if (!sim.acumuladoDepois.acao) delete sim.acumuladoDepois.acao
  const depois = { ...atual }
  for (const i of compras) depois.acao += i.valor
  depois.rf += valor - gasto
  sim.classesDepois = percentuais(depois); sim.distanciaDepois = distancia(sim.classesDepois, e.metas)

  if (compras.length) {
    sim.resultado = compras.length === 2 ? 'dois_ativos' : 'um_ativo'
    const m = compras[0].compat
    sim.justificativa.unshift(`${compras.map((i) => `${i.quantidade} un. de ${i.ticker} (${brl(i.valor)})`).join(' e ')}: ${compras.length === 1 ? 'melhor colocado' : 'melhores colocados'} pela ordem de prioridade aprovada (sem impedimentos, quatro scores mínimos, compatível com a carteira).`)
    if (x.gruposRadar[m.ticker]?.includes('dividendos_estabilidade')) sim.justificativa.push(`${m.ticker} está no grupo Dividendos + Estabilidade do Radar.`)
    if (compras.some((i) => i.compat.formacao)) sim.justificativa.push('Selecionado com a exceção de carteira em formação, confirmada expressamente pelo titular.')
    if (sobraAcoes > 0) sim.justificativa.push(`Sobra de ${brl(sobraAcoes)} da parcela de ações fica em renda fixa (o aporte não é forçado a ser usado por inteiro).`)
  } else {
    sim.resultado = 'aportar_rf'
    const porque = rvSuspensa.length ? 'seleção de renda variável suspensa por cotações desatualizadas'
      : orcamento <= 0.005 ? 'ações já estão na meta ou acima; o rebalanceamento direciona o aporte para outras classes'
      : sim.pendentesConfirmacao.length && !x.confirmaRessalvas ? `há candidatos que dependem da sua confirmação expressa (${sim.pendentesConfirmacao.join(', ')})`
      : 'nenhum candidato elegível ou o valor não compra uma unidade inteira'
    sim.justificativa.unshift(`Sem aquisição de ações neste mês: ${porque}.`)
    if (sobraAcoes > 0) sim.justificativa.push(`${brl(sobraAcoes)} da parcela de ações ficam em renda fixa (liquidez adequada) e podem ser reservados para ações se você confirmar.`)
  }
  if (destino.rf > 0.005) sim.justificativa.push(`Renda fixa: ${brl(destino.rf)} pelo rebalanceamento 80/10/5/5 (meta como referência, não divisão mensal obrigatória).`)
  if (aval.provisoria && !rvSuspensa.length) sim.avisos.push(...aval.avisos)
  return sim
}

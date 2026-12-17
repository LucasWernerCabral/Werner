/**
 * Werner Invest — apuração mensal de IR sobre vendas em bolsa e auxiliar anual da declaração (v0.6.0; revisão v0.8.0).
 * Implementação: Claude. Regras parametrizadas abaixo, com fundamento; as marcadas "a confirmar"
 * aguardam a revisão do ChatGPT. Tudo é calculado a partir do histórico (D-015); nada é gravado.
 *
 * É um AUXILIAR: não substitui o programa da Receita nem a orientação de um contador.
 */
import Big from 'big.js'
import { calcularCarteira, ordensIncertas, pareceUnit, possiveisDayTrades, type Movimentos, type Num, type Operacao, type TipoAtivo, type Venda } from './carteira'
import type { Provento, Recebimento } from './proventos'

export type Categoria = 'comum' | 'fii'

export type RegraIRVenda = { chave: string; descricao: string; fundamento: string; situacao: 'aprovada' | 'a_confirmar' }

/**
 * Regras usadas na apuração. "aprovada" = aprovada na revisão consolidada do ChatGPT (17/12/2026), que consultou
 * as fontes oficiais; "a_confirmar" = ainda sem fundamento confirmado.
 */
export const REGRAS_IR_VENDA: RegraIRVenda[] = [
  { chave: 'aliquota_comum', descricao: 'Operações comuns no mercado à vista (ações, ETF de renda variável, BDR): 15% sobre o ganho líquido mensal.',
    fundamento: 'Lei 11.033/2004, art. 2º, II', situacao: 'aprovada' },
  { chave: 'isencao_20k', descricao: 'Ganho com ações à vista isento quando o total de vendas de ações no mês, somando todas as carteiras e instituições, não passa de R$ 20.000. Não vale para ETF, BDR, FII nem day trade.',
    fundamento: 'Lei 11.033/2004, art. 3º, I', situacao: 'aprovada' },
  { chave: 'aliquota_fii', descricao: 'Venda ou resgate de cotas de FII: 20% sobre o ganho, sem isenção por valor de vendas. (As distribuições de rendimentos seguem o art. 17, tratado em Proventos.)',
    fundamento: 'Lei 8.668/1993, art. 18 (redação da Lei 9.779/1999)', situacao: 'aprovada' },
  { chave: 'compensacao', descricao: 'Prejuízo compensa ganhos futuros da mesma categoria (comum com comum; FII só com FII), sem prazo e entre exercícios, inclusive prejuízo de ações em mês isento. Saldo de antes do app entra como saldo fiscal inicial.',
    fundamento: 'IN RFB 1.585/2015, art. 59, §1º', situacao: 'aprovada' },
  { chave: 'irrf', descricao: 'IRRF de 0,005% sobre as vendas (dispensado se até R$ 1,00). A estimativa só informa: compensa apenas o valor retido informado da nota, no mês e nos seguintes do mesmo ano.',
    fundamento: 'Lei 11.033/2004, art. 2º, §1º; IN RFB 1.585/2015', situacao: 'aprovada' },
  { chave: 'darf', descricao: 'DARF código 6015, vencimento no último dia útil do mês seguinte (feriados nacionais, Carnaval, Sexta-feira Santa e Corpus Christi); abaixo de R$ 10,00 acumula para os meses seguintes. Pagamentos informados controlam o saldo.',
    fundamento: 'Lei 9.430/1996, art. 68; IN RFB 1.585/2015', situacao: 'aprovada' },
  { chave: 'calendario', descricao: 'Calendário do vencimento: feriados nacionais, Carnaval, Sexta-feira Santa, Corpus Christi e 31/12; sem estaduais e municipais. A Agenda Tributária da Receita prevalece: informe o vencimento oficial quando diferir.',
    fundamento: 'Lei 662/1949, Lei 6.802/1980, Lei 14.759/2023; Agenda Tributária RFB', situacao: 'aprovada' },
  { chave: 'day_trade', descricao: 'Day trade (20%) não é apurado: compra e venda do mesmo ativo, no mesmo dia e na mesma instituição deixam o mês com apuração incompleta e sem DARF definitivo.',
    fundamento: 'Lei 8.981/1995; Lei 11.033/2004', situacao: 'aprovada' },
  { chave: 'etf_renda_fixa', descricao: 'ETF de renda fixa: IR retido na fonte (25% até 180 dias, 20% de 181 a 720, 15% acima de 720, pelo prazo médio de repactuação da carteira do fundo), fora do DARF 6015 e listado à parte com o IR retido informado. ETF sem classe deixa o mês incompleto.',
    fundamento: 'Lei 13.043/2014, art. 2º', situacao: 'aprovada' },
  { chave: 'fracoes', descricao: 'Leilão de frações: natureza fiscal informada por evento (a confirmar, operação comum sem isenção, alienação elegível de ações, alienação de fração de FII, tributação exclusiva na fonte ou outro). "A confirmar" e "outro" ficam fora da base e deixam o mês incompleto.',
    fundamento: 'Sem regra universal; categorias aprovadas pelo ChatGPT (17/12)', situacao: 'a_confirmar' },
]

export const ALIQUOTA: Record<Categoria, Big> = { comum: new Big('0.15'), fii: new Big('0.20') }
export const LIMITE_ISENCAO_ACOES = new Big(20000)
export const IRRF_VENDA = new Big('0.00005')
export const DARF_MINIMO = new Big(10)

const r2 = (b: Big) => b.round(2, Big.roundHalfUp)
const zero = () => new Big(0)

export const categoriaDe = (t: TipoAtivo): Categoria => (t === 'fii' ? 'fii' : 'comum')

export type MesApurado = {
  mes: string // AAAA-MM
  vendasAcoes: Big
  vendasTotal: Big
  isentoAcoes: boolean
  ganhoIsento: Big
  resultado: Record<Categoria, Big> // resultado tributável do mês (antes da compensação)
  prejuizoAnterior: Record<Categoria, Big>
  base: Record<Categoria, Big>
  prejuizoAcumulado: Record<Categoria, Big>
  imposto: Big
  /** IRRF retido informado (0 se não informado). */
  irrfMes: Big
  irrfCompensado: Big
  darfAnterior: Big // abaixo do mínimo, vindo de meses anteriores
  darf: Big // a pagar neste mês (0 se abaixo do mínimo)
  vencimento: string
  dayTrade: boolean
  vendas: Venda[]
  /** 'incompleta': há day trade possível, ordem incerta, ETF sem classe ou frações sem natureza (A.7, D-031, D-032). */
  situacao: 'completa' | 'incompleta'
  pendencias: string[]
  notas: string[]
  /** Um mês anterior incompleto pode mudar prejuízos e saldos deste. */
  dependeDeIncompleto: boolean
  fracoesAConfirmar: Big
  /** Frações com tributação exclusiva na fonte (fora da base). */
  fracoesExclusivas: Big
  etfRendaFixa: Big
  vendasEtfRf: Venda[]
  /** Soma das retenções confirmadas do mês (consolidado dos registros por venda). */
  irEtfRfRetido: Big | null
  /** Retenções pendentes de confirmação no mês. */
  irEtfRfPendente: Big
  /** Vendas de ETF de renda fixa ainda sem retenção registrada. */
  vendasEtfRfSemRetencao: Venda[]
  retencoesEtfRf: RetencaoEtfRf[]
  /** true quando o vencimento veio da Agenda Tributária informada. */
  vencimentoOficial: boolean
  irrfEstimado: Big
  irrfRetido: Big | null
  situacaoDarf: SituacaoDarf
  darfPago: Big | null
  darfPagoData: string | null
  /** Saldo abaixo de R$ 10 levado ao mês seguinte. */
  saldoAcumuladoAbaixoMinimo: Big
}

/** Domingo de Páscoa (algoritmo de Meeus/Jones/Butcher), em UTC. */
function pascoa(ano: number): Date {
  const a = ano % 19, b = Math.floor(ano / 100), c = ano % 100, d = Math.floor(b / 4), e = b % 4
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451)
  const mes = Math.floor((h + l - 7 * m + 114) / 31), dia = ((h + l - 7 * m + 114) % 31) + 1
  return new Date(Date.UTC(ano, mes - 1, dia))
}

/**
 * Dias sem expediente bancário nacional: feriados nacionais (Lei 662/1949, Lei 6.802/1980, Lei 14.759/2023)
 * mais Carnaval (segunda e terça), Sexta-feira Santa, Corpus Christi e 31/12. A Agenda Tributária da Receita
 * prevalece: o vencimento oficial informado no controle do mês substitui o calculado. SUPOSIÇÃO (D-038): feriados estaduais e
 * municipais não entram; calendário a confirmar com a fonte oficial a cada ano.
 */
export function feriadosNacionais(ano: number): Set<string> {
  // 31/12: sem expediente bancário ao público (revisão do ChatGPT da v0.8.0)
  const fixos = ['01-01', '04-21', '05-01', '09-07', '10-12', '11-02', '11-15', '11-20', '12-25', '12-31'].map((d) => `${ano}-${d}`)
  const p = pascoa(ano).getTime(), dia = 86400000
  const moveis = [-48, -47, -2, 60].map((n) => new Date(p + n * dia).toISOString().slice(0, 10))
  return new Set([...fixos, ...moveis])
}

export function diaUtil(iso: string): boolean {
  const d = new Date(iso + 'T00:00:00Z')
  return d.getUTCDay() !== 0 && d.getUTCDay() !== 6 && !feriadosNacionais(d.getUTCFullYear()).has(iso)
}

/** Último dia útil do mês seguinte (calendário bancário nacional, D-038). */
export function vencimentoDarf(mes: string): string {
  const [a, m] = mes.split('-').map(Number)
  const d = new Date(Date.UTC(a, m + 1, 0)) // último dia do mês seguinte
  while (!diaUtil(d.toISOString().slice(0, 10))) d.setUTCDate(d.getUTCDate() - 1)
  return d.toISOString().slice(0, 10)
}

export type ClasseEtf = 'renda_variavel' | 'renda_fixa'
/** Saldos que o usuário traz de antes do app (fim do mês anterior à competência inicial). */
export type SaldoFiscalInicial = {
  competencia_inicial: string // AAAA-MM: primeiro mês apurado pelo app
  prejuizo_comum: Num; prejuizo_fii: Num; darf_acumulado: Num; irrf_a_compensar: Num
}
/** Controle do mês: IRRF efetivamente retido (nota de corretagem) e DARF pago. */
export type ControleMensal = {
  mes: string; irrf_retido?: Num | null; darf_pago_valor?: Num | null; darf_pago_data?: string | null
  /** Vencimento da Agenda Tributária, quando diferente do calculado (prorrogações, calendário excepcional). */
  vencimento_oficial?: string | null
  /** IR retido na fonte em vendas de ETF de renda fixa no mês (controle separado, fora do DARF 6015). */
  ir_etf_rf_retido?: Num | null
}
/** Retenção de IR na fonte em venda de ETF de renda fixa, registrada por venda (revisão v0.8.1).
 *  Uma retenção da nota pode cobrir várias operações; cada operação só entra em uma retenção. */
export type RetencaoEtfRf = {
  id: string; data: string; instituicao: string; ticker: string; operacao_ids: string[]
  valor_alienacao: Num; custo: Num; resultado: Num; irrf: Num; aliquota?: Num | null
  documento?: string | null; situacao: 'confirmado' | 'pendente' | 'divergente'
}
export type OpcoesApuracao = {
  /** Classificação oficial de unit por código (cadastro de ativos / base pública). Sem ela, usa o código terminado em 11. */
  units?: Record<string, boolean | null | undefined>
  retencoesEtfRf?: RetencaoEtfRf[]
  classesEtf?: Record<string, ClasseEtf | null | undefined>
  saldoInicial?: SaldoFiscalInicial | null
  controles?: ControleMensal[]
}
export type SituacaoDarf = 'sem_darf' | 'abaixo_minimo' | 'a_pagar' | 'pago' | 'pago_parcial' | 'nao_definitivo'

/** Apura os meses com vendas, em ordem, carregando prejuízos, IRRF retido e DARF abaixo do mínimo. */
export function apurarIR(ops: Operacao[], m: Movimentos = {}, opc: OpcoesApuracao = {}): MesApurado[] {
  const { vendas } = calcularCarteira(ops, m)
  const dts = possiveisDayTrades(ops)
  const incertas = ordensIncertas(ops, m)
  const controles = new Map((opc.controles ?? []).map((c) => [c.mes, c]))
  const ini = opc.saldoInicial ?? null
  const porMes = new Map<string, Venda[]>()
  for (const v of vendas) {
    const k = v.data.slice(0, 7)
    if (ini && k < ini.competencia_inicial) continue // antes do saldo inicial: já apurado fora do app
    if (!porMes.has(k)) porMes.set(k, [])
    porMes.get(k)!.push(v)
  }
  const prej: Record<Categoria, Big> = { comum: new Big(ini?.prejuizo_comum ?? 0), fii: new Big(ini?.prejuizo_fii ?? 0) }
  let irrfSaldo = new Big(ini?.irrf_a_compensar ?? 0)
  let anoIrrf = ini ? ini.competencia_inicial.slice(0, 4) : ''
  let darfPendente = new Big(ini?.darf_acumulado ?? 0)
  let houveIncompleto = false
  const saida: MesApurado[] = []

  for (const mes of [...porMes.keys()].sort()) {
    const vs = porMes.get(mes)!
    if (mes.slice(0, 4) !== anoIrrf) { irrfSaldo = zero(); anoIrrf = mes.slice(0, 4) } // IRRF só compensa dentro do ano
    const pendencias: string[] = []
    const notas: string[] = []
    // Classificação de cada venda
    const acoes: Venda[] = [], comuns: Venda[] = [], fiis: Venda[] = []
    let fracoesAConfirmar = zero(), fracoesExclusivas = zero(), etfRendaFixa = zero(), baseIrrf = zero()
    const vendasEtfRf: Venda[] = []
    for (const v of vs) {
      if (v.natureza === 'fracoes') {
        const nat = v.naturezaFiscal ?? 'a_confirmar'
        if (nat === 'a_confirmar' || nat === 'outro') {
          fracoesAConfirmar = fracoesAConfirmar.plus(v.resultado)
          pendencias.push(`${v.ticker}: ${nat === 'outro' ? 'frações com outro tratamento fiscal (conferência manual)' : 'natureza fiscal do leilão de frações a confirmar'} (resultado ${v.resultado.toFixed(2).replace('.', ',')} fora da base).`)
        } else if (nat === 'exclusiva_fonte') {
          fracoesExclusivas = fracoesExclusivas.plus(v.resultado)
          notas.push(`${v.ticker}: frações com tributação exclusiva na fonte (controle separado, fora do DARF).`)
        } else if (nat === 'isenta_acoes' && (v.tipoAtivo !== 'acao' || (opc.units?.[v.ticker] ?? pareceUnit(v.ticker, v.tipoAtivo)))) {
          // BDR, ETF e FII nunca recebem a isenção de R$ 20 mil; units ficam em conferência (revisão v0.8.1)
          fracoesAConfirmar = fracoesAConfirmar.plus(v.resultado)
          pendencias.push(`${v.ticker}: ${v.tipoAtivo !== 'acao' ? `${v.tipoAtivo.toUpperCase()} não recebe a isenção de R$ 20 mil das ações` : 'unit: enquadramento das frações ainda não validado'}; revise a natureza fiscal das frações (resultado fora da base).`)
        } else if (nat === 'isenta_acoes') acoes.push(v)
        else if (nat === 'alienacao_fii' && v.tipoAtivo !== 'fii') {
          fracoesAConfirmar = fracoesAConfirmar.plus(v.resultado)
          pendencias.push(`${v.ticker}: frações marcadas como alienação de FII, mas o ativo não é FII; revise a natureza fiscal.`)
        } else if (nat === 'alienacao_fii') fiis.push(v)
        else comuns.push(v)
        if (!v.dataAlienacaoInformada && nat !== 'a_confirmar' && nat !== 'outro')
          pendencias.push(`${v.ticker}: data da alienação das frações não informada; competência provisória pela data do crédito (ou data-com), fora de apuração definitiva.`)
        continue
      }
      baseIrrf = baseIrrf.plus(v.valor)
      if (v.tipoAtivo === 'acao') acoes.push(v)
      else if (v.tipoAtivo === 'fii') fiis.push(v)
      else if (v.tipoAtivo === 'etf') {
        const cl = opc.classesEtf?.[v.ticker]
        if (cl === 'renda_fixa') {
          etfRendaFixa = etfRendaFixa.plus(v.valor); baseIrrf = baseIrrf.minus(v.valor); vendasEtfRf.push(v)
          notas.push(`${v.ticker}: ETF de renda fixa, IR retido na fonte (Lei 13.043/2014: 25%, 20% ou 15% pelo prazo médio da carteira do fundo); fora do DARF 6015.`)
        } else {
          comuns.push(v)
          if (!cl) pendencias.push(`${v.ticker}: classifique o ETF (renda variável ou renda fixa) no cadastro dos ativos.`)
        }
      } else comuns.push(v)
    }
    const retMes = (opc.retencoesEtfRf ?? []).filter((r) => r.data.startsWith(mes))
    const cobertas = new Set((opc.retencoesEtfRf ?? []).flatMap((r) => r.operacao_ids))
    if (vendasEtfRf.some((v) => !cobertas.has(v.id))) notas.push('ETF de renda fixa: há venda sem IR retido registrado (o imposto nunca é estimado).')
    const dtsMes = dts.filter((d) => d.data.startsWith(mes))
    for (const d of dtsMes) pendencias.push(`${d.ticker} ${d.data.split('-').reverse().join('/')}: possível day trade em ${d.instituicao} (não apurado).`)
    for (const oi of incertas.filter((x) => x.data.startsWith(mes))) pendencias.push(oi.mensagem)

    const soma = (l: Venda[], k: 'valor' | 'resultado') => l.reduce((t, v) => t.plus(v[k]), zero())
    const vendasAcoes = soma(acoes, 'valor')
    const vendasTotal = vs.reduce((t, v) => t.plus(v.valor), zero())
    const isentoAcoes = vendasAcoes.lte(LIMITE_ISENCAO_ACOES)
    const resultadoAcoes = soma(acoes, 'resultado')
    // Mês isento: ganho líquido de ações é isento; prejuízo continua compensável (IN RFB 1.585/2015, art. 59, §1º)
    const ganhoIsento = isentoAcoes && resultadoAcoes.gt(0) ? resultadoAcoes : zero()
    const resultado: Record<Categoria, Big> = {
      comum: (isentoAcoes && resultadoAcoes.gt(0) ? zero() : resultadoAcoes).plus(soma(comuns, 'resultado')),
      fii: soma(fiis, 'resultado'),
    }
    const prejuizoAnterior = { ...prej }
    const base: Record<Categoria, Big> = { comum: zero(), fii: zero() }
    for (const c of ['comum', 'fii'] as Categoria[]) {
      const liquido = resultado[c].minus(prej[c])
      if (liquido.gt(0)) { base[c] = liquido; prej[c] = zero() } else { prej[c] = liquido.abs() }
    }
    const imposto = r2(base.comum.times(ALIQUOTA.comum)).plus(r2(base.fii.times(ALIQUOTA.fii)))
    // IRRF: estimativa só informativa; compensa apenas o retido informado (A.5)
    const est = r2(baseIrrf.times(IRRF_VENDA))
    const irrfEstimado = est.gt(1) ? est : zero()
    const ctl = controles.get(mes)
    const irrfRetido = ctl?.irrf_retido != null && ctl.irrf_retido !== '' ? new Big(ctl.irrf_retido) : null
    if (irrfRetido === null && irrfEstimado.gt(0)) notas.push(`IRRF estimado de ${irrfEstimado.toFixed(2).replace('.', ',')}: informe o valor retido na nota para compensar.`)
    irrfSaldo = irrfSaldo.plus(irrfRetido ?? 0)
    const irrfCompensado = imposto.lt(irrfSaldo) ? imposto : irrfSaldo
    irrfSaldo = irrfSaldo.minus(irrfCompensado)
    const devido = imposto.minus(irrfCompensado).plus(darfPendente)
    const darfAnterior = darfPendente
    let darf = zero()
    if (devido.gte(DARF_MINIMO)) { darf = devido; darfPendente = zero() } else darfPendente = devido

    // sem repetir o mesmo aviso de várias vendas do mês
    pendencias.splice(0, pendencias.length, ...new Set(pendencias)); notas.splice(0, notas.length, ...new Set(notas))
    const incompleta = pendencias.length > 0
    const dependeDeIncompleto = houveIncompleto
    if (incompleta) houveIncompleto = true
    const darfPago = ctl?.darf_pago_valor != null && ctl.darf_pago_valor !== '' ? new Big(ctl.darf_pago_valor) : null
    let situacaoDarf: SituacaoDarf
    if (incompleta || dependeDeIncompleto) situacaoDarf = 'nao_definitivo'
    else if (darf.gt(0)) situacaoDarf = darfPago === null ? 'a_pagar' : darfPago.gte(darf) ? 'pago' : 'pago_parcial'
    else situacaoDarf = devido.gt(0) ? 'abaixo_minimo' : 'sem_darf'

    saida.push({ mes, vendasAcoes, vendasTotal, isentoAcoes, ganhoIsento, resultado, prejuizoAnterior, base,
      prejuizoAcumulado: { ...prej }, imposto, irrfMes: irrfRetido ?? zero(), irrfEstimado, irrfRetido, irrfCompensado, darfAnterior, darf,
      vencimento: ctl?.vencimento_oficial || vencimentoDarf(mes), vencimentoOficial: !!ctl?.vencimento_oficial, dayTrade: dtsMes.length > 0, vendas: vs,
      situacao: incompleta ? 'incompleta' : 'completa', pendencias, notas, dependeDeIncompleto, fracoesAConfirmar, fracoesExclusivas, etfRendaFixa, vendasEtfRf,
      irEtfRfRetido: retMes.some((r) => r.situacao === 'confirmado') ? retMes.filter((r) => r.situacao === 'confirmado').reduce((t, r) => t.plus(r.irrf), zero())
        : ctl?.ir_etf_rf_retido != null && ctl.ir_etf_rf_retido !== '' ? new Big(ctl.ir_etf_rf_retido) : null,
      irEtfRfPendente: retMes.filter((r) => r.situacao !== 'confirmado').reduce((t, r) => t.plus(r.irrf), zero()),
      vendasEtfRfSemRetencao: vendasEtfRf.filter((v) => !cobertas.has(v.id)), retencoesEtfRf: retMes,
      situacaoDarf, darfPago, darfPagoData: ctl?.darf_pago_data ?? null, saldoAcumuladoAbaixoMinimo: darfPendente })
  }
  return saida
}

export type ItemBem = { ticker: string; tipoAtivo: TipoAtivo; quantidade: Big; custo: Big; porInstituicao: Record<string, Big> }
export type ResumoProventosAno = { ticker: string; tipo: string; bruto: Big; irrf: Big; liquido: Big; cnpj: string | null }

/** Auxiliar anual da declaração: bens em 31/12, ganhos isentos, IR pago e proventos recebidos no ano. */
export function auxiliarAnual(ano: number, ops: Operacao[], m: Movimentos, proventos: Provento[], recebimentos: Recebimento[], opc: OpcoesApuracao = {}) {
  const fim = `${ano}-12-31`
  const opsAte = ops.filter((o) => o.data <= fim)
  const movAte: Movimentos = {
    eventos: (m.eventos ?? []).filter((e) => e.data_com <= fim),
    transferencias: (m.transferencias ?? []).filter((t) => t.data <= fim),
  }
  const bens: ItemBem[] = calcularCarteira(opsAte, movAte).posicoes.filter((p) => p.quantidade.gt(0))
    .map((p) => ({ ticker: p.ticker, tipoAtivo: p.tipoAtivo, quantidade: p.quantidade, custo: r2(p.custoTotal), porInstituicao: p.porInstituicao }))
    .sort((a, b) => a.ticker.localeCompare(b.ticker))
  const meses = apurarIR(ops, m, opc).filter((x) => x.mes.startsWith(String(ano)))
  const ganhosIsentos = meses.reduce((s, x) => s.plus(x.ganhoIsento), zero())
  const impostoDevido = meses.reduce((s, x) => s.plus(x.imposto), zero())
  const darfs = meses.reduce((s, x) => s.plus(x.darf), zero())
  const incompletos = meses.filter((x) => x.situacao === 'incompleta' || x.dependeDeIncompleto).length

  // Proventos: créditos efetivos no ano, agrupados por ativo e tipo
  const provPorId = new Map(proventos.map((p) => [p.id, p]))
  const agrup = new Map<string, ResumoProventosAno>()
  for (const r of recebimentos.filter((x) => x.data_recebimento.startsWith(String(ano)))) {
    const p = provPorId.get(r.provento_id)
    if (!p || p.status === 'cancelado') continue
    const k = `${p.ticker}|${p.tipo_provento}`
    const atual = agrup.get(k) ?? { ticker: p.ticker, tipo: p.tipo_provento, bruto: zero(), irrf: zero(), liquido: zero(), cnpj: p.cnpj_pagador ?? null }
    const liq = new Big(r.valor_bruto).minus(r.valor_irrf || 0).minus(r.outras_deducoes || 0)
    agrup.set(k, { ...atual, bruto: atual.bruto.plus(r.valor_bruto), irrf: atual.irrf.plus(r.valor_irrf || 0), liquido: atual.liquido.plus(liq) })
  }
  const provs = [...agrup.values()].sort((a, b) => a.ticker.localeCompare(b.ticker) || a.tipo.localeCompare(b.tipo))
  return {
    bens, meses, ganhosIsentos, impostoDevido, darfs, incompletos,
    dividendos: provs.filter((p) => p.tipo === 'dividendo'),
    jcp: provs.filter((p) => p.tipo === 'jcp'),
    rendimentosFii: provs.filter((p) => p.tipo === 'rendimento_fii'),
    outros: provs.filter((p) => !['dividendo', 'jcp', 'rendimento_fii'].includes(p.tipo)),
  }
}

/** CSV (separador ;) para abrir no Excel. Texto que começa com = + - @ é protegido. */
export function paraCSV(linhas: (string | number)[][]): string {
  const cel = (v: string | number) => {
    let s = typeof v === 'number' ? String(v).replace('.', ',') : v
    if (/^[=+\-@]/.test(s) && typeof v === 'string') s = `'${s}`
    return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  return '\uFEFF' + linhas.map((l) => l.map(cel).join(';')).join('\r\n')
}

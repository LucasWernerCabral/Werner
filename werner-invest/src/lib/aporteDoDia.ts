/**
 * Aporte do dia (v0.18.0, pedido do Lucas em 17/12/2026). Implementação: Claude · validar com o ChatGPT.
 * "Informo o valor de hoje e a plataforma monta a compra para o meu perfil": divide o valor entre as classes
 * para aproximar a carteira das metas (80 RF / 10 ações / 5 FII / 5 ETF), sem vender nada, e escolhe os
 * ativos por REGRAS FIXAS E PÚBLICAS (abaixo), com dados do último pregão coletado.
 *
 * É uma sugestão automática das regras que o Lucas aprovou, não recomendação de um analista ou gestor
 * autorizado pela CVM. Nada é executado: a compra é feita por ele no app da corretora.
 *
 * Método:
 *  1. Reserva de emergência informada e incompleta → o aporte completa a reserva primeiro (Tesouro Selic/liquidez diária).
 *  2. Valor de cada classe hoje = posições × preço do último pregão; renda fixa = saldo informado.
 *     O aporte cobre as classes abaixo da meta na proporção do que falta; a sobra segue as metas.
 *  3. Dentro de ações, FIIs e ETFs só entram ativos que passam em TODOS os filtros da classe (CRITERIOS),
 *     ordenados por uma nota simples (renda + estabilidade). Para diversificar, entre os 5 melhores vem antes
 *     o que você tem menos. Uma empresa só aparece uma vez (ITUB3/ITUB4 contam como Itaú).
 *  4. Quantidades inteiras (mercado fracionário: dá para comprar 1 ação). Taxa B3 0,030% incluída.
 *     Se a parte da classe não pagar 1 cota mas chegar a 60% do preço, completa com a renda fixa (arredondamento).
 *  5. O que não virar cota inteira vai para renda fixa, com o motivo.
 */
import { TAXA_B3_ESTIMADA } from './custos'

export const VERSAO_APORTE_DIA = 'aporte-dia-v1'
export type ClasseDia = 'rf' | 'acao' | 'fii' | 'etf'
export const CLASSES_DIA: ClasseDia[] = ['rf', 'acao', 'fii', 'etf']
export const ROTULO_CLASSE_DIA: Record<ClasseDia, string> = { rf: 'Renda fixa (Tesouro Selic)', acao: 'Ações', fii: 'Fundos imobiliários', etf: 'ETF de ações' }

export type IndicadorAporte = {
  ticker: string; tipo: string; nome: string; data: string; preco: number
  dy12m: number | null; anosProventos5a: number; mesesProventos12m: number
  vol1a: number | null; pregoes1a: number | null; queda3a: number | null; liquidez3m: number | null; inicioHistorico: string | null
}
export type PosicaoDia = { ticker: string; tipo: string; quantidade: number; custo: number }
export type EntradaAporteDia = {
  valor: number
  posicoes: PosicaoDia[]
  saldoRendaFixa: number | null
  reservaMeta: number | null
  reservaSaldo: number | null
  metas: Partial<Record<ClasseDia | 'bdr', number>>
  indicadores: IndicadorAporte[]
  taxaB3?: number
}
export type ItemDia = { classe: Exclude<ClasseDia, 'rf'>; ticker: string; nome: string; quantidade: number; preco: number; valor: number; taxa: number; porque: string[] }
export type LinhaDia = { classe: ClasseDia; meta: number; atual: number; pctAtual: number; destino: number; comprado: number; pctDepois: number }
export type ResultadoAporteDia = {
  valor: number
  reserva: number
  rendaFixa: number
  motivosRendaFixa: string[]
  itens: ItemDia[]
  classes: LinhaDia[]
  custos: number
  dataPrecos: string | null
  avisos: string[]
  candidatosPorClasse: Record<'acao' | 'fii' | 'etf', number>
}

type Filtro = { rotulo: string; ok: (i: IndicadorAporte) => boolean }
const n0 = (v: number | null | undefined) => (v === null || v === undefined || !Number.isFinite(v) ? null : v)
const anosDeHistorico = (i: IndicadorAporte) => (i.inicioHistorico ? (Date.parse(i.data) - Date.parse(i.inicioHistorico)) / (365.25 * 86_400_000) : 0)

/** ETFs de ações amplos e brasileiros (sem cripto, ouro, exterior ou renda fixa). */
export const ETFS_PERMITIDOS = ['DIVO11', 'BOVA11', 'BOVV11', 'ETDM11' /* ETDM11: ETF fictício da demonstração */]

/** Regras por classe: o ativo precisa passar em todas. Valores escolhidos para um perfil muito conservador, foco em renda. */
export const CRITERIOS: Record<'acao' | 'fii' | 'etf', Filtro[]> = {
  acao: [
    { rotulo: 'Negocia pelo menos R$ 20 milhões por dia (fácil de comprar e vender)', ok: (i) => (n0(i.liquidez3m) ?? 0) >= 20e6 },
    { rotulo: 'Pagou proventos em cada um dos últimos 5 anos', ok: (i) => i.anosProventos5a >= 5 },
    { rotulo: 'Dividendos dos últimos 12 meses entre 5% e 16% do preço (acima de 16% costuma ser pagamento extraordinário)', ok: (i) => { const d = n0(i.dy12m); return d !== null && d >= 5 && d <= 16 } },
    { rotulo: 'Oscilação (volatilidade) de até 30% ao ano', ok: (i) => { const v = n0(i.vol1a); return v !== null && v <= 30 } },
    { rotulo: 'Maior queda em 3 anos de no máximo 40%', ok: (i) => { const q = n0(i.queda3a); return q !== null && q >= -40 } },
    { rotulo: 'Pelo menos 3 anos de histórico de preços', ok: (i) => anosDeHistorico(i) >= 3 },
  ],
  fii: [
    { rotulo: 'Negocia pelo menos R$ 5 milhões por dia', ok: (i) => (n0(i.liquidez3m) ?? 0) >= 5e6 },
    { rotulo: 'Pagou rendimento em pelo menos 11 dos últimos 12 meses', ok: (i) => i.mesesProventos12m >= 11 },
    { rotulo: 'Rendimento dos últimos 12 meses entre 7% e 16% do preço', ok: (i) => { const d = n0(i.dy12m); return d !== null && d >= 7 && d <= 16 } },
    { rotulo: 'Oscilação de até 20% ao ano', ok: (i) => { const v = n0(i.vol1a); return v !== null && v <= 20 } },
    { rotulo: 'Maior queda em 3 anos de no máximo 30%', ok: (i) => { const q = n0(i.queda3a); return q !== null && q >= -30 } },
    { rotulo: 'Pelo menos 3 anos de histórico de preços', ok: (i) => anosDeHistorico(i) >= 3 },
  ],
  etf: [
    { rotulo: 'ETF amplo de ações brasileiras (DIVO11, BOVA11 ou BOVV11)', ok: (i) => ETFS_PERMITIDOS.includes(i.ticker) },
    { rotulo: 'Negocia pelo menos R$ 5 milhões por dia', ok: (i) => (n0(i.liquidez3m) ?? 0) >= 5e6 },
    { rotulo: 'Oscilação de até 30% ao ano', ok: (i) => { const v = n0(i.vol1a); return v !== null && v <= 30 } },
  ],
}

/** Nota 0–100: metade renda (dividendos até o teto da classe), metade estabilidade (menos oscilação). ETF: só estabilidade. */
export function nota(classe: 'acao' | 'fii' | 'etf', i: IndicadorAporte): number {
  const vol = n0(i.vol1a) ?? 99
  const limVol = classe === 'fii' ? 20 : 30
  const estab = Math.max(0, Math.min(1, 1 - vol / limVol))
  if (classe === 'etf') return Math.round(estab * 100)
  const teto = classe === 'fii' ? 13 : 10
  const renda = Math.max(0, Math.min(1, (n0(i.dy12m) ?? 0) / teto))
  return Math.round((renda * 0.5 + estab * 0.5) * 100)
}

const raiz = (t: string) => t.slice(0, 4)
const c2 = (v: number) => Math.round(v * 100) / 100
const fmt = (v: number, d = 1) => v.toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d })

function porque(classe: 'acao' | 'fii' | 'etf', i: IndicadorAporte): string[] {
  const r: string[] = []
  if (classe !== 'etf' && i.dy12m !== null) r.push(`pagou ${fmt(i.dy12m)}% do preço em ${classe === 'fii' ? 'rendimentos' : 'proventos'} nos últimos 12 meses`)
  if (classe === 'acao') r.push(`pagou proventos nos últimos ${i.anosProventos5a} anos`)
  if (classe === 'fii') r.push(`pagou em ${i.mesesProventos12m} dos últimos 12 meses`)
  if (i.vol1a !== null) r.push(`oscilação de ${fmt(i.vol1a, 0)}% ao ano`)
  if (i.queda3a !== null) r.push(`maior queda em 3 anos: ${fmt(i.queda3a, 0)}%`)
  if (classe === 'etf' && i.ticker === 'DIVO11') r.push('reúne as empresas que mais pagam dividendos na B3')
  if (classe === 'etf' && i.ticker !== 'DIVO11') r.push('reúne as maiores empresas da B3 (Ibovespa)')
  return r
}

/** Lista ordenada dos ativos aprovados na classe, já com a preferência por diversificar. */
export function candidatos(classe: 'acao' | 'fii' | 'etf', indicadores: IndicadorAporte[], valorNaCarteira: Record<string, number>): IndicadorAporte[] {
  const aprovados = indicadores
    .filter((i) => i.tipo === classe && i.preco > 0 && CRITERIOS[classe].every((f) => f.ok(i)))
    .sort((a, b) => nota(classe, b) - nota(classe, a) || a.ticker.localeCompare(b.ticker))
  const vistos = new Set<string>()
  const unicos = aprovados.filter((i) => (vistos.has(raiz(i.ticker)) ? false : (vistos.add(raiz(i.ticker)), true)))
  const topo = unicos.slice(0, 5).sort((a, b) => (valorNaCarteira[a.ticker] ?? 0) - (valorNaCarteira[b.ticker] ?? 0))
  return [...topo, ...unicos.slice(5)]
}

export function montarAporteDoDia(x: EntradaAporteDia): ResultadoAporteDia {
  const taxa = x.taxaB3 ?? TAXA_B3_ESTIMADA
  const avisos: string[] = []
  const valor = Math.max(0, c2(x.valor))
  const ind = new Map(x.indicadores.map((i) => [i.ticker, i]))
  const dataPrecos = x.indicadores.reduce<string | null>((m, i) => (m === null || i.data > m ? i.data : m), null)

  // 1. reserva de emergência
  let reserva = 0
  if (x.reservaMeta !== null && x.reservaSaldo !== null && x.reservaMeta > x.reservaSaldo) {
    reserva = c2(Math.min(valor, x.reservaMeta - x.reservaSaldo))
    avisos.push(`Sua reserva de emergência ainda não está completa: ${reserva === valor ? 'todo o valor' : 'parte do valor'} vai para ela primeiro (Tesouro Selic ou conta com liquidez diária). Uma gestora faria o mesmo: reserva antes de bolsa.`)
  }
  if (x.reservaMeta === null) avisos.push('Reserva de emergência não informada (Configurações). Antes de comprar ações, o ideal é ter de 6 a 12 meses de gastos guardados em renda fixa com liquidez diária.')
  let livre = c2(valor - reserva)

  // 2. divisão por classe
  const valorNaCarteira: Record<string, number> = {}
  const atual: Record<ClasseDia, number> = { rf: Math.max(0, x.saldoRendaFixa ?? 0), acao: 0, fii: 0, etf: 0 }
  for (const p of x.posicoes) {
    if (p.quantidade <= 0) continue
    const preco = ind.get(p.ticker)?.preco
    const v = preco ? p.quantidade * preco : p.custo
    valorNaCarteira[p.ticker] = v
    const c = (['acao', 'fii', 'etf'] as const).find((k) => k === p.tipo)
    if (c) atual[c] += v
  }
  if (x.saldoRendaFixa === null) avisos.push('Saldo de renda fixa não informado (Configurações): considerei zero.')
  const metasBrutas = { rf: x.metas.rf ?? 80, acao: x.metas.acao ?? 10, fii: x.metas.fii ?? 5, etf: x.metas.etf ?? 5 }
  const somaMetas = CLASSES_DIA.reduce((s, c) => s + metasBrutas[c], 0) || 100
  const meta = Object.fromEntries(CLASSES_DIA.map((c) => [c, (metasBrutas[c] / somaMetas) * 100])) as Record<ClasseDia, number>
  const totalAntes = CLASSES_DIA.reduce((s, c) => s + atual[c], 0)
  const totalDepois = totalAntes + livre
  const falta = Object.fromEntries(CLASSES_DIA.map((c) => [c, Math.max(0, (meta[c] / 100) * totalDepois - atual[c])])) as Record<ClasseDia, number>
  const somaFalta = CLASSES_DIA.reduce((s, c) => s + falta[c], 0)
  const destino = {} as Record<ClasseDia, number>
  for (const c of CLASSES_DIA) destino[c] = somaFalta > 0 ? Math.min(falta[c], (falta[c] / somaFalta) * livre) : 0
  const sobra = livre - CLASSES_DIA.reduce((s, c) => s + destino[c], 0)
  if (sobra > 0.005) for (const c of CLASSES_DIA) destino[c] += (meta[c] / 100) * sobra
  for (const c of CLASSES_DIA) destino[c] = c2(destino[c])

  // 3–4. ativos e quantidades
  const itens: ItemDia[] = []
  const motivosRendaFixa: string[] = []
  const comprado: Record<ClasseDia, number> = { rf: 0, acao: 0, fii: 0, etf: 0 }
  let rf = destino.rf
  const candidatosPorClasse = { acao: 0, fii: 0, etf: 0 }
  // classes menores primeiro dependem menos do arredondamento; ordem fixa para ser reproduzível
  for (const classe of ['acao', 'fii', 'etf'] as const) {
    const lista = candidatos(classe, x.indicadores, valorNaCarteira)
    candidatosPorClasse[classe] = lista.length
    let verba = destino[classe]
    if (verba <= 0) continue
    if (!lista.length) {
      motivosRendaFixa.push(`${ROTULO_CLASSE_DIA[classe]}: nenhum ativo passou em todos os filtros hoje; ${brl(verba)} ficam na renda fixa.`)
      rf += verba; continue
    }
    const custoUnit = (i: IndicadorAporte) => i.preco * (1 + taxa)
    // só os 5 melhores da classe; entre eles, os que cabem na parte do dia (cota inteira)
    const cabem = lista.slice(0, 5).filter((i) => custoUnit(i) <= verba + 1e-9)
    const k = Math.max(1, Math.min(3, Math.floor(verba / 300), cabem.length))
    const escolhidos = cabem.slice(0, k)
    const qtd = new Map<string, number>()
    for (const i of escolhidos) qtd.set(i.ticker, Math.max(1, Math.floor(verba / k / custoUnit(i))))
    let gasto = escolhidos.reduce((s, i) => s + (qtd.get(i.ticker) ?? 0) * custoUnit(i), 0)
    // garante que não passou da parte da classe (o "pelo menos 1" acima pode estourar quando k > 1)
    for (const i of [...escolhidos].sort((a, b) => b.preco - a.preco)) {
      while (gasto > verba + 1e-9 && (qtd.get(i.ticker) ?? 0) > 0) { qtd.set(i.ticker, (qtd.get(i.ticker) ?? 0) - 1); gasto -= custoUnit(i) }
    }
    // sobra da classe: mais cotas, do mais barato ao mais caro, enquanto couber
    for (const i of [...escolhidos].sort((a, b) => a.preco - b.preco)) {
      while (gasto + custoUnit(i) <= verba + 1e-9) { qtd.set(i.ticker, (qtd.get(i.ticker) ?? 0) + 1); gasto += custoUnit(i) }
    }
    // ainda sobrou: completa com os outros aprovados entre os 5 melhores que caibam (mais diversificação)
    for (const i of cabem) {
      if (escolhidos.length >= 3) break
      if (escolhidos.includes(i) || gasto + custoUnit(i) > verba + 1e-9) continue
      escolhidos.push(i); qtd.set(i.ticker, 0)
      while (gasto + custoUnit(i) <= verba + 1e-9) { qtd.set(i.ticker, (qtd.get(i.ticker) ?? 0) + 1); gasto += custoUnit(i) }
    }
    // nenhuma cota coube: arredonda para 1 cota do mais barato entre os 5 melhores se a parte cobrir 60% e a renda fixa pagar o resto
    if (!escolhidos.length) {
      const barato = lista.slice(0, 5).sort((a, b) => a.preco - b.preco)[0]
      const extra = c2(custoUnit(barato) - verba)
      if (verba >= 0.6 * custoUnit(barato) && extra <= rf) {
        qtd.set(barato.ticker, 1); rf -= extra; verba = custoUnit(barato)
        escolhidos.push(barato)
        motivosRendaFixa.push(`${ROTULO_CLASSE_DIA[classe]}: arredondado para 1 cota de ${barato.ticker}; ${brl(extra)} saíram da parte da renda fixa.`)
      } else {
        motivosRendaFixa.push(`${ROTULO_CLASSE_DIA[classe]}: ${brl(verba)} não compram 1 cota hoje (a mais barata entre as melhores, ${barato.ticker}, custa ${brl(barato.preco)}). O valor fica na renda fixa e a classe será priorizada nos próximos aportes.`)
        rf += verba; continue
      }
    }
    for (const i of escolhidos) {
      const q = qtd.get(i.ticker) ?? 0
      if (q <= 0) continue
      const bruto = c2(q * i.preco)
      const t = c2(bruto * taxa)
      itens.push({ classe, ticker: i.ticker, nome: i.nome, quantidade: q, preco: i.preco, valor: bruto, taxa: t, porque: porque(classe, i) })
      comprado[classe] += bruto + t
    }
    const resto = c2(verba - comprado[classe])
    if (resto > 0.009) { rf += resto; motivosRendaFixa.push(`${ROTULO_CLASSE_DIA[classe]}: sobra de ${brl(resto)} que não forma cota inteira foi para a renda fixa.`) }
  }
  rf = c2(rf)
  comprado.rf = rf
  livre = c2(livre)

  const totalFinal = totalAntes + livre
  const classes: LinhaDia[] = CLASSES_DIA.map((c) => ({
    classe: c, meta: c2(meta[c]), atual: c2(atual[c]), pctAtual: totalAntes > 0 ? c2((atual[c] / totalAntes) * 100) : 0,
    destino: destino[c], comprado: c2(comprado[c]), pctDepois: totalFinal > 0 ? c2(((atual[c] + comprado[c]) / totalFinal) * 100) : 0,
  }))
  if (dataPrecos) {
    const dias = (Date.now() - Date.parse(dataPrecos + 'T12:00:00Z')) / 86_400_000
    if (dias > 5) avisos.push(`Os preços são de ${dataPrecos.split('-').reverse().join('/')}: confira a cotação na hora da compra.`)
  }
  return {
    valor, reserva, rendaFixa: rf, motivosRendaFixa, itens, classes,
    custos: c2(itens.reduce((s, i) => s + i.taxa, 0)), dataPrecos, avisos, candidatosPorClasse,
  }
}

function brl(v: number) { return v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) }

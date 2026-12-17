/**
 * Simulador de aposentadoria pelo INSS (v0.19.0, pedido do Lucas em 17/12/2026). Implementação: Claude · validar com o ChatGPT.
 * Regras da Emenda Constitucional 103/2019 (reforma da Previdência) e valores de 2026. SIMULAÇÃO: não substitui
 * a contagem oficial do INSS (Meu INSS) nem a análise de um advogado previdenciário.
 *
 * Premissas (todas em reais de hoje):
 *  - Salários de contribuição corrigidos pelo INPC até o último mês publicado; limitados ao teto atual.
 *  - Média de TODOS os salários desde julho/1994 (art. 26 da EC 103). Descarte permitido (art. 26, § 6º): tira as
 *    contribuições mais baixas se aumentar o benefício, desde que o tempo mínimo da regra continue cumprido;
 *    o mês descartado deixa de contar também como tempo.
 *  - Desde 13/11/2019, mês com contribuição abaixo do salário mínimo não conta (a menos que seja complementado).
 *  - Plano simplificado (11%) e MEI (5%) contam só para a aposentadoria por idade.
 *  - Contribuições futuras: valor constante (em reais de hoje); salário mínimo e teto também constantes.
 *  - Tempo contado em meses (o INSS conta em dias); tempo especial, rural, militar etc. não entram automaticamente.
 */

export const VERSAO_APOSENTADORIA = 'inss-ec103-2026-v1'
export const SALARIO_MINIMO = 1621
export const TETO_INSS = 8475.55
/** Mês da reforma (EC 103 publicada em 13/11/2019): até outubro/2019 é "antes da reforma". */
const REFORMA = 2019 * 12 + 10 // índice de novembro/2019

/** Salário mínimo nacional por ano (para a regra do mês abaixo do mínimo, só a partir de 11/2019). */
const SM_ANO: Record<number, number> = { 2019: 998, 2020: 1045, 2021: 1100, 2022: 1212, 2023: 1320, 2024: 1412, 2025: 1518, 2026: 1621 }
export function salarioMinimoDoMes(m: number): number {
  const ano = Math.floor(m / 12), mes = (m % 12) + 1
  if (ano === 2020 && mes === 1) return 1039
  if (ano === 2023 && mes <= 4) return 1302
  return SM_ANO[ano] ?? (ano > 2026 ? SALARIO_MINIMO : 0)
}

export type Sexo = 'M' | 'F'
export type CategoriaPlano = 'clt' | 'individual' | 'simplificado' | 'mei' | 'nenhum'
export const ROTULO_CATEGORIA: Record<CategoriaPlano, string> = {
  clt: 'Carteira assinada (CLT)', individual: 'Autônomo ou facultativo (20%)', simplificado: 'Plano simplificado (11% do mínimo)',
  mei: 'MEI (5% do mínimo)', nenhum: 'Não contribuir mais',
}
export type Contribuicao = { competencia: string /* AAAA-MM */; valor: number; categoria?: 'normal' | 'simplificado'; corrigido?: boolean }
export type Inpc = { competencia: string; pct: number }

export const mesIdx = (c: string) => { const [a, m] = c.split('-').map(Number); return a * 12 + (m - 1) }
export const mesStr = (i: number) => `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}`
export const mesBr = (i: number) => `${String((i % 12) + 1).padStart(2, '0')}/${Math.floor(i / 12)}`

/** Contribuição mensal do próprio bolso para cada categoria (CLT: tabela progressiva 2026 do empregado). */
export function custoMensal(cat: CategoriaPlano, salario: number): number {
  const s = Math.min(Math.max(salario, SALARIO_MINIMO), TETO_INSS)
  switch (cat) {
    case 'clt': {
      const faixas: [number, number][] = [[1621, 0.075], [2902.84, 0.09], [4354.27, 0.12], [TETO_INSS, 0.14]]
      let ant = 0, t = 0
      for (const [lim, al] of faixas) { if (s > ant) t += (Math.min(s, lim) - ant) * al; ant = lim }
      return Math.round(t * 100) / 100
    }
    case 'individual': return Math.round(s * 0.2 * 100) / 100
    case 'simplificado': return Math.round(SALARIO_MINIMO * 0.11 * 100) / 100
    case 'mei': return Math.round(SALARIO_MINIMO * 0.05 * 100) / 100
    default: return 0
  }
}
export function salarioDoPlano(cat: CategoriaPlano, salario: number | null): number {
  if (cat === 'nenhum') return 0
  if (cat === 'simplificado' || cat === 'mei') return SALARIO_MINIMO
  return Math.min(Math.max(salario ?? SALARIO_MINIMO, SALARIO_MINIMO), TETO_INSS)
}

// ---------------------------------------------------------------- histórico
export type Historico = {
  meses: Map<number, { valor: number; corrigido: number; simplificado: boolean }> // só meses que contam
  abaixoMinimo: { mes: number; valor: number; falta: number }[]
  lacunas: { de: number; ate: number }[]
  primeiro: number | null; ultimo: number | null
  semInpc: boolean
}

/** Consolida as contribuições por mês (soma de vínculos simultâneos), corrige pelo INPC e marca o que não conta. */
export function consolidar(contribs: Contribuicao[], inpc: Inpc[]): Historico {
  const porMes = new Map<number, { nominal: number; hoje: number; simp: boolean; normal: boolean }>()
  for (const c of contribs) {
    if (!(c.valor >= 0) || !/^\d{4}-\d{2}$/.test(c.competencia)) continue
    const i = mesIdx(c.competencia)
    const x = porMes.get(i) ?? { nominal: 0, hoje: 0, simp: false, normal: false }
    if (c.corrigido) x.hoje += c.valor; else x.nominal += c.valor
    if (c.categoria === 'simplificado') x.simp = true; else x.normal = true
    porMes.set(i, x)
  }
  // índice acumulado do INPC: fator(m) = produto das variações dos meses seguintes até o último publicado
  const taxas = new Map(inpc.map((x) => [mesIdx(x.competencia), x.pct]))
  const ultimoInpc = inpc.length ? Math.max(...inpc.map((x) => mesIdx(x.competencia))) : null
  const fatorDe = new Map<number, number>()
  if (ultimoInpc !== null) {
    let f = 1
    for (let m = ultimoInpc; m >= 1994 * 12 + 6; m--) { fatorDe.set(m, f); f *= 1 + (taxas.get(m) ?? 0) / 100 }
  }
  const meses: Historico['meses'] = new Map()
  const abaixoMinimo: Historico['abaixoMinimo'] = []
  for (const [m, x] of [...porMes.entries()].sort((a, b) => a[0] - b[0])) {
    const minimo = m >= REFORMA ? salarioMinimoDoMes(m) : 0
    if (x.hoje === 0 && minimo > 0 && x.nominal < minimo - 0.005) { abaixoMinimo.push({ mes: m, valor: x.nominal, falta: Math.round((minimo - x.nominal) * 100) / 100 }); continue }
    const fator = m < 1994 * 12 + 6 ? 0 : ultimoInpc === null ? 1 : (fatorDe.get(Math.min(m, ultimoInpc)) ?? 1)
    const corrigido = Math.min(x.nominal * fator + x.hoje, TETO_INSS)
    meses.set(m, { valor: x.nominal + x.hoje, corrigido, simplificado: x.simp && !x.normal })
  }
  const lista = [...meses.keys()].sort((a, b) => a - b)
  const lacunas: Historico['lacunas'] = []
  for (let k = 1; k < lista.length; k++) if (lista[k] - lista[k - 1] > 1) lacunas.push({ de: lista[k - 1] + 1, ate: lista[k] - 1 })
  return { meses, abaixoMinimo, lacunas, primeiro: lista[0] ?? null, ultimo: lista[lista.length - 1] ?? null, semInpc: ultimoInpc === null }
}

// ---------------------------------------------------------------- regras
export type IdRegra = 'pontos' | 'idade_progressiva' | 'pedagio_50' | 'pedagio_100' | 'idade_transicao' | 'idade_permanente'
export const ROTULO_REGRA: Record<IdRegra, { nome: string; resumo: (s: Sexo) => string }> = {
  pontos: { nome: 'Regra de pontos', resumo: (s) => s === 'M' ? 'idade + tempo de contribuição somando 103 pontos em 2026 (sobe 1 por ano até 105), com 35 anos de contribuição' : 'idade + tempo somando 93 pontos em 2026 (sobe 1 por ano até 100), com 30 anos de contribuição' },
  idade_progressiva: { nome: 'Idade mínima progressiva', resumo: (s) => s === 'M' ? '64 anos e meio em 2026 (65 a partir de 2027) e 35 anos de contribuição' : '59 anos e meio em 2026 (sobe meio ano por ano até 62) e 30 anos de contribuição' },
  pedagio_50: { nome: 'Pedágio de 50%', resumo: (s) => `para quem estava a menos de 2 anos de completar ${s === 'M' ? 35 : 30} anos de contribuição em 13/11/2019; usa o fator previdenciário` },
  pedagio_100: { nome: 'Pedágio de 100%', resumo: (s) => `${s === 'M' ? '60' : '57'} anos de idade, ${s === 'M' ? 35 : 30} anos de contribuição e mais o tempo que faltava em 13/11/2019; benefício de 100% da média` },
  idade_transicao: { nome: 'Aposentadoria por idade', resumo: (s) => s === 'M' ? '65 anos e 15 anos de contribuição (para quem já contribuía antes da reforma)' : '62 anos e 15 anos de contribuição' },
  idade_permanente: { nome: 'Regra permanente por idade', resumo: (s) => s === 'M' ? '65 anos e 20 anos de contribuição (quem começou depois da reforma)' : '62 anos e 15 anos de contribuição' },
}

const pontosExigidos = (ano: number, s: Sexo) => (s === 'M' ? Math.min(105, 96 + Math.max(0, ano - 2019)) : Math.min(100, 86 + Math.max(0, ano - 2019)))
const idadeProgressiva = (ano: number, s: Sexo) => (s === 'M' ? Math.min(65, 61 + 0.5 * Math.max(0, ano - 2019)) : Math.min(62, 56 + 0.5 * Math.max(0, ano - 2019)))

/** Coeficiente da EC 103: 60% + 2% por ano completo acima de 20 (homem) ou 15 (mulher). */
export const coeficiente = (meses: number, s: Sexo) => 60 + 2 * Math.max(0, Math.floor(meses / 12) - (s === 'M' ? 20 : 15))

export type ResultadoRegra = {
  regra: IdRegra; aplicavel: boolean; motivo?: string
  mes: number | null; idadeAnos: number | null; tempoMeses: number | null
  media: number | null; coef: number | null; beneficio: number | null; descartados: number
  beneficioSemDescarte: number | null
}

type Estado = { salarios: number[]; tempoNormal: number; tempoIdade: number }

/** Melhor benefício com descarte das menores contribuições, sem deixar o tempo abaixo do mínimo da regra. */
export function beneficioComDescarte(salarios: number[], tempo: number, minimo: number, s: Sexo, coefFixo?: number) {
  const ord = [...salarios].sort((a, b) => b - a)
  const pref = [0]; for (const v of ord) pref.push(pref[pref.length - 1] + v)
  const calc = (manter: number) => {
    const t = tempo - (ord.length - manter)
    const media = manter > 0 ? pref[manter] / manter : SALARIO_MINIMO
    const coef = coefFixo ?? coeficiente(t, s)
    return { media, coef, beneficio: Math.min(Math.max(media * coef / 100, SALARIO_MINIMO), TETO_INSS), descartados: ord.length - manter }
  }
  const sem = calc(ord.length)
  let melhor = sem
  for (let manter = ord.length - 1; manter >= 1 && tempo - (ord.length - manter) >= minimo; manter--) {
    const r = calc(manter)
    if (r.beneficio > melhor.beneficio + 0.005) melhor = r
  }
  return { ...melhor, beneficioSemDescarte: sem.beneficio }
}

export type EntradaSimulacao = {
  nascimento: string // AAAA-MM-DD
  sexo: Sexo
  historico: Historico
  hoje: string // AAAA-MM
  categoria: CategoriaPlano
  salario: number | null
  idadeMaxima?: number
}
export type Cenario = { categoria: CategoriaPlano; salario: number; custoMensal: number; regras: ResultadoRegra[]; melhor: ResultadoRegra | null; custoAte: number | null }

export function simular(x: EntradaSimulacao): Cenario {
  const [na, nm, nd] = x.nascimento.split('-').map(Number)
  const nasc = na * 12 + (nm - 1) + (nd > 1 ? 1 : 0) // completa a idade no mês seguinte ao aniversário, se não nasceu no dia 1
  const s = x.sexo
  const h = x.historico
  const tempoMin = s === 'M' ? 420 : 360
  const antes = [...h.meses.keys()].some((m) => m < REFORMA)
  const t2019 = [...h.meses.entries()].filter(([m, v]) => m < REFORMA && !v.simplificado).length
  const hoje = mesIdx(x.hoje)
  const inicioFuturo = Math.max(hoje, (h.ultimo ?? hoje - 1) + 1)
  const salario = salarioDoPlano(x.categoria, x.salario)
  const futuroSimp = x.categoria === 'simplificado' || x.categoria === 'mei'
  const fim = nasc + (x.idadeMaxima ?? 80) * 12

  // estado até o mês anterior ao início das contribuições futuras
  const est: Estado = { salarios: [], tempoNormal: 0, tempoIdade: 0 }
  const passado = [...h.meses.entries()].sort((a, b) => a[0] - b[0])
  for (const [m, v] of passado) {
    est.tempoIdade++
    if (!v.simplificado) est.tempoNormal++
    if (m >= 1994 * 12 + 6) est.salarios.push(v.corrigido)
  }
  const res = new Map<IdRegra, ResultadoRegra>()
  const vazio = (regra: IdRegra, aplicavel: boolean, motivo?: string): ResultadoRegra =>
    ({ regra, aplicavel, motivo, mes: null, idadeAnos: null, tempoMeses: null, media: null, coef: null, beneficio: null, descartados: 0, beneficioSemDescarte: null })
  const regras: IdRegra[] = ['pontos', 'idade_progressiva', 'pedagio_50', 'pedagio_100', 'idade_transicao', 'idade_permanente']
  const exigePed50 = s === 'M' ? 396 : 336 // 33 / 28 anos em 13/11/2019
  for (const r of regras) {
    if (r === 'idade_permanente' ? antes : !antes) res.set(r, vazio(r, false, r === 'idade_permanente' ? 'Você já contribuía antes da reforma: valem as regras de transição.' : 'Só para quem já contribuía antes de 13/11/2019.'))
    else if (r === 'pedagio_50' && t2019 < exigePed50) res.set(r, vazio(r, false, `Em 13/11/2019 você tinha ${Math.floor(t2019 / 12)} anos de contribuição; a regra exige ${exigePed50 / 12}.`))
    else res.set(r, vazio(r, true))
  }
  const pendentes = () => regras.filter((r) => res.get(r)!.aplicavel && res.get(r)!.mes === null)
  const fechar = (r: IdRegra, m: number, tempo: number, minimo: number, coefFixo?: number) => {
    const b = beneficioComDescarte(est.salarios, tempo, minimo, s, coefFixo)
    res.set(r, { ...res.get(r)!, mes: m, idadeAnos: Math.floor((m - nasc) / 12), tempoMeses: tempo, media: round2(b.media), coef: b.coef,
      beneficio: round2(b.beneficio), descartados: b.descartados, beneficioSemDescarte: round2(b.beneficioSemDescarte) })
  }
  for (let m = inicioFuturo - 1; m <= fim && pendentes().length; m++) {
    if (m >= inicioFuturo && salario > 0) {
      est.tempoIdade++
      if (!futuroSimp) est.tempoNormal++
      est.salarios.push(salario)
    }
    const idade = (m - nasc) / 12
    const ano = Math.floor(m / 12)
    for (const r of pendentes()) {
      if (r === 'pontos' && est.tempoNormal >= tempoMin && idade + est.tempoNormal / 12 >= pontosExigidos(ano, s) - 1e-9) fechar(r, m, est.tempoNormal, tempoMin)
      if (r === 'idade_progressiva' && est.tempoNormal >= tempoMin && idade >= idadeProgressiva(ano, s) - 1e-9) fechar(r, m, est.tempoNormal, tempoMin)
      if (r === 'pedagio_100') { const exig = tempoMin + Math.max(0, tempoMin - t2019); if (idade >= (s === 'M' ? 60 : 57) && est.tempoNormal >= exig) fechar(r, m, est.tempoNormal, exig, 100) }
      if (r === 'pedagio_50') { const exig = tempoMin + Math.ceil(Math.max(0, tempoMin - t2019) / 2); if (est.tempoNormal >= exig) { fechar(r, m, est.tempoNormal, exig); const x2 = res.get(r)!; res.set(r, { ...x2, beneficio: null, coef: null, motivo: 'Valor depende do fator previdenciário (idade e expectativa de vida): confira no Meu INSS.' }) } }
      if (r === 'idade_transicao' && est.tempoIdade >= 180 && idade >= (s === 'M' ? 65 : 62)) fechar(r, m, est.tempoIdade, 180)
      if (r === 'idade_permanente' && est.tempoIdade >= (s === 'M' ? 240 : 180) && idade >= (s === 'M' ? 65 : 62)) fechar(r, m, est.tempoIdade, s === 'M' ? 240 : 180)
    }
  }
  for (const r of pendentes()) res.set(r, { ...res.get(r)!, motivo: `Não alcançada até os ${x.idadeMaxima ?? 80} anos com este plano.` })
  const lista = regras.map((r) => res.get(r)!)
  const melhor = lista.filter((r) => r.mes !== null && r.beneficio !== null).sort((a, b) => a.mes! - b.mes! || b.beneficio! - a.beneficio!)[0] ?? null
  const cm = custoMensal(x.categoria, salario)
  return { categoria: x.categoria, salario, custoMensal: cm, regras: lista, melhor, custoAte: melhor ? round2(cm * Math.max(0, melhor.mes! - inicioFuturo + 1)) : null }
}

const round2 = (v: number) => Math.round(v * 100) / 100

/** Menor salário de contribuição (autônomo/facultativo, 20%) para a regra mais cedo pagar pelo menos a renda desejada. */
export function salarioParaRenda(base: Omit<EntradaSimulacao, 'categoria' | 'salario'>, renda: number): { salario: number; cenario: Cenario } | null {
  const teste = (sal: number) => simular({ ...base, categoria: 'individual', salario: sal })
  const max = teste(TETO_INSS)
  if (!max.melhor || (max.melhor.beneficio ?? 0) < renda) return null
  let lo = SALARIO_MINIMO, hi = TETO_INSS
  if ((teste(lo).melhor?.beneficio ?? 0) >= renda) return { salario: lo, cenario: teste(lo) }
  for (let k = 0; k < 30 && hi - lo > 1; k++) { const mid = (lo + hi) / 2; if ((teste(mid).melhor?.beneficio ?? 0) >= renda) hi = mid; else lo = mid }
  const sal = Math.ceil(hi)
  return { salario: sal, cenario: teste(sal) }
}

// ---------------------------------------------------------------- previdência privada (complemento)
export type Complemento = { falta: number; capitalNecessario: number; saldoProjetado: number; aporteExtra: number; meses: number }
/** Quanto juntar para completar a renda: renda vitalícia até idadeFim, rendimento real constante. */
export function complemento(falta: number, mesesAteApos: number, mesesDeRenda: number, saldo: number, aporteMensal: number, retornoRealAa: number): Complemento {
  const r = Math.pow(1 + retornoRealAa / 100, 1 / 12) - 1
  const anuidade = (n: number) => (r === 0 ? n : (1 - Math.pow(1 + r, -n)) / r)
  const acum = (n: number) => (r === 0 ? n : (Math.pow(1 + r, n) - 1) / r)
  const n = Math.max(0, mesesAteApos)
  const capital = Math.max(0, falta) * anuidade(Math.max(1, mesesDeRenda))
  const proj = saldo * Math.pow(1 + r, n) + aporteMensal * acum(n)
  const extra = capital > proj && n > 0 ? (capital - proj) / acum(n) : 0
  return { falta: round2(Math.max(0, falta)), capitalNecessario: round2(capital), saldoProjetado: round2(proj), aporteExtra: round2(extra), meses: n }
}

// ---------------------------------------------------------------- extrato CNIS
/** Salário mínimo anual antes da reforma (para recolhimentos de MEI e plano simplificado, que contam pelo mínimo). */
const SM_ANTIGO: Record<number, number> = { 2009: 465, 2010: 510, 2011: 545, 2012: 622, 2013: 678, 2014: 724, 2015: 788, 2016: 880, 2017: 937, 2018: 954 }
const minimoHistorico = (m: number) => salarioMinimoDoMes(m) || SM_ANTIGO[Math.floor(m / 12)] || SALARIO_MINIMO

/**
 * Lê o texto do extrato CNIS (Meu INSS → Extrato de Contribuição), linha a linha. Cada "MM/AAAA" abre um trecho até
 * o próximo "MM/AAAA" da linha:
 *  - remunerações de vínculo (empregado, cooperativa): o valor é o último "1.234,56" do trecho;
 *  - recolhimentos (autônomo/facultativo), com data de pagamento: o maior valor do trecho (salário > contribuição);
 *  - recolhimento de MEI (IREC-MEI) ou plano simplificado (IREC-LC123): conta pelo salário mínimo do mês, só para idade.
 * Vínculos no mesmo mês somam (atividades concomitantes).
 */
export function lerCnis(texto: string): { contribuicoes: Contribuicao[]; linhas: number } {
  const comp = /(?<![\d/.])(\d{2})\/(\d{4})(?![\d/])/g
  const valorRe = /(?<![\d.,/])\d{1,3}(?:\.\d{3})*,\d{2}(?![\d])/g
  const num = (v: string) => Number(v.replace(/\./g, '').replace(',', '.'))
  const porMes = new Map<string, { valor: number; simp: boolean; normal: boolean }>()
  let linhas = 0
  for (const linha of texto.split(/\r?\n/)) {
    const marcas = [...linha.matchAll(comp)].filter((g) => Number(g[1]) >= 1 && Number(g[1]) <= 12 && Number(g[2]) >= 1950 && Number(g[2]) <= 2100)
    marcas.forEach((g, k) => {
      const trecho = linha.slice(g.index! + g[0].length, k + 1 < marcas.length ? marcas[k + 1].index : linha.length)
      const valores = [...trecho.matchAll(valorRe)].map((x) => num(x[0]))
      const mes = Number(g[2]) * 12 + Number(g[1]) - 1
      const chave = `${g[2]}-${g[1]}`
      const simplificado = /IREC-(MEI|LC123)/.test(trecho)
      let valor: number | null = null
      if (simplificado) valor = minimoHistorico(mes)
      else if (!valores.length) return
      else if (/^\s*\d{2}\/\d{2}\/\d{4}/.test(trecho)) valor = Math.max(...valores)
      else valor = valores[valores.length - 1]
      const x = porMes.get(chave) ?? { valor: 0, simp: false, normal: false }
      x.valor += valor
      if (simplificado) x.simp = true; else x.normal = true
      porMes.set(chave, x)
      linhas++
    })
  }
  return {
    contribuicoes: [...porMes.entries()].sort().map(([competencia, x]) => ({ competencia, valor: round2(x.valor), ...(x.simp && !x.normal ? { categoria: 'simplificado' as const } : {}) })),
    linhas,
  }
}

// ---------------------------------------------------------------- "pulo do gato"
export type Dica = { titulo: string; texto: string; ganho?: string }
export function dicas(h: Historico, c: Cenario, sexo: Sexo): Dica[] {
  const out: Dica[] = []
  if (c.melhor && c.melhor.descartados > 0 && c.melhor.beneficioSemDescarte !== null && c.melhor.beneficio !== null)
    out.push({ titulo: 'Descarte das contribuições mais baixas', ganho: `+${brl(c.melhor.beneficio - c.melhor.beneficioSemDescarte)}/mês`,
      texto: `A reforma permite tirar da média as contribuições que a puxam para baixo, desde que o tempo mínimo continue cumprido. Descartando ${c.melhor.descartados} meses, o benefício sobe. O INSS deve aplicar o melhor descarte, mas confira no pedido.` })
  if (h.abaixoMinimo.length)
    out.push({ titulo: `${h.abaixoMinimo.length} meses abaixo do salário mínimo não estão contando`, ganho: `+${h.abaixoMinimo.length} meses de tempo`,
      texto: `Desde a reforma, mês com contribuição menor que o mínimo só conta se for complementado (ou agrupado). Falta somar ${brl(h.abaixoMinimo.reduce((a, b) => a + b.falta, 0))} em salário de contribuição; o Meu INSS gera a guia de complemento (a alíquota depende da sua categoria). Primeiros meses: ${h.abaixoMinimo.slice(0, 4).map((x) => mesBr(x.mes)).join(', ')}.` })
  const lac = h.lacunas.filter((l) => l.ate - l.de + 1 >= 2)
  if (lac.length)
    out.push({ titulo: 'Buracos no extrato', texto: `Há ${lac.length} períodos sem contribuição entre a primeira e a última (ex.: ${lac.slice(0, 3).map((l) => `${mesBr(l.de)} a ${mesBr(l.ate)}`).join('; ')}). Se você trabalhou nesses meses com carteira assinada, peça a correção do CNIS com a carteira de trabalho, holerites ou FGTS: cada mês recuperado antecipa a aposentadoria.` })
  out.push({ titulo: 'Tempos que costumam ficar de fora', texto: 'Serviço militar obrigatório, trabalho rural antes de 1991, aluno-aprendiz em escola técnica, tempo em regime próprio (servidor público) e atividade insalubre ou perigosa (tempo especial, que vale mais) contam para a aposentadoria se forem comprovados. Vale levantar documentos.' })
  const reg = c.regras.filter((r) => r.mes !== null && r.beneficio !== null).sort((a, b) => a.mes! - b.mes!)
  if (reg.length > 1) {
    const [a, b] = reg
    if (b.beneficio! > a.beneficio! + 50)
      out.push({ titulo: 'Esperar pode compensar', texto: `Pela ${ROTULO_REGRA[a.regra].nome.toLowerCase()} você se aposenta em ${mesBr(a.mes!)} com ${brl(a.beneficio!)}; pela ${ROTULO_REGRA[b.regra].nome.toLowerCase()}, em ${mesBr(b.mes!)} com ${brl(b.beneficio!)}. Compare a diferença mensal com os meses a mais.` })
  }
  if (c.categoria === 'simplificado' || c.categoria === 'mei')
    out.push({ titulo: 'Plano de 11% ou MEI só aposentam por idade', texto: `Com ${c.categoria === 'mei' ? 'o MEI' : 'o plano simplificado'} cada mês entra na média pelo salário mínimo e só conta para a aposentadoria por idade (${sexo === 'M' ? '65' : '62'} anos). Para usar a regra de pontos ou da idade progressiva é preciso complementar para 20%.` })
  const parar = c.categoria === 'nenhum' && c.melhor
  if (parar) out.push({ titulo: 'Parar de contribuir tem um preço escondido', texto: 'Sem contribuir, depois de 12 meses (às vezes 24 ou 36) você perde a qualidade de segurado: fica sem auxílio por doença, aposentadoria por invalidez e pensão para a família. Se for parar, considere pelo menos o plano simplificado.' })
  out.push({ titulo: 'PGBL reduz o imposto de renda', texto: 'Quem faz a declaração completa e contribui para o INSS pode deduzir até 12% da renda tributável com aportes em PGBL. O imposto volta a ser cobrado no resgate, mas o dinheiro rende antes disso; na tabela regressiva, depois de 10 anos a alíquota cai para 10%.' })
  return out
}

function brl(v: number) { return v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) }

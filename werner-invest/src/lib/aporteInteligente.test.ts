// Aporte Inteligente: dados SINTÉTICOS (só para teste).
import { describe, expect, it } from 'vitest'
import { PARAMETROS_APORTE_PADRAO, elegibilidade, simularAporteInteligente, type EntradaAporteInteligente } from './aporteInteligente'
import { PARAMETROS_COMPAT_PADRAO, type AtivoMercado, type EntradaCompat, type ResultadoCompat, type Serie } from './compatibilidade'
import { METAS_PADRAO } from './aporte'
import type { ResultadoScore, Subscore } from './score'

function serie(n: number, f: (i: number) => number): Serie {
  const datas: string[] = [], precos: number[] = []
  const d = new Date('2023-01-02T12:00:00Z')
  while (datas.length < n) {
    if (d.getUTCDay() !== 0 && d.getUTCDay() !== 6) { datas.push(d.toISOString().slice(0, 10)); precos.push(f(datas.length)) }
    d.setUTCDate(d.getUTCDate() + 1)
  }
  return { datas, precos }
}
const ULTIMO = serie(300, () => 1).datas.at(-1)!
const sub = (tipo: Subscore['tipo'], score: number): Subscore => ({
  tipo, score, cobertura: 100, pontuacao_maxima_possivel: score, situacao: 'definitivo', classificacao_matematica: 'alta', classificacao: 'alta', elegivel_ranking: true,
  componentes: [], impedimentos: [], motivos: [],
})
const score = (ticker: string, werner = 85, extra: Partial<ResultadoScore> = {}): ResultadoScore => ({
  ticker, data_referencia: ULTIMO, versao_metodologia: 'score-v2.1', score: werner, cobertura: 95, pontuacao_maxima_possivel: 90, situacao: 'definitivo',
  classificacao: 'alta', classificacao_matematica: 'alta', elegivel_ranking: true, categoria_contabil: 'nao_financeira', impedimentos: [], motivos: [],
  componentes: { criterios: {}, indicadores: {} },
  subscores: { dividend: sub('dividend', 80), stability: sub('stability', 80), safety: sub('safety', 85) }, ...extra,
})
const a = (i: number) => 20 * Math.exp(0.01 * (i % 2 ? 1 : -1) + 0.0001 * i)
const b = (i: number) => 20 * Math.exp(0.01 * (i % 3 ? 1 : -1.5))
const c = (i: number) => 20 * Math.exp(0.01 * (i % 2 ? -1 : 1))
const ativo = (t: string, cnpj: string, setor: string, grupo: string, preco: number, f: (i: number) => number): AtivoMercado =>
  ({ ticker: t, tipo: 'acao', cnpj, setor, grupo, preco, dataPreco: ULTIMO, serie: serie(300, f) })
const mercado: Record<string, AtivoMercado> = {
  AAAA3: ativo('AAAA3', '1', 'Energia', 'G1', 20, a),
  BBBB3: ativo('BBBB3', '2', 'Saneamento', 'G2', 25, b),
  CCCC3: ativo('CCCC3', '3', 'Bancos', 'G3', 10, c),
  DDDD3: ativo('DDDD3', '4', 'Seguros', 'G4', 15, b),
}
const base = (x: Partial<EntradaCompat> = {}): EntradaCompat => ({
  posicoes: [{ ticker: 'AAAA3', tipo: 'acao', quantidade: 600, custo: 11000 }], mercado, saldoRendaFixa: 100000, reservaSaldo: 20000, reservaMeta: 20000,
  metas: METAS_PADRAO, toleranciaClasse: 5, aporte: 500, origem: 'novo', params: PARAMETROS_COMPAT_PADRAO, ultimoPregao: ULTIMO, ...x,
})
const entrada = (x: Partial<EntradaAporteInteligente> = {}, b: Partial<EntradaCompat> = {}): EntradaAporteInteligente => ({
  base: base(b), candidatos: [score('BBBB3', 88), score('CCCC3', 90), score('DDDD3', 82)], gruposRadar: {}, reservasClasses: {}, proventosDisponiveis: 0, divergencias: [],
  confirmaRessalvas: false, params: PARAMETROS_APORTE_PADRAO, ...x,
})

describe('Aporte Inteligente — etapa 1 (validação financeira)', () => {
  it('reserva abaixo da meta: prioriza a reserva e não seleciona renda variável', () => {
    const s = simularAporteInteligente(entrada({}, { reservaSaldo: 19800 }))
    expect(s.resultado).toBe('priorizar_reserva')
    expect([s.reserva, s.rendaFixa]).toEqual([200, 300])
    expect(s.itens).toEqual([])
  })
  it('dados incompletos, divergentes ou aporte indisponível: não comprar (resultado válido)', () => {
    expect(simularAporteInteligente(entrada({}, { saldoRendaFixa: null })).resultado).toBe('nao_comprar')
    expect(simularAporteInteligente(entrada({ divergencias: ['custódia de AAAA3'] })).resultado).toBe('nao_comprar')
    expect(simularAporteInteligente(entrada({}, { aporte: 0 })).resultado).toBe('nao_comprar')
  })
  it('cotação desatualizada na carteira: renda variável suspensa, valor de ações acumulado em renda fixa', () => {
    const velho = { ...mercado, AAAA3: { ...mercado.AAAA3, dataPreco: '2024-01-02' } }
    const s = simularAporteInteligente(entrada({}, { mercado: velho }))
    expect(s.resultado).toBe('aportar_rf')
    expect(s.avisos.some((x) => x.includes('suspensa'))).toBe(true)
    expect(s.justificativa[0]).toMatch(/suspensa/)
  })
  it('sempre marcado como simulação experimental', () => {
    expect(simularAporteInteligente(entrada()).avisos[0]).toMatch(/experimental/)
  })
})

describe('Aporte Inteligente — rebalanceamento e seleção', () => {
  it('ações abaixo da meta: escolhe um ativo pela ordem (grupo Dividendos + Estabilidade antes do Werner)', () => {
    // carteira: 12 mil em ações (AAAA3) + 100 mil RF → ações ~10,7%: acima da meta, sem orçamento
    const acima = simularAporteInteligente(entrada())
    expect(acima.orcamentoAcoes).toBe(0)
    expect(acima.resultado).toBe('aportar_rf')
    // RF maior → ações abaixo da meta
    const s = simularAporteInteligente(entrada({ gruposRadar: { DDDD3: ['dividendos_estabilidade'] }, confirmaRessalvas: true }, { saldoRendaFixa: 200000 }))
    expect(s.orcamentoAcoes).toBeGreaterThan(100)  // parte do aporte, proporcional ao que falta em cada classe
    expect(s.resultado === 'um_ativo' || s.resultado === 'dois_ativos').toBe(true)
    expect(s.itens[0].ticker).toBe('DDDD3')
    expect(s.custos).toBeGreaterThan(0)
    expect(s.distanciaDepois!).toBeLessThan(s.distanciaSoRf!)
  })
  it('FIIs e ETFs sem metodologia: valor acumulado em renda fixa, sem seleção automática', () => {
    const s = simularAporteInteligente(entrada({}, { saldoRendaFixa: 200000 }))
    expect(s.acumuladoDepois.fii).toBeGreaterThan(0)
    expect(s.justificativa.some((x) => x.includes('sem metodologia própria'))).toBe(true)
  })
  it('valor que não compra uma unidade: fica acumulado para ações; usa o acumulado no mês seguinte', () => {
    const caro = { ...mercado, BBBB3: { ...mercado.BBBB3, preco: 900 }, CCCC3: { ...mercado.CCCC3, preco: 900 }, DDDD3: { ...mercado.DDDD3, preco: 900 } }
    const s1 = simularAporteInteligente(entrada({}, { saldoRendaFixa: 200000, mercado: caro }))
    expect(s1.resultado).toBe('aportar_rf')
    expect(s1.acumuladoDepois.acao).toBe(s1.orcamentoAcoes)
    const s2 = simularAporteInteligente(entrada({ reservasClasses: { acao: 900 }, confirmaRessalvas: true }, { saldoRendaFixa: 200000, mercado: caro }))
    expect(s2.orcamentoAcoes).toBeCloseTo(900 + s1.orcamentoAcoes, 2)
    expect(s2.itens).toHaveLength(1)
    expect(s2.usadoDoAcumulado).toBeGreaterThan(0)
  })
  it('dois ativos só com benefício demonstrável de diversificação; com máximo 1, nunca dois', () => {
    const e = entrada({ reservasClasses: { acao: 3000 }, confirmaRessalvas: true }, { saldoRendaFixa: 200000 })
    const s = simularAporteInteligente(e)
    expect(s.resultado, JSON.stringify([s.justificativa, s.excluidos, s.analiseManual])).toBe('dois_ativos')
    expect(s.concentracao!.hhiDepois).toBeLessThan(s.concentracao!.hhiAntes)
    expect(new Set(s.itens.map((i) => i.ticker)).size).toBe(2)
    const um = simularAporteInteligente({ ...e, params: { ...PARAMETROS_APORTE_PADRAO, ativos_maximo: 1 } })
    expect(um.resultado).toBe('um_ativo')
    // a compra de um ativo só foi reduzida para caber no limite de 15% (não vira "incompatível")
    expect(um.itens[0].compat.motivos[0]).toMatch(/Quantidade limitada/)
    expect(um.acumuladoDepois.acao).toBeGreaterThan(0)
    const exigente = simularAporteInteligente({ ...e, params: { ...PARAMETROS_APORTE_PADRAO, beneficio_minimo_hhi_pct: 99 } })
    expect(exigente.resultado).toBe('um_ativo')
  })
  it('falta de dado: grupo/setor desconhecido só análise manual, sem CNPJ fora; confirmação não destrava', () => {
    const semGrupo = Object.fromEntries(Object.entries(mercado).map(([k, v]) => [k, { ...v, grupo: null }]))
    const s = simularAporteInteligente(entrada({ confirmaRessalvas: true }, { saldoRendaFixa: 200000, mercado: semGrupo }))
    expect(s.itens).toEqual([])
    expect(s.analiseManual.length).toBeGreaterThan(0)
    expect(s.analiseManual[0].motivo).toMatch(/não substitui/)
    const semCnpj = { ...mercado, DDDD3: { ...mercado.DDDD3, cnpj: null } }
    const s2 = simularAporteInteligente(entrada({ confirmaRessalvas: true }, { saldoRendaFixa: 200000, mercado: semCnpj }))
    expect(s2.excluidos.find((x) => x.ticker === 'DDDD3')?.motivo).toMatch(/sem CNPJ/)
  })
  it('carteira em formação exige confirmação expressa', () => {
    const s = simularAporteInteligente(entrada({}, { saldoRendaFixa: 200000, posicoes: [{ ticker: 'AAAA3', tipo: 'acao', quantidade: 10, custo: 200 }] }))
    expect(s.itens).toEqual([])
    expect(s.pendentesConfirmacao.length).toBeGreaterThan(0)
    expect(s.justificativa[0]).toMatch(/confirmação expressa/)
  })
  it('reservas por classe: só o saldo confirmado entra; FII/ETF nunca migram para ações; movimentos sugeridos', () => {
    const s = simularAporteInteligente(entrada({ reservasClasses: { fii: 5000 } }, { saldoRendaFixa: 200000 }))
    const s0 = simularAporteInteligente(entrada({}, { saldoRendaFixa: 200000 }))
    expect(s.orcamentoAcoes).toBe(s0.orcamentoAcoes)
    expect(s.movimentosSugeridos.some((m) => m.classe === 'fii' && m.tipo === 'reserva')).toBe(true)
    const caro = { ...mercado, BBBB3: { ...mercado.BBBB3, preco: 900 }, CCCC3: { ...mercado.CCCC3, preco: 900 }, DDDD3: { ...mercado.DDDD3, preco: 900 } }
    const u = simularAporteInteligente(entrada({ reservasClasses: { acao: 900 }, confirmaRessalvas: true }, { saldoRendaFixa: 200000, mercado: caro }))
    expect(u.itens).toHaveLength(1)
    expect(u.movimentosSugeridos.find((m) => m.classe === 'acao')?.tipo).toBe('utilizacao')
  })
  it('custo fixo por ordem e proventos recebidos (reinvestimento ligado)', () => {
    const base0 = entrada({ gruposRadar: { DDDD3: ['dividendos_estabilidade'] }, confirmaRessalvas: true }, { saldoRendaFixa: 200000 })
    const comCusto = simularAporteInteligente({ ...base0, params: { ...PARAMETROS_APORTE_PADRAO, custo_fixo_por_ordem: 5, ativos_maximo: 1 } })
    expect(comCusto.custos).toBeGreaterThan(5)
    const prov = simularAporteInteligente({ ...base0, proventosDisponiveis: 100, params: { ...PARAMETROS_APORTE_PADRAO, reinvestir_dividendos: true } })
    expect(prov.valor).toBe(600)
    expect(prov.proventosSomados).toBe(100)
    expect(simularAporteInteligente({ ...base0, proventosDisponiveis: 100 }).valor).toBe(500)  // desligado: não soma
  })

})

describe('Aporte Inteligente — elegibilidade (item 4 da revisão)', () => {
  const r = (x: Partial<ResultadoCompat>): ResultadoCompat => ({
    ticker: 'X', classificacao: 'compativel', ambiente: 'completa', motivos: [], ressalvas: [], bloqueios: [], tiposRessalva: [], destaques: [], inviavel: null,
    formacao: false, formacaoAgrava: false, cotacaoAtual: true, bloqueioSoQuantidade: false, compra: null, impacto: null, correlacao: null,
    scores: { werner: 85, dividend: 80, stability: 80, safety: 85 }, dataAvaliacao: null, ...x,
  })
  it('compatível entra; correlação alta só manual; liquidez, provisório, incompatível e não avaliado ficam fora', () => {
    expect(elegibilidade(r({}), false).ok).toBe(true)
    expect(elegibilidade(r({ classificacao: 'ressalvas', tiposRessalva: ['correlacao'] }), true)).toMatchObject({ ok: false, manual: true })
    expect(elegibilidade(r({ classificacao: 'ressalvas', tiposRessalva: ['liquidez'] }), true).ok).toBe(false)
    expect(elegibilidade(r({ ambiente: 'preliminar' }), true).ok).toBe(false)
    expect(elegibilidade(r({ classificacao: 'incompativel', bloqueios: ['x'] }), true).ok).toBe(false)
    expect(elegibilidade(r({ classificacao: 'nao_avaliado', ambiente: 'nao_avaliado' }), true).ok).toBe(false)
    expect(elegibilidade(r({ classificacao: 'ressalvas', tiposRessalva: ['formacao'] }), false)).toMatchObject({ ok: false, pendente: true })
    expect(elegibilidade(r({ classificacao: 'ressalvas', tiposRessalva: ['formacao'] }), true).ok).toBe(true)
  })
})

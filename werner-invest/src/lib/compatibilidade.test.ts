// Compatibilidade com a carteira: dados SINTÉTICOS (só para teste).
import { describe, expect, it } from 'vitest'
import { PARAMETROS_COMPAT_PADRAO, ROTULO_FORMACAO, avaliarCandidato, pregoesEntre, correlacaoComCarteira, filtrarAbaCompat, volatilidadeRv, type AtivoMercado, type EntradaCompat, type Serie } from './compatibilidade'
import { METAS_PADRAO } from './aporte'
import type { ResultadoScore, Subscore } from './score'

function serie(n: number, f: (i: number) => number): Serie {
  const datas: string[] = [], precos: number[] = []
  const d = new Date('2023-01-02T12:00:00Z')
  for (let i = 0; datas.length < n; i++) {
    if (d.getUTCDay() !== 0 && d.getUTCDay() !== 6) { datas.push(d.toISOString().slice(0, 10)); precos.push(f(datas.length)) }
    d.setUTCDate(d.getUTCDate() + 1)
  }
  return { datas, precos }
}
const ULTIMO = serie(300, () => 1).datas.at(-1)!
const sub = (tipo: Subscore['tipo'], score: number, extra: Partial<Subscore> = {}): Subscore => ({
  tipo, score, cobertura: 100, pontuacao_maxima_possivel: score, situacao: 'definitivo', classificacao_matematica: 'alta', classificacao: 'alta', elegivel_ranking: true,
  componentes: [], impedimentos: [], motivos: [], ...extra,
})
const score = (ticker: string, extra: Partial<ResultadoScore> = {}): ResultadoScore => ({
  ticker, data_referencia: ULTIMO, versao_metodologia: 'score-v2.1', score: 85, cobertura: 95, pontuacao_maxima_possivel: 90, situacao: 'definitivo',
  classificacao: 'alta', classificacao_matematica: 'alta', elegivel_ranking: true, categoria_contabil: 'nao_financeira', impedimentos: [], motivos: [],
  componentes: { criterios: {}, indicadores: {} },
  subscores: { dividend: sub('dividend', 80), stability: sub('stability', 80), safety: sub('safety', 85) }, ...extra,
})
// séries: A e B andam juntas (correlação ~1); C oscila ao contrário
const sobe = (i: number) => 20 * Math.exp(0.01 * (i % 2 ? 1 : -1) + 0.0001 * i)
const desce = (i: number) => 20 * Math.exp(0.01 * (i % 2 ? -1 : 1) + 0.0001 * i)
const mercado: Record<string, AtivoMercado> = {
  AAAA3: { ticker: 'AAAA3', tipo: 'acao', cnpj: '1', setor: 'Energia', preco: 20, dataPreco: ULTIMO, serie: serie(300, sobe) },
  AAAA4: { ticker: 'AAAA4', tipo: 'acao', cnpj: '1', setor: 'Energia', preco: 20, dataPreco: ULTIMO, serie: serie(300, sobe) },
  BBBB3: { ticker: 'BBBB3', tipo: 'acao', cnpj: '2', setor: 'Saneamento', grupo: 'Grupo X', preco: 25, dataPreco: ULTIMO, serie: serie(300, sobe) },
  CCCC3: { ticker: 'CCCC3', tipo: 'acao', cnpj: '3', setor: 'Bancos', preco: 10, dataPreco: ULTIMO, serie: serie(300, desce) },
  HGLG11: { ticker: 'HGLG11', tipo: 'fii', cnpj: '4', preco: 160, dataPreco: ULTIMO, serie: serie(300, sobe) },
}
const entrada = (x: Partial<EntradaCompat> = {}): EntradaCompat => ({
  posicoes: [{ ticker: 'AAAA3', tipo: 'acao', quantidade: 500, custo: 9000 }, { ticker: 'CCCC3', tipo: 'acao', quantidade: 500, custo: 5000 }],
  mercado, saldoRendaFixa: 100000, reservaSaldo: 20000, reservaMeta: 20000, metas: METAS_PADRAO, toleranciaClasse: 5, aporte: 500, origem: 'novo',
  params: PARAMETROS_COMPAT_PADRAO, ultimoPregao: ULTIMO, ...x,
})

describe('Compatibilidade com a carteira', () => {
  it('compra hipotética com lote, taxa e sobra; antes e depois', () => {
    const r = avaliarCandidato(score('BBBB3'), entrada())
    expect(r.compra).toEqual({ quantidade: 19, preco: 25, valor: 475, taxa: 0.14, sobra: 24.86 })
    expect(r.impacto!.antes.ativo).toBe(0)
    expect(r.impacto!.depois.ativo).toBeCloseTo((475 / (10000 + 5000 + 475)) * 100, 1)
    expect(r.impacto!.depois.grupo).not.toBeNull()
    expect(r.ambiente).toBe('completa')
  })

  it('ON e PN do mesmo emissor somados; limite acima e aumentando = incompatível', () => {
    const r = avaliarCandidato(score('AAAA4'), entrada())
    expect(r.impacto!.antes.emissor).toBeCloseTo((10000 / 15000) * 100, 1) // AAAA3 já é 67% da renda variável
    expect(r.classificacao).toBe('incompativel')
    expect(r.bloqueios.some((b) => b.includes('já acima do limite'))).toBe(true)
  })

  it('carteira de renda variável em formação: limite vira ressalva, não bloqueio', () => {
    const r = avaliarCandidato(score('BBBB3'), entrada({ posicoes: [{ ticker: 'AAAA3', tipo: 'acao', quantidade: 10, custo: 200 }] }))
    expect(r.bloqueios).toEqual([])
    expect(r.ressalvas.some((x) => x.includes('em formação'))).toBe(true)
  })

  it('correlação alta gera ressalva; baixa não', () => {
    const p = PARAMETROS_COMPAT_PADRAO
    const alta = correlacaoComCarteira('AAAA4', { AAAA3: 1 }, mercado, p)!
    expect(alta.faixa).toBe('alta')
    expect(alta.observacoes).toBeGreaterThanOrEqual(126)
    expect(correlacaoComCarteira('CCCC3', { AAAA3: 1 }, mercado, p)!.faixa).toBe('baixa')
    // menos de 126 pregões coincidentes: não calcula
    const curto = { ...mercado, NOVO3: { ...mercado.BBBB3, ticker: 'NOVO3', serie: serie(100, sobe) } }
    expect(correlacaoComCarteira('NOVO3', { AAAA3: 1 }, curto, p)).toBeNull()
  })

  it('volatilidade só da renda variável, nunca zero presumido para renda fixa', () => {
    const v = volatilidadeRv({ AAAA3: 1, CCCC3: 1 }, mercado, 252, 126)!
    expect(v).toBeLessThan(volatilidadeRv({ AAAA3: 1 }, mercado, 252, 126)!) // ativos opostos diversificam
  })

  it('impedimento, qualidade mínima, provisório, conferência e não calculado', () => {
    expect(avaliarCandidato(score('BBBB3', { impedimentos: ['Patrimônio líquido negativo.'] }), entrada()).classificacao).toBe('incompativel')
    const fraco = avaliarCandidato(score('BBBB3', { subscores: { dividend: sub('dividend', 60), stability: sub('stability', 80), safety: sub('safety', 85) } }), entrada())
    expect(fraco.bloqueios.some((b) => b.includes('Dividend Score'))).toBe(true)
    const prov = avaliarCandidato(score('BBBB3', { situacao: 'provisorio' }), entrada())
    expect(prov.ambiente).toBe('preliminar')
    expect(filtrarAbaCompat([prov], 'monitoramento')).toHaveLength(1)
    expect(filtrarAbaCompat([prov], 'compativeis')).toHaveLength(0)
    expect(avaliarCandidato(score('BBBB3', { situacao: 'em_conferencia' }), entrada()).ambiente).toBe('conferencia')
    expect(avaliarCandidato(score('BBBB3', { situacao: 'nao_calculado', score: null }), entrada()).classificacao).toBe('nao_avaliado')
  })

  it('reserva abaixo da meta, carteira vazia e saldo de renda fixa não informado', () => {
    const r = avaliarCandidato(score('BBBB3'), entrada({ posicoes: [], reservaSaldo: 1000, saldoRendaFixa: null }))
    expect(r.ressalvas.some((x) => x.includes('reserva de emergência'))).toBe(true)
    expect(r.correlacao).toBeNull()
    expect(r.motivos.some((x) => x.includes('vazia'))).toBe(true)
    expect(r.impacto!.classeAntes).toBeNull()
  })

  it('classe já acima da meta + tolerância: o aporte agrava → incompatível; dinheiro da carteira não duplica patrimônio', () => {
    const e = entrada({ saldoRendaFixa: 10000, posicoes: [{ ticker: 'HGLG11', tipo: 'fii', quantidade: 100, custo: 15000 }] })
    const r = avaliarCandidato(score('HGLG11'), { ...e, params: { ...PARAMETROS_COMPAT_PADRAO, base_minima_concentracao: 0 } })
    expect(r.bloqueios.some((b) => b.includes('já acima da meta'))).toBe(true)
    const daCarteira = avaliarCandidato(score('BBBB3'), entrada({ origem: 'carteira' }))
    const somaAntes = Object.values(daCarteira.impacto!.classeAntes!).reduce((s, v) => s + v, 0)
    expect(somaAntes).toBeCloseTo(100, 0)
    expect(daCarteira.compra!.quantidade).toBe(19)
  })

  it('D-084: alocação dentro da tolerância não gera ressalva; acima de meta + tolerância gera; bloqueio só se já estava acima', () => {
    // ações 13% antes → ~13,4% depois: dentro de 10% + 5 pontos
    const dentro = avaliarCandidato(score('BBBB3'), entrada())
    expect(dentro.tiposRessalva).not.toContain('alocacao')
    // ações 14,9% antes → ~15,3% depois: passa do limite superior → ressalva (não bloqueio)
    const acima = avaliarCandidato(score('BBBB3'), entrada({ saldoRendaFixa: 85671 }))
    expect(acima.tiposRessalva).toContain('alocacao')
    expect(acima.classificacao).not.toBe('incompativel')
    // exatamente no limite (15,00% depois) não é "acima"
    const v = 15000 + 475, rfLimite = Math.round((v / 0.15 - v) * 100) / 100 - 25
    const limite = avaliarCandidato(score('BBBB3'), entrada({ saldoRendaFixa: rfLimite }))
    expect(limite.tiposRessalva).not.toContain('alocacao')
  })

  it('carteira sem cotação atualizada: análise provisória', () => {
    const velho = { ...mercado, AAAA3: { ...mercado.AAAA3, dataPreco: '2024-01-02' } }
    const r = avaliarCandidato(score('BBBB3'), entrada({ mercado: velho }))
    expect(r.motivos.some((x) => x.includes('análise provisória'))).toBe(true)
  })

  // ---- ajustes da validação da v0.13.0 (ChatGPT)
  it('cotação desatualizada conta pregões da B3, não dias úteis bancários', () => {
    // 24/12/2026 (quinta) não tem pregão; 25/12 é feriado: de 23/12 a 28/12 há só 1 pregão (28/12)
    expect(pregoesEntre('2026-12-23', '2026-12-28')).toBe(1)
    // com as datas conhecidas da base pública, valem elas
    expect(pregoesEntre('2026-12-01', '2026-12-04', ['2026-12-01', '2026-12-02', '2026-12-04'])).toBe(2)
  })

  it('grupo econômico não identificado: cobertura insuficiente, sem presumir independência', () => {
    const r = avaliarCandidato(score('BBBB3'), entrada())  // AAAA3 e CCCC3 na carteira sem grupo
    expect(r.tiposRessalva).toContain('sem_grupo')
    expect(r.ressalvas.some((x) => x.includes('não presumimos independência'))).toBe(true)
  })

  it('aporte que não compra uma unidade é inviabilidade operacional, não ressalva de risco', () => {
    const r = avaliarCandidato(score('HGLG11'), entrada({ aporte: 100 }))
    expect(r.inviavel).toMatch(/inviabilidade operacional/)
    expect(r.ressalvas.some((x) => x.includes('unidade'))).toBe(false)
  })

  it('correlação negativa é destaque de diversificação; volatilidade usa aumento relativo', () => {
    const r = avaliarCandidato(score('CCCC3'), entrada({ posicoes: [{ ticker: 'AAAA3', tipo: 'acao', quantidade: 500, custo: 9000 }] }))
    expect(r.correlacao, JSON.stringify([r.correlacao, r.motivos])).not.toBeNull()
    expect(r.destaques.some((x) => x.includes('potencial diversificação')), JSON.stringify(r.correlacao)).toBe(true)
    const v = avaliarCandidato(score('AAAA4'), entrada({ posicoes: [{ ticker: 'CCCC3', tipo: 'acao', quantidade: 3, custo: 30 }, { ticker: 'AAAA3', tipo: 'acao', quantidade: 1, custo: 20 }],
      params: { ...PARAMETROS_COMPAT_PADRAO, limite_aumento_vol_relativo_pct: 1 } }))
    expect(v.ressalvas.some((x) => x.includes('aumento relativo') && x.includes('não pontos percentuais'))).toBe(true)
  })

  it('carteira em formação: rótulo próprio, marca quando agrava concentração já excessiva', () => {
    const r = avaliarCandidato(score('AAAA4'), entrada({ posicoes: [{ ticker: 'AAAA3', tipo: 'acao', quantidade: 10, custo: 200 }, { ticker: 'CCCC3', tipo: 'acao', quantidade: 10, custo: 100 }] }))
    expect(r.formacao).toBe(true)
    expect(r.formacaoAgrava).toBe(true)
    expect(r.ressalvas.some((x) => x.includes(ROTULO_FORMACAO))).toBe(true)
    expect(r.tiposRessalva).toContain('formacao')
  })

  it('taxa B3 vem dos parâmetros (estimativa configurável)', () => {
    const r = avaliarCandidato(score('BBBB3'), entrada({ params: { ...PARAMETROS_COMPAT_PADRAO, taxa_b3_pct: 0.1 } }))
    expect(r.compra!.taxa).toBe(0.48)  // 475 × 0,1%
  })
})

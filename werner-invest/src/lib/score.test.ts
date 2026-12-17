import { describe, expect, it } from 'vitest'
import { filtrarAbaScore, normalizarScore, textoPontuacao, visaoRanking, type ResultadoScore } from './score'

const base = (t: string, situacao: ResultadoScore['situacao'], score: number | null): ResultadoScore => ({
  ticker: t, data_referencia: '2026-12-16', versao_metodologia: 'score-v1', score, cobertura: 90, pontuacao_maxima_possivel: score === null ? null : score + 10,
  situacao, classificacao: null, categoria_contabil: 'nao_financeira', impedimentos: [], motivos: [], componentes: { criterios: {}, indicadores: {} },
})

describe('Werner Score — exibição', () => {
  it('ranking só com definitivos, do maior para o menor', () => {
    const rs = [base('AAAA3', 'definitivo', 70), base('BBBB3', 'provisorio', 95), base('CCCC3', 'definitivo', 85), base('DDDD3', 'nao_calculado', null)]
    expect(filtrarAbaScore(rs, 'ranking').map((r) => r.ticker)).toEqual(['CCCC3', 'AAAA3'])
    expect(filtrarAbaScore(rs, 'provisorios').map((r) => r.ticker)).toEqual(['BBBB3'])
    expect(filtrarAbaScore(rs, 'nao_calculados').map((r) => r.ticker)).toEqual(['DDDD3'])
  })
  it('impedimento ou requisito tira do ranking mesmo definitivo; sub-score vira a visão da lista', () => {
    const fora = { ...base('EEEE3', 'definitivo', 99), elegivel_ranking: false, impedimentos: ['Patrimônio líquido negativo.'] }
    expect(filtrarAbaScore([fora], 'ranking')).toEqual([])
    expect(filtrarAbaScore([fora], 'provisorios').map((r) => r.ticker)).toEqual(['EEEE3'])
    const comSub = { ...base('FFFF3', 'definitivo', 80), subscores: { stability: { tipo: 'stability' as const, score: 60, cobertura: 80, pontuacao_maxima_possivel: 80,
      situacao: 'provisorio' as const, classificacao_matematica: 'atencao' as const, classificacao: 'atencao' as const, elegivel_ranking: false, componentes: [], impedimentos: [], motivos: ['x'] } } }
    expect(visaoRanking(comSub, 'stability')).toMatchObject({ score: 60, situacao: 'provisorio', motivos: ['x'] })
    expect(visaoRanking(comSub, 'safety')).toBeNull()
  })
  it('mostra pontuação comprovada, máximo possível e cobertura (sem redistribuir)', () => {
    expect(textoPontuacao({ score: 72.4, pontuacao_maxima_possivel: 80.15, cobertura: 92 })).toBe('72,4 (pode chegar a 80,2; cobertura 92%)')
    expect(textoPontuacao({ score: 90, pontuacao_maxima_possivel: 90, cobertura: 100 })).toBe('90,0 (cobertura 100%)')
    expect(textoPontuacao({ score: null, pontuacao_maxima_possivel: null, cobertura: 30 })).toBe('sem pontuação')
  })
  it('normaliza numéricos do banco', () => {
    const r = normalizarScore({ ...base('AAAA3', 'definitivo', 1), score: '84.40', cobertura: '91.25', pontuacao_maxima_possivel: '93.10' })
    expect([r.score, r.cobertura, r.pontuacao_maxima_possivel]).toEqual([84.4, 91.25, 93.1])
  })
})

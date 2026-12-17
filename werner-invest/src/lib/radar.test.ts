import { describe, expect, it } from 'vitest'
import { defasagemRadar, evolucao, filtrarAba, type ResultadoRadar } from './radar'

const r = (ticker: string, o: Partial<ResultadoRadar> = {}): ResultadoRadar => ({ ticker, tipo_ativo: 'acao', situacao: 'elegivel', grupos: [], indicadores: {}, criterios: [], motivos: [], sinais: [], ...o })
const rs = [r('TAEE11', { grupos: ['baixa_volatilidade', 'dividendos', 'dividendos_estabilidade'] }), r('BBSE3', { grupos: ['dividendos'] }),
  r('WEGE3', { grupos: ['baixa_volatilidade'] }), r('XPTO3', { situacao: 'monitoramento' }), r('HGLG11', { tipo_ativo: 'fii', situacao: 'metodologia_pendente' })]

describe('Radar (exibição)', () => {
  it('abas', () => {
    expect(filtrarAba(rs, 'principal').map((x) => x.ticker)).toEqual(['TAEE11'])
    expect(filtrarAba(rs, 'dividendos').map((x) => x.ticker)).toEqual(['BBSE3', 'TAEE11'])
    expect(filtrarAba(rs, 'monitoramento').map((x) => x.ticker)).toEqual(['XPTO3'])
    expect(filtrarAba(rs, 'universo')).toHaveLength(5)
  })
  it('defasagem e evolução', () => {
    expect(defasagemRadar({ ultimo_pregao: '2026-12-16', data_referencia: '2026-12-16' }, '2026-12-17')).toBe(1)
    expect(defasagemRadar({ ultimo_pregao: '2026-12-10', data_referencia: '2026-12-10' }, '2026-12-17')).toBe(5)
    expect(evolucao(rs, ['BBSE3'])).toEqual({ entraram: ['TAEE11'], sairam: ['BBSE3'] })
    expect(evolucao(rs, null)).toBeNull()
  })
})

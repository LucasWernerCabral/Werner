// Renderiza a lista e o detalhe do Score com um resultado SINTÉTICO (só no teste; a tela real nunca mostra exemplo).
import { renderToString } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { Resultados } from './Score'
import type { PainelScore } from '../lib/score'

const painel: PainelScore = {
  execucao: { id: 1, data_referencia: '2026-12-16', versao_metodologia: 'score-v1', status: 'valido', observacoes: null, universo: 1, criado_em: '', fontes: {} },
  resultados: [{
    ticker: 'SINT3', data_referencia: '2026-12-16', versao_metodologia: 'score-v1', score: 84.38, cobertura: 91.25, pontuacao_maxima_possivel: 93.12,
    situacao: 'definitivo', classificacao: 'alta', categoria_contabil: 'nao_financeira', impedimentos: [], motivos: ['Valor de mercado aproximado.'],
    componentes: { criterios: { estabilidade: { peso: 25, cobertura_pct: 85, nota: 100, pontos: 21.25, indicadores: [
      { indicador: 'beta', rotulo: 'Beta em relação ao Ibovespa', valor: null, peso: 15, nota: null, fonte: 'b3_cotahist + b3_indices', data: '2026-12-16' }] } }, indicadores: {} },
  }],
}

describe('Tela do Werner Score', () => {
  it('lista com pontuação comprovada, máximo possível e detalhe com "sem dado"', () => {
    const html = renderToString(<Resultados painel={painel} visoes={painel.resultados} lista={painel.resultados} aba="ranking" setAba={() => {}} aberto="SINT3" setAberto={() => {}} ranking="werner" setRanking={() => {}} />)
    expect(html).toContain('84,4 (pode chegar a 93,1; cobertura 91%)')
    expect(html).toContain('Alta')
    expect(html).toContain('sem dado')
    expect(html).toContain('Saúde financeira e endividamento')
  })
  it('sub-score e classificação efetiva separada da matemática', () => {
    const r = { ...painel.resultados[0], classificacao: 'atencao' as const, classificacao_matematica: 'alta' as const, impedimentos: ['Patrimônio líquido negativo.'],
      subscores: { dividend: { tipo: 'dividend' as const, score: 70, cobertura: 100, pontuacao_maxima_possivel: 70, situacao: 'definitivo' as const, classificacao_matematica: 'moderada' as const,
        classificacao: 'atencao' as const, elegivel_ranking: false, impedimentos: ['Patrimônio líquido negativo.'], motivos: [],
        componentes: [{ componente: 'dividendos', rotulo: 'dividendos', peso: 50, nota: 90, cobertura_pct: 100, pontos: 45 }] } } }
    const html = renderToString(<Resultados painel={{ ...painel, resultados: [r] }} visoes={[r]} lista={[r]} aba="provisorios" setAba={() => {}} aberto="SINT3" setAberto={() => {}} ranking="dividend" setRanking={() => {}} />)
    expect(html).toMatch(/matemática: (<!-- -->)?Alta/)
    expect(html).toMatch(/Dividend Score(<!-- -->)?: componente/)
    expect(html).toContain('fora dos rankings')
  })
})

// Gráfico de evolução e minilinha com série SINTÉTICA (só no teste).
import { renderToString } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { GraficoEvolucao, Minilinha } from '../components/Grafico'

const pts = [10, 11, 10.5, 12].map((v, i) => ({ data: `2026-12-1${i}`, fechamento: v }))

describe('Gráficos do Mercado', () => {
  it('gráfico de evolução: subida em verde, rótulo acessível e eixo formatado', () => {
    const html = renderToString(<GraficoEvolucao serie={{ nome: 'SINT3', pontos: pts }} formatar={(v) => v.toFixed(2)} rotulo="Evolução de SINT3" />)
    expect(html).toContain('aria-label="Evolução de SINT3"')
    expect(html).toContain('var(--positivo)')
    expect(html).toContain('grafico-base')
  })
  it('comparação desenha a segunda linha tracejada', () => {
    const html = renderToString(<GraficoEvolucao serie={{ nome: 'A', pontos: pts }} comparacao={{ nome: 'Ibovespa', pontos: pts.map((p) => ({ ...p, fechamento: p.fechamento * 0.9 })) }} formatar={String} rotulo="x" />)
    expect(html).toContain('stroke-dasharray="5 4"')
  })
  it('série curta mostra aviso em vez de gráfico vazio', () => {
    expect(renderToString(<GraficoEvolucao serie={{ nome: 'A', pontos: pts.slice(0, 1) }} formatar={String} rotulo="x" />)).toContain('Sem pontos suficientes')
  })
  it('minilinha usa a cor da variação do dia quando informada', () => {
    expect(renderToString(<Minilinha serie={pts} sobe={false} />)).toContain('var(--negativo)')
  })
})

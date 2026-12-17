// Renderiza o detalhe da compatibilidade com um resultado SINTÉTICO (só no teste).
import { renderToString } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { Detalhe } from './Compatibilidade'
import type { ResultadoCompat } from '../lib/compatibilidade'

const r: ResultadoCompat = {
  ticker: 'SINT3', classificacao: 'ressalvas', ambiente: 'completa', motivos: ['Grupo econômico não informado: limite por grupo não avaliado.'],
  ressalvas: ['Correlação alta com a carteira (0,8).'], bloqueios: [], tiposRessalva: ['correlacao'], destaques: ['Correlação negativa com a carteira (-0,2): potencial diversificação.'],
  inviavel: 'O aporte não compra uma unidade a esta cotação: inviabilidade operacional, não risco do ativo.', formacao: false, formacaoAgrava: false, cotacaoAtual: true, bloqueioSoQuantidade: false, compra: { quantidade: 19, preco: 25, valor: 475, taxa: 0.14, sobra: 24.86 },
  impacto: { antes: { ativo: 0, emissor: 0, setor: 10, grupo: null }, depois: { ativo: 3.1, emissor: 3.1, setor: 12, grupo: null },
    classeAntes: { acao: 10, fii: 5, etf: 5, bdr: 0, rf: 80 }, classeDepois: { acao: 10.4, fii: 5, etf: 5, bdr: 0, rf: 79.6 }, distanciaAntes: 0, distanciaDepois: 0.4,
    hhiAntes: 5000, hhiDepois: 4800, volRvAntes: 18, volRvDepois: 17.5, baseRvAntes: 15000, baseRvDepois: 15475 },
  correlacao: { media: 0.8, maxima: 0.9, comMaxima: 'AAAA3', janela: 252, observacoes: 251, faixa: 'alta' },
  scores: { werner: 85, dividend: 80, stability: 80, safety: 85 }, dataAvaliacao: '2026-12-16',
}

describe('Tela de compatibilidade', () => {
  it('mostra compra hipotética, antes/depois e correlação', () => {
    const html = renderToString(<Detalhe r={r} />)
    expect(html).toContain('Compra hipotética')
    expect(html).toContain('Peso do emissor (ON, PN e units)')
    expect(html).toContain('não avaliado')
    expect(html).toMatch(/Correlação com a carteira/)
    expect(html).toContain('potencial diversificação')
    expect(html).toContain('inviabilidade operacional')
  })
})

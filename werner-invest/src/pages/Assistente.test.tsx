// Renderiza uma resposta SINTÉTICA do assistente (só no teste).
import { renderToString } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { RespostaAssistente } from './Assistente'

describe('Tela do assistente', () => {
  it('mostra a natureza de cada linha, as fontes com data e o aviso de dados insuficientes', () => {
    const html = renderToString(<RespostaAssistente r={{ ferramenta: 'consultar_scores', semDados: true,
      linhas: [{ natureza: 'fato', texto: 'SINT3: Werner Score 86.' }, { natureza: 'interpretacao', texto: 'Não é recomendação.' }],
      fontes: [{ nome: 'Werner Score score-v2.1', data: '2026-12-16' }] }} />)
    expect(html).toContain('Fato')
    expect(html).toContain('Interpretação')
    expect(html).toMatch(/16\/12\/2026/)
    expect(html).toContain('nada foi inventado')
  })
})

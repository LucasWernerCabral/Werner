// Parecer da IA: pedido, pergunta e conferência da resposta (respostas INVENTADAS, sem chamar o Google).
import { describe, expect, it } from 'vitest'
import { lerGemini, lerParecer, lerPedido, montarPergunta, type Linha } from '../functions/parecer-ia/nucleo.ts'

const an = (ticker: string, veredito = 'favoravel') => ({ ticker, veredito, motivo: 'Paga dividendos todo ano [1, 2].', risco: 'Juros.' })
const linha: Linha = { ticker: 'AAAA3', nome: 'Empresa A', data: '2026-12-22', preco: 10, dy_12m_pct: 8, anos_com_proventos_5a: 5, volatilidade_1a_pct: 20, maior_queda_3a_pct: -20, liquidez_media_3m: 5e7, var_12m_pct: 3 }

describe('Parecer da IA', () => {
  it('só aceita perfil conhecido e de 1 a 5 códigos válidos', () => {
    expect(lerPedido({ perfil: 'moderado', tickers: ['AAAA3', 'AAAA3', 'BBBB11'] })).toEqual({ perfil: 'moderado', tickers: ['AAAA3', 'BBBB11'] })
    for (const c of [null, {}, { perfil: 'toString', tickers: ['AAAA3'] }, { perfil: 'moderado', tickers: [] }, { perfil: 'moderado', tickers: ['AAAA3) or 1=1'] }, { perfil: 'moderado', tickers: ['AAAA3', 'AAAB3', 'AAAC3', 'AAAD3', 'AAAE3', 'AAAF3'] }]) expect(lerPedido(c)).toBeNull()
  })
  it('a pergunta avisa quando não há pesquisa', () => {
    expect(montarPergunta('conservador', [linha], true, '23/12/2026')).toContain('Pesquise na internet')
    expect(montarPergunta('conservador', [linha], false, '23/12/2026')).toContain('sem acesso à internet')
  })
  it('lê o JSON mesmo com cerca de código e tira as marcas de citação', () => {
    const p = lerParecer('```json\n' + JSON.stringify({ melhor: 'AAAA3', resumo: 'Ok', analises: [an('AAAA3'), an('BBBB3', 'evitar')] }) + '\n```', ['AAAA3', 'BBBB3'])!
    expect(p.melhor).toBe('AAAA3'); expect(p.analises[0].motivo).toBe('Paga dividendos todo ano.')
  })
  it('"melhor" precisa ser da lista e favorável', () => {
    const r = (melhor: string) => lerParecer(JSON.stringify({ melhor, resumo: '', analises: [an('AAAA3', 'atencao')] }), ['AAAA3'])!.melhor
    expect(r('AAAA3')).toBeNull(); expect(r('ZZZZ3')).toBeNull()
  })
  it('recusa resposta sem JSON, incompleta ou com veredito desconhecido', () => {
    expect(lerParecer('Não sei.', ['AAAA3'])).toBeNull()
    expect(lerParecer(JSON.stringify({ analises: [an('AAAA3')] }), ['AAAA3', 'BBBB3'])).toBeNull()
    expect(lerParecer(JSON.stringify({ analises: [an('AAAA3', 'comprar já')] }), ['AAAA3'])).toBeNull()
  })
  it('extrai texto e fontes; resposta cortada é descartada', () => {
    const c = { finishReason: 'STOP', content: { parts: [{ text: 'pensando', thought: true }, { text: '{' }, { text: '}' }] },
      groundingMetadata: { searchEntryPoint: { renderedContent: '<div>x</div>' }, groundingChunks: [{ web: { uri: 'https://a.com', title: 'a.com' } }, { web: { uri: 'https://a.com/2', title: 'a.com' } }, { web: { uri: 'javascript:1', title: 'mal' } }] } }
    expect(lerGemini({ candidates: [c] })).toEqual({ texto: '{}', fontes: [{ titulo: 'a.com', url: 'https://a.com' }], sugestoes: '<div>x</div>' })
    expect(lerGemini({ candidates: [{ ...c, finishReason: 'MAX_TOKENS' }] })).toBeNull(); expect(lerGemini({})).toBeNull()
  })
})

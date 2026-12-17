// Testes da migração 0009 (revisão consolidada do ChatGPT): controle fiscal, eventos, trânsito e reversão com prévia.
import { beforeEach, describe, expect, it } from 'vitest'
import { criarBanco } from './apoio.ts'

const U1 = '11111111-1111-1111-1111-111111111111'
const U2 = '22222222-2222-2222-2222-222222222222'
const HASH = (n: number) => n.toString(16).padStart(64, '0')
let env: Awaited<ReturnType<typeof criarBanco>>
let c1: string

const compra = (linha: number, id: string, data = '2026-01-10') => ({
  linha, tipo_registro: 'operacao', status: 'novo', acao: 'importado', mensagens: [], identificador_externo: id,
  fingerprint: (linha + 1000).toString(16).padStart(64, 'a'),
  dados: { instituicao: 'Banco Inter', ticker: 'BBAS3', tipo_ativo: 'acao', tipo_operacao: 'compra', data, quantidade: '100', preco_unitario: '20', taxa_b3: '0.60' },
})
const importar = async (n: number, itens: object[]) => (await env.db.query<{ id: string }>(`select public.confirmar_importacao($1::jsonb, $2::jsonb) as id`, [
  JSON.stringify({ carteira_id: c1, instituicao: 'Banco Inter', origem: 'modelo_operacoes', nome_arquivo: 't.csv', hash_sha256: HASH(n), versao_parser: 'modelo_operacoes@1' }),
  JSON.stringify(itens)])).rows[0].id

beforeEach(async () => {
  env = await criarBanco([U1, U2])
  c1 = await env.novaCarteira(U1)
})

describe('0009 — controle fiscal', () => {
  it('saldo inicial e controle mensal são do titular (RLS) e validados', async () => {
    await env.como(U1, async () => {
      await env.db.query(`insert into public.saldos_fiscais_iniciais (competencia_inicial, prejuizo_comum, darf_acumulado) values ('2026-01', 1500, 4.5)`)
      await expect(env.db.query(`insert into public.apuracoes_controle (mes, darf_pago_valor) values ('2026-02', 100)`)).rejects.toThrow(/darf_pago_completo/)
      await expect(env.db.query(`update public.saldos_fiscais_iniciais set darf_acumulado = 12`)).rejects.toThrow()
      await env.db.query(`insert into public.apuracoes_controle (mes, irrf_retido, darf_pago_valor, darf_pago_data) values ('2026-02', 1.2, 598.8, '2026-03-20')`)
    })
    await env.como(U2, async () => {
      expect((await env.db.query(`select * from public.saldos_fiscais_iniciais`)).rows).toEqual([])
      expect((await env.db.query(`select * from public.apuracoes_controle`)).rows).toEqual([])
    })
  })
  it('classe só vale para ETF', async () => {
    await env.como(U1, async () => {
      await env.db.query(`insert into public.ativos (ticker, tipo_ativo, classe_etf) values ('IMAB11', 'etf', 'renda_fixa')`)
      await expect(env.db.query(`insert into public.ativos (ticker, tipo_ativo, classe_etf) values ('BBAS3', 'acao', 'renda_fixa')`)).rejects.toThrow(/ativos_classe_so_etf/)
    })
  })
})

describe('0009 — eventos e transferências', () => {
  it('efetivação não antes da data-com; natureza das frações começa "a confirmar"; trânsito sem conclusão', async () => {
    await env.como(U1, async () => {
      await env.db.query(`insert into public.operacoes (carteira_id, instituicao, ticker, tipo_ativo, tipo_operacao, data, quantidade, preco_unitario)
        values ($1, 'Banco Inter', 'BBAS3', 'acao', 'compra', '2026-01-10', 100, 20)`, [c1])
      await expect(env.db.query(`insert into public.eventos_corporativos (carteira_id, ticker, tipo_evento, data_com, data_efetivacao, proporcao_de, proporcao_para)
        values ($1, 'BBAS3', 'desdobramento', '2026-03-10', '2026-03-01', 1, 2)`, [c1])).rejects.toThrow(/evento_efetivacao/)
      const ev = (await env.db.query<{ natureza_fiscal_fracoes: string }>(`insert into public.eventos_corporativos (carteira_id, ticker, tipo_evento, data_com, data_efetivacao, proporcao_de, proporcao_para)
        values ($1, 'BBAS3', 'desdobramento', '2026-03-10', '2026-03-12', 1, 2) returning natureza_fiscal_fracoes`, [c1])).rows[0]
      expect(ev.natureza_fiscal_fracoes).toBe('a_confirmar')
      await expect(env.db.query(`insert into public.transferencias_custodia (carteira_id, ticker, data, quantidade, instituicao_origem, instituicao_destino, status, data_conclusao)
        values ($1, 'BBAS3', '2026-04-01', 10, 'Banco Inter', 'Clear', 'em_transito', '2026-04-03')`, [c1])).rejects.toThrow(/transferencia_conclusao/)
      await env.db.query(`insert into public.transferencias_custodia (carteira_id, ticker, data, quantidade, instituicao_origem, instituicao_destino, status)
        values ($1, 'BBAS3', '2026-04-01', 10, 'Banco Inter', 'Clear', 'em_transito')`, [c1])
    })
  })
})

describe('0009 — reversão com prévia e revalidação', () => {
  it('prévia lista o que sai; token antigo é recusado; reversão registra a primeira competência', async () => {
    await env.como(U1, async () => {
      const imp = await importar(1, [compra(2, 'modelo_operacoes:A1', '2026-02-05'), compra(3, 'modelo_operacoes:A2', '2026-03-05')])
      const previa = (await env.db.query<{ p: { token: string; remover: { operacoes: string[] } } }>(`select public.previa_reversao($1) p`, [imp])).rows[0].p
      expect(previa.remover.operacoes).toHaveLength(2)
      // a carteira muda depois da prévia
      await env.db.query(`insert into public.operacoes (carteira_id, instituicao, ticker, tipo_ativo, tipo_operacao, data, quantidade, preco_unitario)
        values ($1, 'Banco Inter', 'ITSA4', 'acao', 'compra', '2026-04-01', 10, 10)`, [c1])
      await expect(env.db.query(`select public.reverter_importacao($1, $2)`, [imp, previa.token])).rejects.toThrow(/mudou desde a prévia/)
      const nova = (await env.db.query<{ p: { token: string } }>(`select public.previa_reversao($1) p`, [imp])).rows[0].p
      const r = (await env.db.query<{ r: { primeira_competencia: string } }>(`select public.reverter_importacao($1, $2) r`, [imp, nova.token])).rows[0].r
      expect(r.primeira_competencia).toBe('2026-02')
      const v = (await env.db.query<{ primeira_competencia: string }>(`select primeira_competencia from public.reversoes_do_titular`)).rows
      expect(v).toEqual([{ primeira_competencia: '2026-02' }])
    })
    await env.como(U2, async () => {
      expect((await env.db.query(`select * from public.reversoes_do_titular`)).rows).toEqual([])
    })
  })
})

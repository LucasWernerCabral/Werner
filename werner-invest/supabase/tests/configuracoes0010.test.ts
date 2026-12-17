// Testes da migração 0010 (perfil do investidor e ajustes da revisão da v0.8.0).
import { beforeEach, describe, expect, it } from 'vitest'
import { criarBanco } from './apoio.ts'

const U1 = '11111111-1111-1111-1111-111111111111'
const U2 = '22222222-2222-2222-2222-222222222222'
let env: Awaited<ReturnType<typeof criarBanco>>

beforeEach(async () => { env = await criarBanco([U1, U2]) })

describe('0010 — perfil do investidor', () => {
  it('padrão aprovado 80/10/5/5; metas precisam somar 100; cada um vê só o próprio', async () => {
    await env.como(U1, async () => {
      const p = (await env.db.query<{ metas_alocacao: Record<string, number>; limite_por_ativo: string }>(`select metas_alocacao, limite_por_ativo from public.perfis`)).rows
      expect(p).toHaveLength(1)
      expect(p[0].metas_alocacao).toEqual({ acao: 10, fii: 5, etf: 5, bdr: 0, rf: 80 })
      await expect(env.db.query(`update public.perfis set metas_alocacao = '{"acao": 50, "rf": 40}'`)).rejects.toThrow(/perfis_metas_validas/)
      await expect(env.db.query(`update public.perfis set metas_alocacao = '{"cripto": 100}'`)).rejects.toThrow(/perfis_metas_validas/)
      await env.db.query(`update public.perfis set metas_alocacao = '{"acao": 20, "fii": 10, "etf": 0, "bdr": 0, "rf": 70}', reserva_meta = 15000,
        premissas_simulador = '{"cenarios": [-2, 0, 2, 4, 6]}', idade_inicial = 34, idade_meta = 60`)
      await expect(env.db.query(`update public.perfis set papel = 'admin'`)).rejects.toThrow(/administração/)
      await expect(env.db.query(`update public.perfis set idade_meta = 30`)).rejects.toThrow(/perfis_idades/)
    })
    await env.como(U2, async () => {
      const p = (await env.db.query<{ reserva_meta: string | null }>(`select reserva_meta from public.perfis`)).rows
      expect(p).toEqual([{ reserva_meta: null }])
    })
  })
})

describe('0010 — ajustes da revisão', () => {
  it('vencimento oficial e IR de ETF de renda fixa no controle; frações aceitam as seis categorias', async () => {
    await env.como(U1, async () => {
      await env.db.query(`insert into public.apuracoes_controle (mes, vencimento_oficial, ir_etf_rf_retido) values ('2026-11', '2026-12-30', 12.5)`)
      const c = await env.novaCarteira(U1)
      await env.db.query(`insert into public.operacoes (carteira_id, instituicao, ticker, tipo_ativo, tipo_operacao, data, quantidade, preco_unitario)
        values ($1, 'Banco Inter', 'HGLG11', 'fii', 'compra', '2026-01-10', 10, 100)`, [c])
      await env.db.query(`insert into public.eventos_corporativos (carteira_id, ticker, tipo_evento, data_com, proporcao_de, proporcao_para, valor_fracoes, natureza_fiscal_fracoes, justificativa_natureza_fracoes)
        values ($1, 'HGLG11', 'desdobramento', '2026-03-10', 3, 4, 10, 'alienacao_fii', 'Informe do administrador')`, [c])
      await expect(env.db.query(`insert into public.eventos_corporativos (carteira_id, ticker, tipo_evento, data_com, proporcao_de, proporcao_para, natureza_fiscal_fracoes)
        values ($1, 'HGLG11', 'grupamento', '2026-04-10', 2, 1, 'qualquer')`, [c])).rejects.toThrow()
    })
  })
})

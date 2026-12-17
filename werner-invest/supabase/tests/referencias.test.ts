// Testes da migração 0006 (emissores, ativos, referências externas, reversão que preserva dependências).
import { beforeEach, describe, expect, it } from 'vitest'
import { criarBanco } from './apoio.ts'

const U1 = '11111111-1111-1111-1111-111111111111'
const U2 = '22222222-2222-2222-2222-222222222222'
const HASH = (n: number) => n.toString(16).padStart(64, '0')
const FP = (n: number) => (n + 1000).toString(16).padStart(64, 'a')
let env: Awaited<ReturnType<typeof criarBanco>>
let c1: string
let c2: string

const compra = (linha: number, id: string, o: Record<string, unknown> = {}) => ({
  linha, tipo_registro: 'operacao', status: 'novo', acao: 'importado', mensagens: [], identificador_externo: id, fingerprint: FP(linha),
  dados: { instituicao: 'Banco Inter', ticker: 'BBAS3', tipo_ativo: 'acao', tipo_operacao: 'compra', data: '2026-01-10',
    quantidade: '100', preco_unitario: '20', taxa_b3: '0.60', ...o },
})
const cab = (hash: string, origem = 'modelo_operacoes', carteira = () => c1) => ({
  carteira_id: carteira(), instituicao: 'Banco Inter', origem, nome_arquivo: 't.csv', hash_sha256: hash, versao_parser: `${origem}@1`,
})
const confirmar = (c: object, itens: object[]) =>
  env.db.query<{ id: string }>(`select public.confirmar_importacao($1::jsonb, $2::jsonb) as id`, [JSON.stringify(c), JSON.stringify(itens)])
const reverter = (id: string) => env.db.query<{ r: { preservados: { entidade: string; motivo: string }[] } }>(`select public.reverter_importacao($1) r`, [id])
const contar = async (sql: string, p: unknown[] = []) => (await env.db.query<{ n: number }>(sql, p)).rows[0].n

beforeEach(async () => {
  env = await criarBanco([U1, U2])
  c1 = await env.novaCarteira(U1)
  c2 = await env.novaCarteira(U2)
})

describe('0006 — emissores e ativos', () => {
  it('CNPJ validado, cadastro isolado por titular e CNPJ do provento completado pelo cadastro', async () => {
    await env.como(U1, async () => {
      await expect(env.db.query(`insert into public.emissores (cnpj, razao_social) values ('11222333000182', 'X')`)).rejects.toThrow()
      const e = (await env.db.query<{ id: string }>(`insert into public.emissores (cnpj, razao_social) values ('11222333000181', 'Empresa Teste SA') returning id`)).rows[0].id
      await env.db.query(`insert into public.ativos (ticker, tipo_ativo, emissor_id) values ('ITSA4', 'acao', $1)`, [e])
      const p = (await env.db.query<{ cnpj_pagador: string }>(`insert into public.proventos (carteira_id, instituicao, ticker, tipo_ativo, tipo_provento,
        data_com, quantidade_base, valor_unitario, valor_bruto) values ($1, 'Banco Inter', 'itsa4', 'acao', 'dividendo', '2026-03-01', 10, 1, 10)
        returning cnpj_pagador`, [c1])).rows[0]
      expect(p.cnpj_pagador).toBe('11222333000181')
    })
    await env.como(U2, async () => {
      expect(await contar(`select count(*)::int n from public.emissores`)).toBe(0)
      const outro = (await env.db.query<{ id: string }>(`select id from public.emissores`)).rows[0]
      expect(outro).toBeUndefined()
    })
  })
  it('ativo não pode apontar para emissor de outro titular', async () => {
    const e = await env.como(U1, async () => (await env.db.query<{ id: string }>(`insert into public.emissores (cnpj, razao_social) values ('11222333000181', 'Empresa A') returning id`)).rows[0].id)
    await env.como(U2, async () => {
      await expect(env.db.query(`insert into public.ativos (ticker, tipo_ativo, emissor_id) values ('ITSA4', 'acao', $1)`, [e])).rejects.toThrow(/mesmo titular/)
    })
  })
})

describe('0006 — referências externas múltiplas', () => {
  it('a mesma operação recebe referências da B3, do modelo e do cadastro manual, sem duplicar', async () => {
    await env.como(U1, async () => {
      const imp1 = (await confirmar(cab(HASH(1), 'b3_negociacao'), [compra(2, 'b3_negociacao:sintetico:abc:1')])).rows[0].id
      const op = (await env.db.query<{ id: string }>(`select id from public.operacoes where importacao_id = $1`, [imp1])).rows[0].id
      await confirmar(cab(HASH(2)), [{ ...compra(2, 'modelo_operacoes:N55'), status: 'possivel_duplicidade', acao: 'conciliado', vinculo_operacao_id: op }])
      await env.db.query(`insert into public.referencias_externas (carteira_id, entidade, registro_id, origem, identificador, oficial)
        values ($1, 'operacao', $2, 'manual', 'manual:nota-123', true)`, [c1, op])
      const refs = (await env.db.query<{ identificador: string; oficial: boolean }>(`select identificador, oficial from public.referencias_externas
        where registro_id = $1 order by identificador`, [op])).rows
      expect(refs).toEqual([
        { identificador: 'b3_negociacao:sintetico:abc:1', oficial: false },
        { identificador: 'manual:nota-123', oficial: true },
        { identificador: 'modelo_operacoes:N55', oficial: true },
      ])
      expect(await contar(`select count(*)::int n from public.operacoes`)).toBe(1)
    })
  })
  it('referência e conciliação não podem apontar para registro de outra carteira', async () => {
    const opU2 = await env.como(U2, async () => (await env.db.query<{ id: string }>(`insert into public.operacoes (carteira_id, instituicao, ticker, tipo_ativo, tipo_operacao, data, quantidade, preco_unitario)
      values ($1, 'Clear', 'BBAS3', 'acao', 'compra', '2026-01-10', 10, 20) returning id`, [c2])).rows[0].id)
    await env.como(U1, async () => {
      await expect(env.db.query(`insert into public.referencias_externas (carteira_id, entidade, registro_id, origem, identificador, oficial)
        values ($1, 'operacao', $2, 'manual', 'manual:x', true)`, [c1, opU2])).rejects.toThrow(/outra carteira/)
      await expect(confirmar(cab(HASH(3)), [{ ...compra(2, 'modelo_operacoes:Z1'), acao: 'conciliado', vinculo_operacao_id: opU2 }])).rejects.toThrow()
      expect(await contar(`select count(*)::int n from public.importacoes`)).toBe(0)
    })
    await env.como(U2, async () => {
      expect(await contar(`select count(*)::int n from public.operacoes where identificador_externo is null`)).toBe(1)
    })
  })
  it('excluir o registro apaga as referências dele', async () => {
    await env.como(U1, async () => {
      const imp = (await confirmar(cab(HASH(1)), [compra(2, 'modelo_operacoes:A1')])).rows[0].id
      await env.db.query(`delete from public.operacoes where importacao_id = $1`, [imp])
      expect(await contar(`select count(*)::int n from public.referencias_externas`)).toBe(0)
    })
  })
})

describe('0006 — reversão que preserva dependências (D-025)', () => {
  it('preserva operação editada depois e a confirmada por outra origem; remove o resto e registra o histórico', async () => {
    await env.como(U1, async () => {
      const imp = (await confirmar(cab(HASH(1)), [
        compra(2, 'modelo_operacoes:A1'),
        compra(3, 'modelo_operacoes:A2', { data: '2026-01-11' }),
        compra(4, 'modelo_operacoes:A3', { data: '2026-01-12' }),
      ])).rows[0].id
      const ids = (await env.db.query<{ id: string; data: string }>(`select id, data::text from public.operacoes order by data`)).rows
      await env.db.query(`update public.operacoes set preco_unitario = 21 where id = $1`, [ids[0].id]) // editada
      await confirmar(cab(HASH(2), 'b3_negociacao'), [{ ...compra(3, 'b3_negociacao:X9', { data: '2026-01-11' }), status: 'possivel_duplicidade', acao: 'conciliado', vinculo_operacao_id: ids[1].id }])
      const r = (await reverter(imp)).rows[0].r
      expect(r.preservados.map((p) => p.motivo).sort()).toEqual(['editado depois da importação', 'tem referência de outra origem (b3_negociacao:X9)'])
      expect((await env.db.query<{ data: string }>(`select data::text from public.operacoes order by data`)).rows.map((x) => x.data)).toEqual(['2026-01-10', '2026-01-11'])
      expect(await contar(`select count(*)::int n from public.operacoes where importacao_id is not null`)).toBe(0)
      expect(await contar(`select count(*)::int n from public.reversoes_importacao where importacao_id = $1`, [imp])).toBe(1)
      expect(await contar(`select count(*)::int n from public.referencias_externas where identificador = 'modelo_operacoes:A3'`)).toBe(0)
    })
  })
  it('venda posterior que ficaria sem posição continua bloqueando a reversão', async () => {
    await env.como(U1, async () => {
      const imp = (await confirmar(cab(HASH(1)), [compra(2, 'modelo_operacoes:A1')])).rows[0].id
      await env.db.query(`insert into public.operacoes (carteira_id, instituicao, ticker, tipo_ativo, tipo_operacao, data, quantidade, preco_unitario)
        values ($1, 'Banco Inter', 'BBAS3', 'acao', 'venda', '2026-02-01', 50, 25)`, [c1])
      await expect(reverter(imp)).rejects.toThrow(/excede a posição/)
      expect(await contar(`select count(*)::int n from public.importacoes where status = 'confirmada'`)).toBe(1)
    })
  })
})

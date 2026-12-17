// Testes das migrações 0007 (eventos corporativos) e 0008 (transferências de custódia) e da
// equivalência entre o banco e o motor TypeScript (mesma linha do tempo, mesmos bloqueios).
import { beforeEach, describe, expect, it } from 'vitest'
import { calcularCarteira, type EventoCorporativo, type Operacao, type Transferencia } from '../../src/lib/carteira.ts'
import { criarBanco } from './apoio.ts'

const U1 = '11111111-1111-1111-1111-111111111111'
const U2 = '22222222-2222-2222-2222-222222222222'
let env: Awaited<ReturnType<typeof criarBanco>>
let c1: string

beforeEach(async () => {
  env = await criarBanco([U1, U2])
  c1 = await env.novaCarteira(U1)
})

const operar = (tipo: 'compra' | 'venda', data: string, q: number, inst = 'Banco Inter', ticker = 'BBAS3') =>
  env.db.query(`insert into public.operacoes (carteira_id, instituicao, ticker, tipo_ativo, tipo_operacao, data, quantidade, preco_unitario)
    values ($1, $2, $3, 'acao', $4, $5, $6, 10)`, [c1, inst, ticker, tipo, data, q])
const evento = (tipo: string, data: string, de: number, para: number, extra: Record<string, unknown> = {}) => {
  const v: Record<string, unknown> = { ticker: 'BBAS3', tipo_evento: tipo, data_com: data, proporcao_de: de, proporcao_para: para, ...extra }
  const cols = Object.keys(v)
  return env.db.query<{ id: string }>(`insert into public.eventos_corporativos (carteira_id, ${cols.join(', ')})
    values ($1, ${cols.map((_, i) => `$${i + 2}`).join(', ')}) returning id`, [c1, ...cols.map((k) => v[k])])
}
const transferir = (data: string, q: number, de = 'Banco Inter', para = 'Clear') =>
  env.db.query<{ id: string }>(`insert into public.transferencias_custodia (carteira_id, ticker, data, quantidade, instituicao_origem, instituicao_destino)
    values ($1, 'BBAS3', $2, $3, $4, $5) returning id`, [c1, data, q, de, para])

describe('0007 — eventos corporativos', () => {
  it('grupamento reduz a posição: venda acima da nova quantidade é recusada; abaixo, aceita', async () => {
    await env.como(U1, async () => {
      await operar('compra', '2026-01-10', 105)
      await evento('grupamento', '2026-03-01', 10, 1)
      await expect(operar('venda', '2026-04-01', 11)).rejects.toThrow(/excede a posição disponível \(10\)/)
      await expect(operar('venda', '2026-04-01', 10)).resolves.toBeTruthy()
    })
  })
  it('incluir um grupamento depois de uma venda existente que ficaria descoberta é recusado', async () => {
    await env.como(U1, async () => {
      await operar('compra', '2026-01-10', 100)
      await operar('venda', '2026-04-01', 50)
      await expect(evento('grupamento', '2026-03-01', 10, 1)).rejects.toThrow(/excede/)
    })
  })
  it('excluir um desdobramento que sustentava vendas posteriores é recusado', async () => {
    await env.como(U1, async () => {
      await operar('compra', '2026-01-10', 100)
      const id = (await evento('desdobramento', '2026-03-01', 1, 2)).rows[0].id
      await operar('venda', '2026-04-01', 150)
      await expect(env.db.query(`delete from public.eventos_corporativos where id = $1`, [id])).rejects.toThrow(/excede/)
    })
  })
  it('bonificação exige custo atribuído; proporção precisa combinar com o tipo', async () => {
    await env.como(U1, async () => {
      await operar('compra', '2026-01-10', 100)
      await expect(evento('bonificacao', '2026-03-01', 10, 1)).rejects.toThrow(/bonificacao_custo/)
      await expect(evento('desdobramento', '2026-03-01', 2, 1)).rejects.toThrow(/evento_proporcao/)
      await expect(evento('bonificacao', '2026-03-01', 10, 1, { custo_atribuido_unitario: 0 })).resolves.toBeTruthy()
    })
  })
  it('RLS: outro titular não vê nem cria eventos na carteira alheia', async () => {
    await env.como(U1, async () => { await operar('compra', '2026-01-10', 100); await evento('desdobramento', '2026-03-01', 1, 2) })
    await env.como(U2, async () => {
      expect((await env.db.query(`select * from public.eventos_corporativos`)).rows).toHaveLength(0)
      await expect(evento('desdobramento', '2026-05-01', 1, 2)).rejects.toThrow(/row-level security/)
    })
  })
})

describe('0008 — transferências de custódia', () => {
  it('não muda a posição consolidada; vender no destino depois é aceito', async () => {
    await env.como(U1, async () => {
      await operar('compra', '2026-01-10', 100)
      await transferir('2026-02-01', 40)
      await expect(operar('venda', '2026-03-01', 100, 'Clear')).resolves.toBeTruthy()
    })
  })
  it('transferir mais que o total é recusado; mesma instituição de origem e destino é recusada', async () => {
    await env.como(U1, async () => {
      await operar('compra', '2026-01-10', 100)
      await expect(transferir('2026-02-01', 101)).rejects.toThrow(/Transferência de 101/)
      await expect(transferir('2026-02-01', 10, 'Clear', ' clear ')).rejects.toThrow(/transferencia_instituicoes/)
    })
  })
  it('RLS nas transferências', async () => {
    await env.como(U1, async () => { await operar('compra', '2026-01-10', 100); await transferir('2026-02-01', 10) })
    await env.como(U2, async () => {
      expect((await env.db.query(`select * from public.transferencias_custodia`)).rows).toHaveLength(0)
    })
  })
})

describe('equivalência banco × TypeScript (linha do tempo unificada)', () => {
  it('mesmo cenário com compras, transferência, grupamento e bonificação: mesmos bloqueios', async () => {
    const ops: Operacao[] = []
    const eventos: EventoCorporativo[] = []
    const transferencias: Transferencia[] = []
    let k = 0
    const novaOp = (tipo: 'compra' | 'venda', data: string, q: number, inst: string): Operacao =>
      ({ id: `o${++k}`, carteira_id: c1, instituicao: inst, ticker: 'BBAS3', tipo_ativo: 'acao', tipo_operacao: tipo, data, quantidade: q,
        preco_unitario: 10, taxa_b3: 0, corretagem: 0, outras_taxas: 0, origem_taxa_b3: 'nota_corretagem', criado_em: `t${k}` })
    await env.como(U1, async () => {
      for (const [tipo, data, q, inst] of [['compra', '2026-01-10', 37, 'Banco Inter'], ['compra', '2026-01-11', 58, 'Clear'], ['compra', '2026-01-12', 9, 'XP']] as const) {
        await operar(tipo, data, q, inst); ops.push(novaOp(tipo, data, q, inst))
      }
      await transferir('2026-02-01', 20, 'Clear', 'Banco Inter')
      transferencias.push({ id: 't1', carteira_id: c1, ticker: 'BBAS3', data: '2026-02-01', quantidade: 20, instituicao_origem: 'Clear', instituicao_destino: 'Banco Inter' })
      await evento('grupamento', '2026-03-01', 4, 1)
      eventos.push({ id: 'e1', carteira_id: c1, ticker: 'BBAS3', tipo_evento: 'grupamento', data_com: '2026-03-01', proporcao_de: 4, proporcao_para: 1 })
      await evento('bonificacao', '2026-04-01', 5, 1, { custo_atribuido_unitario: 2 })
      eventos.push({ id: 'e2', carteira_id: c1, ticker: 'BBAS3', tipo_evento: 'bonificacao', data_com: '2026-04-01', proporcao_de: 5, proporcao_para: 1, custo_atribuido_unitario: 2 })
      const qtdTs = calcularCarteira(ops, { eventos, transferencias }).posicoes[0].quantidade.toNumber()
      // por instituição: Inter 57→14→16, Clear 38→9→10, XP 9→2→2 = 28
      expect(qtdTs).toBe(28)
      await expect(operar('venda', '2026-05-01', qtdTs + 1)).rejects.toThrow(/excede a posição disponível \(28\)/)
      await expect(operar('venda', '2026-05-01', qtdTs)).resolves.toBeTruthy()
    })
  })
})

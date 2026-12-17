// 0024: carteira só é excluída vazia (usuário SINTÉTICO).
import { describe, expect, it } from 'vitest'
import { criarBanco } from './apoio.ts'

const U = '11111111-1111-1111-1111-111111111111'
describe('0024 — excluir carteira vazia', () => {
  it('exclui vazia; recusa com operação', async () => {
    const { db, como, novaCarteira } = await criarBanco([U])
    const vazia = await novaCarteira(U, 'Vazia')
    await como(U, () => db.query('delete from public.carteiras where id = $1', [vazia]))
    expect((await db.query('select 1 from public.carteiras where id = $1', [vazia])).rows).toHaveLength(0)
    const cheia = await novaCarteira(U, 'Cheia')
    await como(U, () => db.query(`insert into public.operacoes (carteira_id, instituicao, ticker, tipo_ativo, tipo_operacao, data, quantidade, preco_unitario)
      values ($1, 'Inter', 'SINT3', 'acao', 'compra', '2026-01-02', 1, 10)`, [cheia]))
    await expect(como(U, () => db.query('delete from public.carteiras where id = $1', [cheia]))).rejects.toThrow(/carteira_nao_vazia/)
  })
})

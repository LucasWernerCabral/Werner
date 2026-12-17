// Testes da migração 0004 (importações + ajustes D-017/D-018/BDR) em Postgres de memória.
import { beforeEach, describe, expect, it } from 'vitest'
import { criarBanco } from './apoio.ts'

const U1 = '11111111-1111-1111-1111-111111111111'
const U2 = '22222222-2222-2222-2222-222222222222'
const HASH = (n: number) => n.toString(16).padStart(64, '0')
const FP = (n: number) => (n + 1000).toString(16).padStart(64, 'a')

let env: Awaited<ReturnType<typeof criarBanco>>
let c1: string

const compra = (linha: number, o: Record<string, unknown> = {}) => ({
  linha, tipo_registro: 'operacao', status: 'novo', acao: 'importado', mensagens: [],
  identificador_externo: `modelo_operacoes:L${linha}`, fingerprint: FP(linha),
  dados: { instituicao: 'Banco Inter', ticker: 'BBAS3', tipo_ativo: 'acao', tipo_operacao: 'compra', data: '2026-01-10',
    quantidade: '100', preco_unitario: '20', taxa_b3: '0.60', ...o },
})
const cabecalho = (hash = HASH(1), origem = 'modelo_operacoes') => ({
  carteira_id: c1, instituicao: 'Banco Inter', origem, nome_arquivo: 'teste.csv', hash_sha256: hash,
  versao_parser: 'modelo_operacoes@1', periodo_inicio: '2026-01-01', periodo_fim: '2026-03-31',
})
const confirmar = (cab: object, itens: object[]) =>
  env.db.query<{ id: string }>(`select public.confirmar_importacao($1::jsonb, $2::jsonb) as id`, [JSON.stringify(cab), JSON.stringify(itens)])
const reverter = (id: string) => env.db.query(`select public.reverter_importacao($1)`, [id])
const contar = async (sql: string, p: unknown[] = []) => (await env.db.query<{ n: number }>(sql, p)).rows[0].n

beforeEach(async () => {
  env = await criarBanco([U1, U2])
  c1 = await env.novaCarteira(U1)
})

describe('migração 0004 — confirmação de importação', () => {
  it('grava operações, itens e totais numa transação', async () => {
    await env.como(U1, async () => {
      const id = (await confirmar(cabecalho(), [compra(2), compra(3, { data: '2026-02-10', quantidade: '50' }),
        { linha: 4, tipo_registro: 'evento_corporativo', status: 'pendente', acao: 'mantido_pendente', mensagens: ['Desdobramento ainda não suportado'], dados: { ticker: 'BBAS3' } },
        { linha: 5, tipo_registro: 'desconhecido', status: 'erro', acao: 'ignorado', mensagens: ['data inválida'], dados: {} },
      ])).rows[0].id
      const imp = (await env.db.query<Record<string, number>>(`select total_linhas, total_importadas, total_pendentes, total_erros from public.importacoes where id = $1`, [id])).rows[0]
      expect(imp).toEqual({ total_linhas: 4, total_importadas: 2, total_pendentes: 1, total_erros: 1 })
      expect(await contar(`select count(*)::int n from public.operacoes where importacao_id = $1 and origem = 'importacao'`, [id])).toBe(2)
      expect(await contar(`select count(*)::int n from public.importacoes_itens where importacao_id = $1 and operacao_id is not null`, [id])).toBe(2)
      const pend = await env.db.query<{ mensagens: string[] }>(`select mensagens from public.importacoes_itens where importacao_id = $1 and acao = 'mantido_pendente'`, [id])
      expect(pend.rows[0].mensagens).toEqual(['Desdobramento ainda não suportado'])
    })
  })

  it('1º nível: o mesmo arquivo (hash) não é importado duas vezes; após reverter, pode de novo', async () => {
    await env.como(U1, async () => {
      const id = (await confirmar(cabecalho(), [compra(2)])).rows[0].id
      await expect(confirmar(cabecalho(), [compra(2)])).rejects.toThrow(/já foi importado/)
      await reverter(id)
      await expect(confirmar(cabecalho(), [compra(2)])).resolves.toBeTruthy()
    })
  })

  it('2º nível: identificador externo repetido em outro arquivo é recusado pelo banco', async () => {
    await env.como(U1, async () => {
      await confirmar(cabecalho(HASH(1)), [compra(2)])
      await expect(confirmar(cabecalho(HASH(2)), [compra(2)])).rejects.toThrow(/operacoes_identificador_externo/)
    })
  })

  it('3º nível: mesma impressão digital com outro identificador é aceita (negócios legítimos iguais)', async () => {
    await env.como(U1, async () => {
      await confirmar(cabecalho(HASH(1)), [compra(2)])
      await expect(confirmar(cabecalho(HASH(2)), [{ ...compra(2), identificador_externo: 'modelo_operacoes:outro' }])).resolves.toBeTruthy()
      expect(await contar(`select count(*)::int n from public.operacoes where fingerprint = $1`, [FP(2)])).toBe(2)
    })
  })

  it('erro em qualquer linha desfaz a importação inteira (venda acima da posição)', async () => {
    await env.como(U1, async () => {
      await expect(confirmar(cabecalho(), [compra(2), compra(3, { tipo_operacao: 'venda', quantidade: '150', data: '2026-02-01' })]))
        .rejects.toThrow(/excede a posição/)
      expect(await contar(`select count(*)::int n from public.operacoes`)).toBe(0)
      expect(await contar(`select count(*)::int n from public.importacoes`)).toBe(0)
    })
  })

  it('conciliação: vincula operação manual existente sem duplicar e marca o identificador', async () => {
    await env.como(U1, async () => {
      const manual = (await env.db.query<{ id: string }>(`insert into public.operacoes (carteira_id, instituicao, ticker, tipo_ativo, tipo_operacao, data, quantidade, preco_unitario, taxa_b3)
        values ($1, 'Banco Inter', 'BBAS3', 'acao', 'compra', '2026-01-10', 100, 20, 0.6) returning id`, [c1])).rows[0].id
      const id = (await confirmar(cabecalho(), [{ ...compra(2), status: 'possivel_duplicidade', acao: 'conciliado', vinculo_operacao_id: manual }])).rows[0].id
      expect(await contar(`select count(*)::int n from public.operacoes`)).toBe(1)
      const op = (await env.db.query<{ identificador_externo: string; origem: string }>(`select identificador_externo, origem from public.operacoes where id = $1`, [manual])).rows[0]
      expect(op).toEqual({ identificador_externo: 'modelo_operacoes:L2', origem: 'manual' })
      await reverter(id)
      expect(await contar(`select count(*)::int n from public.operacoes where id = $1 and identificador_externo is null`, [manual])).toBe(1)
    })
  })
})

describe('migração 0004 — reversão', () => {
  it('remove só o que a importação criou e preserva o histórico', async () => {
    await env.como(U1, async () => {
      await env.db.query(`insert into public.operacoes (carteira_id, instituicao, ticker, tipo_ativo, tipo_operacao, data, quantidade, preco_unitario)
        values ($1, 'Clear', 'ITSA4', 'acao', 'compra', '2026-01-02', 10, 10)`, [c1])
      const id = (await confirmar(cabecalho(), [compra(2), compra(3, { tipo_operacao: 'venda', quantidade: '30', data: '2026-02-01' })])).rows[0].id
      await reverter(id)
      expect(await contar(`select count(*)::int n from public.operacoes`)).toBe(1)
      expect(await contar(`select count(*)::int n from public.importacoes_itens where importacao_id = $1`, [id])).toBe(2)
      expect((await env.db.query<{ status: string }>(`select status from public.importacoes where id = $1`, [id])).rows[0].status).toBe('revertida')
      await expect(reverter(id)).rejects.toThrow(/já foi revertida/)
    })
  })

  it('é recusada se uma venda manual posterior depende das compras importadas', async () => {
    await env.como(U1, async () => {
      const id = (await confirmar(cabecalho(), [compra(2)])).rows[0].id
      await env.db.query(`insert into public.operacoes (carteira_id, instituicao, ticker, tipo_ativo, tipo_operacao, data, quantidade, preco_unitario)
        values ($1, 'Banco Inter', 'BBAS3', 'acao', 'venda', '2026-03-01', 40, 25)`, [c1])
      await expect(reverter(id)).rejects.toThrow(/excede a posição/)
      expect(await contar(`select count(*)::int n from public.operacoes where importacao_id = $1`, [id])).toBe(1)
    })
  })
})

describe('migração 0004 — proventos importados', () => {
  const anuncio = (linha: number, o: Record<string, unknown> = {}) => ({
    linha, tipo_registro: 'provento_anuncio', status: 'novo', acao: 'importado', mensagens: [], identificador_externo: `modelo_proventos:L${linha}`,
    fingerprint: FP(linha), dados: { instituicao: 'Banco Inter', ticker: 'TAEE11', tipo_ativo: 'acao', tipo_provento: 'dividendo', status: 'anunciado',
      data_com: '2026-03-10', data_pagamento_prevista: '2026-04-15', quantidade_base: '100', valor_unitario: '0.8', valor_bruto: '80', ...o },
  })
  const credito = (linha: number, o: Record<string, unknown> = {}, d: Record<string, unknown> = {}) => ({
    linha, tipo_registro: 'provento_credito', status: 'novo', acao: 'importado', mensagens: [], identificador_externo: `modelo_proventos:C${linha}`,
    fingerprint: FP(linha + 50), ...o, dados: { instituicao: 'Banco Inter', ticker: 'ITSA4', tipo_ativo: 'acao', tipo_provento: 'jcp',
      data_com: '2026-03-01', data_recebimento: '2026-04-01', quantidade_base: '100', valor_unitario: '0.1', valor_bruto: '10', valor_irrf: '1.75', ...d },
  })

  it('anúncios e créditos separados; crédito vinculado a anúncio existente quita o provento', async () => {
    await env.como(U1, async () => {
      const imp1 = (await confirmar(cabecalho(HASH(1), 'modelo_proventos'), [anuncio(2)])).rows[0].id
      const prov = (await env.db.query<{ id: string }>(`select id from public.proventos where importacao_id = $1`, [imp1])).rows[0].id
      await confirmar(cabecalho(HASH(2), 'modelo_proventos'), [
        credito(2, { vinculo_provento_id: prov }, { ticker: 'TAEE11', tipo_provento: 'dividendo', valor_bruto: '50', valor_irrf: '0', data_recebimento: '2026-04-15' }),
        credito(3), // crédito sem anúncio: cria provento recebido
      ])
      const p = (await env.db.query<{ status: string }>(`select status from public.proventos where id = $1`, [prov])).rows[0]
      expect(p.status).toBe('parcialmente_recebido')
      const novo = (await env.db.query<{ status: string; valor_irrf: string }>(`select status, valor_irrf::text from public.proventos where ticker = 'ITSA4'`)).rows[0]
      expect(novo).toEqual({ status: 'recebido', valor_irrf: '1.75' })
      expect(await contar(`select count(*)::int n from public.recebimentos_proventos r join public.proventos p on p.id = r.provento_id where p.ticker = 'ITSA4' and r.importacao_id is not null`)).toBe(1)
    })
  })

  it('reverter o arquivo de créditos devolve o anúncio ao status anterior', async () => {
    await env.como(U1, async () => {
      await confirmar(cabecalho(HASH(1), 'modelo_proventos'), [anuncio(2)])
      const prov = (await env.db.query<{ id: string }>(`select id from public.proventos`)).rows[0].id
      const imp2 = (await confirmar(cabecalho(HASH(2), 'modelo_proventos'), [credito(2, { vinculo_provento_id: prov },
        { ticker: 'TAEE11', tipo_provento: 'dividendo', valor_bruto: '80', valor_irrf: '0', data_recebimento: '2026-04-15' })])).rows[0].id
      expect((await env.db.query<{ status: string }>(`select status from public.proventos where id = $1`, [prov])).rows[0].status).toBe('recebido')
      await reverter(imp2)
      expect((await env.db.query<{ status: string }>(`select status from public.proventos where id = $1`, [prov])).rows[0].status).toBe('anunciado')
    })
  })

  it('D-025 (0006): reverter anúncio com crédito manual posterior preserva o anúncio e o crédito', async () => {
    await env.como(U1, async () => {
      const imp = (await confirmar(cabecalho(HASH(1), 'modelo_proventos'), [anuncio(2)])).rows[0].id
      const prov = (await env.db.query<{ id: string }>(`select id from public.proventos`)).rows[0].id
      await env.db.query(`insert into public.recebimentos_proventos (provento_id, data_recebimento, valor_bruto) values ($1, '2026-04-15', 20)`, [prov])
      await reverter(imp)
      expect(await contar(`select count(*)::int n from public.proventos where id = $1 and importacao_id is null`, [prov])).toBe(1)
      const h = (await env.db.query<{ preservados: { motivo: string }[] }>(`select preservados from public.reversoes_importacao where importacao_id = $1`, [imp])).rows[0]
      expect(h.preservados[0].motivo).toMatch(/créditos lançados depois/)
    })
  })
})

describe('migração 0004 — ajustes D-017, D-018 e BDR', () => {
  it('D-017: ao quitar, IRRF e deduções do provento passam a ser a soma efetiva dos créditos', async () => {
    await env.como(U1, async () => {
      const id = (await env.db.query<{ id: string }>(`insert into public.proventos (carteira_id, instituicao, ticker, tipo_ativo, tipo_provento, data_com,
        quantidade_base, valor_unitario, valor_bruto, valor_irrf) values ($1,'Banco Inter','ITSA4','acao','jcp','2026-03-01',100,1,100,17.5) returning id`, [c1])).rows[0].id
      await env.db.query(`insert into public.recebimentos_proventos (provento_id, data_recebimento, valor_bruto, valor_irrf) values ($1,'2026-04-01',60,10.5)`, [id])
      await env.db.query(`insert into public.recebimentos_proventos (provento_id, data_recebimento, valor_bruto, valor_irrf) values ($1,'2026-05-01',40,7.01)`, [id])
      const p = (await env.db.query<{ status: string; valor_irrf: string; valor_liquido: string }>(`select status, valor_irrf::text, valor_liquido::text from public.proventos where id = $1`, [id])).rows[0]
      expect(p).toEqual({ status: 'recebido', valor_irrf: '17.51', valor_liquido: '82.49' })
    })
  })

  it('D-018: regras de FII existem, mas não são de aplicação automática', async () => {
    const r = await env.como(U1, () => env.db.query<{ n: number }>(`select count(*)::int n from public.aliquotas_ir_proventos where tipo_provento = 'rendimento_fii' and not aplicacao_automatica and condicoes is not null`))
    expect(r.rows[0].n).toBe(2)
  })

  it('BDR: imposto estrangeiro e taxa da depositária entram no líquido', async () => {
    await env.como(U1, async () => {
      const r = await env.db.query<{ valor_liquido: string }>(`insert into public.proventos (carteira_id, instituicao, ticker, tipo_ativo, tipo_provento, data_com,
        quantidade_base, valor_unitario, valor_bruto, imposto_exterior, taxas_depositaria, moeda_original, valor_bruto_moeda, taxa_cambio)
        values ($1,'Banco Inter','AAPL34','bdr','rendimento_bdr','2026-03-01',10,1,10,3,0.2,'USD',1.85,5.4) returning valor_liquido::text`, [c1])
      expect(r.rows[0].valor_liquido).toBe('6.80')
    })
  })
})

describe('migração 0004 — RLS', () => {
  it('outro usuário não vê, não confirma nem reverte importações alheias', async () => {
    const id = (await env.como(U1, () => confirmar(cabecalho(), [compra(2)]))).rows[0].id
    await env.como(U2, async () => {
      expect(await contar(`select count(*)::int n from public.importacoes`)).toBe(0)
      expect(await contar(`select count(*)::int n from public.importacoes_itens`)).toBe(0)
      await expect(confirmar({ ...cabecalho(HASH(9)) }, [compra(2)])).rejects.toThrow()
      await expect(reverter(id)).rejects.toThrow(/não encontrada/)
      expect((await env.db.query(`delete from public.importacoes where id = $1 returning id`, [id])).rows).toHaveLength(0)
    })
    await env.como(U1, async () => {
      expect((await env.db.query(`delete from public.importacoes where id = $1 returning id`, [id])).rows).toHaveLength(0)
    })
  })
})

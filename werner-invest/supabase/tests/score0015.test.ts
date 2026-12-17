// Testes da migração 0015 (Werner Score) com as consultas reais de coleta/werner_coleta/score_banco.py e radar_banco.py.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'
import { criarBanco } from './apoio.ts'

const U1 = '11111111-1111-1111-1111-111111111111'
let env: Awaited<ReturnType<typeof criarBanco>>
beforeEach(async () => { env = await criarBanco([U1]) })
async function comoColetor<T>(fn: () => Promise<T>): Promise<T> {
  await env.db.exec('set role coletor_mercado')
  try { return await fn() } finally { await env.db.exec('reset role') }
}
// Extrai as constantes SQL do Python e troca %s → $n (e %% → %), como o psycopg faria.
const py = readFileSync(join(process.cwd(), 'coleta/werner_coleta/score_banco.py'), 'utf8')
function sqlDe(nome: string): string {
  const m = py.match(new RegExp(`${nome} = """([\\s\\S]*?)"""`))
  if (!m) throw new Error(nome)
  let n = 0
  return m[1].replace(/\\\\/g, '\\').replace(/%s/g, () => `$${++n}`).replace(/%%/g, '%')
}
const h = (c: string) => c.repeat(64)

describe('0015 — Werner Score', () => {
  it('parâmetros score-v1 com os pesos originais; coletor só lê parâmetros e cobertura', async () => {
    await comoColetor(async () => {
      const [{ parametros }] = (await env.db.query<{ parametros: { pesos: Record<string, number> } }>('select parametros from public.score_parametros where vigente')).rows
      expect(parametros.pesos).toEqual({ estabilidade: 25, dividendos: 20, saude_financeira: 15, lucros: 15, caixa: 10, valuation: 5, governanca: 5, setor: 5 })
      await expect(env.db.query(`update public.score_parametros set vigente = false`)).rejects.toThrow(/permission denied/)
      await expect(env.db.query(`insert into public.mercado_cobertura_proventos (ticker, fonte_id, inicio, fim, metodo) values ('TAEE11', 'b3_proventos', '2020-01-01', '2026-12-01', 'teste')`)).rejects.toThrow(/permission denied/)
    })
  })

  it('consultas do score_banco rodam como coletor e a gravação respeita as regras', async () => {
    await env.db.exec(`insert into public.mercado_emissores (cnpj, razao_social, fonte_id, data_referencia, hash_conteudo, categoria_contabil, segmento_governanca, free_float_pct)
      values ('00000000000191', 'SINTETICA', 'cvm_cad', '2026-12-01', '${h('a')}', 'nao_financeira', 'novo_mercado', 40)`)
    await env.db.exec(`insert into public.mercado_ativos (ticker, cnpj_emissor, tipo_ativo, fonte_id, data_referencia, hash_conteudo) values ('SINT3', '00000000000191', 'acao', 'b3_cadastro', '2026-12-01', '${h('b')}')`)
    await env.db.exec(`insert into public.mercado_fundamentos (cnpj, documento, data_referencia, versao_documento, consolidado, conta, descricao_conta, valor, escala, ordem_exercicio, fonte_id, data_publicacao, hash_conteudo) values
      ('00000000000191', 'DFP', '2025-12-31', 1, true, '6.01.01.02', 'Depreciação e amortização', 50, 'MIL', 'ÚLTIMO', 'cvm_dfp', '2026-03-20', '${h('c')}'),
      ('00000000000191', 'DFP', '2025-12-31', 1, true, '2.03', 'Patrimônio Líquido Consolidado', 500, 'MIL', 'ÚLTIMO', 'cvm_dfp', '2026-03-20', '${h('c')}'),
      ('00000000000191', 'DFP', '2025-12-31', 1, true, '5.01', 'DMPL fora da lista', 1, 'MIL', 'ÚLTIMO', 'cvm_dfp', '2026-03-20', '${h('c')}')`)
    await env.db.exec(`insert into public.mercado_composicao_capital (cnpj, documento, data_referencia, versao_documento, acoes_total, tesouraria_total, fonte_id, data_publicacao, hash_conteudo) values
      ('00000000000191', 'DFP', '2025-12-31', 1, 1000, 10, 'cvm_dfp', '2026-03-20', '${h('d')}'),
      ('00000000000191', 'DFP', '2026-12-31', 1, 2000, 0, 'cvm_dfp', '2027-03-20', '${h('d')}')`)
    await env.db.exec(`insert into public.mercado_cobertura_proventos (ticker, fonte_id, inicio, fim, metodo) values ('SINT3', 'b3_proventos', '2020-01-01', '2026-12-01', 'conferido com o RI')`)
    await comoColetor(async () => {
      const contas = (await env.db.query<{ conta: string }>(sqlDe('CONTAS_SQL'), ['2026-12-16', '2019-01-01'])).rows.map((r) => r.conta).sort()
      expect(contas).toEqual(['2.03', '6.01.01.02'])
      // sem look-ahead: a composição publicada em 2027 não aparece
      const cap = (await env.db.query(sqlDe('CAPITAL_SQL'), ['2026-12-16'])).rows
      expect(cap).toHaveLength(1); expect(cap[0]).toMatchObject({ cnpj: '00000000000191', acoes_total: '1000', tesouraria_total: '10' })
      expect((await env.db.query(sqlDe('PERIODO_SQL'), ['2026-12-16'])).rows).toHaveLength(1)
      await env.db.query(sqlDe('PRAZOS_SQL'))
      await env.db.query(sqlDe('REGULATORIOS_SQL'), ['2026-12-16'])
      expect((await env.db.query(sqlDe('EMISSORES_SQL'))).rows).toHaveLength(1)
      await env.db.query(`select c.ticker, c.inicio, c.fim from public.mercado_cobertura_proventos c join public.fontes_dados f on f.id = c.fonte_id where f.situacao = 'aprovada' and c.comprovado_em <= $1`, ['2026-12-16'])

      const id = (await env.db.query<{ id: number }>(`insert into public.score_execucoes (data_referencia, versao_metodologia, parametros, fontes, status, observacoes, universo)
        values ('2026-12-16', 'score-v1', '{}', '{}', 'valido', null, 1) returning id`)).rows[0].id
      const ins = `insert into public.mercado_scores (ticker, data_referencia, versao_metodologia, score, componentes, pesos, cobertura, definitivo,
        execucao_id, situacao, pontuacao_maxima_possivel, classificacao, categoria_contabil, impedimentos, motivos, fontes)
        values ($1, '2026-12-16', 'score-v1', $2, '{}', '{}', $3, $4, ${id}, $5, $6, $7, 'nao_financeira', $8, '{}', '{}')`
      await env.db.query(ins, ['SINT3', 84.4, 91.25, true, 'definitivo', 93.1, 'alta', []])
      // PL negativo / recuperação judicial: nunca Alta/Excelente
      await expect(env.db.query(ins, ['SINT4', 84.4, 91.25, true, 'definitivo', 93.1, 'alta', ['Patrimônio líquido negativo.']])).rejects.toThrow(/score_impedimento_sem_alta/)
      // provisório não pode estar marcado como definitivo; definitivo exige cobertura >= 80
      await expect(env.db.query(ins, ['SINT5', 60, 70, true, 'provisorio', 90, 'atencao', []])).rejects.toThrow(/score_situacao_coerente|score_definitivo_cobertura/)
      // não calculado não tem pontuação
      await expect(env.db.query(ins, ['SINT6', 30, 40, false, 'nao_calculado', null, null, []])).rejects.toThrow(/score_intervalo/)
      await env.db.query(ins, ['SINT6', null, 40, false, 'nao_calculado', null, null, []])
      // v0.12 (0016): ranking só para definitivo sem impedimento; sub-scores com a mesma regra
      await expect(env.db.query(`update public.mercado_scores set elegivel_ranking = true where ticker = 'SINT6'`)).rejects.toThrow(/score_ranking_so_definitivo_sem_impedimento/)
      await env.db.query(`update public.mercado_scores set elegivel_ranking = true, classificacao_matematica = 'alta' where ticker = 'SINT3'`)
      await env.db.query(ins.replace("'nao_financeira'", "'nao_financeira'"), ['SINT7', 84.4, 91.25, false, 'provisorio', 93.1, 'inelegivel', ['Negociação suspensa.']])
      const sub = sqlDe('SUBSCORE_SQL')
      const argsSub = (t: string, ok: boolean, imp: string[]) => [t, '2026-12-16', 'score-v2.1', 'dividend', id, 70, 90, 80, 'definitivo', 'moderada', 'moderada', ok, '[]', imp, []]
      await env.db.query(sub, argsSub('SINT3', true, []))
      await env.db.query(sub, argsSub('SINT3', true, []))  // reexecução atualiza
      await expect(env.db.query(sub, argsSub('SINT7', true, ['Negociação suspensa.']))).rejects.toThrow(/subscore_ranking/)
    })
    await env.como(U1, async () => {
      expect((await env.db.query<{ status: string }>('select status from public.score_ultimo')).rows).toEqual([{ status: 'valido' }])
      expect((await env.db.query('select ticker from public.mercado_scores order by ticker')).rows).toEqual([{ ticker: 'SINT3' }, { ticker: 'SINT6' }, { ticker: 'SINT7' }])
      expect((await env.db.query('select ticker, tipo from public.mercado_subscores')).rows).toEqual([{ ticker: 'SINT3', tipo: 'dividend' }])
      expect((await env.db.query<{ versao: string }>('select versao from public.score_parametros where vigente')).rows).toEqual([{ versao: 'score-v2.1' }])
      await expect(env.db.query(`insert into public.score_execucoes (data_referencia, versao_metodologia, parametros, status) values ('2026-12-17', 'score-v1', '{}', 'valido')`)).rejects.toThrow(/row-level security/)
    })
  })
})

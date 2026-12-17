// Testes da migração 0017 (compatibilidade): séries de preço, prazos regulatórios e parâmetros do titular.
import { beforeEach, describe, expect, it } from 'vitest'
import { criarBanco } from './apoio.ts'

const U1 = '11111111-1111-1111-1111-111111111111'
const U2 = '22222222-2222-2222-2222-222222222222'
let env: Awaited<ReturnType<typeof criarBanco>>
beforeEach(async () => { env = await criarBanco([U1, U2]) })
const h = (c: string) => c.repeat(64)

describe('0017 — compatibilidade', () => {
  it('serie_precos devolve os últimos N pregões por código, com o preço ajustado e sem cotações divergentes', async () => {
    const linhas = Array.from({ length: 5 }, (_, i) => `('SINT3', '2026-12-0${i + 1}', ${10 + i}, ${i === 4 ? 'null' : 9 + i}, ${i === 4 ? 'null' : 0.9}, '${i === 2 ? 'divergente' : 'valido'}')`).join(',')
    await env.db.exec(`insert into public.mercado_cotacoes (ticker, data, fechamento, fechamento_ajustado, fator_ajuste_eventos, status_qualidade, fonte_id, data_referencia, hash_conteudo)
      select v.t, v.d::date, v.f, v.a, v.fa, v.q, 'b3_cotahist', v.d::date, '${h('e')}' from (values ${linhas}) as v(t, d, f, a, fa, q)`)
    await env.como(U1, async () => {
      const [r] = (await env.db.query<{ ticker: string; datas: string[]; precos: string[]; ultima_data: string; ultimo_fechamento: string }>(
        `select ticker, datas::text[] as datas, precos::text[] as precos, ultima_data::text, ultimo_fechamento::text from public.serie_precos($1, $2)`, [['SINT3'], 3])).rows
      expect(r.datas).toEqual(['2026-12-02', '2026-12-04', '2026-12-05'])  // 03/12 divergente fica de fora
      expect(r.precos.map(Number)).toEqual([10, 12, 14])                      // ajustado quando existe; senão o original
      expect([r.ultima_data, Number(r.ultimo_fechamento)]).toEqual(['2026-12-05', 14])
    })
  })

  it('prazos: prorrogação ou dispensa, só leitura para usuário e coletor; parâmetros de compatibilidade no perfil do titular', async () => {
    await env.db.exec(`insert into public.mercado_prazos_regulatorios (periodo_fim, prazo, motivo) values ('2026-09-30', '2026-12-20', 'Prorrogação geral (teste)')`)
    await expect(env.db.exec(`insert into public.mercado_prazos_regulatorios (periodo_fim, prazo, dispensado, motivo) values ('2026-06-30', '2026-08-30', true, 'incoerente')`)).rejects.toThrow(/prazo_ou_dispensa/)
    await env.como(U1, async () => {
      expect((await env.db.query('select periodo_fim::text from public.mercado_prazos_regulatorios')).rows).toEqual([{ periodo_fim: '2026-09-30' }])
      await env.db.query(`delete from public.mercado_prazos_regulatorios`).catch(() => null)  // sem política de escrita: nada é apagado
      expect((await env.db.query('select 1 from public.mercado_prazos_regulatorios')).rows).toHaveLength(1)
      const [p] = (await env.db.query<{ parametros_compatibilidade: Record<string, number> }>('select parametros_compatibilidade from public.perfis where id = $1', [U1])).rows
      expect(p.parametros_compatibilidade).toMatchObject({ limite_ativo_pct: 15, limite_emissor_pct: 20, limite_setor_pct: 30, limite_grupo_pct: 25, minimo_werner: 80 })
      await env.db.query(`update public.perfis set parametros_compatibilidade = parametros_compatibilidade || '{"limite_setor_pct": 25}' where id = $1`, [U1])
      // o outro titular não é visível
      expect((await env.db.query('select id from public.perfis where id = $1', [U2])).rows).toEqual([])
    })
  })
})

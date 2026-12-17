// Migrações 0022/0023: views de mercado e coleta Yahoo (sem rede no teste: só estrutura, permissões e views com dados SINTÉTICOS).
import { describe, expect, it } from 'vitest'
import { criarBanco } from './apoio.ts'

describe('0022/0023 — mercado e coleta', () => {
  it('universo, fonte aprovada e funções fora da API', async () => {
    const { db } = await criarBanco([])
    const u = await db.query<{ tipo: string; n: number }>(`select tipo, count(*)::int as n from coleta_yahoo.universo group by tipo order by tipo`)
    expect(Object.fromEntries(u.rows.map((r) => [r.tipo, r.n]))).toMatchObject({ indice: 2 })
    expect((await db.query<{ situacao: string }>(`select situacao from public.fontes_dados where id = 'yahoo_chart'`)).rows[0].situacao).toBe('aprovada')
    const priv = await db.query<{ ok: boolean }>(`select has_function_privilege('authenticated', 'coleta_yahoo.coletar(text,int,int)', 'execute') as ok`)
    expect(priv.rows[0].ok).toBe(false)
  })
  it('variação do dia e busca usam o nome da fonte', async () => {
    const { db } = await criarBanco([])
    const h = 'a'.repeat(64)
    await db.exec(`
      insert into public.mercado_ativos (ticker, tipo_ativo, nome_exibicao, fonte_id, data_referencia, hash_conteudo) values ('SINT3', 'acao', 'Sintética SA', 'yahoo_chart', '2026-12-17', '${h}');
      insert into public.mercado_cotacoes (ticker, data, fechamento, volume_financeiro, fonte_id, data_referencia, hash_conteudo) values
        ('SINT3', '2026-12-16', 10, 1e7, 'yahoo_chart', '2026-12-16', '${h}'), ('SINT3', '2026-12-17', 11, 1e7, 'yahoo_chart', '2026-12-17', '${h}');`)
    const v = await db.query<{ nome: string; variacao_pct: string }>(`select nome, variacao_pct from public.mercado_variacao_dia`)
    expect(v.rows[0].nome).toBe('Sintética SA')
    expect(Number(v.rows[0].variacao_pct)).toBeCloseTo(10)
    const b = await db.query<{ ticker: string }>(`select ticker from public.mercado_busca_ativos where nome ilike '%sint%'`)
    expect(b.rows.map((r) => r.ticker)).toEqual(['SINT3'])
  })
})

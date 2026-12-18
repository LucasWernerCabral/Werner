// Migração 0028: Day Trade (regras dt-v1) com candles SINTÉTICOS de 15 minutos. Sem rede: coleta e e-mail não rodam aqui.
import { describe, expect, it } from 'vitest'
import { criarBanco } from './apoio.ts'

const U = '11111111-1111-1111-1111-111111111111'
const HOJE = '2026-12-16' // quarta-feira
const DIAS_ANTES = ['2026-12-09', '2026-12-10', '2026-12-11', '2026-12-14', '2026-12-15']

/** Hora de Brasília (UTC−3) → ISO em UTC. */
const brt = (dia: string, hh: number, mm: number) => new Date(Date.UTC(+dia.slice(0, 4), +dia.slice(5, 7) - 1, +dia.slice(8, 10), hh + 3, mm)).toISOString()

type Passo = (i: number) => number
/** Candles das 10h00 às 16h45 (28 por dia), preço base × (1 + soma dos passos), oscilando para ter IFR e ATR realistas. */
function candles(ticker: string, base: number, hoje: Passo, volHoje = 2000, ate = 28) {
  const linhas: string[] = []
  const add = (dia: string, i: number, p: number, vol: number) => {
    const ini = brt(dia, 10 + Math.floor(i / 4), (i % 4) * 15)
    const c = base * p
    linhas.push(`('${ticker}', '${ini}', ${c}, ${c * 1.0015}, ${c * 0.9985}, ${c}, ${vol})`)
  }
  for (const d of DIAS_ANTES) for (let i = 0; i < 28; i++) add(d, i, 1 + (i % 2 ? 0.002 : -0.002), 1000)
  let p = 1
  for (let i = 0; i < ate; i++) { p += hoje(i); add(HOJE, i, p, volHoje) }
  return `insert into public.daytrade_candles (ticker, inicio, abertura, maxima, minima, fechamento, volume) values ${linhas.join(',')};`
}
const sobeOscilando: Passo = (i) => (i % 2 ? -0.0012 : 0.002)
const cai: Passo = () => -0.0006

async function banco(ibov: Passo = sobeOscilando) {
  const b = await criarBanco([U])
  await b.db.exec(candles('IBOV', 160000, ibov))
  await b.db.exec(`insert into daytrade.universo (ticker, simbolo, nome) values ('ALFA3', 'ALFA3.SA', 'Alfa SA'), ('BETA4', 'BETA4.SA', 'Beta SA');`)
  await b.db.exec(candles('ALFA3', 20, sobeOscilando))
  await b.db.exec(candles('BETA4', 30, cai))
  return b
}
const analisar = (db: Awaited<ReturnType<typeof banco>>['db'], hh: number, mm: number) =>
  db.query<{ r: Record<string, unknown> }>(`select daytrade.analisar('${brt(HOJE, hh, mm)}') as r`).then((x) => x.rows[0].r)
const sinais = (db: Awaited<ReturnType<typeof banco>>['db']) =>
  db.query<{ ticker: string; tipo: string; preco: string; alvo: string; stop: string; motivo: string; resultado_pct: string; email_status: string; id: string }>(
    `select * from public.daytrade_sinais order by id`).then((x) => x.rows)

describe('0028 — Day Trade dt-v1', () => {
  it('indicadores: VWAP, médias, IFR e volume relativo do horário', async () => {
    const { db } = await banco()
    const x = (await db.query<{ x: Record<string, number> }>(`select daytrade.calcular('ALFA3', '${brt(HOJE, 11, 40)}') as x`)).rows[0].x
    expect(x.preco).toBeGreaterThan(x.vwap)
    expect(x.mme9).toBeGreaterThan(x.mme21)
    expect(x.ifr14).toBeGreaterThan(50)
    expect(x.ifr14).toBeLessThan(70)
    expect(x.volume_rel).toBeCloseTo(2)
  })

  it('bolsa em alta: sinal de compra só para a ação que atende às regras, com alvo e stop', async () => {
    const { db } = await banco()
    const r = await analisar(db, 11, 40)
    expect(r).toMatchObject({ cenario: 'positivo', compras: 1, vendas: 0 })
    const s = await sinais(db)
    expect(s).toHaveLength(1)
    expect(s[0]).toMatchObject({ ticker: 'ALFA3', tipo: 'compra', email_status: 'pendente' })
    expect(Number(s[0].alvo)).toBeGreaterThan(Number(s[0].preco))
    expect(Number(s[0].stop)).toBeLessThan(Number(s[0].preco))
    const beta = (await db.query<{ situacao: string; motivo: string }>(`select situacao, motivo from public.daytrade_analises where ticker = 'BETA4'`)).rows[0]
    expect(beta.situacao).toBe('aguardar')
    expect(beta.motivo).toMatch(/queda no dia/)
    // a mesma hora não é analisada duas vezes
    expect(await analisar(db, 11, 40)).toHaveProperty('erro')
  })

  it('bolsa em queda: nenhuma compra', async () => {
    const { db } = await banco(cai)
    const r = await analisar(db, 11, 40)
    expect(r).toMatchObject({ cenario: 'negativo', compras: 0 })
    expect(await sinais(db)).toHaveLength(0)
  })

  it('antes das 10h30 e depois das 15h45 não abre operação', async () => {
    const { db } = await banco()
    await analisar(db, 15, 50)
    expect(await sinais(db)).toHaveLength(0)
    const m = (await db.query<{ motivo: string }>(`select motivo from public.daytrade_analises where ticker = 'ALFA3'`)).rows[0].motivo
    expect(m).toMatch(/15h45/)
  })

  it('venda quando o alvo é atingido, com o resultado sobre a compra', async () => {
    const { db } = await banco()
    await analisar(db, 11, 40)
    const compra = (await sinais(db))[0]
    await db.exec(`insert into public.daytrade_candles (ticker, inicio, abertura, maxima, minima, fechamento, volume)
      values ('ALFA3', '${brt(HOJE, 12, 15)}', ${compra.preco}, ${Number(compra.alvo) + 0.05}, ${compra.preco}, ${Number(compra.alvo) + 0.02}, 3000)
      on conflict (ticker, inicio) do update set maxima = excluded.maxima, fechamento = excluded.fechamento, minima = excluded.minima`)
    const r = await analisar(db, 12, 40)
    expect(r).toMatchObject({ vendas: 1 })
    const v = (await sinais(db)).find((s) => s.tipo === 'venda')!
    expect(v.motivo).toMatch(/Alvo de ganho/)
    expect(Number(v.resultado_pct)).toBeGreaterThan(0)
  })

  it('16h40 encerra a operação aberta (day trade fecha no mesmo dia)', async () => {
    const { db } = await banco()
    await analisar(db, 11, 40)
    await db.exec(`update public.daytrade_sinais set alvo = preco * 2, stop = preco / 2`) // nem alvo nem stop
    await analisar(db, 16, 40)
    const v = (await sinais(db)).find((s) => s.tipo === 'venda')!
    expect(v.motivo).toMatch(/Fim do dia/)
  })

  it('limite de compras por dia', async () => {
    const { db } = await banco()
    await db.exec(`update daytrade.config set max_compras_dia = 0`)
    await analisar(db, 11, 40)
    expect(await sinais(db)).toHaveLength(0)
    const m = (await db.query<{ motivo: string }>(`select motivo from public.daytrade_analises where ticker = 'ALFA3'`)).rows[0].motivo
    expect(m).toMatch(/limite/)
  })

  it('alertas desligados: o sinal é gravado sem e-mail', async () => {
    const { db } = await banco()
    await db.exec(`update daytrade.config set alertas_ligados = false`)
    await analisar(db, 11, 40)
    expect((await sinais(db))[0].email_status).toBe('desligado')
  })

  it('e-mail começa com "Hora de comprar a ação ..." / "Hora de vender a ação ..."', async () => {
    const { db } = await banco()
    await analisar(db, 11, 40)
    await db.exec(`update public.daytrade_sinais set alvo = preco * 2, stop = preco / 2`)
    await analisar(db, 16, 40)
    const [c, v] = await sinais(db)
    const ec = (await db.query<{ e: { assunto: string; texto: string; html: string } }>(`select daytrade.montar_email(${c.id}) as e`)).rows[0].e
    const ev = (await db.query<{ e: { assunto: string; texto: string } }>(`select daytrade.montar_email(${v.id}) as e`)).rows[0].e
    expect(ec.assunto).toBe('Hora de comprar a ação ALFA3 (Alfa SA).')
    expect(ec.texto.startsWith('Hora de comprar a ação ALFA3')).toBe(true)
    expect(ec.texto).toMatch(/Stop de proteção: R\$ \d+,\d{2}/)
    expect(ec.html).toContain('Abrir o Day Trade')
    expect(ev.assunto).toBe('Hora de vender a ação ALFA3 (Alfa SA).')
  })

  it('app só lê; configuração e rotinas ficam fora da API', async () => {
    const { db, como } = await banco()
    await db.exec(`update daytrade.config set email_destino = 'pessoa@exemplo.com'`)
    await analisar(db, 11, 40)
    await como(U, async () => {
      expect((await db.query(`select * from public.daytrade_sinais`)).rows).toHaveLength(1)
      await expect(db.query(`insert into public.daytrade_sinais (data, ticker, tipo, hora, preco, alvo, stop, motivo) values ('${HOJE}', 'X1234', 'compra', now(), 1, 2, 0.5, 'x')`)).rejects.toThrow()
      await expect(db.query(`select * from daytrade.config`)).rejects.toThrow()
      const st = (await db.query<{ alertas_ligados: boolean; email_configurado: boolean; email_mascarado: string }>(`select * from public.daytrade_status()`)).rows[0]
      expect(st).toEqual({ alertas_ligados: true, email_configurado: false, email_mascarado: 'pe•••@exemplo.com' })
      await db.query(`select public.daytrade_definir_alertas(false)`)
    })
    expect((await db.query<{ l: boolean }>(`select alertas_ligados as l from daytrade.config`)).rows[0].l).toBe(false)
    const priv = await db.query<{ ok: boolean }>(`select has_function_privilege('authenticated', 'daytrade.rodar()', 'execute') as ok`)
    expect(priv.rows[0].ok).toBe(false)
  })
})

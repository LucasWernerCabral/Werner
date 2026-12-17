import { describe, expect, it } from 'vitest'
import { beneficioComDescarte, coeficiente, complemento, consolidar, custoMensal, dicas, lerCnis, mesIdx, salarioParaRenda, simular, SALARIO_MINIMO, TETO_INSS, type Contribuicao } from './aposentadoria'

/** Contribuições mensais de `de` até `ate` (AAAA-MM), já em reais de hoje. */
function periodo(de: string, ate: string, valor: number, extra: Partial<Contribuicao> = {}): Contribuicao[] {
  const out: Contribuicao[] = []
  for (let i = mesIdx(de); i <= mesIdx(ate); i++) out.push({ competencia: `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}`, valor, corrigido: true, ...extra })
  return out
}

describe('INSS — cálculo', () => {
  it('coeficiente: 60% + 2% por ano acima de 20 (homem) / 15 (mulher)', () => {
    expect(coeficiente(240, 'M')).toBe(60)
    expect(coeficiente(420, 'M')).toBe(90)
    expect(coeficiente(420, 'F')).toBe(100)
    expect(coeficiente(12 * 40, 'M')).toBe(100)
  })

  it('custo CLT pela tabela progressiva 2026 e 20% do autônomo', () => {
    expect(custoMensal('clt', 1621)).toBeCloseTo(121.58, 1)
    expect(custoMensal('clt', TETO_INSS)).toBeCloseTo(988.09, 1)
    expect(custoMensal('individual', 3000)).toBe(600)
    expect(custoMensal('simplificado', 0)).toBeCloseTo(178.31, 2)
  })

  it('descarte: tira contribuições baixas só se aumentar o benefício e mantiver o mínimo', () => {
    const sal = [...Array(180).fill(5000), ...Array(20).fill(1621)]
    const b = beneficioComDescarte(sal, 200, 180, 'F')
    expect(b.descartados).toBe(20)
    expect(beneficioComDescarte([...Array(300).fill(5000), ...Array(60).fill(1621)], 360, 180, 'M').descartados).toBe(0) // perderia 2% por ano
    expect(b.descartados).toBeGreaterThan(0)
    expect(b.beneficio).toBeGreaterThan(b.beneficioSemDescarte)
  })

  it('mês abaixo do mínimo depois da reforma não conta e vira dica', () => {
    const h = consolidar([{ competencia: '2021-03', valor: 500 }, { competencia: '2021-04', valor: 1100 }, { competencia: '2018-01', valor: 300 }], [])
    expect(h.meses.has(mesIdx('2021-03'))).toBe(false)
    expect(h.meses.has(mesIdx('2021-04'))).toBe(true)
    expect(h.meses.has(mesIdx('2018-01'))).toBe(true) // antes da reforma conta
    expect(h.abaixoMinimo).toHaveLength(1)
  })

  it('INPC corrige valores antigos até o último mês publicado', () => {
    const h = consolidar([{ competencia: '2025-01', valor: 2000 }], [{ competencia: '2025-02', pct: 1 }, { competencia: '2025-03', pct: 1 }])
    expect(h.meses.get(mesIdx('2025-01'))!.corrigido).toBeCloseTo(2040.2, 1)
  })

  it('homem que começou em 2010 (antes da reforma): regras de transição, pontos ou idade', () => {
    const h = consolidar(periodo('2010-01', '2026-11', 4000), [])
    const c = simular({ nascimento: '1992-05-10', sexo: 'M', historico: h, hoje: '2026-12', categoria: 'individual', salario: 4000 })
    const porId = Object.fromEntries(c.regras.map((r) => [r.regra, r]))
    expect(porId.idade_permanente.aplicavel).toBe(false)
    expect(porId.pedagio_50.aplicavel).toBe(false)
    // 35 anos de contribuição em 2045 (idade 52-53): pontos 105 exige idade + tempo; idade progressiva 65
    expect(porId.pontos.mes).not.toBeNull()
    expect(porId.idade_transicao.idadeAnos).toBe(65)
    expect(c.melhor).not.toBeNull()
    expect(c.melhor!.beneficio).toBeLessThanOrEqual(TETO_INSS)
    expect(c.melhor!.beneficio).toBeGreaterThanOrEqual(SALARIO_MINIMO)
  })

  it('quem só começou depois da reforma usa a regra permanente', () => {
    const h = consolidar(periodo('2021-01', '2026-11', 3000), [])
    const c = simular({ nascimento: '1995-01-01', sexo: 'F', historico: h, hoje: '2026-12', categoria: 'clt', salario: 3000 })
    const perm = c.regras.find((r) => r.regra === 'idade_permanente')!
    expect(perm.aplicavel).toBe(true)
    expect(perm.idadeAnos).toBe(62)
    expect(c.regras.find((r) => r.regra === 'pontos')!.aplicavel).toBe(false)
  })

  it('plano simplificado não conta para pontos', () => {
    const h = consolidar(periodo('2005-01', '2026-11', 3000), [])
    const c = simular({ nascimento: '1985-01-01', sexo: 'M', historico: h, hoje: '2026-12', categoria: 'simplificado', salario: null })
    const ponto = c.regras.find((r) => r.regra === 'pontos')!
    expect(ponto.mes).toBeNull()
    expect(c.melhor?.regra).toBe('idade_transicao')
  })

  it('salário de contribuição mínimo para a renda desejada', () => {
    const h = consolidar(periodo('2012-01', '2026-11', 2500), [])
    const base = { nascimento: '1992-05-10', sexo: 'M' as const, historico: h, hoje: '2026-12' }
    const r = salarioParaRenda(base, 4000)
    expect(r).not.toBeNull()
    expect(r!.cenario.melhor!.beneficio).toBeGreaterThanOrEqual(4000)
    const menos = simular({ ...base, categoria: 'individual', salario: r!.salario - 50 })
    expect(menos.melhor!.beneficio!).toBeLessThan(4000 + 1)
    expect(salarioParaRenda(base, 20000)).toBeNull()
  })

  it('complemento da previdência privada', () => {
    const c = complemento(2000, 300, 300, 0, 0, 4)
    expect(c.capitalNecessario).toBeGreaterThan(2000 * 150)
    expect(c.aporteExtra).toBeGreaterThan(0)
    expect(complemento(0, 300, 300, 0, 0, 4).aporteExtra).toBe(0)
  })

  it('lê o extrato CNIS: remunerações em duas colunas e recolhimentos com data de pagamento', () => {
    const txt = `Seq. 1 EMPRESA X LTDA Data Início 01/03/2010 Data Fim 31/05/2010
Competência Remuneração Indicadores Competência Remuneração Indicadores
03/2010 1.200,00 04/2010 1.250,50 PEXT
05/2010 1.300,00
Competência Data Pgto. Contribuição Salário Contribuição Indicadores
01/2018 15/02/2018 190,80 954,00
05/2010 15/06/2010 110,00 500,00
Origem 10 Contribuinte Individual 01/02/2022 30/06/2024 999.99999.99-9
02/2022   45.078.180   45.078.180/0001-62   Não Cooperado   1.212,00
Vínculo 12 Data Início 08/07/2024 08/04/2026 04/2026 999.99999.99-9 1173
03/2023   15/03/2023   325,50   IREC-MEI   04/2023   05/04/2023   325,50   IREC-MEI 65,10   65,10
Extrato Previdenciário 17/12/2026 20:11:52 Decreto 3.048/99`
    const r = lerCnis(txt)
    expect(r.contribuicoes).toEqual([
      { competencia: '2010-03', valor: 1200 }, { competencia: '2010-04', valor: 1250.5 }, { competencia: '2010-05', valor: 1800 }, { competencia: '2018-01', valor: 954 },
      { competencia: '2022-02', valor: 1212 }, { competencia: '2023-03', valor: 1302, categoria: 'simplificado' }, { competencia: '2023-04', valor: 1302, categoria: 'simplificado' },
    ])
  })

  it('dicas trazem o que se aplica', () => {
    const h = consolidar([...periodo('2010-01', '2015-12', 3000), ...periodo('2017-01', '2026-11', 3000), { competencia: '2026-11', valor: 100 }], [])
    const c = simular({ nascimento: '1992-05-10', sexo: 'M', historico: h, hoje: '2026-12', categoria: 'individual', salario: 3000 })
    const t = dicas(h, c, 'M').map((d) => d.titulo).join(' | ')
    expect(t).toMatch(/Buracos/)
    expect(t).toMatch(/PGBL/)
  })
})

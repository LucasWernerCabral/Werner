/**
 * Simulador de evolução patrimonial e metas de renda passiva (Fase 06). Porte do simulador v1.
 * Ponto de partida pode vir da carteira real (custo das posições e renda média dos proventos).
 * Projeções são estimativas, não promessa de rentabilidade. Nada aqui executa operação.
 */
import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import { usePerfil } from '../lib/usePerfil'
import { calcularCarteira, resumirCarteira } from '../lib/carteira'
import { repositorio, type PerfilInvestidor } from '../lib/repositorioCarteira'
import { CENARIO_PADRAO, METAS, NOMES_CENARIOS, PADRAO, projetar, type Premissas } from '../lib/simulador'

const brl = (v: number) => 'R$ ' + Math.round(v).toLocaleString('pt-BR')
const brlC = (v: number) => (v >= 1e6 ? `R$ ${(v / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: 2 })} mi` : v >= 1e3 ? `R$ ${Math.round(v / 1e3).toLocaleString('pt-BR')} mil` : brl(v))
const pct = (v: number) => (v * 100).toFixed(1).replace('.', ',') + '%'
/** Premissas a partir do perfil (sincronizado entre dispositivos desde a v0.8.1). */
function doPerfil(pf: PerfilInvestidor): Premissas {
  const s = { ...PADRAO, ...(pf.premissas_simulador ?? {}) } as Premissas
  return {
    ...s, cenarios: Array.isArray(s.cenarios) && s.cenarios.length === PADRAO.cenarios.length ? s.cenarios : PADRAO.cenarios,
    idade: pf.idade_inicial ?? PADRAO.idade, aposentadoria: pf.idade_meta ?? PADRAO.aposentadoria, aporteMensal: pf.aporte_mensal ?? PADRAO.aporteMensal, patrimonioInicial: 0,
  }
}

export function Simulador() {
  const { perfil, atualizar } = usePerfil()
  const [p, setPState] = useState<Premissas>(PADRAO)
  const iniciado = useRef(false)
  useEffect(() => { if (perfil && !iniciado.current) { iniciado.current = true; setPState(doPerfil(perfil)) } }, [perfil])
  // Grava no perfil (sem o patrimônio inicial, que é só um ponto de partida da simulação)
  const setP = (n: Premissas) => {
    setPState(n)
    const { idade, aposentadoria, aporteMensal, patrimonioInicial: _pi, ...resto } = n
    const idadesOk = idade >= 14 && idade <= 100 && aposentadoria > idade && aposentadoria >= 30 && aposentadoria <= 100
    atualizar({ premissas_simulador: resto, ...(idadesOk ? { idade_inicial: idade, idade_meta: aposentadoria } : {}), ...(aporteMensal >= 0 ? { aporte_mensal: aporteMensal } : {}) })
  }
  const [sel, setSel] = useState(CENARIO_PADRAO)
  const [nominal, setNominal] = useState(false)
  const [real, setReal] = useState<{ custo: number; renda12: number } | null>(null)

  useEffect(() => {
    if (!repositorio) return
    const r = repositorio
    ;(async () => {
      const cs = await r.listarCarteiras()
      const partes = await Promise.all(cs.map((c) => Promise.all([r.listarOperacoes(c.id), r.listarEventos(c.id), r.listarTransferencias(c.id), r.listarRecebimentos(c.id)])))
      const ops = partes.flatMap((x) => x[0])
      const custo = resumirCarteira(calcularCarteira(ops, { eventos: partes.flatMap((x) => x[1]), transferencias: partes.flatMap((x) => x[2]) }).posicoes).custo.toNumber()
      // renda média dos 12 meses completos (créditos líquidos)
      const hoje = new Date()
      const ini = new Date(Date.UTC(hoje.getFullYear(), hoje.getMonth() - 12, 1)).toISOString().slice(0, 10)
      const fim = new Date(Date.UTC(hoje.getFullYear(), hoje.getMonth(), 1)).toISOString().slice(0, 10)
      const renda = partes.flatMap((x) => x[3]).filter((rc) => rc.data_recebimento >= ini && rc.data_recebimento < fim)
        .reduce((s, rc) => s + Number(rc.valor_bruto) - Number(rc.valor_irrf || 0) - Number(rc.outras_deducoes || 0), 0)
      setReal({ custo, renda12: renda / 12 })
    })().catch(() => setReal(null))
  }, [])

  const cen = useMemo(() => projetar(p), [p])
  const s = cen[sel]
  const anos = Math.max(p.aposentadoria - p.idade, 1)
  const proxMeta = METAS.findIndex((m) => m > s.rendaFinal)
  const set = (k: keyof Premissas, v: number | boolean) => setP({ ...p, [k]: v })
  const campo = (rot: string, k: keyof Premissas, passo = 1, min = 0) => (
    <label>{rot}<input type="number" inputMode="decimal" step={passo} min={min} value={p[k] as number}
      onChange={(e) => set(k, Number.isFinite(e.target.valueAsNumber) ? e.target.valueAsNumber : 0)} /></label>
  )

  return (
    <div className="pilha simulador">
      <section className="cartao destaque-sim">
        <h2>{s.rendaFinal > 0 ? <>Aos {p.aposentadoria} anos, {brlC(p.aporteMensal)} por mês viram {brlC(s.rendaFinal)} de renda mensal</>
          : <>Aos {p.aposentadoria} anos, {brlC(p.aporteMensal)} por mês viram {brlC(s.patrimonioFinal)}, sem renda que preserve o poder de compra</>}</h2>
        <p>No cenário <strong>{s.nome.toLowerCase()}</strong> ({pct(s.taxaLiquidaReal)} a.a. {s.taxaLiquidaReal >= 0 ? 'acima' : 'abaixo'} da inflação, líquido), em {anos} anos você acumula <strong>{brl(s.patrimonioFinal)}</strong> em
          valores de hoje ({brl(s.patrimonioFinal * s.fatorInflacao)} nominais), tendo aportado {brl(s.totalAportado)}.
          {proxMeta >= 0 && s.aporteNecessario[proxMeta] !== null && <> Para a meta de {brl(METAS[proxMeta])}/mês aos {p.aposentadoria}, o aporte precisaria ser de cerca de <strong>{brl(s.aporteNecessario[proxMeta]!)}</strong>.</>}</p>
        {real && (real.custo > 0 || real.renda12 > 0) && (
          <p className="suave">Sua carteira hoje: custo {brl(real.custo)} · renda média de proventos {brl(real.renda12)}/mês (12 meses completos).
            {p.patrimonioInicial !== Math.round(real.custo) && <> <button className="link" onClick={() => set('patrimonioInicial', Math.round(real.custo))}>Usar como patrimônio inicial</button></>}</p>
        )}
      </section>

      <div className="grade-sim">
        <form className="cartao form-sim" onSubmit={(e) => e.preventDefault()}>
          <h3>Você</h3>
          <div className="duas">{campo('Idade atual', 'idade', 1, 18)}{campo('Aposentadoria', 'aposentadoria', 1, 30)}</div>
          <h3>Aportes (valores de hoje)</h3>
          {campo('Patrimônio inicial (R$)', 'patrimonioInicial', 100)}
          {campo('Aporte mensal (R$)', 'aporteMensal', 50)}
          <div className="duas">{campo('Aporte extra por ano (R$)', 'aporteExtraAnual', 100)}{campo('Aumento real do aporte (% a.a.)', 'aumentoRealAporte', 0.5)}</div>
          <div className="seg" role="group" aria-label="Correção do aporte">
            <button type="button" aria-pressed={p.aporteCorrigido} onClick={() => set('aporteCorrigido', true)}>Corrigido pela inflação</button>
            <button type="button" aria-pressed={!p.aporteCorrigido} onClick={() => set('aporteCorrigido', false)}>Fixo nominal</button>
          </div>
          <h3>Premissas</h3>
          <div className="duas">{campo('IPCA (% a.a.)', 'ipca', 0.1)}{!p.taxasLiquidas && campo('Custos e impostos (% do rendimento)', 'custos', 1)}</div>
          <label className="check-confirma"><input type="checkbox" checked={p.reinvestir} onChange={(e) => set('reinvestir', e.target.checked)} /> Reinvestir dividendos e juros</label>
          <label className="check-confirma"><input type="checkbox" checked={p.taxasLiquidas} onChange={(e) => set('taxasLiquidas', e.target.checked)} /> Rentabilidades já líquidas de custos e impostos</label>
          <h3>Rentabilidade {p.taxasLiquidas ? 'líquida' : 'bruta'} acima do IPCA (% a.a.)</h3>
          <div className="duas">
            {NOMES_CENARIOS.map((n, i) => (
              <label key={n}>{n}<input type="number" step={0.1} value={p.cenarios[i]}
                onChange={(e) => { const c = [...p.cenarios]; c[i] = Number.isFinite(e.target.valueAsNumber) ? e.target.valueAsNumber : 0; setP({ ...p, cenarios: c }) }} /></label>
            ))}
          </div>
          <button type="button" className="btn-secundario" onClick={() => setP(PADRAO)}>Voltar ao padrão aprovado</button>
        </form>

        <section className="cartao">
          <div className="barra-carteira">
            <strong>Patrimônio projetado por idade</strong>
            <div className="seg" role="group" aria-label="Tipo de valor">
              <button type="button" aria-pressed={!nominal} onClick={() => setNominal(false)}>Valores de hoje</button>
              <button type="button" aria-pressed={nominal} onClick={() => setNominal(true)}>Nominais</button>
            </div>
          </div>
          <Grafico cen={cen} p={p} sel={sel} nominal={nominal} />
          <div className="legenda">{cen.map((c, i) => <span key={c.nome}><i style={{ background: `var(--serie-${i + 1})` }} />{c.nome}</span>)}</div>
          <div className="cartoes-cen">
            {cen.map((c, i) => (
              <button key={c.nome} type="button" className={'cen' + (i === sel ? ' on' : '')} aria-pressed={i === sel} onClick={() => setSel(i)}>
                <span className="cen-nome"><i style={{ background: `var(--serie-${i + 1})` }} />{c.nome}</span>
                <strong>{brlC(nominal ? c.patrimonioFinal * c.fatorInflacao : c.patrimonioFinal)}</strong>
                <span className="suave">renda {brl(nominal ? c.rendaFinal * c.fatorInflacao : c.rendaFinal)}/mês · {pct(c.taxaLiquidaReal)} real líq.</span>
              </button>
            ))}
          </div>
        </section>
      </div>

      <section className="cartao">
        <h2>Metas de renda passiva</h2>
        <p className="suave">Idade em que cada meta mensal é alcançada mantendo os aportes (valores de hoje). A última coluna mostra o aporte mensal para chegar à meta até os {p.aposentadoria} no cenário {s.nome.toLowerCase()}.</p>
        <div className="tabela-rolavel">
          <table className="tabela">
            <thead><tr><th>Meta</th>{cen.map((c) => <th key={c.nome}>{c.nome}</th>)}<th className="num">Aporte necessário</th></tr></thead>
            <tbody>{METAS.map((m, j) => (
              <tr key={m}>
                <td><strong>{brl(m)}/mês</strong>{real && real.renda12 >= m && <span className="etiqueta positivo">já alcançada</span>}</td>
                {cen.map((c) => { const a = c.idadeMeta[j]; return <td key={c.nome} className={a !== null && a <= p.aposentadoria ? 'atinge' : 'suave'}>{a === null ? 'depois dos 100' : `${Math.ceil(a)} anos`}</td> })}
                <td className="num">{s.aporteNecessario[j] === null ? '—' : brl(s.aporteNecessario[j]!)}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
        <p className="suave">Renda passiva = quanto a carteira rende por mês sem consumir o patrimônio (preservando o poder de compra). Projeções são estimativas,
          não promessa de rentabilidade; rentabilidade passada não garante resultado futuro. Com rentabilidade real zero ou negativa não há renda que preserve o poder de compra.
          Cenários padrão (-2%, 0%, 2%, 4% e 6% reais líquidos) aprovados pelo Lucas em 17/12/2026, a partir da revisão do ChatGPT.</p>
      </section>
    </div>
  )
}

function Grafico({ cen, p, sel, nominal }: { cen: ReturnType<typeof projetar>; p: Premissas; sel: number; nominal: boolean }) {
  const [hover, setHover] = useState<number | null>(null)
  const estreito = typeof window !== 'undefined' && window.innerWidth < 640
  const W = estreito ? 400 : 640, H = estreito ? 260 : 280, E = 50, D = estreito ? 84 : 96, T = 12, B = 28
  const n = Math.max(p.aposentadoria - p.idade, 1) * 12
  const ipcaM = Math.pow(1 + p.ipca / 100, 1 / 12)
  const val = (c: (typeof cen)[number], m: number) => c.caminho[m] * (nominal ? Math.pow(ipcaM, m) : 1)
  const max = Math.max(...cen.map((c) => val(c, n)), 1)
  const x = (m: number) => E + (m / n) * (W - E - D)
  const y = (v: number) => T + (1 - v / max) * (H - T - B)
  const passoAnos = n / 12 > 20 ? 10 : 5
  const marcasX: number[] = []
  for (let a = Math.ceil(p.idade / passoAnos) * passoAnos; a <= p.aposentadoria; a += passoAnos) marcasX.push(a)
  const linhas = [0, 0.25, 0.5, 0.75, 1].map((f) => f * max)
  function mover(e: PointerEvent<SVGSVGElement>) {
    const r = e.currentTarget.getBoundingClientRect()
    const px = ((e.clientX - r.left) / r.width) * W
    setHover(Math.min(n, Math.max(0, Math.round(((px - E) / (W - E - D)) * n / 12) * 12)))
  }
  // rótulos diretos no fim, afastados para não colidir
  const fins = cen.map((c, i) => ({ i, y: y(val(c, n)) })).sort((a, b) => a.y - b.y)
  for (let k = 1; k < fins.length; k++) if (fins[k].y - fins[k - 1].y < 14) fins[k].y = fins[k - 1].y + 14
  return (
    <div className="grafico-sim">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Patrimônio projetado nos quatro cenários" onPointerMove={mover} onPointerLeave={() => setHover(null)}>
        {linhas.map((v) => (
          <g key={v}><line x1={E} x2={W - D} y1={y(v)} y2={y(v)} className="grade-linha" />
            <text x={E - 6} y={y(v) + 4} textAnchor="end" className="eixo">{v >= 1e6 ? `${(v / 1e6).toFixed(1).replace('.', ',')} mi` : `${Math.round(v / 1e3)} mil`}</text></g>
        ))}
        {marcasX.map((a) => <text key={a} x={x((a - p.idade) * 12)} y={H - 8} textAnchor="middle" className="eixo">{a} anos</text>)}
        {cen.map((c, i) => {
          const pts: string[] = []
          for (let m = 0; m <= n; m += 3) pts.push(`${x(m).toFixed(1)},${y(val(c, m)).toFixed(1)}`)
          return <polyline key={c.nome} points={pts.join(' ')} fill="none" stroke={`var(--serie-${i + 1})`} strokeWidth={i === sel ? 3 : 2} strokeOpacity={i === sel ? 1 : 0.55} strokeLinejoin="round" />
        })}
        {fins.map((f) => <text key={f.i} x={W - D + 6} y={f.y + 4} className="rotulo-fim">{NOMES_CENARIOS[f.i]}</text>)}
        {hover !== null && (
          <g>
            <line x1={x(hover)} x2={x(hover)} y1={T} y2={H - B} className="cursor-linha" />
            {cen.map((c, i) => <circle key={i} cx={x(hover)} cy={y(val(c, hover))} r={4} fill={`var(--serie-${i + 1})`} stroke="var(--superficie)" strokeWidth={2} />)}
          </g>
        )}
      </svg>
      {hover !== null && (
        <div className="dica-sim" style={{ left: `${(x(hover) / W) * 100}%` }}>
          <strong>{p.idade + hover / 12} anos</strong>
          {cen.map((c, i) => <span key={i}><i style={{ background: `var(--serie-${i + 1})` }} />{c.nome}: {brlC(val(c, hover))}</span>)}
        </div>
      )}
    </div>
  )
}

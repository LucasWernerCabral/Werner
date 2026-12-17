import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import type { Ponto } from '../lib/mercado'
import { dataCurta } from '../lib/mercado'

/** Minilinha (sparkline) da lista: só a forma, sem eixos. Cor pela variação do período. */
/** `sobe` define a cor (padrão: variação do próprio trecho); a lista usa a variação do dia, como o app Bolsa. */
export function Minilinha({ serie, largura = 72, altura = 30, sobe: sobeExt }: { serie: Ponto[]; largura?: number; altura?: number; sobe?: boolean }) {
  if (serie.length < 2) return <svg width={largura} height={altura} aria-hidden="true" />
  const vs = serie.map((p) => p.fechamento)
  const min = Math.min(...vs), max = Math.max(...vs), amp = max - min || 1
  const x = (i: number) => (i / (vs.length - 1)) * largura
  const y = (v: number) => 3 + (1 - (v - min) / amp) * (altura - 6)
  const sobe = sobeExt ?? vs[vs.length - 1] >= vs[0]
  const d = vs.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('')
  return (
    <svg width={largura} height={altura} viewBox={`0 0 ${largura} ${altura}`} aria-hidden="true" className="minilinha">
      <line x1="0" x2={largura} y1={y(vs[0])} y2={y(vs[0])} className="minilinha-base" />
      <path d={d} fill="none" stroke={sobe ? 'var(--positivo)' : 'var(--negativo)'} strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  )
}

type Serie = { nome: string; pontos: Ponto[]; cor?: string }
type Props = {
  serie: Serie
  comparacao?: Serie | null
  formatar: (v: number) => string
  altura?: number
  rotulo: string
}

/**
 * Gráfico de evolução interativo (estilo app Bolsa): área com gradiente, linha de base no início do período,
 * cruz + dica ao passar o mouse ou o dedo, setas do teclado para navegar. Um único eixo: a comparação usa a mesma
 * escala (o chamador já entrega as duas em base 100).
 */
export function GraficoEvolucao({ serie, comparacao, formatar, altura = 300, rotulo }: Props) {
  const caixa = useRef<HTMLDivElement>(null)
  const [largura, setLargura] = useState(640)
  const [marca, setMarca] = useState<{ ref: Ponto[]; i: number } | null>(null)
  const gid = useId().replace(/:/g, '')

  useEffect(() => {
    const el = caixa.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(([e]) => setLargura(Math.max(280, Math.round(e.contentRect.width))))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const pts = serie.pontos
  // o cursor vale só para a série em que foi posto (trocar o período o apaga)
  const cursor = marca && marca.ref === pts ? marca.i : null
  const setCursor = (f: number | null | ((c: number | null) => number)) =>
    setMarca(() => { const v = typeof f === 'function' ? f(cursor) : f; return v == null ? null : { ref: pts, i: v } })
  const geo = useMemo(() => {
    const margem = { e: 8, d: 64, t: 14, b: 26 }
    const todos = [...pts, ...(comparacao?.pontos ?? [])].map((p) => p.fechamento)
    let min = Math.min(...todos), max = Math.max(...todos)
    if (!isFinite(min)) { min = 0; max = 1 }
    const folga = (max - min) * 0.08 || Math.abs(max) * 0.01 || 1
    min -= folga; max += folga
    const w = largura - margem.e - margem.d, h = altura - margem.t - margem.b
    const n = Math.max(pts.length - 1, 1)
    const x = (i: number) => margem.e + (i / n) * w
    const y = (v: number) => margem.t + (1 - (v - min) / (max - min)) * h
    const linha = (ps: Ponto[]) => ps.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.fechamento).toFixed(1)}`).join('')
    const dl = linha(pts)
    const area = pts.length > 1 ? `${dl}L${x(pts.length - 1).toFixed(1)},${margem.t + h}L${x(0).toFixed(1)},${margem.t + h}Z` : ''
    // 4 marcas no eixo Y, valores "redondos"
    const passo = escalaPasso((max - min) / 4)
    const ticksY: number[] = []
    for (let v = Math.ceil(min / passo) * passo; v <= max; v += passo) ticksY.push(v)
    // até 5 datas no eixo X
    const qx = Math.min(largura < 480 ? 3 : 5, pts.length)
    const ticksX = qx > 1 ? Array.from({ length: qx }, (_, k) => Math.round((k / (qx - 1)) * (pts.length - 1))) : []
    return { margem, w, h, x, y, dl, area, ticksY, ticksX, dComp: comparacao ? linha(comparacao.pontos) : '' }
  }, [pts, comparacao, largura, altura])

  if (pts.length < 2) return <div className="grafico-vazio">Sem pontos suficientes para o gráfico neste período.</div>

  const sobe = pts[pts.length - 1].fechamento >= pts[0].fechamento
  const cor = serie.cor ?? (sobe ? 'var(--positivo)' : 'var(--negativo)')
  const longo = pts.length > 300

  function mover(ev: PointerEvent<SVGSVGElement>) {
    const r = ev.currentTarget.getBoundingClientRect()
    const px = ((ev.clientX - r.left) / r.width) * largura
    const i = Math.round(((px - geo.margem.e) / geo.w) * (pts.length - 1))
    setCursor(Math.min(pts.length - 1, Math.max(0, i)))
  }
  function teclado(ev: KeyboardEvent<SVGSVGElement>) {
    const passo = ev.shiftKey ? 10 : 1
    if (ev.key === 'ArrowLeft') { setCursor((c) => Math.max(0, (c ?? pts.length - 1) - passo)); ev.preventDefault() }
    else if (ev.key === 'ArrowRight') { setCursor((c) => Math.min(pts.length - 1, (c ?? 0) + passo)); ev.preventDefault() }
    else if (ev.key === 'Escape') setCursor(null)
  }

  const c = cursor != null ? pts[cursor] : null
  const cComp = cursor != null && comparacao ? comparacao.pontos[cursor] : null
  const var0 = c ? (c.fechamento / pts[0].fechamento - 1) * 100 : null
  const xDica = c ? geo.x(cursor!) : 0
  const dicaEsq = xDica > largura * 0.6

  return (
    <div className="grafico" ref={caixa}>
      <svg width={largura} height={altura} viewBox={`0 0 ${largura} ${altura}`} role="img" aria-label={rotulo}
        tabIndex={0} onPointerMove={mover} onPointerDown={mover} onPointerLeave={() => setCursor(null)} onKeyDown={teclado}
        onBlur={() => setCursor(null)} style={{ touchAction: 'pan-y' }}>
        <defs>
          <linearGradient id={`g${gid}`} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor={cor} stopOpacity="0.28" />
            <stop offset="100%" stopColor={cor} stopOpacity="0" />
          </linearGradient>
        </defs>
        {geo.ticksY.map((v) => (
          <g key={v}>
            <line x1={geo.margem.e} x2={geo.margem.e + geo.w} y1={geo.y(v)} y2={geo.y(v)} className="grafico-grade" />
            <text x={largura - 4} y={geo.y(v) + 4} textAnchor="end" className="grafico-eixo">{formatar(v)}</text>
          </g>
        ))}
        {geo.ticksX.map((i, k) => (
          <text key={k} x={geo.x(i)} y={altura - 6} textAnchor={k === 0 ? 'start' : k === geo.ticksX.length - 1 ? 'end' : 'middle'} className="grafico-eixo">
            {rotuloData(pts[i].data, longo)}
          </text>
        ))}
        <line x1={geo.margem.e} x2={geo.margem.e + geo.w} y1={geo.y(pts[0].fechamento)} y2={geo.y(pts[0].fechamento)} className="grafico-base" />
        <path d={geo.area} fill={`url(#g${gid})`} />
        {comparacao && <path d={geo.dComp} fill="none" stroke={comparacao.cor ?? 'var(--texto-suave)'} strokeWidth="2" strokeLinejoin="round" strokeDasharray="5 4" />}
        <path d={geo.dl} fill="none" stroke={cor} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
        {c && (
          <g>
            <line x1={xDica} x2={xDica} y1={geo.margem.t} y2={geo.margem.t + geo.h} className="grafico-cruz" />
            {cComp && <circle cx={xDica} cy={geo.y(cComp.fechamento)} r="4.5" fill={comparacao?.cor ?? 'var(--texto-suave)'} stroke="var(--superficie)" strokeWidth="2" />}
            <circle cx={xDica} cy={geo.y(c.fechamento)} r="5" fill={cor} stroke="var(--superficie)" strokeWidth="2" />
          </g>
        )}
      </svg>
      {c && (
        <div className="grafico-dica" style={dicaEsq ? { right: largura - xDica + 12 } : { left: xDica + 12 }} role="status">
          <strong>{dataCurta(c.data)}</strong>
          <span>{serie.nome}: {formatar(c.fechamento)} <em className={var0! >= 0 ? 'sobe' : 'desce'}>{var0! >= 0 ? '+' : ''}{var0!.toFixed(2).replace('.', ',')}%</em></span>
          {cComp && comparacao && <span>{comparacao.nome}: {formatar(cComp.fechamento)}</span>}
        </div>
      )}
    </div>
  )
}

const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']
function rotuloData(d: string, longo: boolean) {
  const [a, m, dia] = d.split('-')
  return longo ? `${MESES[+m - 1]}/${a.slice(2)}` : `${+dia} ${MESES[+m - 1]}`
}
function escalaPasso(bruto: number) {
  if (!(bruto > 0)) return 1
  const p = 10 ** Math.floor(Math.log10(bruto))
  const f = bruto / p
  return (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * p
}

import { useEffect, useState } from 'react'
import { carregarUltimaAtualizacao, fmtDataHora, type UltimaAtualizacao } from '../lib/mercado'

const RECARGA_MS = 5 * 60 * 1000

export function useUltimaAtualizacao(): UltimaAtualizacao | null {
  const [u, setU] = useState<UltimaAtualizacao | null>(null)
  useEffect(() => {
    let vivo = true
    const ler = () => carregarUltimaAtualizacao().then((x) => vivo && setU(x)).catch(() => undefined)
    ler()
    const t = window.setInterval(ler, RECARGA_MS)
    return () => { vivo = false; window.clearInterval(t) }
  }, [])
  return u
}

/** Data e hora da última atualização das cotações, ao lado do título. */
export function SeloAtualizacao() {
  const u = useUltimaAtualizacao()
  if (!u?.atualizadoEm) return null
  const titulo = u.emAndamento
    ? 'Pregão em andamento: cotações parciais, atualizadas de hora em hora (10h30 às 17h30). Fechamento oficial às 19h30.'
    : 'Cotações atualizadas de hora em hora durante o pregão (10h30 às 17h30) e no fechamento (19h30).'
  return (
    <span className="selo-atualizacao" title={titulo} role="status">
      <span className={`ponto ${u.emAndamento ? 'ao-vivo' : ''}`} aria-hidden="true" />
      <span className="sa-longo">Atualizado em {fmtDataHora(u.atualizadoEm)}</span>
      <span className="sa-curto">{fmtDataHora(u.atualizadoEm, true)}</span>
      {u.emAndamento && <span className="parcial">pregão em andamento</span>}
    </span>
  )
}

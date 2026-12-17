/**
 * Central de alertas internos (v0.8.2). Lido ≠ resolvido; críticos não são adiáveis;
 * a maioria se resolve sozinha quando a condição some. Sem e-mail/WhatsApp ainda (Fase 07).
 */
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { alertaAtivo, RESOLUCAO_MANUAL, ROTULO_GRAVIDADE, ROTULO_TIPO_ALERTA, type AlertaGravado, type Gravidade } from '../lib/alertas'
import { repositorio } from '../lib/repositorioCarteira'
import { useAlertas } from '../lib/useAlertas'

type Situacao = 'abertos' | 'adiados' | 'resolvidos'
const ORDEM: Record<Gravidade, number> = { critico: 0, atencao: 1, info: 2 }
const quando = (iso: string) => new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })

export function Alertas() {
  if (!repositorio) return <div className="alerta atencao">Os alertas precisam do Supabase configurado (passo 3 do PASSO-A-PASSO).</div>
  return <Central />
}

function Central() {
  const { alertas, carregando, erro, atualizar, marcarLido, adiar, conferir } = useAlertas()
  const [situacao, setSituacao] = useState<Situacao>('abertos')
  const [grav, setGrav] = useState<Gravidade | 'todas'>('todas')
  const [falha, setFalha] = useState<string | null>(null)
  const agora = new Date().toISOString()

  const lista = useMemo(() => alertas
    .filter((a) => situacao === 'resolvidos' ? a.status === 'resolvido' : situacao === 'adiados' ? a.status === 'aberto' && !alertaAtivo(a, agora) : alertaAtivo(a, agora))
    .filter((a) => grav === 'todas' || a.gravidade === grav)
    .sort((a, b) => situacao === 'resolvidos' ? (b.resolvido_em ?? '').localeCompare(a.resolvido_em ?? '') : ORDEM[a.gravidade] - ORDEM[b.gravidade] || b.atualizado_em.localeCompare(a.atualizado_em)),
  [alertas, situacao, grav, agora])

  const conta = (s: Situacao) => alertas.filter((a) => s === 'resolvidos' ? a.status === 'resolvido' : s === 'adiados' ? a.status === 'aberto' && !alertaAtivo(a, agora) : alertaAtivo(a, agora)).length
  const tentar = async (f: () => Promise<void>) => { try { await f(); setFalha(null) } catch (e) { setFalha((e as Error).message) } }

  return (
    <div className="pilha">
      <div className="alerta info">
        Alertas gerados a partir dos seus dados ao abrir o app e depois de cada alteração. Marcar como lido não resolve: o alerta só sai quando a situação
        deixa de existir (e volta se ela reaparecer). Prazos de acompanhamento ficam em Configurações. E-mail e WhatsApp virão na Fase 07.
      </div>
      <div className="filtros-alertas">
        <div className="segmentado" role="tablist" aria-label="Situação">
          {(['abertos', 'adiados', 'resolvidos'] as Situacao[]).map((s) => (
            <button key={s} role="tab" aria-selected={situacao === s} className={situacao === s ? 'ativo' : ''} onClick={() => setSituacao(s)}>
              {s[0].toUpperCase() + s.slice(1)} ({conta(s)})
            </button>
          ))}
        </div>
        <label>Gravidade
          <select value={grav} onChange={(e) => setGrav(e.target.value as Gravidade | 'todas')}>
            <option value="todas">Todas</option><option value="critico">Crítico</option><option value="atencao">Atenção</option><option value="info">Informação</option>
          </select>
        </label>
        <button className="btn-secundario" onClick={() => void atualizar()} disabled={carregando}>Verificar agora</button>
      </div>
      {erro && <div className="alerta critico">Não foi possível atualizar os alertas: {erro}</div>}
      {falha && <div className="alerta critico">{falha}</div>}
      {carregando && !alertas.length ? <p className="suave">Verificando…</p> : lista.length === 0 ? (
        <div className="cartao vazio"><p>{situacao === 'abertos' ? 'Nenhum alerta aberto. Tudo em ordem com os dados cadastrados.' : situacao === 'adiados' ? 'Nenhum alerta adiado.' : 'Nenhum alerta resolvido ainda.'}</p></div>
      ) : (
        <ul className="lista-alertas">
          {lista.map((a) => <ItemAlerta key={a.id} a={a} tentar={tentar} marcarLido={marcarLido} adiar={adiar} conferir={conferir} />)}
        </ul>
      )}
    </div>
  )
}

function ItemAlerta({ a, tentar, marcarLido, adiar, conferir }: {
  a: AlertaGravado; tentar: (f: () => Promise<void>) => Promise<void>
  marcarLido: (id: string, lido?: boolean) => Promise<void>; adiar: (id: string, dias: number) => Promise<void>; conferir: (id: string) => Promise<void>
}) {
  const manual = RESOLUCAO_MANUAL.includes(a.tipo)
  return (
    <li className={`cartao item-alerta g-${a.gravidade}${a.lido_em ? ' lido' : ''}`}>
      <div className="item-alerta-topo">
        <span className={`etiqueta ${a.gravidade === 'critico' ? 'critico' : a.gravidade === 'atencao' ? 'atencao' : 'info'}`}>
          {a.gravidade === 'critico' ? '⛔' : a.gravidade === 'atencao' ? '⚠' : 'ℹ'} {ROTULO_GRAVIDADE[a.gravidade]}
        </span>
        <span className="suave">{ROTULO_TIPO_ALERTA[a.tipo]}</span>
        {!a.lido_em && a.status === 'aberto' && <span className="ponto-novo" aria-label="não lido" />}
      </div>
      <strong>{a.titulo}</strong>
      <p>{a.mensagem}</p>
      <div className="suave pequeno">
        Desde {quando(a.criado_em)}{a.ocorrencias > 1 && ` · reaberto ${a.ocorrencias - 1}×`}
        {a.adiado_ate && a.status === 'aberto' && ` · adiado até ${quando(a.adiado_ate)}`}
        {a.resolvido_em && ` · resolvido em ${quando(a.resolvido_em)}`}
      </div>
      <div className="acoes-alerta">
        <Link to={a.link ?? '/'} className="btn-link" onClick={() => !a.lido_em && void tentar(() => marcarLido(a.id))}>Abrir</Link>
        {a.status === 'aberto' && (a.lido_em
          ? <button className="btn-link" onClick={() => void tentar(() => marcarLido(a.id, false))}>Marcar como não lido</button>
          : <button className="btn-link" onClick={() => void tentar(() => marcarLido(a.id))}>Marcar como lido</button>)}
        {a.status === 'aberto' && a.gravidade !== 'critico' && (a.adiado_ate
          ? <button className="btn-link" onClick={() => void tentar(() => adiar(a.id, 0))}>Reativar</button>
          : <>
            <button className="btn-link" onClick={() => void tentar(() => adiar(a.id, 1))}>Adiar 1 dia</button>
            <button className="btn-link" onClick={() => void tentar(() => adiar(a.id, 7))}>Adiar 7 dias</button>
          </>)}
        {a.status === 'aberto' && manual && <button className="btn-link" onClick={() => void tentar(() => conferir(a.id))}>{a.tipo === 'meta_atingida' ? 'Arquivar' : 'Marcar como conferido'}</button>}
      </div>
    </li>
  )
}

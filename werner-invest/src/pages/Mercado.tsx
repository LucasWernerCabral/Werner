import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { GraficoEvolucao, Minilinha } from '../components/Grafico'
import { Icon } from '../components/Icon'
import {
  FAIXAS, INDICADORES_FUNDAMENTOS, alinhar, base100, carregarFundamentos, carregarPanorama, carregarSerie, dataCurta,
  estatisticas, fmtCompacto, fmtNum, fmtPct, fmtPreco, fonteAtual, lerFavoritos, recortar, salvarFavoritos, tickerExiste,
  variacao, type AtivoResumo, type Faixa, type Fundamentos, type Panorama, type Ponto, type TipoMercado,
} from '../lib/mercado'

type Filtro = 'todos' | 'acao' | 'fii' | 'etf'
const FILTROS: { id: Filtro; rotulo: string }[] = [{ id: 'todos', rotulo: 'Todos' }, { id: 'acao', rotulo: 'Ações' }, { id: 'fii', rotulo: 'FIIs' }, { id: 'etf', rotulo: 'ETFs' }]
const ROTULO_TIPO: Record<TipoMercado, string> = { indice: 'Índice', acao: 'Ação', fii: 'FII', etf: 'ETF', bdr: 'BDR' }

function Variacao({ v, modo = 'pct', tipo }: { v: { abs: number; pct: number } | null; modo?: 'pct' | 'abs'; tipo?: TipoMercado }) {
  if (!v) return <span className="pilula neutra">—</span>
  const cls = v.pct > 0 ? 'sobe' : v.pct < 0 ? 'desce' : 'neutra'
  const txt = modo === 'pct' ? fmtPct(v.pct) : (v.abs > 0 ? '+' : '') + (tipo === 'indice' ? fmtNum(v.abs, 0) : fmtNum(v.abs, 2))
  return <span className={`pilula ${cls}`}>{txt}</span>
}

export function Mercado() {
  const { codigo } = useParams()
  const navegar = useNavigate()
  const fonte = fonteAtual()
  const [favoritos, setFavoritos] = useState<string[]>(() => lerFavoritos())
  const [panorama, setPanorama] = useState<Panorama | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [filtro, setFiltro] = useState<Filtro>('todos')
  const [modoVar, setModoVar] = useState<'pct' | 'abs'>('pct')
  const [busca, setBusca] = useState('')
  const [msgBusca, setMsgBusca] = useState<string | null>(null)

  useEffect(() => {
    let vivo = true
    carregarPanorama(favoritos).then((p) => vivo && setPanorama(p)).catch((e) => vivo && setErro(String(e?.message ?? e)))
    return () => { vivo = false }
  }, [favoritos])

  const todos = useMemo(() => [...(panorama?.indices ?? []), ...(panorama?.ativos ?? [])], [panorama])
  const lista = (panorama?.ativos ?? []).filter((a) => filtro === 'todos' || a.tipo === filtro)
  const selecionado = codigo ? todos.find((a) => a.codigo === codigo.toUpperCase()) ?? null : null
  const ibov = panorama?.indices.find((i) => i.codigo === 'IBOV') ?? null
  // No computador, sem nada escolhido, o Ibovespa abre ao lado (como no app Bolsa).
  const emDetalhe = selecionado ?? (ibov && !codigo ? ibov : null)

  async function adicionar(ev: FormEvent) {
    ev.preventDefault()
    const t = busca.trim().toUpperCase()
    setMsgBusca(null)
    if (!/^[A-Z0-9]{4}[0-9]{1,2}$/.test(t)) { setMsgBusca('Digite um ticker da B3, por exemplo ABCD3 ou ABCD11.'); return }
    const atual = favoritos.length ? favoritos : (panorama?.ativos ?? []).map((a) => a.codigo)
    if (atual.includes(t)) { navegar(`/mercado/${t}`); setBusca(''); return }
    if (!(await tickerExiste(t))) { setMsgBusca(`${t} não está no cadastro de ativos${fonte.tipo === 'demo' ? ' da demonstração' : ''}.`); return }
    const nova = [...atual, t]
    salvarFavoritos(nova); setFavoritos(nova); setBusca('')
    navegar(`/mercado/${t}`)
  }
  function remover(t: string) {
    const nova = (favoritos.length ? favoritos : (panorama?.ativos ?? []).map((a) => a.codigo)).filter((x) => x !== t)
    salvarFavoritos(nova); setFavoritos(nova)
    if (codigo === t) navegar('/mercado')
  }

  if (fonte.tipo === 'indisponivel') {
    return (
      <div className="cartao em-breve">
        <div className="em-breve-icone"><Icon nome="mercado" size={34} /></div>
        <h2>Mercado</h2>
        <p className="suave">{fonte.aviso}</p>
      </div>
    )
  }

  return (
    <div className={`mercado ${codigo ? 'com-detalhe' : ''}`}>
      {fonte.tipo === 'demo' && <p className="mercado-aviso pequeno"><span className="etiqueta ficticio">fictício</span> {fonte.aviso} Não use para decidir nada.</p>}
      {erro && <div className="alerta critico">Não foi possível carregar o mercado: {erro}</div>}

      <section className="faixa-indices" aria-label="Índices">
        {(panorama?.indices ?? []).map((i) => {
          const v = variacao(i.serie.slice(-2))
          return (
            <Link key={i.codigo} to={`/mercado/${i.codigo}`} className={`indice-cartao ${emDetalhe?.codigo === i.codigo ? 'ativo' : ''}`}>
              <div className="indice-topo"><span>{i.nome}</span><Variacao v={v} /></div>
              <strong>{fmtPreco(i.serie.at(-1)?.fechamento, 'indice')}{fonte.tipo === 'demo' && <span className="etiqueta ficticio">fictício</span>}</strong>
              <Minilinha serie={i.serie.slice(-22)} largura={150} altura={34} sobe={v ? v.pct >= 0 : undefined} />
            </Link>
          )
        })}
        {panorama?.selic != null && (
          <div className="indice-cartao estatico">
            <div className="indice-topo"><span>Selic meta</span></div>
            <strong>{fmtPct(panorama.selic, false)}{fonte.tipo === 'demo' && <span className="etiqueta ficticio">fictício</span>}</strong>
            <small className="suave">ao ano</small>
          </div>
        )}
        {!panorama && !erro && [0, 1, 2].map((k) => <div key={k} className="indice-cartao esqueleto" />)}
      </section>

      <div className="mercado-grade">
        <section className="cartao lista-acoes" aria-label="Lista de acompanhamento">
          <div className="lista-cabecalho">
            <h2>Acompanhando</h2>
            <button className="pilula-btn" onClick={() => setModoVar((m) => (m === 'pct' ? 'abs' : 'pct'))} title="Alternar entre % e R$">
              {modoVar === 'pct' ? '%' : 'R$'}
            </button>
          </div>
          <form onSubmit={adicionar} className="busca-ticker">
            <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Adicionar ticker (ex.: ABCD3)" aria-label="Adicionar ticker" maxLength={6} autoCapitalize="characters" />
            <button className="btn-primario" type="submit" aria-label="Adicionar"><Icon nome="aportes" size={18} /></button>
          </form>
          {msgBusca && <p className="suave pequeno">{msgBusca}</p>}
          <div className="segmentos" role="tablist">
            {FILTROS.map((f) => <button key={f.id} role="tab" aria-selected={filtro === f.id} className={filtro === f.id ? 'ativo' : ''} onClick={() => setFiltro(f.id)}>{f.rotulo}</button>)}
          </div>
          <ul className="linhas-ativos">
            {lista.map((a) => <LinhaAtivo key={a.codigo} a={a} ativo={emDetalhe?.codigo === a.codigo} modo={modoVar} onRemover={() => remover(a.codigo)} />)}
            {panorama && !lista.length && <li className="suave pequeno vazio">Nada aqui ainda. Adicione um ticker acima.</li>}
            {!panorama && !erro && [0, 1, 2, 3].map((k) => <li key={k} className="linha-ativo esqueleto" />)}
          </ul>
          {panorama?.atualizadoEm && <p className="suave pequeno rodape-lista">Último pregão: {dataCurta(panorama.atualizadoEm)}{fonte.tipo === 'supabase' ? ' · fechamento diário' : ''}</p>}
        </section>

        <section className="detalhe-ativo" aria-label="Detalhe">
          {codigo && <Link to="/mercado" className="voltar so-estreito"><span aria-hidden="true">‹</span> Mercado</Link>}
          {emDetalhe
            ? <Detalhe key={emDetalhe.codigo} ativo={emDetalhe} ibov={ibov} demo={fonte.tipo === 'demo'} />
            : codigo && panorama ? <div className="cartao suave">“{codigo}” não está na sua lista. Adicione pelo campo de busca.</div> : null}
        </section>
      </div>
      <p className="suave pequeno nota-consultiva">Informativo e consultivo: não é recomendação de compra ou venda e nenhuma ordem é executada.</p>
    </div>
  )
}

function LinhaAtivo({ a, ativo, modo, onRemover }: { a: AtivoResumo; ativo: boolean; modo: 'pct' | 'abs'; onRemover: () => void }) {
  const v = variacao(a.serie.slice(-2))
  return (
    <li className={`linha-ativo ${ativo ? 'ativo' : ''}`}>
      <Link to={`/mercado/${a.codigo}`}>
        <span className="linha-nome"><strong>{a.codigo}</strong><small>{a.nome}</small></span>
        <Minilinha serie={a.serie.slice(-22)} sobe={v ? v.pct >= 0 : undefined} />
        <span className="linha-preco"><strong>{fmtPreco(a.serie.at(-1)?.fechamento, a.tipo)}</strong><Variacao v={v} modo={modo} tipo={a.tipo} /></span>
      </Link>
      <button className="remover" onClick={onRemover} aria-label={`Tirar ${a.codigo} da lista`} title="Tirar da lista"><Icon nome="fechar" size={14} /></button>
    </li>
  )
}

function Detalhe({ ativo, ibov, demo }: { ativo: AtivoResumo; ibov: AtivoResumo | null; demo: boolean }) {
  const [serie, setSerie] = useState<Ponto[] | null>(null)
  const [serieIbov, setSerieIbov] = useState<Ponto[] | null>(null)
  const [fund, setFund] = useState<Fundamentos | null>(null)
  const [faixa, setFaixa] = useState<Faixa>('1A')
  const [comparar, setComparar] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const indice = ativo.tipo === 'indice'

  useEffect(() => {
    let vivo = true
    carregarSerie(ativo.codigo, ativo.tipo).then((s) => vivo && setSerie(s)).catch((e) => vivo && setErro(String(e?.message ?? e)))
    if (!indice) carregarFundamentos(ativo.codigo).then((f) => vivo && setFund(f)).catch(() => undefined)
    return () => { vivo = false }
  }, [ativo.codigo, ativo.tipo, indice])
  useEffect(() => {
    if (!comparar || serieIbov || !ibov) return
    carregarSerie('IBOV', 'indice').then(setSerieIbov).catch(() => undefined)
  }, [comparar, serieIbov, ibov])

  const s = serie ?? ativo.serie
  const recorte = useMemo(() => recortar(s, faixa), [s, faixa])
  const est = useMemo(() => estatisticas(s), [s])
  const vFaixa = variacao(recorte)
  const titulo = FAIXAS.find((f) => f.id === faixa)!.titulo
  const usarComp = comparar && !indice && !!serieIbov
  const compPts = usarComp ? base100(alinhar(recorte, serieIbov!)) : null
  const princ = usarComp && compPts!.length === recorte.length ? base100(recorte) : recorte
  const comp = usarComp && compPts!.length === recorte.length ? compPts : null
  const fmtEixo = comp ? (v: number) => fmtNum(v, 0) : indice ? (v: number) => fmtNum(v, 0) : (v: number) => fmtNum(v, 2)
  const ult = est.ultimo

  return (
    <div className="pilha">
      <div className="cartao detalhe-cabeca">
        <div className="detalhe-titulo">
          <div>
            <h2>{ativo.codigo} <span className="etiqueta">{ROTULO_TIPO[ativo.tipo]}</span></h2>
            <p className="suave">{ativo.nome}{ativo.setor ? ` · ${ativo.setor}` : ''}</p>
          </div>
          {!indice && <Link className="etiqueta link-score" to="/score">Werner Score {fund?.score != null ? fmtNum(fund.score, 0) : '—'}</Link>}
        </div>
        <div className="preco-grande">
          <strong>{fmtPreco(ult?.fechamento, ativo.tipo)}</strong>
          <span className={vFaixa && vFaixa.pct < 0 ? 'desce' : 'sobe'}>
            {vFaixa ? `${vFaixa.abs >= 0 ? '+' : ''}${indice ? fmtNum(vFaixa.abs, 0) : fmtNum(vFaixa.abs, 2)} (${fmtPct(vFaixa.pct)})` : '—'} <small className="suave">{titulo}</small>
          </span>
          {ult && <small className="suave">Fechamento de {dataCurta(ult.data)}{demo ? ' · dado fictício' : ''}</small>}
        </div>

        <div className="segmentos faixas" role="tablist" aria-label="Período do gráfico">
          {FAIXAS.map((f) => <button key={f.id} role="tab" aria-selected={faixa === f.id} className={faixa === f.id ? 'ativo' : ''} onClick={() => setFaixa(f.id)}>{f.rotulo}</button>)}
        </div>
        {erro && <div className="alerta critico">Não foi possível carregar o histórico: {erro}</div>}
        {!serie && !erro ? <div className="grafico esqueleto" style={{ height: 300 }} /> : (
          <GraficoEvolucao
            serie={{ nome: comp ? `${ativo.codigo} (base 100)` : ativo.codigo, pontos: princ }}
            comparacao={comp ? { nome: 'Ibovespa (base 100)', pontos: comp, cor: 'var(--hw-dourado)' } : null}
            formatar={fmtEixo}
            rotulo={`Evolução de ${ativo.codigo} ${titulo}: ${vFaixa ? fmtPct(vFaixa.pct) : 'sem variação calculável'}`}
          />
        )}
        {!indice && ibov && (
          <div className="comparar-linha">
            <label className="interruptor">
              <input type="checkbox" checked={comparar} onChange={(e) => setComparar(e.target.checked)} />
              <span>Comparar com o Ibovespa</span>
            </label>
            {comp && (
              <span className="legenda">
                <span><i className="traco cheio" /> {ativo.codigo}</span>
                <span><i className="traco tracejado" /> Ibovespa</span>
                <span className="suave">ambos em base 100 no início do período</span>
              </span>
            )}
          </div>
        )}
      </div>

      <div className="cartao">
        <h2>Pregão e histórico</h2>
        <dl className="grade-indicadores">
          <Ind r="Abertura" v={fmtPreco(ult?.abertura, ativo.tipo)} />
          <Ind r="Máxima do dia" v={fmtPreco(ult?.maxima, ativo.tipo)} />
          <Ind r="Mínima do dia" v={fmtPreco(ult?.minima, ativo.tipo)} />
          <Ind r="Variação do dia" v={fmtPct(est.dia?.pct)} tom={est.dia?.pct} />
          <Ind r="Máxima 52 semanas" v={fmtPreco(est.max52, ativo.tipo)} />
          <Ind r="Mínima 52 semanas" v={fmtPreco(est.min52, ativo.tipo)} />
          <Ind r="Variação 12 meses" v={fmtPct(est.var12m)} tom={est.var12m} />
          <Ind r="Volatilidade 12m" v={est.volatilidade1a == null ? '—' : fmtPct(est.volatilidade1a, false) + ' a.a.'} />
          <Ind r="Maior queda 12m" v={fmtPct(est.maiorQueda1a)} tom={est.maiorQueda1a} />
          {!indice && <Ind r="Volume médio 1m" v={est.volumeMedio1m == null ? '—' : 'R$ ' + fmtCompacto(est.volumeMedio1m)} />}
        </dl>
        {est.max52 != null && est.min52 != null && ult && est.max52 > est.min52 && (
          <div className="faixa-52" aria-label="Posição do preço entre a mínima e a máxima de 52 semanas">
            <span>{fmtPreco(est.min52, ativo.tipo)}</span>
            <div className="trilho"><div className="marcador" style={{ left: `${((ult.fechamento - est.min52) / (est.max52 - est.min52)) * 100}%` }} /></div>
            <span>{fmtPreco(est.max52, ativo.tipo)}</span>
          </div>
        )}
      </div>

      {!indice && (
        <div className="cartao">
          <h2>Indicadores fundamentalistas</h2>
          {fund ? (
            <>
              <dl className="grade-indicadores">
                {INDICADORES_FUNDAMENTOS.filter((d) => d.chave in fund.indicadores).map((d) => (
                  <Ind key={d.chave} r={d.rotulo} v={d.fmt(fund.indicadores[d.chave])} dica={d.dica} />
                ))}
              </dl>
              <p className="suave pequeno">Calculados pela coleta com dados públicos (CVM e B3) até {fund.dataReferencia ? dataCurta(fund.dataReferencia) : '—'}. “—” = dado insuficiente, nunca zero.{demo ? ' Valores fictícios.' : ''}</p>
            </>
          ) : <p className="suave">Sem indicadores calculados para este ativo ainda.</p>}
        </div>
      )}
    </div>
  )
}

function Ind({ r, v, tom, dica }: { r: string; v: string; tom?: number | null; dica?: string }) {
  return (
    <div title={dica}>
      <dt>{r}</dt>
      <dd className={tom == null ? '' : tom > 0 ? 'sobe' : tom < 0 ? 'desce' : ''}>{v}</dd>
    </div>
  )
}

/** Resumo do mercado para o Painel: Ibovespa com gráfico de 6 meses e os primeiros ativos acompanhados. */
export function MercadoResumo() {
  const fonte = fonteAtual()
  const [p, setP] = useState<Panorama | null>(null)
  const [serie, setSerie] = useState<Ponto[] | null>(null)
  useEffect(() => {
    if (fonte.tipo === 'indisponivel') return
    let vivo = true
    carregarPanorama(lerFavoritos()).then((x) => vivo && setP(x)).catch(() => undefined)
    carregarSerie('IBOV', 'indice').then((s) => vivo && setSerie(s)).catch(() => undefined)
    return () => { vivo = false }
  }, [fonte.tipo])
  if (fonte.tipo === 'indisponivel' || !p) return null
  const ibov = p.indices.find((i) => i.codigo === 'IBOV')
  const seis = serie ? recortar(serie, '6M') : []
  const v6 = variacao(seis)
  return (
    <section className="cartao resumo-mercado">
      <div className="resumo-cabeca">
        <div>
          <h2>Mercado {fonte.tipo === 'demo' && <span className="etiqueta ficticio">fictício</span>}</h2>
          {ibov && (
            <p className="resumo-ibov">
              <span className="suave">Ibovespa</span> <strong>{fmtPreco(ibov.serie.at(-1)?.fechamento, 'indice')}</strong>{' '}
              <Variacao v={variacao(ibov.serie.slice(-2))} /> <small className={v6 && v6.pct < 0 ? 'desce' : 'sobe'}>{v6 ? fmtPct(v6.pct) : '—'} em 6 meses</small>
            </p>
          )}
        </div>
        <Link to="/mercado" className="link-discreto">ver mercado ›</Link>
      </div>
      <div className="resumo-corpo">
        {seis.length > 1 && <GraficoEvolucao serie={{ nome: 'Ibovespa', pontos: seis }} formatar={(x) => fmtNum(x, 0)} altura={190} rotulo={`Ibovespa em 6 meses: ${v6 ? fmtPct(v6.pct) : '—'}`} />}
        <ul className="linhas-ativos">
          {p.ativos.slice(0, 4).map((a) => {
            const v = variacao(a.serie.slice(-2))
            return (
              <li key={a.codigo} className="linha-ativo">
                <Link to={`/mercado/${a.codigo}`}>
                  <span className="linha-nome"><strong>{a.codigo}</strong><small>{a.nome}</small></span>
                  <Minilinha serie={a.serie.slice(-22)} sobe={v ? v.pct >= 0 : undefined} />
                  <span className="linha-preco"><strong>{fmtPreco(a.serie.at(-1)?.fechamento, a.tipo)}</strong><Variacao v={v} /></span>
                </Link>
              </li>
            )
          })}
        </ul>
      </div>
    </section>
  )
}

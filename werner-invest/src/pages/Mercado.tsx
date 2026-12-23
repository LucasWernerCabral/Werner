import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { GraficoEvolucao, Minilinha } from '../components/Grafico'
import { Icon } from '../components/Icon'
import { BuscaPerfil, ParecerPerfil, useIndicadoresBusca } from '../components/BuscaPerfil'
import { lerPerfil, type PerfilBusca } from '../lib/buscaPerfil'
import { usePerfil } from '../lib/usePerfil'
import { useUltimaAtualizacao } from '../components/SeloAtualizacao'
import {
  FAIXAS, INDICADORES_FUNDAMENTOS, fmtDataHora, alinhar, base100, buscarAtivos, carregarFundamentos, carregarMaioresVariacoes, carregarPanorama,
  carregarResumo, carregarSerie, corAvatar, dataCurta, estatisticas, fmtCompacto, fmtNum, fmtPct, fmtPreco, fonteAtual, lerFavoritos,
  recortar, salvarFavoritos, variacao, type AtivoResumo, type Faixa, type Fundamentos, type Panorama, type Ponto, type ResultadoBusca,
  type TipoMercado, type VariacaoDia,
} from '../lib/mercado'

type Aba = 'acompanhando' | 'altas' | 'baixas'
const ABAS: { id: Aba; rotulo: string }[] = [{ id: 'acompanhando', rotulo: 'Acompanhando' }, { id: 'altas', rotulo: 'Maiores altas' }, { id: 'baixas', rotulo: 'Maiores baixas' }]

export function Avatar({ codigo }: { codigo: string }) {
  return <span className="avatar" style={{ background: corAvatar(codigo) }} aria-hidden="true">{codigo.slice(0, 2)}</span>
}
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
  const [aba, setAba] = useState<Aba>('acompanhando')
  const [modoVar, setModoVar] = useState<'pct' | 'abs'>('pct')
  const [busca, setBusca] = useState('')
  const [resultados, setResultados] = useState<ResultadoBusca[] | null>(null)
  const [ranking, setRanking] = useState<{ aba: Aba; itens: VariacaoDia[] } | null>(null)
  const [avulso, setAvulso] = useState<AtivoResumo | null>(null)
  const { perfil: cadastro } = usePerfil()
  const cadastrado = lerPerfil(cadastro?.perfil_risco)
  const [perfilEscolhido, setPerfilEscolhido] = useState<PerfilBusca | null>(null)
  const perfilBusca = perfilEscolhido ?? cadastrado
  const { indicadores, erro: erroIndicadores } = useIndicadoresBusca()

  useEffect(() => {
    let vivo = true
    carregarPanorama(favoritos).then((p) => vivo && setPanorama(p)).catch((e) => vivo && setErro(String(e?.message ?? e)))
    return () => { vivo = false }
  }, [favoritos])

  // busca com pequena espera entre as letras
  useEffect(() => {
    if (busca.trim().length < 2) return
    let vivo = true
    const t = setTimeout(() => { buscarAtivos(busca).then((r) => vivo && setResultados(r)).catch(() => vivo && setResultados([])) }, 250)
    return () => { vivo = false; clearTimeout(t) }
  }, [busca])
  useEffect(() => {
    if (aba === 'acompanhando' || ranking?.aba === aba) return
    let vivo = true
    carregarMaioresVariacoes(aba).then((itens) => vivo && setRanking({ aba, itens })).catch(() => vivo && setRanking({ aba, itens: [] }))
    return () => { vivo = false }
  }, [aba, ranking])

  const todos = useMemo(() => [...(panorama?.indices ?? []), ...(panorama?.ativos ?? [])], [panorama])
  const lista = panorama?.ativos ?? []
  const cod = codigo?.toUpperCase()
  const naLista = cod ? todos.find((a) => a.codigo === cod) ?? null : null
  // ativo aberto pela busca ou pelo ranking, fora da lista
  useEffect(() => {
    if (!cod || naLista || !panorama || avulso?.codigo === cod) return
    let vivo = true
    carregarResumo(cod).then((r) => vivo && setAvulso(r ?? { codigo: cod, nome: '', tipo: 'acao', serie: [] })).catch(() => undefined)
    return () => { vivo = false }
  }, [cod, naLista, panorama, avulso])
  const selecionado = naLista ?? (avulso && avulso.codigo === cod && avulso.serie.length ? avulso : null)
  const acompanhados = favoritos.length ? favoritos : lista.map((a) => a.codigo)
  const ibov = panorama?.indices.find((i) => i.codigo === 'IBOV') ?? null
  // No computador, sem nada escolhido, o Ibovespa abre ao lado (como no app Bolsa).
  const emDetalhe = selecionado ?? (ibov && !codigo ? ibov : null)

  function abrirPrimeiro(ev: FormEvent) {
    ev.preventDefault()
    const r = resultados?.[0]
    if (r) { navegar(`/mercado/${r.codigo}`); setBusca(''); setResultados(null) }
  }
  function alternarAcompanhar(t: string) {
    const nova = acompanhados.includes(t) ? acompanhados.filter((x) => x !== t) : [...acompanhados, t]
    salvarFavoritos(nova); setFavoritos(nova)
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

      <BuscaPerfil perfil={perfilBusca} onMudar={setPerfilEscolhido} cadastrado={cadastrado} indicadores={indicadores} erroDados={erroIndicadores} />

      <div className="mercado-grade">
        <section className="cartao lista-acoes" aria-label="Lista de acompanhamento">
          <form onSubmit={abrirPrimeiro} className="busca-ativo" role="search">
            <Icon nome="busca" size={18} />
            <input value={busca} onChange={(e) => { setBusca(e.target.value); if (e.target.value.trim().length < 2) setResultados(null) }}
              placeholder="Buscar por ativo ou empresa" aria-label="Buscar por ativo ou empresa" maxLength={40} enterKeyHint="search" />
            {busca && <button type="button" className="limpar" onClick={() => { setBusca(''); setResultados(null) }} aria-label="Limpar busca"><Icon nome="fechar" size={14} /></button>}
          </form>
          {resultados && busca.trim().length >= 2 ? (
            <ul className="linhas-ativos resultados-busca" aria-label="Resultados da busca">
              {resultados.map((r) => (
                <li key={r.codigo} className="linha-ativo">
                  <Link to={`/mercado/${r.codigo}`} onClick={() => { setBusca(''); setResultados(null) }} className="linha-simples">
                    <Avatar codigo={r.codigo} />
                    <span className="linha-nome"><strong>{r.codigo}</strong><small>{r.nome} · {ROTULO_TIPO[r.tipo]}</small></span>
                  </Link>
                  <button className={`estrela ${acompanhados.includes(r.codigo) ? 'marcada' : ''}`} onClick={() => alternarAcompanhar(r.codigo)}
                    aria-pressed={acompanhados.includes(r.codigo)} aria-label={`${acompanhados.includes(r.codigo) ? 'Deixar de acompanhar' : 'Acompanhar'} ${r.codigo}`}>
                    <Icon nome="score" size={18} />
                  </button>
                </li>
              ))}
              {!resultados.length && <li className="suave pequeno vazio">Nenhum ativo encontrado{fonte.tipo === 'demo' ? ' na demonstração (só empresas fictícias)' : ''}.</li>}
            </ul>
          ) : (
            <>
              <div className="abas-mercado" role="tablist" aria-label="Listas">
                {ABAS.map((a) => <button key={a.id} role="tab" aria-selected={aba === a.id} className={aba === a.id ? 'ativo' : ''} onClick={() => setAba(a.id)}>{a.rotulo}</button>)}
                {aba === 'acompanhando' && <button className="chip-var" onClick={() => setModoVar((m) => (m === 'pct' ? 'abs' : 'pct'))} title="Alternar entre % e R$" aria-label="Alternar entre porcentagem e reais">{modoVar === 'pct' ? '%' : 'R$'}</button>}
              </div>
              {aba === 'acompanhando' ? (
                <ul className="linhas-ativos">
                  {lista.map((a) => <LinhaAtivo key={a.codigo} a={a} ativo={emDetalhe?.codigo === a.codigo} modo={modoVar} onRemover={() => alternarAcompanhar(a.codigo)} />)}
                  {panorama && !lista.length && <li className="suave pequeno vazio">Nada aqui ainda. Busque um ativo e toque na estrela.</li>}
                  {!panorama && !erro && [0, 1, 2, 3].map((k) => <li key={k} className="linha-ativo esqueleto" />)}
                </ul>
              ) : (
                <ul className="linhas-ativos">
                  {ranking?.aba === aba ? ranking.itens.map((v) => (
                    <li key={v.codigo} className={`linha-ativo ${emDetalhe?.codigo === v.codigo ? 'ativo' : ''}`}>
                      <Link to={`/mercado/${v.codigo}`} className="linha-ranking">
                        <Avatar codigo={v.codigo} />
                        <span className="linha-nome"><strong>{v.nome}</strong><small>{v.codigo}</small></span>
                        <span className="linha-preco"><strong>{fmtPreco(v.fechamento, v.tipo)}</strong><span className={v.pct >= 0 ? 'sobe seta' : 'desce seta'}>{v.pct >= 0 ? '↑' : '↓'} {fmtPct(Math.abs(v.pct), false)}</span></span>
                      </Link>
                    </li>
                  )) : [0, 1, 2, 3].map((k) => <li key={k} className="linha-ativo esqueleto" />)}
                  {ranking?.aba === aba && !ranking.itens.length && <li className="suave pequeno vazio">Sem dados do último pregão.</li>}
                  {ranking?.aba === aba && ranking.itens.length > 0 && <li className="suave pequeno vazio">Variação do último pregão sobre o anterior{fonte.tipo === 'supabase' ? `, só ativos com mais de R$ 5 mi negociados no dia` : ''}.</li>}
                </ul>
              )}
            </>
          )}
          {panorama?.atualizadoEm && <p className="suave pequeno rodape-lista">Último pregão: {dataCurta(panorama.atualizadoEm)}{fonte.tipo === 'supabase' ? ' · atualizado de hora em hora no pregão (10h30 às 17h30) e no fechamento (19h30) · fonte: Yahoo Finance (não oficial)' : ''}{fonte.tipo === 'supabase' && !favoritos.length ? ' · lista inicial: os mais negociados' : ''}</p>}
        </section>

        <section className="detalhe-ativo" aria-label="Detalhe">
          {codigo && <Link to="/mercado" className="voltar so-estreito"><span aria-hidden="true">‹</span> Mercado</Link>}
          {emDetalhe
            ? <Detalhe key={emDetalhe.codigo} ativo={emDetalhe} ibov={ibov} demo={fonte.tipo === 'demo'}
                acompanhando={acompanhados.includes(emDetalhe.codigo)} onAcompanhar={emDetalhe.tipo === 'indice' ? undefined : () => alternarAcompanhar(emDetalhe.codigo)}
                parecer={emDetalhe.tipo === 'acao' ? <ParecerPerfil ticker={emDetalhe.codigo} perfil={perfilBusca} onMudar={setPerfilEscolhido} indicadores={indicadores} erroDados={erroIndicadores} /> : null} />
            : cod && panorama && avulso?.codigo === cod ? <div className="cartao suave">Sem cotações de “{cod}” na base.</div> : cod ? <div className="grafico esqueleto" style={{ height: 300 }} /> : null}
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
        <Avatar codigo={a.codigo} />
        <span className="linha-nome"><strong>{a.codigo}</strong><small>{a.nome}</small></span>
        <Minilinha serie={a.serie.slice(-22)} sobe={v ? v.pct >= 0 : undefined} />
        <span className="linha-preco"><strong>{fmtPreco(a.serie.at(-1)?.fechamento, a.tipo)}</strong><Variacao v={v} modo={modo} tipo={a.tipo} /></span>
      </Link>
      <button className="remover" onClick={onRemover} aria-label={`Tirar ${a.codigo} da lista`} title="Tirar da lista"><Icon nome="fechar" size={14} /></button>
    </li>
  )
}

function Detalhe({ ativo, ibov, demo, acompanhando, onAcompanhar, parecer }: { parecer?: ReactNode; ativo: AtivoResumo; ibov: AtivoResumo | null; demo: boolean; acompanhando: boolean; onAcompanhar?: () => void }) {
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
  const atual = useUltimaAtualizacao()
  const parcial = !!atual?.emAndamento

  return (
    <div className="pilha">
      <div className="cartao detalhe-cabeca">
        <div className="detalhe-titulo">
          <div>
            <h2>{ativo.codigo} <span className="etiqueta">{ROTULO_TIPO[ativo.tipo]}</span></h2>
            <p className="suave">{ativo.nome}{ativo.setor ? ` · ${ativo.setor}` : ''}</p>
          </div>
          <div className="detalhe-acoes">
            {onAcompanhar && (
              <button className={`estrela ${acompanhando ? 'marcada' : ''}`} onClick={onAcompanhar} aria-pressed={acompanhando} title={acompanhando ? 'Deixar de acompanhar' : 'Acompanhar'}
                aria-label={`${acompanhando ? 'Deixar de acompanhar' : 'Acompanhar'} ${ativo.codigo}`}><Icon nome="score" size={20} /></button>
            )}
            {!indice && <Link className="etiqueta link-score" to="/score">Werner Score {fund?.score != null ? fmtNum(fund.score, 0) : '—'}</Link>}
          </div>
        </div>
        <div className="preco-grande">
          <strong>{fmtPreco(ult?.fechamento, ativo.tipo)}</strong>
          <span className={vFaixa && vFaixa.pct < 0 ? 'desce' : 'sobe'}>
            {vFaixa ? `${vFaixa.abs >= 0 ? '+' : ''}${indice ? fmtNum(vFaixa.abs, 0) : fmtNum(vFaixa.abs, 2)} (${fmtPct(vFaixa.pct)})` : '—'} <small className="suave">{titulo}</small>
          </span>
          {ult && <small className="suave">{parcial && ult.data === atual?.ultimoPregao ? `Cotação parcial de ${dataCurta(ult.data)} (pregão em andamento)` : `Fechamento de ${dataCurta(ult.data)}`}{atual?.atualizadoEm ? ` · atualizado em ${fmtDataHora(atual.atualizadoEm)}` : ''}{demo ? ' · dado fictício' : ''}</small>}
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

      {parecer}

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

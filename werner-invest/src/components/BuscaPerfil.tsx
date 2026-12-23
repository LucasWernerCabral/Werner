/**
 * Busca de ações por perfil na aba Mercado (v0.21.0). Regras em src/lib/buscaPerfil.ts.
 * Consultivo: nada é comprado por aqui. Implementação: Claude · validar com o ChatGPT.
 */
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { calcularCarteira } from '../lib/carteira'
import { repositorio } from '../lib/repositorioCarteira'
import { carregarIndicadoresBusca, desmarcarEscolha, listarEscolhas, marcarEscolha, type Escolha } from '../lib/repositorioBusca'
import { DESCONTO_EMPRESA, DESCONTO_SETOR, LIMITES, PERFIS, VOL_SUSPEITA, buscarPorPerfil, conferir, mesAtual, notaPerfil, type IndicadorBusca, type PerfilBusca } from '../lib/buscaPerfil'
import { dataCurta, fmtPreco } from '../lib/mercado'
import { ParecerIa } from './ParecerIa'

const rotulo = (p: PerfilBusca) => PERFIS.find((x) => x.id === p)!.rotulo
const nomeMes = (mes: string) => new Date(mes + 'T12:00:00Z').toLocaleDateString('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' })

export function SeletorPerfil({ perfil, onMudar }: { perfil: PerfilBusca; onMudar: (p: PerfilBusca) => void }) {
  return (
    <div className="segmentos" role="group" aria-label="Perfil de investidor">
      {PERFIS.map((p) => <button key={p.id} type="button" aria-pressed={perfil === p.id} className={perfil === p.id ? 'ativo' : ''} onClick={() => onMudar(p.id)}>{p.rotulo}</button>)}
    </div>
  )
}

export function useIndicadoresBusca() {
  const [indicadores, setIndicadores] = useState<IndicadorBusca[] | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  useEffect(() => {
    let vivo = true
    carregarIndicadoresBusca().then((i) => vivo && setIndicadores(i)).catch((e: Error) => vivo && setErro(e.message))
    return () => { vivo = false }
  }, [])
  return { indicadores, erro }
}

export function BuscaPerfil({ perfil, onMudar, cadastrado, indicadores, erroDados }: {
  perfil: PerfilBusca; onMudar: (p: PerfilBusca) => void; cadastrado: PerfilBusca; indicadores: IndicadorBusca[] | null; erroDados: string | null
}) {
  const [pedida, setPedida] = useState(false)
  const [carteira, setCarteira] = useState<string[] | null>(null)
  const [escolhas, setEscolhas] = useState<Escolha[]>([])
  const [erro, setErro] = useState<string | null>(null)
  const [gravando, setGravando] = useState(false)
  const mes = mesAtual()

  useEffect(() => {
    let vivo = true
    const r = repositorio
    ;(async () => {
      const lista = await listarEscolhas()
      let pos: string[] = []
      if (r) {
        const cs = await r.listarCarteiras()
        const partes = await Promise.all(cs.map((c) => Promise.all([r.listarOperacoes(c.id), r.listarEventos(c.id), r.listarTransferencias(c.id)])))
        pos = calcularCarteira(partes.flatMap((x) => x[0]), { eventos: partes.flatMap((x) => x[1]), transferencias: partes.flatMap((x) => x[2]) }).posicoes
          .filter((p) => p.quantidade.gt(0)).map((p) => p.ticker)
      }
      if (vivo) { setEscolhas(lista); setCarteira(pos) }
    })().catch((e: Error) => { if (vivo) { setErro(`Não consegui ler sua carteira para diversificar: ${e.message}`); setCarteira([]) } })
    return () => { vivo = false }
  }, [])

  const doMes = escolhas.filter((e) => e.mes === mes)
  const anteriores = escolhas.filter((e) => e.mes !== mes)
  const r = useMemo(() => {
    if (!pedida || !indicadores || !carteira) return null
    // o que foi marcado neste mês não desconta, mesmo já lançado na carteira: a lista do mês fica estável
    const marcadas = new Set(escolhas.filter((e) => e.mes === mes).map((e) => e.ticker))
    return buscarPorPerfil(perfil, indicadores, [...carteira.filter((t) => !marcadas.has(t)), ...escolhas.filter((e) => e.mes !== mes).map((e) => e.ticker)])
  }, [pedida, indicadores, carteira, escolhas, perfil, mes])

  async function alternar(ticker: string, marcada: boolean) {
    setGravando(true); setErro(null)
    try {
      if (marcada) await desmarcarEscolha(ticker, mes); else await marcarEscolha(ticker, perfil)
      setEscolhas(await listarEscolhas())
    } catch (e) { setErro(`Não consegui gravar sua escolha: ${(e as Error).message}`) } finally { setGravando(false) }
  }

  const l = LIMITES[perfil]
  return (
    <section className="cartao pilha busca-perfil" aria-label="Buscar ações por perfil">
      <div>
        <h2>Buscar ações para o meu perfil</h2>
        <p className="pequeno suave">{PERFIS.find((p) => p.id === perfil)!.resumo}</p>
      </div>
      <div className="busca-perfil-controles">
        <SeletorPerfil perfil={perfil} onMudar={onMudar} />
        {!pedida ? <button type="button" className="btn-primario" onClick={() => setPedida(true)}>Buscar ações</button>
          : !r && !erroDados ? <span className="suave">Buscando…</span> : null}
      </div>
      {perfil !== cadastrado && <div className="alerta atencao pequeno">Seu perfil cadastrado é {rotulo(cadastrado).toLowerCase()}. As ações do perfil {rotulo(perfil).toLowerCase()} podem cair bem mais: use só uma parte pequena do que você separou para ações.</div>}
      {(erro || erroDados) && <div className="alerta critico pequeno">{erroDados ? `Não consegui carregar os indicadores: ${erroDados}` : erro}</div>}

      {r && !r.sugestoes.length && <div className="alerta info">Nenhuma ação passou em todos os filtros do perfil {rotulo(perfil).toLowerCase()} hoje. Neste caso, o melhor é não comprar ações e deixar o valor na renda fixa.</div>}
      {r && r.sugestoes.length > 0 && (
        <>
          <ol className="busca-perfil-lista">
            {r.sugestoes.map((s, k) => {
              const marcada = doMes.some((e) => e.ticker === s.ind.ticker)
              return (
                <li key={s.ind.ticker} className={k === 0 ? 'melhor' : ''}>
                  <div className="busca-perfil-topo">
                    <Link to={`/mercado/${s.ind.ticker}`}><strong>{s.ind.ticker}</strong></Link>
                    <span>{fmtPreco(s.ind.preco)}</span>
                    {k === 0 && <span className="etiqueta positivo">Mais aderente ao perfil</span>}
                    <span className="etiqueta" title="Nota de 0 a 100 pelas regras do perfil">Nota {s.notaFinal}</span>
                  </div>
                  <span className="pequeno suave">{s.setor ?? 'Setor não classificado'}{s.repetida === 'empresa' ? ' · você já tem ou já escolheu esta empresa' : s.repetida === 'setor' ? ' · você já tem este setor' : ''}</span>
                  <span className="pequeno">{s.porque}</span>
                  <button type="button" className="btn-secundario" aria-pressed={marcada} disabled={gravando} onClick={() => void alternar(s.ind.ticker, marcada)}>{marcada ? '✓ Escolhida este mês' : 'Escolher este mês'}</button>
                </li>
              )
            })}
          </ol>
          <ParecerIa key={perfil + r.sugestoes.map((s) => s.ind.ticker).join()} perfil={perfil} tickers={r.sugestoes.map((s) => s.ind.ticker)} />
          <p className="pequeno suave">{r.aprovadas} de {r.analisadas} ações passaram nos filtros; aparece no máximo uma por setor. Preços de {r.dataPrecos ? dataCurta(r.dataPrecos) : '—'}. Para saber quanto comprar, use o <Link to="/aporte-inteligente">Aporte do dia</Link>.</p>
        </>
      )}
      {r && (
        <details className="pequeno">
          <summary>Regras usadas no perfil {rotulo(perfil).toLowerCase()}</summary>
          <ul>{conferir(perfil, indicadores![0] ?? VAZIO).map((f) => <li key={f.rotulo}>{f.rotulo}</li>)}</ul>
          <p>Nota: {Math.round(l.pesos.renda * 100)}% dividendos, {Math.round(l.pesos.estabilidade * 100)}% estabilidade{l.pesos.tendencia ? ` e ${Math.round(l.pesos.tendencia * 100)}% valorização em 12 meses` : ''}. Para variar a cada mês, perde {DESCONTO_EMPRESA} pontos a empresa que você já tem ou já escolheu, e {DESCONTO_SETOR} pontos o setor repetido.</p>
          <p className="suave">São regras calculadas com dados do Yahoo Finance (não oficial). Lucro, dívida e notícias da empresa não entram na nota; a análise da IA pesquisa esses pontos.{r.suspeitas.length > 0 && ` Fora da busca por preço suspeito na fonte (oscilação acima de ${VOL_SUSPEITA}% ao ano): ${r.suspeitas.join(', ')}.`}</p>
        </details>
      )}
      {(doMes.length > 0 || anteriores.length > 0) && (
        <details className="pequeno" open={doMes.length > 0}>
          <summary>Minhas escolhas por mês</summary>
          <ul className="busca-perfil-escolhas">{[...doMes, ...anteriores].map((e) => (
            <li key={e.mes + e.ticker}><span><strong>{e.ticker}</strong> · {nomeMes(e.mes)} · {rotulo(e.perfil).toLowerCase()}</span>
              <button type="button" className="link-discreto" disabled={gravando} onClick={() => void alternarMes(e)}>tirar</button></li>
          ))}</ul>
          <p className="suave">É só uma anotação para a próxima busca variar. Depois de comprar na corretora, lance a operação na <Link to="/carteira">Carteira</Link>.</p>
        </details>
      )}
    </section>
  )

  async function alternarMes(e: Escolha) {
    setGravando(true); setErro(null)
    try { await desmarcarEscolha(e.ticker, e.mes); setEscolhas(await listarEscolhas()) } catch (x) { setErro(`Não consegui tirar a escolha: ${(x as Error).message}`) } finally { setGravando(false) }
  }
}

const VAZIO: IndicadorBusca = { ticker: '', tipo: 'acao', nome: '', data: '2026-01-01', preco: 0, dy12m: null, anosProventos5a: 0, mesesProventos12m: 0, vol1a: null, pregoes1a: null, queda3a: null, liquidez3m: null, inicioHistorico: null, var12m: null }

/** No detalhe da ação: ela combina com o perfil? Mostra cada regra com o valor de hoje. */
export function ParecerPerfil({ ticker, perfil, onMudar, indicadores, erroDados }: { ticker: string; perfil: PerfilBusca; onMudar: (p: PerfilBusca) => void; indicadores: IndicadorBusca[] | null; erroDados: string | null }) {
  const i = indicadores?.find((x) => x.ticker === ticker) ?? null
  const filtros = i ? conferir(perfil, i) : []
  const suspeita = (i?.vol1a ?? 0) > VOL_SUSPEITA
  const falhas = filtros.filter((f) => !f.ok).length
  return (
    <div className="cartao pilha">
      <h2>Combina com o meu perfil?</h2>
      <SeletorPerfil perfil={perfil} onMudar={onMudar} />
      {erroDados ? <p className="suave">Não consegui carregar os indicadores: {erroDados}</p> : !indicadores ? <p className="suave">Conferindo…</p> : !i ? <p className="suave">Sem indicadores para {ticker}.</p> : (
        <>
          <div className={`alerta ${suspeita || falhas ? 'atencao' : 'info'}`}>
            {suspeita ? `O histórico de preços de ${ticker} na fonte parece errado (provável grupamento não ajustado). Não dá para avaliar com segurança.`
              : falhas ? `${ticker} não combina com o perfil ${rotulo(perfil).toLowerCase()}: não passa em ${falhas} de ${filtros.length} regras.`
                : `${ticker} combina com o perfil ${rotulo(perfil).toLowerCase()}: passa nas ${filtros.length} regras, com nota ${notaPerfil(perfil, i)} de 100.`}
          </div>
          <ul className="lista-filtros">{filtros.map((f) => (
            <li key={f.rotulo}><span className={f.ok ? 'sobe' : 'desce'} aria-label={f.ok ? 'passa' : 'não passa'}>{f.ok ? '✓' : '✗'}</span><span>{f.rotulo}</span><strong>{f.valor}</strong></li>
          ))}</ul>
          <p className="suave pequeno">Regras calculadas com os preços de {dataCurta(i.data)}. Lucro, dívida e notícias não entram nestas regras; a análise da IA pesquisa esses pontos.</p>
          <ParecerIa key={perfil + ticker} perfil={perfil} tickers={[ticker]} />
        </>
      )}
    </div>
  )
}

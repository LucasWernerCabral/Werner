/**
 * Radar diário de ações (v0.10.0). Implementação: Claude · Critérios: ChatGPT (validação da v0.9.0).
 * Mostra o último Radar gravado pela coleta, com data, fontes, parâmetros, motivos e evolução.
 * Candidatos para análise: nunca recomendação de compra.
 */
import { useEffect, useMemo, useState } from 'react'
import { repositorio } from '../lib/repositorioCarteira'
import { ABAS, ROTULO_SITUACAO, defasagemRadar, evolucao, filtrarAba, type Aba, type Radar as TRadar, type ResultadoRadar } from '../lib/radar'
import { dataBr } from '../lib/formato'

const fmt = (v: number | string | null | undefined, casas = 1, suf = '') =>
  v === null || v === undefined ? 'sem dado' : typeof v === 'number' ? `${v.toLocaleString('pt-BR', { maximumFractionDigits: casas, minimumFractionDigits: casas })}${suf}` : String(v)
const milhoes = (v: number | string | null | undefined) => typeof v === 'number' ? `R$ ${(v / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mi` : 'sem dado'

export function Radar() {
  const [radar, setRadar] = useState<TRadar | null | undefined>(undefined)
  const [erro, setErro] = useState<string | null>(null)
  const [aba, setAba] = useState<Aba>('principal')
  const [aberto, setAberto] = useState<string | null>(null)
  const [hoje] = useState(() => new Date().toLocaleDateString('sv-SE'))

  useEffect(() => {
    if (!repositorio) return
    repositorio.obterRadar().then(setRadar).catch((e: Error) => setErro(e.message))
  }, [])

  const lista = useMemo(() => (radar ? filtrarAba(radar.resultados, aba) : []), [radar, aba])
  if (!repositorio) return <div className="alerta atencao">O Radar precisa do Supabase configurado (passo 3 do PASSO-A-PASSO).</div>
  if (erro) return <div className="alerta critico">Erro ao carregar o Radar: {erro}</div>
  if (radar === undefined) return <p className="suave">Carregando…</p>
  if (radar === null) return (
    <div className="pilha">
      <div className="cartao vazio">
        <h2>Radar ainda sem dados</h2>
        <p>O Radar é calculado todo dia às 23h a partir da base pública de mercado (B3, CVM, Banco Central e IBGE). Essa coleta já está pronta,
          mas fica desligada até o Supabase e o repositório existirem e cada fonte ser conferida (veja "Dados de mercado" no PASSO-A-PASSO).</p>
        <p className="suave">Nenhum dado de exemplo é mostrado aqui, para não ser confundido com informação real.</p>
      </div>
      <Criterios />
    </div>
  )

  const ex = radar.execucao
  const atraso = defasagemRadar(ex, hoje)
  const evo = evolucao(radar.resultados, radar.anterior?.principais ?? null)
  const conta = (a: Aba) => filtrarAba(radar.resultados, a).length

  return (
    <div className="pilha radar">
      <div className={`alerta ${ex.status === 'defasado' || atraso > 3 ? 'atencao' : 'info'}`}>
        Radar de {dataBr(ex.data_referencia)} (último pregão com dados: {ex.ultimo_pregao ? dataBr(ex.ultimo_pregao) : '—'}) · parâmetros {ex.versao_parametros} · {ex.universo} ativos avaliados.
        {(ex.status === 'defasado' || atraso > 3) && <> <strong>Dados defasados</strong>: este é o último Radar válido{atraso > 3 ? ` (${atraso} dias úteis atrás)` : ''}.</>}
        {ex.observacoes && <> {ex.observacoes}</>}
        <div className="pequeno">Candidatos para análise, não recomendação de compra. A orientação de aporte só usará o Radar depois do Werner Score, da análise de risco e da compatibilidade com a carteira.</div>
      </div>
      {evo && (evo.entraram.length > 0 || evo.sairam.length > 0) && (
        <div className="cartao pequeno">Desde {dataBr(radar.anterior!.data_referencia)}: {evo.entraram.length ? <>entraram <strong>{evo.entraram.join(', ')}</strong></> : 'ninguém entrou'}; {evo.sairam.length ? <>saíram <strong>{evo.sairam.join(', ')}</strong></> : 'ninguém saiu'} da lista principal.</div>
      )}
      <div className="abas-radar" role="tablist" aria-label="Grupos do Radar">
        {ABAS.map((a) => <button key={a.id} role="tab" aria-selected={aba === a.id} className={aba === a.id ? 'ativo' : ''} onClick={() => setAba(a.id)}>{a.titulo} ({conta(a.id)})</button>)}
      </div>
      {lista.length === 0 ? <div className="cartao vazio"><p>Nenhum ativo neste grupo no Radar de {dataBr(ex.data_referencia)}.</p></div> : (
        <ul className="lista-radar">
          {lista.map((r) => <ItemRadar key={r.ticker} r={r} aberto={aberto === r.ticker} alternar={() => setAberto(aberto === r.ticker ? null : r.ticker)} />)}
        </ul>
      )}
      <Criterios />
    </div>
  )
}

function ItemRadar({ r, aberto, alternar }: { r: ResultadoRadar; aberto: boolean; alternar: () => void }) {
  const i = r.indicadores
  return (
    <li className="cartao item-radar">
      <button className="item-radar-topo" onClick={alternar} aria-expanded={aberto}>
        <strong>{r.ticker}</strong>
        <span className="etiqueta">{ROTULO_SITUACAO[r.situacao]}</span>
        <span className="suave">DY 12m {fmt(i.dy_12m_pct as number | null, 1, '%')} · vol. 1 ano {fmt(i.volatilidade_1a_pct as number | null, 1, '%')} · drawdown 3 anos {fmt(i.drawdown_3a_pct as number | null, 1, '%')} · liquidez {milhoes(i.volume_medio_3m_rs as number | null)}/dia</span>
      </button>
      {aberto && (
        <div className="item-radar-detalhe">
          {r.criterios.length > 0 && (
            <div className="tabela-rolavel">
              <table className="tabela">
                <thead><tr><th>Grupo</th><th>Critério</th><th className="num">Valor</th><th>Limiar</th><th>Resultado</th><th>Fonte · data</th></tr></thead>
                <tbody>{r.criterios.map((c) => (
                  <tr key={c.grupo + c.criterio}>
                    <td>{c.grupo === 'dividendos' ? 'Dividendos' : 'Baixa volatilidade'}</td><td>{c.criterio}{!c.essencial && <span className="suave"> (referência)</span>}</td>
                    <td className="num">{c.valor === null ? 'sem dado' : c.valor.toLocaleString('pt-BR')}</td><td>{c.limiar}</td>
                    <td>{c.sem_dado ? (c.essencial ? '⚠ sem dado' : '—') : c.atendido ? '✓ atende' : '✗ não atende'}</td>
                    <td className="suave">{c.fonte} · {dataBr(c.data)}</td>
                  </tr>))}</tbody>
              </table>
            </div>
          )}
          {r.motivos.length > 0 && <div><strong>Motivos</strong><ul>{r.motivos.map((m) => <li key={m}>{m}</li>)}</ul></div>}
          {r.sinais.length > 0 && <div><strong>Sinais para análise</strong><ul>{r.sinais.map((m) => <li key={m}>{m}</li>)}</ul></div>}
          <p className="suave pequeno">Complementares: volatilidade 3 anos {fmt(i.volatilidade_3a_pct as number | null, 1, '%')} · beta 1 ano {fmt(i.beta_1a as number | null, 2)} · Ibovespa vol. 1 ano {fmt(i.volatilidade_ibovespa_1a_pct as number | null, 1, '%')} · negociação {fmt(i.frequencia_negociacao_pct as number | null, 0, '%')} dos pregões · histórico {fmt(i.historico_anos as number | null, 1, ' anos')}</p>
        </div>
      )}
    </li>
  )
}

function Criterios() {
  return (
    <details className="cartao">
      <summary><strong>Como o Radar classifica (parâmetros radar-v1)</strong></summary>
      <ul className="pequeno">
        <li><strong>Dividendos + Estabilidade</strong> (principal): atende aos dois grupos e não tem patrimônio líquido negativo nem recuperação judicial.</li>
        <li><strong>Dividendos consistentes</strong>: proventos em 4 dos últimos 5 anos (extraordinários documentados não contam; acima de 2,5× a mediana só sinaliza e deixa o critério sem decisão até a classificação documental), dividend yield 12 meses ≥ 3% sem extraordinários, lucro positivo em 4 dos últimos 5 exercícios, liquidez ≥ R$ 5 milhões/dia, histórico ≥ 5 anos. Payout é só referência.</li>
        <li><strong>Baixa volatilidade</strong>: volatilidade anualizada de 1 ano ≤ 25%, drawdown máximo de 3 anos ≤ 35%, volume médio de 3 meses ≥ R$ 5 milhões/dia, negociação em ≥ 95% dos pregões, histórico ≥ 3 anos.</li>
        <li><strong>Em monitoramento</strong>: cotação com mais de 3 pregões de atraso, histórico insuficiente, fonte não aprovada ou dados insuficientes; em conferência quando as fontes divergem.</li>
        <li>Só ações e units são classificadas; FIIs, ETFs e BDRs aparecem no universo até terem metodologia própria. Dado ausente nunca vira zero: falta de provento só conta como “não pagou” quando a fonte tem cobertura comprovada daquele ativo e período. Limiares iniciais, ainda sem backtesting.</li>
      </ul>
    </details>
  )
}

/**
 * Werner Score (v0.11.0). Implementação: Claude · Metodologia: ChatGPT (validação da v0.10.0) · Decisão final: Lucas.
 * Mostra o último Score gravado pela coleta: pontuação comprovada, cobertura, máximo possível, situação e o detalhe de
 * cada critério e indicador (valor, nota, fonte, data). Só os definitivos entram no ranking. Sem dados de exemplo.
 */
import { useEffect, useMemo, useState } from 'react'
import { repositorio } from '../lib/repositorioCarteira'
import {
  ABAS_SCORE, CRITERIOS_AUTO, ESSENCIAIS, FINALIDADE_RANKING, NIVEL_CLASSIFICACAO, ROTULO_CLASSIFICACAO, ROTULO_CRITERIO_AUTO, ROTULO_RANKING,
  ROTULO_SITUACAO_SCORE, filtrarAbaScore, textoPontuacao, visaoRanking, type AbaScore, type PainelScore, type Ranking, type ResultadoScore,
} from '../lib/score'
import { PESOS_PADRAO } from '../lib/wernerScore'
import { dataBr } from '../lib/formato'

const FAIXAS: [string, string, string][] = [
  ['90 a 100', 'Excelente', 'otimo'], ['80 a 89', 'Alta', 'bom'], ['70 a 79', 'Moderada', 'medio'],
  ['60 a 69', 'Atenção', 'atencao'], ['40 a 59', 'Baixa', 'baixo'], ['0 a 39', 'Incompatível', 'incompativel'],
]
const PESOS: Record<string, number> = { ...PESOS_PADRAO, saude_financeira: PESOS_PADRAO.endividamento, valuation: PESOS_PADRAO.preco }
const CATEGORIA: Record<string, string> = { nao_financeira: 'Não financeira', banco: 'Banco', seguradora: 'Seguradora' }
const valor = (v: number | string | null) => (v === null ? 'sem dado' : typeof v === 'number' ? v.toLocaleString('pt-BR', { maximumFractionDigits: 2 }) : v.replace(/_/g, ' '))

export function Score() {
  const [painel, setPainel] = useState<PainelScore | null | undefined>(repositorio ? undefined : null)
  const [erro, setErro] = useState<string | null>(null)
  const [aba, setAba] = useState<AbaScore>('ranking')
  const [aberto, setAberto] = useState<string | null>(null)
  const [ranking, setRanking] = useState<Ranking>('werner')

  useEffect(() => {
    if (!repositorio) return
    repositorio.obterScore().then(setPainel).catch((e: Error) => setErro(e.message))
  }, [])
  const visoes = useMemo(() => (painel ? painel.resultados.map((r) => visaoRanking(r, ranking)).filter((r): r is ResultadoScore => r !== null) : []), [painel, ranking])
  const lista = useMemo(() => filtrarAbaScore(visoes, aba), [visoes, aba])

  if (erro) return <div className="alerta critico">Erro ao carregar o Werner Score: {erro}</div>
  if (painel === undefined) return <p className="suave">Carregando…</p>

  return (
    <div className="pilha">
      <div className="alerta info">O Werner Score mede a <strong>aderência à metodologia conservadora</strong> do Werner Invest. Não é garantia de segurança ou rentabilidade, nem recomendação de compra.
        Faixas iniciais (score-v2.1). "Definitivo" significa completo dentro da metodologia, ainda não validado empiricamente (sem backtesting).</div>
      {painel === null ? (
        <div className="cartao vazio">
          <h2>Werner Score ainda sem dados</h2>
          <p>O Score é calculado todo dia depois do Radar, com cotações da B3 e demonstrações da CVM. O cálculo já está pronto, mas a coleta fica desligada
            até o Supabase e o repositório existirem e cada fonte ser conferida (veja "Dados de mercado" no PASSO-A-PASSO).</p>
          <p className="suave">Nenhum dado de exemplo é mostrado aqui, para não ser confundido com informação real.</p>
        </div>
      ) : (
        <Resultados painel={painel} visoes={visoes} lista={lista} aba={aba} setAba={setAba} aberto={aberto} setAberto={setAberto} ranking={ranking} setRanking={setRanking} />
      )}
      <Metodologia />
    </div>
  )
}

export function Resultados({ painel, visoes, lista, aba, setAba, aberto, setAberto, ranking, setRanking }: {
  painel: PainelScore; visoes: ResultadoScore[]; lista: ResultadoScore[]; aba: AbaScore; setAba: (a: AbaScore) => void; aberto: string | null
  setAberto: (t: string | null) => void; ranking: Ranking; setRanking: (r: Ranking) => void
}) {
  const ex = painel.execucao
  const conta = (a: AbaScore) => filtrarAbaScore(visoes, a).length
  const original = new Map(painel.resultados.map((r) => [r.ticker, r]))
  return (
    <>
      <div className={`alerta ${ex.status === 'defasado' ? 'atencao' : 'info'}`}>
        Score de {dataBr(ex.data_referencia)} · metodologia {ex.versao_metodologia} · {ex.universo} ativos.
        {ex.status === 'defasado' && <> <strong>Dados defasados</strong>: este é o último Score calculado.</>}
        {ex.observacoes && <> {ex.observacoes}</>}
        <div className="pequeno">Só os Scores definitivos (cobertura ≥ 80%, critérios essenciais presentes e dados em dia) entram no ranking. A parte não avaliada não é redistribuída: mostramos até quanto a pontuação poderia chegar.</div>
      </div>
      <label className="campo-linha campo-ranking">
        <span>Ranking</span>
        <select value={ranking} onChange={(e) => setRanking(e.target.value as Ranking)}>
          {(Object.keys(ROTULO_RANKING) as Ranking[]).map((k) => <option key={k} value={k}>{ROTULO_RANKING[k]} — {FINALIDADE_RANKING[k]}</option>)}
        </select>
      </label>
      <p className="pequeno suave">O cruzamento <strong>Dividendos + Estabilidade</strong> continua como destaque principal no Radar.</p>
      <div className="abas-radar" role="tablist" aria-label="Situação do Score">
        {ABAS_SCORE.map((a) => <button key={a.id} role="tab" aria-selected={aba === a.id} className={aba === a.id ? 'ativo' : ''} onClick={() => setAba(a.id)}>{a.titulo} ({conta(a.id)})</button>)}
      </div>
      {lista.length === 0 ? <p className="suave">Nenhum ativo nesta situação.</p> : (
        <ul className="lista-radar">
          {lista.map((r, i) => (
            <li key={r.ticker} className="cartao item-radar">
              <button className="item-radar-topo" aria-expanded={aberto === r.ticker} onClick={() => setAberto(aberto === r.ticker ? null : r.ticker)}>
                {aba === 'ranking' && <span className="suave">{i + 1}º</span>}
                <strong>{r.ticker}</strong>
                <span>{textoPontuacao(r)}</span>
                {r.classificacao && <span className="selo"><span className={`ponto ${NIVEL_CLASSIFICACAO[r.classificacao]}`} />{ROTULO_CLASSIFICACAO[r.classificacao]}{r.situacao !== 'definitivo' ? ' (provisória)' : ''}</span>}
                {r.classificacao_matematica && r.classificacao && r.classificacao_matematica !== r.classificacao && <span className="pequeno suave">matemática: {ROTULO_CLASSIFICACAO[r.classificacao_matematica]}</span>}
                <span className="suave pequeno">{ROTULO_SITUACAO_SCORE[r.situacao]}{r.categoria_contabil ? ` · ${CATEGORIA[r.categoria_contabil]}` : ''}</span>
              </button>
              {aberto === r.ticker && <Detalhe r={original.get(r.ticker) ?? r} visao={r} ranking={ranking} />}
            </li>
          ))}
        </ul>
      )}
    </>
  )
}

function Detalhe({ r, visao, ranking }: { r: ResultadoScore; visao: ResultadoScore; ranking: Ranking }) {
  const sub = ranking !== 'werner' ? r.subscores?.[ranking] : undefined
  return (
    <div className="item-radar-detalhe">
      {r.impedimentos.length > 0 && <div className="alerta critico pequeno"><strong>Impedimento grave (fora dos rankings):</strong> {r.impedimentos.join(' ')}</div>}
      {visao.motivos.length > 0 && <ul className="pequeno">{visao.motivos.map((m) => <li key={m}>{m}</li>)}</ul>}
      {sub && (
        <div className="tabela-rolavel">
          <table className="tabela pequeno">
            <thead><tr><th>{ROTULO_RANKING[ranking]}: componente</th><th>Peso</th><th>Nota</th><th>Pontos</th><th>Cobertura</th></tr></thead>
            <tbody>{sub.componentes.map((c) => (
              <tr key={c.componente}><td>{ROTULO_CRITERIO_AUTO[c.componente as keyof typeof ROTULO_CRITERIO_AUTO] ?? c.rotulo}</td><td>{c.peso}</td><td>{c.nota ?? 'sem dado'}</td>
                <td>{c.pontos.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}</td><td>{Math.round(c.cobertura_pct)}%</td></tr>
            ))}</tbody>
          </table>
        </div>
      )}
      {sub && <p className="pequeno suave">Detalhe do Werner Score geral (mesmos indicadores e faixas):</p>}
      <div className="tabela-rolavel">
        <table className="tabela pequeno">
          <thead><tr><th>Critério</th><th>Peso</th><th>Nota</th><th>Pontos</th><th>Cobertura</th></tr></thead>
          <tbody>
            {CRITERIOS_AUTO.map((c) => {
              const d = r.componentes.criterios[c]
              return (
                <tr key={c}>
                  <td>{ROTULO_CRITERIO_AUTO[c]}{ESSENCIAIS.includes(c) && <span className="suave"> · essencial</span>}</td>
                  <td>{d?.peso ?? PESOS[c]}</td>
                  <td>{d?.nota ?? 'sem dado'}</td>
                  <td>{d ? d.pontos.toLocaleString('pt-BR', { maximumFractionDigits: 2 }) : '—'}</td>
                  <td>{d ? `${Math.round(d.cobertura_pct)}%` : '—'}{d?.motivo ? ` (${d.motivo})` : ''}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <details>
        <summary className="pequeno">Indicadores, fontes e datas</summary>
        <div className="tabela-rolavel">
          <table className="tabela pequeno">
            <thead><tr><th>Indicador</th><th>Valor</th><th>Nota</th><th>Peso no critério</th><th>Fonte</th><th>Data</th></tr></thead>
            <tbody>
              {CRITERIOS_AUTO.flatMap((c) => (r.componentes.criterios[c]?.indicadores ?? []).map((i) => (
                <tr key={`${c}-${i.indicador}`}><td>{i.rotulo}</td><td>{valor(i.valor)}</td><td>{i.nota ?? 'sem dado'}</td><td>{i.peso}%</td><td>{i.fonte}</td><td>{dataBr(i.data)}</td></tr>
              )))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  )
}

function Metodologia() {
  return (
    <div className="grade-2">
      <section className="cartao">
        <h2>Pesos dos critérios</h2>
        <ul className="barras">
          {CRITERIOS_AUTO.map((c) => (
            <li key={c}>
              <div className="barra-rotulo"><span>{ROTULO_CRITERIO_AUTO[c]}{ESSENCIAIS.includes(c) ? ' · essencial' : ''}</span><strong>{PESOS[c]}%</strong></div>
              <div className="barra"><div style={{ width: `${PESOS[c] * 4}%` }} /></div>
            </li>
          ))}
        </ul>
        <p className="pequeno suave">Bancos e seguradoras usam indicadores próprios (Basileia, inadimplência, solvência, ROE, P/VP), nunca dívida líquida/EBITDA.
          Governança é preliminar (segmento da B3 60% + free float 40%) até a integração do formulário de referência (FRE).</p>
        <p className="pequeno suave"><strong>Sub-scores</strong> (mesmos indicadores, pesos próprios): Dividend = dividendos 50, lucros 20, caixa 15, saúde financeira 15 (essenciais: dividendos, lucros e saúde financeira);
          Stability = vol 1 ano 30, vol 3 anos 20, queda máxima 30, beta 10, setor 10 (exige liquidez ≥ R$ 5 mi/dia e negociação em ≥ 95% dos pregões);
          Safety = saúde financeira 40, lucros 25, caixa 20, governança 10, setor 5.</p>
      </section>
      <section className="cartao">
        <h2>Classificação e situação</h2>
        <table className="tabela">
          <thead><tr><th>Pontuação</th><th>Aderência</th></tr></thead>
          <tbody>{FAIXAS.map(([p, t, n]) => (<tr key={p}><td><span className={`ponto ${n}`} />{p}</td><td>{t}</td></tr>))}</tbody>
        </table>
        <ul className="pequeno">
          <li><strong>Definitivo</strong>: cobertura ≥ 80%, os 4 essenciais com dado e dados em dia.</li>
          <li><strong>Provisório</strong>: cobertura menor, essencial ausente, dado desatualizado ou fonte não aprovada. Fica fora do ranking.</li>
          <li><strong>Em conferência</strong>: divergência relevante entre fontes. <strong>Não calculado</strong>: cobertura abaixo de 50%.</li>
          <li>Impedimentos graves tiram o ativo dos rankings e limitam a classificação efetiva (a matemática continua visível): PL negativo → Atenção; recuperação judicial, insolvência ou liquidação → Incompatível; negociação suspensa → Inelegível.</li>
          <li>Definitivo também exige 70% de cobertura dentro de cada critério essencial e o último ITR/DFP esperado publicado (respeitando prorrogações e dispensas do calendário regulatório).</li>
        </ul>
      </section>
    </div>
  )
}

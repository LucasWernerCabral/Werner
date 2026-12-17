/**
 * Compatibilidade com a carteira (v0.13.0). Implementação: Claude · Metodologia: ChatGPT (validação da v0.12.0) · Decisão final: Lucas.
 * Simula o impacto de usar o aporte do mês em cada candidato (scores públicos × carteira do titular), sem executar nada.
 * Calculado no navegador, com o login do titular. Sem dados de exemplo.
 */
import { useEffect, useMemo, useState } from 'react'
import { repositorio } from '../lib/repositorioCarteira'
import { usePerfil } from '../lib/usePerfil'
import { calcularCarteira } from '../lib/carteira'
import { METAS_PADRAO, ROTULO_CLASSE, CLASSES, type Classe } from '../lib/aporte'
import {
  ABAS_COMPAT, NIVEL_COMPAT, ROTULO_COMPAT, avaliarCandidato, avaliarCarteira, filtrarAbaCompat, pregoesDasSeries, type AbaCompat, type AtivoMercado,
  type EntradaCompat, type PosicaoCompat, type ResultadoCompat,
} from '../lib/compatibilidade'
import type { PainelScore } from '../lib/score'
import { dataBr } from '../lib/formato'

const LIMITE_CANDIDATOS = 40
const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const pctTxt = (v: number | null) => (v === null ? 'não avaliado' : `${v.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`)
const nota = (v: number | null) => (v === null ? '—' : v.toLocaleString('pt-BR', { maximumFractionDigits: 1 }))

type Dados = { painel: PainelScore | null; posicoes: PosicaoCompat[]; mercado: Record<string, AtivoMercado>; ultimoPregao: string | null }

export function Compatibilidade() {
  const { perfil } = usePerfil()
  const [dados, setDados] = useState<Dados | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [aba, setAba] = useState<AbaCompat | 'simular'>('compativeis')
  const [aporteDigitado, setAporte] = useState<number | null>(null)
  const [origem, setOrigem] = useState<'novo' | 'carteira'>('novo')
  const [aberto, setAberto] = useState<string | null>(null)
  const [simulado, setSimulado] = useState<string>('')

  useEffect(() => {
    if (!repositorio) return
    const r = repositorio
    ;(async () => {
      const painel = await r.obterScore()
      const cs = await r.listarCarteiras()
      const partes = await Promise.all(cs.map((c) => Promise.all([r.listarOperacoes(c.id), r.listarEventos(c.id), r.listarTransferencias(c.id)])))
      const pos = calcularCarteira(partes.flatMap((x) => x[0]), { eventos: partes.flatMap((x) => x[1]), transferencias: partes.flatMap((x) => x[2]) }).posicoes
      const posicoes = pos.filter((p) => p.quantidade.gt(0)).map((p) => ({ ticker: p.ticker, tipo: p.tipoAtivo, quantidade: Number(p.quantidade), custo: Number(p.custoTotal) }))
      const cad = await r.listarAtivosCadastro()
      const candidatos = (painel?.resultados ?? []).filter((x) => x.situacao !== 'nao_calculado').sort((a, b) => (b.score ?? 0) - (a.score ?? 0)).slice(0, LIMITE_CANDIDATOS)
      const { mercado, ultimoPregao } = await r.obterMercadoCompat([...candidatos.map((c) => c.ticker), ...posicoes.map((p) => p.ticker)])
      for (const p of posicoes) {  // classe do ETF informada pelo titular prevalece quando a base pública não tem
        const c = cad.find((x) => x.ticker === p.ticker)
        mercado[p.ticker] = { ...(mercado[p.ticker] ?? { ticker: p.ticker, tipo: p.tipo }), classeEtf: mercado[p.ticker]?.classeEtf ?? c?.classe_etf ?? null }
      }
      setDados({ painel, posicoes, mercado, ultimoPregao })
    })().catch((e: Error) => setErro(e.message))
  }, [])

  const aporte = aporteDigitado ?? perfil?.aporte_mensal ?? 500
  const entrada: EntradaCompat | null = useMemo(() => (dados && perfil ? {
    posicoes: dados.posicoes, mercado: dados.mercado, saldoRendaFixa: perfil.saldo_renda_fixa, reservaSaldo: perfil.reserva_saldo, reservaMeta: perfil.reserva_meta,
    metas: { ...METAS_PADRAO, ...perfil.metas_alocacao }, toleranciaClasse: perfil.parametros_alertas.tolerancia_classe, aporte, origem,
    params: perfil.parametros_compatibilidade, ultimoPregao: dados.ultimoPregao, pregoes: pregoesDasSeries(dados.mercado),
  } : null), [dados, perfil, aporte, origem])
  const base = useMemo(() => (entrada ? avaliarCarteira(entrada) : null), [entrada])
  // candidatos: os mais bem pontuados que tiveram cadastro/cotação carregados (o cálculo é local, no navegador)
  const resultados = useMemo(() => (entrada && dados?.painel ? dados.painel.resultados
    .filter((r) => r.situacao !== 'nao_calculado' && dados.mercado[r.ticker])
    .map((r) => avaliarCandidato(r, entrada, base ?? undefined)) : []), [entrada, dados, base])

  if (!repositorio) return <div className="alerta atencao">A compatibilidade precisa do Supabase configurado (passo 3 do PASSO-A-PASSO).</div>
  if (erro) return <div className="alerta critico">Erro ao carregar: {erro}</div>
  if (!dados || !perfil) return <p className="suave">Carregando…</p>

  const lista = aba === 'simular' ? [] : filtrarAbaCompat(resultados, aba)
  const conta = (a: AbaCompat) => filtrarAbaCompat(resultados, a).length
  const sim = resultados.find((r) => r.ticker === simulado) ?? null

  return (
    <div className="pilha">
      <div className="alerta info">Simulação <strong>consultiva</strong> do impacto de usar o aporte em cada candidato. Não é recomendação de investimento, nunca sugere venda e não executa nada.
        Limites e mínimos iniciais, configuráveis e ainda sem backtesting.</div>
      {base?.aval.provisoria && <div className="alerta atencao pequeno"><strong>Análise provisória:</strong> {base.aval.avisos.join(' ')}</div>}
      <section className="cartao form-inline">
        <label>Aporte simulado (R$)<input type="number" min={1} step={50} value={aporte} onChange={(e) => setAporte(Number.isFinite(e.target.valueAsNumber) && e.target.valueAsNumber > 0 ? e.target.valueAsNumber : null)} /></label>
        <label>Origem
          <select value={origem} onChange={(e) => setOrigem(e.target.value as 'novo' | 'carteira')}>
            <option value="novo">Dinheiro novo (o patrimônio cresce)</option>
            <option value="carteira">Recursos já na renda fixa (sem duplicar patrimônio)</option>
          </select>
        </label>
        <span className="pequeno suave largo">Limites sobre a renda variável: ativo {perfil.parametros_compatibilidade.limite_ativo_pct}%, emissor {perfil.parametros_compatibilidade.limite_emissor_pct}%,
          setor {perfil.parametros_compatibilidade.limite_setor_pct}%, grupo econômico {perfil.parametros_compatibilidade.limite_grupo_pct}%. Mínimos: Werner {perfil.parametros_compatibilidade.minimo_werner},
          Safety {perfil.parametros_compatibilidade.minimo_safety}, Stability {perfil.parametros_compatibilidade.minimo_stability}, Dividend {perfil.parametros_compatibilidade.minimo_dividend}.
          Taxa B3 estimada {perfil.parametros_compatibilidade.taxa_b3_pct.toLocaleString('pt-BR', { minimumFractionDigits: 3 })}% (configurável, não é custo definitivo).</span>
      </section>

      {!dados.painel ? (
        <div className="cartao vazio">
          <h2>Ainda sem candidatos</h2>
          <p>A compatibilidade usa o Werner Score e as cotações da base pública, que ficam vazios até a coleta ser ligada (veja "Dados de mercado" no PASSO-A-PASSO).
            A sua carteira já está pronta para a análise: {dados.posicoes.length} posição(ões).</p>
          <p className="suave">Nenhum dado de exemplo é mostrado aqui, para não ser confundido com informação real.</p>
        </div>
      ) : (
        <>
          <div className="abas-radar" role="tablist" aria-label="Compatibilidade">
            {ABAS_COMPAT.map((a) => <button key={a.id} role="tab" aria-selected={aba === a.id} className={aba === a.id ? 'ativo' : ''} onClick={() => setAba(a.id)}>{a.titulo} ({conta(a.id)})</button>)}
            <button role="tab" aria-selected={aba === 'simular'} className={aba === 'simular' ? 'ativo' : ''} onClick={() => setAba('simular')}>Simular aporte</button>
          </div>
          {aba === 'simular' ? (
            <section className="cartao pilha">
              <label className="campo-linha campo-ranking"><span>Ativo</span>
                <select value={simulado} onChange={(e) => setSimulado(e.target.value)}>
                  <option value="">Escolha um candidato</option>
                  {resultados.map((r) => <option key={r.ticker} value={r.ticker}>{r.ticker} — {ROTULO_COMPAT[r.classificacao]}</option>)}
                </select>
              </label>
              {sim && <Detalhe r={sim} />}
            </section>
          ) : lista.length === 0 ? <p className="suave">Nenhum ativo nesta situação.</p> : (
            <ul className="lista-radar">
              {lista.map((r) => (
                <li key={r.ticker} className="cartao item-radar">
                  <button className="item-radar-topo" aria-expanded={aberto === r.ticker} onClick={() => setAberto(aberto === r.ticker ? null : r.ticker)}>
                    <strong>{r.ticker}</strong>
                    <span className="selo"><span className={`ponto ${NIVEL_COMPAT[r.classificacao]}`} />{ROTULO_COMPAT[r.classificacao]}{r.ambiente !== 'completa' ? ' (preliminar)' : ''}</span>
                    <span className="pequeno">Werner {nota(r.scores.werner)} · Dividend {nota(r.scores.dividend)} · Stability {nota(r.scores.stability)} · Safety {nota(r.scores.safety)}</span>
                    {r.compra && r.compra.quantidade > 0 && <span className="pequeno suave">{r.compra.quantidade} un. ≈ {brl(r.compra.valor)}</span>}
                  </button>
                  {aberto === r.ticker && <Detalhe r={r} />}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  )
}

export function Detalhe({ r }: { r: ResultadoCompat }) {
  const im = r.impacto
  return (
    <div className="item-radar-detalhe">
      {r.bloqueios.length > 0 && <div className="alerta critico pequeno"><ul>{r.bloqueios.map((m) => <li key={m}>{m}</li>)}</ul></div>}
      {r.ressalvas.length > 0 && <div className="alerta atencao pequeno"><ul>{r.ressalvas.map((m) => <li key={m}>{m}</li>)}</ul></div>}
      {r.inviavel && <div className="alerta info pequeno"><strong>Inviabilidade operacional:</strong> {r.inviavel}</div>}
      {r.destaques.length > 0 && <div className="alerta sucesso pequeno"><ul>{r.destaques.map((m) => <li key={m}>{m}</li>)}</ul></div>}
      {r.motivos.length > 0 && <ul className="pequeno">{r.motivos.map((m) => <li key={m}>{m}</li>)}</ul>}
      {r.compra && <p className="pequeno">Compra hipotética: {r.compra.quantidade} unidade(s) a {brl(r.compra.preco)} = {brl(r.compra.valor)} + taxa B3 estimada {brl(r.compra.taxa)}; sobra {brl(r.compra.sobra)}.</p>}
      {im && (
        <div className="tabela-rolavel">
          <table className="tabela pequeno">
            <thead><tr><th>Indicador</th><th>Antes</th><th>Depois</th></tr></thead>
            <tbody>
              <tr><td>Peso do ativo (renda variável)</td><td>{pctTxt(im.antes.ativo)}</td><td>{pctTxt(im.depois.ativo)}</td></tr>
              <tr><td>Peso do emissor (ON, PN e units)</td><td>{pctTxt(im.antes.emissor)}</td><td>{pctTxt(im.depois.emissor)}</td></tr>
              <tr><td>Peso do setor</td><td>{pctTxt(im.antes.setor)}</td><td>{pctTxt(im.depois.setor)}</td></tr>
              <tr><td>Peso do grupo econômico</td><td>{pctTxt(im.antes.grupo)}</td><td>{pctTxt(im.depois.grupo)}</td></tr>
              {CLASSES.filter((c) => c !== 'bdr' || (im.classeAntes?.bdr ?? 0) > 0).map((c: Classe) => (
                <tr key={c}><td>{ROTULO_CLASSE[c]} (patrimônio sem a reserva)</td><td>{pctTxt(im.classeAntes?.[c] ?? null)}</td><td>{pctTxt(im.classeDepois?.[c] ?? null)}</td></tr>
              ))}
              <tr><td>Distância da alocação-alvo (pontos)</td><td>{im.distanciaAntes ?? 'não avaliado'}</td><td>{im.distanciaDepois ?? 'não avaliado'}</td></tr>
              <tr><td>Concentração por emissor (HHI)</td><td>{im.hhiAntes}</td><td>{im.hhiDepois}</td></tr>
              <tr><td>Volatilidade da renda variável (a.a.)</td><td>{pctTxt(im.volRvAntes)}</td><td>{pctTxt(im.volRvDepois)}</td></tr>
              <tr><td>Renda variável total</td><td>{brl(im.baseRvAntes)}</td><td>{brl(im.baseRvDepois)}</td></tr>
            </tbody>
          </table>
        </div>
      )}
      {r.correlacao && <p className="pequeno">Correlação com a carteira ({r.correlacao.janela} pregões, {r.correlacao.observacoes} observações): média {r.correlacao.media} ({r.correlacao.faixa}); maior com {r.correlacao.comMaxima} ({r.correlacao.maxima}).</p>}
      <p className="pequeno suave">Scores de {r.dataAvaliacao ? dataBr(r.dataAvaliacao) : '—'} · fontes: B3 (cotações) e CVM (demonstrações), via base pública do Werner Invest. A renda fixa não entra na volatilidade (sem série adequada).</p>
    </div>
  )
}

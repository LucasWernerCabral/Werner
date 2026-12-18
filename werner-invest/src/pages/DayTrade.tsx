/**
 * Day Trade (v0.20.0, pedido do Lucas): quais ações dá para operar hoje e a hora de comprar e de vender, com alerta por e-mail.
 * As regras dt-v1 rodam no banco de hora em hora no pregão (migração 0028). Consultivo: nada é executado.
 */
import { useCallback, useEffect, useState } from 'react'
import { fmtDataHora } from '../lib/mercado'
import {
  HORARIOS, REGRAS_ENTRADA, REGRAS_SAIDA, carregarDayTrade, definirAlertas, enviarTeste, proximaAnalise, resumirHistorico,
  type Analise, type PainelDayTrade, type Sinal, type Situacao,
} from '../lib/dayTrade'

const brl = (v: number | null) => (v === null ? '—' : v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }))
const pct = (v: number | null, sinal = true) =>
  v === null ? '—' : `${sinal && v > 0 ? '+' : ''}${v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`
const hora = (iso: string) => new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' }).format(new Date(iso))

const ROTULO: Record<Situacao, string> = { comprar: 'Hora de comprar', vender: 'Hora de vender', em_operacao: 'Em operação', aguardar: 'Aguardar', sem_dados: 'Sem dados' }
const CLASSE: Record<Situacao, string> = { comprar: 'sucesso', vender: 'critico', em_operacao: 'info', aguardar: 'neutro', sem_dados: 'neutro' }
const EMAIL: Record<Sinal['emailStatus'], string> = { enviado: 'e-mail enviado', pendente: 'e-mail na fila', falha: 'falha no e-mail', desligado: 'alertas desligados', expirado: 'e-mail não enviado (atrasado)' }
const CENARIO = { positivo: 'Positivo', neutro: 'Neutro', negativo: 'Negativo', sem_dados: 'Sem pregão' } as const
const RECARGA_MS = 5 * 60 * 1000

export function DayTrade() {
  const [p, setP] = useState<PainelDayTrade | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)

  const ler = useCallback(() => carregarDayTrade().then((x) => { setP(x); setErro(null) }).catch((e: Error) => setErro(e.message)), [])
  useEffect(() => {
    ler()
    const t = window.setInterval(ler, RECARGA_MS)
    return () => window.clearInterval(t)
  }, [ler])

  async function alternar() {
    if (!p) return
    setOcupado(true); setMsg(null)
    try { await definirAlertas(!p.status.ligados); await ler() } catch (e) { setMsg((e as Error).message) } finally { setOcupado(false) }
  }
  async function teste() {
    setOcupado(true); setMsg(null)
    const r = await enviarTeste()
    setMsg(r.ok ? 'E-mail de teste enviado. Confira a caixa de entrada (e o spam, na primeira vez).' : `Não foi possível enviar: ${r.erro}`)
    setOcupado(false)
  }

  if (erro) return <div className="alerta critico">Não consegui carregar o Day Trade: {erro}</div>
  if (!p) return <p className="suave">Carregando a análise do pregão…</p>

  const ex = p.execucao
  const compras = p.analises.filter((a) => a.situacao === 'comprar')
  const vendas = p.analises.filter((a) => a.situacao === 'vender')
  const abertas = p.analises.filter((a) => a.situacao === 'em_operacao')
  const hist = resumirHistorico(p.historico)
  const prox = proximaAnalise(new Date())

  return (
    <div className="pilha day-trade">
      <div className="alerta atencao pequeno">
        <strong>Módulo de alto risco, separado da carteira de longo prazo.</strong> Os sinais saem de regras automáticas (dt-v1) sobre cotações do Yahoo Finance com cerca de
        15 minutos de atraso, analisadas de hora em hora. Nada é comprado por aqui: você decide e opera no app da corretora. Day trade paga IR de 20% sobre o lucro do mês
        (DARF até o último dia útil do mês seguinte, sem isenção de R$ 20 mil) e 1% retido na fonte. Use só dinheiro que você pode perder.
      </div>

      <section className="grade-kpi">
        <div className="cartao kpi">
          <span className="kpi-titulo">Cenário da bolsa</span>
          <span className={`kpi-valor ${ex?.cenario === 'positivo' ? 'positivo' : ex?.cenario === 'negativo' ? 'negativo' : ''}`}>{ex ? CENARIO[ex.cenario] : '—'}</span>
          <span className="kpi-rodape">{ex?.ibovVarPct !== null && ex?.ibovVarPct !== undefined ? `Ibovespa ${pct(ex.ibovVarPct)} no dia` : 'Sem análise ainda'}</span>
        </div>
        <div className="cartao kpi">
          <span className="kpi-titulo">Hora de comprar</span>
          <span className="kpi-valor positivo">{compras.length}</span>
          <span className="kpi-rodape">{abertas.length} em operação</span>
        </div>
        <div className="cartao kpi">
          <span className="kpi-titulo">Última análise</span>
          <span className="kpi-valor">{ex ? hora(ex.executadoEm) : '—'}</span>
          <span className="kpi-rodape">{ex ? fmtDataHora(ex.executadoEm) : 'A primeira roda às 10h40 do próximo pregão'}</span>
        </div>
        <div className="cartao kpi">
          <span className="kpi-titulo">Próxima análise</span>
          <span className="kpi-valor">{hora(prox.toISOString())}</span>
          <span className="kpi-rodape">{fmtDataHora(prox.toISOString(), true)} · {HORARIOS.join(', ')}</span>
        </div>
      </section>

      {ex && <div className={`alerta ${ex.cenario === 'positivo' ? 'sucesso' : ex.cenario === 'negativo' ? 'critico' : 'info'} pequeno`}>{ex.cenarioTexto}</div>}

      {(compras.length > 0 || vendas.length > 0) && (
        <section className="cartao pilha">
          <h2>Agora ({ex ? hora(ex.executadoEm) : ''})</h2>
          <ul className="dt-agora">
            {[...vendas, ...compras].map((a) => {
              const s = p.sinaisHoje.find((x) => x.ticker === a.ticker && x.tipo === (a.situacao === 'comprar' ? 'compra' : 'venda'))
              return (
                <li key={a.ticker} className={`dt-sinal ${a.situacao}`}>
                  <span className={`etiqueta-op ${a.situacao === 'comprar' ? 'compra' : 'venda'}`}>{a.situacao === 'comprar' ? 'C' : 'V'}</span>
                  <div>
                    <strong>{a.situacao === 'comprar' ? 'Hora de comprar' : 'Hora de vender'} a ação {a.ticker}</strong>
                    <span className="pequeno suave">{a.nome} · {brl(a.preco)} ({pct(a.varDiaPct)} no dia)</span>
                    {s?.tipo === 'compra' && <span className="pequeno">Alvo {brl(s.alvo)} · stop {brl(s.stop)}</span>}
                    {s?.tipo === 'venda' && <span className="pequeno">Resultado bruto {pct(s.resultadoPct)} · {s.motivo}</span>}
                  </div>
                </li>
              )
            })}
          </ul>
        </section>
      )}

      <section className="cartao pilha">
        <div className="lista-cabecalho">
          <h2>Sinais de hoje</h2>
          <span className="etiqueta">{p.sinaisHoje.length} {p.sinaisHoje.length === 1 ? 'sinal' : 'sinais'}</span>
        </div>
        {p.sinaisHoje.length === 0
          ? <p className="suave pequeno">Nenhum sinal hoje até agora. Quando surgir, ele aparece aqui e chega no seu e-mail.</p>
          : <div className="tabela-rolavel">
              <table className="tabela pequeno">
                <thead><tr><th>Hora</th><th>Sinal</th><th>Ação</th><th className="num">Preço</th><th className="num">Alvo / resultado</th><th>E-mail</th></tr></thead>
                <tbody>{p.sinaisHoje.map((s) => (
                  <tr key={s.id} title={s.motivo}>
                    <td>{hora(s.hora)}</td>
                    <td><span className={`selo-dt ${s.tipo === 'compra' ? 'comprar' : 'vender'}`}>{s.tipo === 'compra' ? 'Comprar' : 'Vender'}</span></td>
                    <td><strong>{s.ticker}</strong></td>
                    <td className="num">{brl(s.preco)}</td>
                    <td className="num">{s.tipo === 'compra' ? `${brl(s.alvo)} / stop ${brl(s.stop)}` : pct(s.resultadoPct)}</td>
                    <td className="suave" title={s.emailErro ?? undefined}>{EMAIL[s.emailStatus]}</td>
                  </tr>))}</tbody>
              </table>
            </div>}
      </section>

      <section className="cartao pilha">
        <div className="lista-cabecalho">
          <h2>Ações monitoradas</h2>
          <span className="etiqueta">{p.analises.length} mais líquidas</span>
        </div>
        {p.analises.length === 0
          ? <p className="suave pequeno">A primeira análise roda às 10h40 do próximo pregão.</p>
          : <ul className="dt-lista">{p.analises.map((a) => <LinhaAnalise key={a.ticker} a={a} />)}</ul>}
      </section>

      <section className="grade-2">
        <div className="cartao pilha">
          <h2>Alertas por e-mail</h2>
          <p className="pequeno">
            {p.status.emailConfigurado
              ? <>Cada sinal novo vai para <strong>{p.status.emailMascarado}</strong> com a frase "Hora de comprar a ação …" ou "Hora de vender a ação …".</>
              : <>O envio ainda não foi configurado no servidor. Os sinais continuam aparecendo aqui.</>}
          </p>
          <label className="interruptor">
            <input type="checkbox" checked={p.status.ligados} disabled={ocupado || p.demo} onChange={alternar} />
            <span>{p.status.ligados ? 'Alertas ligados' : 'Alertas desligados'}</span>
          </label>
          <div><button className="btn-link" type="button" disabled={ocupado || !p.status.emailConfigurado || p.demo} onClick={teste}>Enviar e-mail de teste</button></div>
          {msg && <div className="alerta info pequeno">{msg}</div>}
          <p className="pequeno suave">Sinal que não sair em até 75 minutos não é mais enviado, para não chegar fora de hora.</p>
        </div>
        <div className="cartao pilha">
          <h2>Resultado dos sinais</h2>
          {hist.operacoes === 0
            ? <p className="pequeno suave">Ainda sem operações encerradas.</p>
            : <dl className="lista-def pequeno">
                <div><dt>Operações encerradas</dt><dd>{hist.operacoes} ({hist.ganhos} com ganho, {hist.perdas} com perda)</dd></div>
                <div><dt>Resultado médio</dt><dd className={(hist.mediaPct ?? 0) >= 0 ? 'sobe' : 'desce'}>{pct(hist.mediaPct)}</dd></div>
                <div><dt>Soma dos resultados</dt><dd>{pct(hist.somaPct)}</dd></div>
              </dl>}
          <p className="pequeno suave">Resultado bruto pelo preço de referência de cada sinal, antes da taxa da B3 (~0,03% por ordem), do IR de 20% e do atraso entre o e-mail e a sua ordem.
            Resultado passado não garante resultado futuro.</p>
        </div>
      </section>

      <details className="cartao">
        <summary><strong>Como os sinais são escolhidos (regras dt-v1)</strong></summary>
        <div className="grade-2 mt pequeno">
          <div><strong>Hora de comprar</strong> (todas precisam valer)<ul>{REGRAS_ENTRADA.map((r) => <li key={r}>{r}</li>)}</ul></div>
          <div><strong>Hora de vender</strong> (a primeira que acontecer)<ul>{REGRAS_SAIDA.map((r) => <li key={r}>{r}</li>)}</ul></div>
        </div>
        <p className="pequeno suave">Universo: as 30 ações mais negociadas dos últimos 3 meses com preço a partir de R$ 5, entre as que a plataforma coleta. Candles de 15 minutos dos últimos 5 pregões.
          Análises às {HORARIOS.join(', ')} (horário de Brasília), em dias úteis. Como a análise é de hora em hora, o preço pode ter passado do alvo ou do stop entre uma análise e outra:
          se quiser proteção imediata, coloque a ordem de stop na corretora logo após comprar.</p>
      </details>

      {p.demo && <p className="pequeno suave">Demonstração: empresas, tickers e valores fictícios.</p>}
    </div>
  )
}

function LinhaAnalise({ a }: { a: Analise }) {
  return (
    <li className="dt-linha">
      <div className="dt-linha-topo">
        <strong>{a.ticker}</strong>
        <span className="pequeno suave dt-nome">{a.nome}</span>
        <span className={`selo-dt ${CLASSE[a.situacao]} ${a.situacao}`}>{ROTULO[a.situacao]}</span>
      </div>
      <div className="dt-numeros pequeno">
        <span>{brl(a.preco)}</span>
        <span className={(a.varDiaPct ?? 0) >= 0 ? 'sobe' : 'desce'}>{pct(a.varDiaPct)}</span>
        <span className="suave">IFR {a.ifr14 === null ? '—' : a.ifr14.toLocaleString('pt-BR', { maximumFractionDigits: 0 })}</span>
        <span className="suave">vol. {a.volumeRel === null ? '—' : `${a.volumeRel.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}×`}</span>
        <span className="suave">VWAP {brl(a.vwap)}</span>
      </div>
      <span className="pequeno suave">{a.motivo}</span>
    </li>
  )
}

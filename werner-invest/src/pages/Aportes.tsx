/**
 * Aporte do mês (Fase 06) — sugestão CONSULTIVA para o aporte mensal. Nada é executado: o usuário decide e
 * opera na corretora por conta própria. Preços são digitados pelo usuário (sem cotação automática ainda);
 * ativo sem preço nunca é sugerido. Pode indicar renda fixa ou não comprar.
 * Implementação: Claude (v0.7.0; revisão v0.8.0). D-037 revisada: rebalanceamento matemático entre ativos que o usuário seleciona;
 * reserva de emergência à parte; metas padrão 80/10/5/5 aprovadas pelo Lucas.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { usePerfil } from '../lib/usePerfil'
import { calcularCarteira, ROTULO_ATIVO } from '../lib/carteira'
import { repositorio } from '../lib/repositorioCarteira'
import { CLASSES, METAS_PADRAO, ROTULO_CLASSE, candidatosDaCarteira, somaMetas, sugerirAporte, type Candidato, type Classe, type InfoAtivo } from '../lib/aporte'
import { TAXA_B3_ESTIMADA } from '../lib/custos'

const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const juntar = (l: string[]) => { const x = l.filter(Boolean); return x.length > 1 ? `${x.slice(0, -1).join(', ')} e ${x[x.length - 1]}` : x[0] ?? '' }
const pct = (v: number) => v.toFixed(1).replace('.', ',') + '%'
type Pref = { valor: number; metas: Record<Classe, number>; limitePorAtivo: number }
const PREF_PADRAO: Pref = { valor: 500, metas: METAS_PADRAO, limitePorAtivo: 15 }

export function Aportes() {
  // Metas, limite, reserva e saldos informados vêm do perfil (Supabase, todos os dispositivos). Preços e seleção não são guardados.
  const { perfil, atualizar } = usePerfil()
  const [pref, setPrefState] = useState<Pref>(PREF_PADRAO)
  const [reservaMeta, setReservaMetaState] = useState<number | null>(null)
  const iniciado = useRef(false)
  useEffect(() => {
    if (!perfil || iniciado.current) return
    iniciado.current = true
    setPrefState({ valor: perfil.aporte_mensal, metas: { ...METAS_PADRAO, ...perfil.metas_alocacao }, limitePorAtivo: perfil.limite_por_ativo })
    setReservaMetaState(perfil.reserva_meta)
    setReservaSaldoState(perfil.reserva_saldo ?? 0)
    setSaldoRFState(perfil.saldo_renda_fixa ?? 0)
  }, [perfil])
  const setPref = (n: Pref) => {
    setPrefState(n)
    const metasOk = Math.abs(somaMetas(n.metas) - 100) < 0.001
    atualizar({ ...(metasOk ? { metas_alocacao: n.metas } : {}), ...(n.limitePorAtivo > 0 && n.limitePorAtivo <= 100 ? { limite_por_ativo: n.limitePorAtivo } : {}) })
  }
  const setReservaMeta = (v: number | null) => { setReservaMetaState(v); if (v === null || v >= 0) atualizar({ reserva_meta: v }) }
  const [reservaSaldo, setReservaSaldoState] = useState(0)
  const [saldoRF, setSaldoRFState] = useState(0)
  // Saldos informados ficam no perfil (v0.8.2): usados também pelos alertas.
  const setReservaSaldo = (v: number) => { setReservaSaldoState(v); atualizar({ reserva_saldo: v }) }
  const setSaldoRF = (v: number) => { setSaldoRFState(v); atualizar({ saldo_renda_fixa: v }) }
  const [info, setInfo] = useState<Record<string, InfoAtivo>>({})
  const [ativos, setAtivos] = useState<Candidato[] | null>(null)
  const [erro, setErro] = useState<string | null>(null)

  useEffect(() => {
    if (!repositorio) return
    const r = repositorio
    ;(async () => {
      const cs = await r.listarCarteiras()
      const partes = await Promise.all(cs.map((c) => Promise.all([r.listarOperacoes(c.id), r.listarEventos(c.id), r.listarTransferencias(c.id)])))
      const pos = calcularCarteira(partes.flatMap((x) => x[0]), { eventos: partes.flatMap((x) => x[1]), transferencias: partes.flatMap((x) => x[2]) }).posicoes
      const cad = await r.listarAtivosCadastro()
      setAtivos(candidatosDaCarteira(pos, Object.fromEntries(cad.map((a) => [a.ticker, a.classe_etf]))).sort((a, b) => a.tipoAtivo.localeCompare(b.tipoAtivo) || a.ticker.localeCompare(b.ticker)))
    })().catch((e: Error) => setErro(e.message))
  }, [])

  const soma = somaMetas(pref.metas)
  const resultado = useMemo(() => {
    if (!ativos || reservaMeta === null) return null
    try { return { s: sugerirAporte({ ...pref, reservaMeta, reservaSaldo, saldoRendaFixa: saldoRF, taxaB3: TAXA_B3_ESTIMADA }, ativos, info) } }
    catch (e) { return { erro: (e as Error).message } }
  }, [ativos, pref, reservaMeta, reservaSaldo, saldoRF, info])

  if (!repositorio) return <div className="alerta atencao">O aporte do mês precisa do Supabase configurado (passo 3 do PASSO-A-PASSO).</div>
  if (erro) return <div className="alerta critico">Erro ao carregar: {erro}</div>
  if (!ativos) return <p className="suave">Carregando…</p>

  const setInfoAtivo = (t: string, k: keyof InfoAtivo, v: number | boolean | undefined) => setInfo({ ...info, [t]: { ...info[t], [k]: v } })
  const numOuUndef = (e: React.ChangeEvent<HTMLInputElement>) => (Number.isFinite(e.target.valueAsNumber) && e.target.valueAsNumber > 0 ? e.target.valueAsNumber : undefined)
  const s = resultado && 's' in resultado ? resultado.s : null

  return (
    <div className="pilha aporte">
      <div className="alerta info">Rebalanceamento matemático, consultivo: o Werner Invest não compra, não vende e não movimenta dinheiro. Ainda não usa Werner Score,
        valuation nem dados de mercado; só considera os ativos que você selecionar. Você decide e opera na sua corretora.</div>

      <div className="grade-sim">
        <section className="cartao form-sim">
          <h2>Seu mês</h2>
          <div className="duas">
            <label>Valor do aporte (R$)<input type="number" inputMode="decimal" min={0} step={50} value={pref.valor}
              onChange={(e) => setPref({ ...pref, valor: Number.isFinite(e.target.valueAsNumber) ? e.target.valueAsNumber : 0 })} /></label>
            <label>Renda fixa de investimento (R$)<input type="number" inputMode="decimal" min={0} step={100} value={saldoRF}
              onChange={(e) => setSaldoRF(Number.isFinite(e.target.valueAsNumber) ? e.target.valueAsNumber : 0)} /></label>
          </div>
          <h3>Reserva de emergência (à parte das metas)</h3>
          <div className="duas">
            <label>Meta da reserva (R$)<input type="number" inputMode="decimal" min={0} step={500} value={reservaMeta ?? ''} placeholder="ex.: 6 meses de gastos"
              onChange={(e) => setReservaMeta(Number.isFinite(e.target.valueAsNumber) ? e.target.valueAsNumber : null)} /></label>
            <label>Saldo atual da reserva (R$)<input type="number" inputMode="decimal" min={0} step={100} value={reservaSaldo}
              onChange={(e) => setReservaSaldo(Number.isFinite(e.target.valueAsNumber) ? e.target.valueAsNumber : 0)} /></label>
          </div>
          <h3>Metas de alocação (% do patrimônio)</h3>
          <div className="duas">
            {CLASSES.map((c) => (
              <label key={c}>{ROTULO_CLASSE[c]}<input type="number" inputMode="decimal" min={0} max={100} step={5} value={pref.metas[c]}
                onChange={(e) => setPref({ ...pref, metas: { ...pref.metas, [c]: Number.isFinite(e.target.valueAsNumber) ? e.target.valueAsNumber : 0 } })} /></label>
            ))}
            <label>Limite por ativo (%)<input type="number" inputMode="decimal" min={1} max={100} step={1} value={pref.limitePorAtivo}
              onChange={(e) => setPref({ ...pref, limitePorAtivo: Number.isFinite(e.target.valueAsNumber) ? e.target.valueAsNumber : 100 })} /></label>
          </div>
          <p className={Math.abs(soma - 100) > 0.001 ? 'alerta atencao' : 'suave'}>Soma das metas: {pct(soma)}{Math.abs(soma - 100) > 0.001 && ' — precisa fechar 100%.'}</p>
        </section>

        <section className="cartao">
          <h2>Preços de hoje</h2>
          <p className="suave">Marque em “Usar” os ativos que você quer considerar neste mês e digite o preço atual (consulte na corretora). O preço-teto é opcional: acima dele o ativo não é sugerido.
            A cotação automática chega com a atualização diária (Fase 07).</p>
          {ativos.length === 0 ? <p className="suave">Nenhuma posição na carteira ainda. O aporte irá para renda fixa até você cadastrar ativos.</p> : (
            <div className="tabela-rolavel">
              <table className="tabela tabela-precos">
                <thead><tr><th>Ativo</th><th className="num">Qtd.</th><th>Preço atual</th><th>Preço-teto</th><th>Usar</th></tr></thead>
                <tbody>{ativos.map((a) => (
                  <tr key={a.ticker}>
                    <td><strong>{a.ticker}</strong> <span className="etiqueta">{a.tipoAtivo === 'etf' && a.classeEtf === 'renda_fixa' ? 'ETF RF' : ROTULO_ATIVO[a.tipoAtivo]}</span></td>
                    <td className="num">{a.quantidade.toLocaleString('pt-BR')}</td>
                    <td><input aria-label={`Preço atual de ${a.ticker}`} type="number" inputMode="decimal" min={0} step={0.01} value={info[a.ticker]?.preco ?? ''}
                      onChange={(e) => setInfoAtivo(a.ticker, 'preco', numOuUndef(e))} /></td>
                    <td><input aria-label={`Preço-teto de ${a.ticker}`} type="number" inputMode="decimal" min={0} step={0.01} value={info[a.ticker]?.teto ?? ''}
                      onChange={(e) => setInfoAtivo(a.ticker, 'teto', numOuUndef(e))} /></td>
                    <td><input aria-label={`Considerar ${a.ticker} neste aporte`} type="checkbox" checked={!!info[a.ticker]?.selecionado}
                      onChange={(e) => setInfoAtivo(a.ticker, 'selecionado', e.target.checked)} /></td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      {reservaMeta === null && <p className="suave">Informe a meta da reserva de emergência (pode ser 0) para ver a sugestão.</p>}
      {resultado && 'erro' in resultado && <div className="alerta atencao">{resultado.erro}</div>}
      {s && (
        <>
          <section className="cartao destaque-sim">
            <h2>Sugestão: {juntar([
              s.reserva > 0.005 ? `${brl(s.reserva)} na reserva de emergência` : '',
              s.itens.map((i) => `${i.quantidade} ${i.ticker}`).join(', '),
              s.rendaFixa > 0.005 ? `${brl(s.rendaFixa)} em renda fixa` : '',
            ])}{!s.itens.length && ' (não comprar renda variável agora)'}</h2>
            <p>Patrimônio considerado: {brl(s.totalAntes)} antes, {brl(s.totalDepois)} depois do aporte.
              {s.estimados.length > 0 && <> Sem preço informado, {s.estimados.join(', ')} {s.estimados.length > 1 ? 'foram avaliados' : 'foi avaliado'} pelo custo de aquisição.</>}</p>
          </section>

          {s.itens.length > 0 && (
            <section className="cartao">
              <h2>Compras sugeridas</h2>
              <div className="tabela-rolavel">
                <table className="tabela">
                  <thead><tr><th>Ativo</th><th>Classe</th><th className="num">Qtd.</th><th className="num">Preço</th><th className="num">Valor</th><th className="num">Taxa B3 est.</th></tr></thead>
                  <tbody>{s.itens.map((i) => (
                    <tr key={i.ticker}><td><strong>{i.ticker}</strong></td><td>{ROTULO_CLASSE[i.classe]}</td><td className="num">{i.quantidade}</td>
                      <td className="num">{brl(i.preco)}</td><td className="num">{brl(i.valor)}</td><td className="num">{brl(i.taxa)}</td></tr>
                  ))}</tbody>
                </table>
              </div>
            </section>
          )}

          {(s.rendaFixa > 0.005 || s.reserva > 0.005 || s.excluidos.length > 0) && (
            <section className="cartao">
              <h2>Por que renda fixa ou não comprar</h2>
              <ul className="lista-motivos">
                {s.motivosRendaFixa.map((m) => <li key={m}>{m}</li>)}
                {s.excluidos.map((e) => <li key={e.ticker}><strong>{e.ticker}</strong>: {e.motivo}.</li>)}
              </ul>
            </section>
          )}

          <section className="cartao">
            <h2>Alocação antes e depois</h2>
            <div className="tabela-rolavel">
              <table className="tabela">
                <thead><tr><th>Classe</th><th className="num">Hoje</th><th className="num">% hoje</th><th className="num">Meta</th><th className="num">Neste aporte</th><th className="num">% depois</th></tr></thead>
                <tbody>{s.classes.map((c) => (
                  <tr key={c.classe}><td>{ROTULO_CLASSE[c.classe]}</td><td className="num">{brl(c.atual)}</td><td className="num">{pct(c.pctAtual)}</td>
                    <td className="num">{pct(c.meta)}</td><td className="num">{c.comprado > 0.005 ? brl(c.comprado) : '—'}</td><td className="num"><strong>{pct(c.pctDepois)}</strong></td></tr>
                ))}</tbody>
              </table>
            </div>
            <p className="suave">Método (rebalanceamento matemático): a reserva de emergência vem primeiro; depois o aporte cobre as classes mais abaixo da meta,
              compra cotas inteiras do ativo selecionado de menor peso dentro da classe, respeita preço-teto e limite por ativo, e nunca sugere vender.
              O que não completar uma cota vai para renda fixa. Werner Score, valuation e concentração por emissor e setor entram nas próximas fases.</p>
          </section>
        </>
      )}
    </div>
  )
}

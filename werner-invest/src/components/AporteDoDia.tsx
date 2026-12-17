/**
 * Aporte do dia (v0.18.0): "tenho R$ X hoje, o que eu compro?". Regras e cálculo em src/lib/aporteDoDia.ts.
 * Consultivo: nada é executado, nenhuma ordem é enviada. Implementação: Claude · validar com o ChatGPT.
 */
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { repositorio } from '../lib/repositorioCarteira'
import { usePerfil } from '../lib/usePerfil'
import { calcularCarteira } from '../lib/carteira'
import { carregarIndicadoresAporte } from '../lib/mercado'
import { CRITERIOS, ROTULO_CLASSE_DIA, montarAporteDoDia, type IndicadorAporte, type PosicaoDia } from '../lib/aporteDoDia'
import { dataBr } from '../lib/formato'

const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const pct = (v: number) => `${v.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`
const QTD_ROTULO = { acao: ['ação', 'ações'], fii: ['cota', 'cotas'], etf: ['cota', 'cotas'] } as const

export function AporteDoDia() {
  const { perfil } = usePerfil()
  const [indicadores, setIndicadores] = useState<IndicadorAporte[] | null>(null)
  const [posicoes, setPosicoes] = useState<PosicaoDia[]>([])
  const [erro, setErro] = useState<string | null>(null)
  const [digitado, setDigitado] = useState('')
  const [valor, setValor] = useState<number | null>(null)

  useEffect(() => {
    const r = repositorio
    ;(async () => {
      const ind = await carregarIndicadoresAporte()
      let pos: PosicaoDia[] = []
      if (r) {
        const cs = await r.listarCarteiras()
        const partes = await Promise.all(cs.map((c) => Promise.all([r.listarOperacoes(c.id), r.listarEventos(c.id), r.listarTransferencias(c.id)])))
        pos = calcularCarteira(partes.flatMap((x) => x[0]), { eventos: partes.flatMap((x) => x[1]), transferencias: partes.flatMap((x) => x[2]) }).posicoes
          .filter((p) => p.quantidade.gt(0)).map((p) => ({ ticker: p.ticker, tipo: p.tipoAtivo, quantidade: Number(p.quantidade), custo: Number(p.custoTotal) }))
      }
      setPosicoes(pos); setIndicadores(ind)
    })().catch((e: Error) => setErro(e.message))
  }, [])

  const valorUsado = valor ?? perfil?.aporte_mensal ?? 500
  const r = useMemo(() => {
    if (!indicadores || !perfil) return null
    return montarAporteDoDia({
      valor: valorUsado, posicoes, saldoRendaFixa: perfil.saldo_renda_fixa, reservaMeta: perfil.reserva_meta, reservaSaldo: perfil.reserva_saldo,
      metas: perfil.metas_alocacao, indicadores, taxaB3: perfil.parametros_compatibilidade.taxa_b3_pct / 100,
    })
  }, [indicadores, perfil, posicoes, valorUsado])

  function aplicar() {
    const n = Number(digitado.replace(/\./g, '').replace(',', '.'))
    setValor(digitado.trim() && Number.isFinite(n) && n >= 0 ? Math.min(n, 10_000_000) : null)
  }

  return (
    <section className="cartao pilha aporte-dia">
      <div>
        <h2>Aporte do dia</h2>
        <p className="pequeno suave">Diga quanto quer investir hoje. A plataforma divide o valor para levar sua carteira às metas
          ({perfil ? `${perfil.metas_alocacao.rf ?? 80}% renda fixa, ${perfil.metas_alocacao.acao ?? 10}% ações, ${perfil.metas_alocacao.fii ?? 5}% fundos imobiliários, ${perfil.metas_alocacao.etf ?? 5}% ETF` : '80/10/5/5'})
          e escolhe, pelas regras abaixo, ativos estáveis que pagam dividendos. Nada é comprado por aqui: você faz a compra no app da sua corretora.</p>
      </div>
      <form className="form-inline" onSubmit={(e) => { e.preventDefault(); aplicar() }}>
        <label>Quanto vou investir hoje (R$)
          <input inputMode="decimal" placeholder={perfil ? String(perfil.aporte_mensal) : '500'} value={digitado} onChange={(e) => setDigitado(e.target.value)} />
        </label>
        <button className="btn-primario" type="submit">Montar minha compra</button>
      </form>

      {erro && <div className="alerta critico">Não consegui carregar os dados: {erro}</div>}
      {!erro && (!r ? <p className="suave">Carregando cotações e indicadores…</p> : (
        <>
          {r.avisos.map((a) => <div key={a} className="alerta atencao pequeno">{a}</div>)}

          <p className="aporte-dia-total">Com <strong>{brl(r.valor)}</strong>{r.dataPrecos ? <> (preços do fechamento de {dataBr(r.dataPrecos)})</> : null}:</p>
          <ol className="aporte-dia-lista">
            {r.reserva > 0 && (
              <li><span className="aporte-dia-valor">{brl(r.reserva)}</span>
                <div><strong>Reserva de emergência</strong><span className="pequeno suave">Tesouro Selic ou conta/CDB com liquidez diária de pelo menos 100% do CDI.</span></div></li>
            )}
            {r.itens.map((i) => (
              <li key={i.ticker}><span className="aporte-dia-valor">{brl(i.valor)}</span>
                <div>
                  <strong>{i.quantidade} {QTD_ROTULO[i.classe][i.quantidade === 1 ? 0 : 1]} de {i.ticker}</strong>
                  <span className="pequeno suave">{i.nome} · {brl(i.preco)} cada</span>
                  <span className="pequeno">{ROTULO_CLASSE_DIA[i.classe]}: {i.porque.join('; ')}.</span>
                </div></li>
            ))}
            {r.rendaFixa > 0 && (
              <li><span className="aporte-dia-valor">{brl(r.rendaFixa)}</span>
                <div><strong>Tesouro Selic</strong>
                  <span className="pequeno">Renda fixa do governo, a mais segura do país, rende a taxa Selic e pode ser resgatada em qualquer dia útil. No Tesouro Direto o mínimo é 1% do valor do título;
                    se o valor do dia não alcançar, use um CDB com liquidez diária de pelo menos 100% do CDI e junte para o Tesouro depois.</span>
                  {r.motivosRendaFixa.length > 0 && <ul className="pequeno suave">{r.motivosRendaFixa.map((m) => <li key={m}>{m}</li>)}</ul>}
                </div></li>
            )}
          </ol>
          {r.custos > 0 && <p className="pequeno suave">Taxa da B3 estimada já incluída: {brl(r.custos)}. Corretagem considerada zero (Inter). Compre pelo <strong>mercado fracionário</strong> (código com F no final, ex.: {r.itens[0]?.ticker}F) para comprar de 1 em 1.</p>}

          <details>
            <summary>Como a carteira fica depois desta compra</summary>
            <div className="tabela-rolavel">
              <table className="tabela pequeno">
                <thead><tr><th>Classe</th><th>Meta</th><th>Hoje</th><th>Depois</th><th>Neste aporte</th></tr></thead>
                <tbody>{r.classes.map((c) => <tr key={c.classe}><td>{ROTULO_CLASSE_DIA[c.classe]}</td><td>{pct(c.meta)}</td><td>{pct(c.pctAtual)}</td><td>{pct(c.pctDepois)}</td><td>{brl(c.comprado)}</td></tr>)}</tbody>
              </table>
            </div>
            <p className="pequeno suave">Para o cálculo ficar certo, mantenha a <Link to="/carteira">Carteira</Link> e o saldo de renda fixa e da reserva (<Link to="/configuracoes">Configurações</Link>) atualizados.</p>
          </details>
          <details>
            <summary>Regras usadas para escolher os ativos</summary>
            {(['acao', 'fii', 'etf'] as const).map((c) => (
              <div key={c} className="pequeno">
                <strong>{ROTULO_CLASSE_DIA[c]}</strong> ({r.candidatosPorClasse[c]} aprovados hoje)
                <ul>{CRITERIOS[c].map((f) => <li key={f.rotulo}>{f.rotulo}</li>)}</ul>
              </div>
            ))}
            <p className="pequeno suave">Entre os aprovados, vem primeiro quem paga mais dividendos com menos oscilação; entre os 5 melhores, o que você tem menos, para diversificar.
              Uma empresa aparece só uma vez. Dividendos vêm do Yahoo Finance (não oficial) e incluem JCP; confira no site de RI da empresa antes de comprar.</p>
          </details>
          <div className="alerta info pequeno">Sugestão automática das regras que você aprovou, não recomendação de analista ou gestor autorizado pela CVM.
            Rentabilidade passada não garante rentabilidade futura. Investimento em ações e fundos imobiliários pode perder valor; por isso a maior parte fica em renda fixa.</div>
        </>
      ))}
    </section>
  )
}

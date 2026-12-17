import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import Big from 'big.js'
import type { Movimentos, Operacao } from '../../lib/carteira'
import {
  ROTULO_PROVENTO, ROTULO_STATUS, agendaPorMes, contaComoRenda, divergenciaQuantidade, resumirProventos, valorLiquido,
  type AliquotaIR, type Provento, type Recebimento, type StatusProvento,
} from '../../lib/proventos'
import { repositorio, type NovoProvento } from '../../lib/repositorioCarteira'
import { brl, dataBr, lerDecimal, qtd } from '../../lib/formato'
import { FormProvento } from './FormProvento'

const hoje = () => new Date().toLocaleDateString('sv-SE')
const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']
const rotuloMes = (m: string) => `${MESES[Number(m.slice(5, 7)) - 1]}/${m.slice(2, 4)}`
type Sub = 'resumo' | 'lancamentos' | 'calendario'

export function Proventos({ carteiraId, operacoes, movimentos = {} }: { carteiraId: string; operacoes: Operacao[]; movimentos?: Movimentos }) {
  const repo = repositorio!
  const [provs, setProvs] = useState<Provento[]>([])
  const [recs, setRecs] = useState<Recebimento[]>([])
  const [aliquotas, setAliquotas] = useState<AliquotaIR[]>([])
  const [titular, setTitular] = useState<Provento[]>([])
  const [sub, setSub] = useState<Sub>('resumo')
  const [form, setForm] = useState<{ editando: Provento | null } | null>(null)
  const [credito, setCredito] = useState<Provento | null>(null)
  const [aviso, setAviso] = useState<string | null>(null)
  const [filtro, setFiltro] = useState({ status: '', tipo: '', ticker: '', ano: '' })

  const recarregar = useCallback(async () => {
    const [p, r, t] = await Promise.all([repo.listarProventos(carteiraId), repo.listarRecebimentos(carteiraId), repo.listarProventosTitular()])
    setProvs(p); setRecs(r); setTitular(t)
  }, [repo, carteiraId])
  useEffect(() => {
    recarregar().catch((e: Error) => setAviso(e.message))
    repo.listarAliquotas().then(setAliquotas).catch(() => setAliquotas([]))
  }, [recarregar, repo])

  const r = useMemo(() => resumirProventos(provs, recs, hoje()), [provs, recs])
  const ano = hoje().slice(0, 4)

  async function salvar(p: NovoProvento) { await repo.salvarProvento(p); setForm(null); await recarregar() }
  async function excluir(p: Provento) {
    if (!window.confirm(`Excluir ${ROTULO_PROVENTO[p.tipo_provento]} de ${p.ticker}${recs.some((x) => x.provento_id === p.id) ? ' e os créditos registrados' : ''}?`)) return
    try { await repo.excluirProvento(p.id); await recarregar() } catch (e) { setAviso((e as Error).message) }
  }
  async function excluirCredito(id: string) {
    if (!window.confirm('Excluir este crédito?')) return
    try { await repo.excluirRecebimento(id); await recarregar() } catch (e) { setAviso((e as Error).message) }
  }

  const filtrados = provs
    .filter((p) => (!filtro.status || p.status === filtro.status) && (!filtro.tipo || p.tipo_provento === filtro.tipo)
      && (!filtro.ticker || p.ticker.includes(filtro.ticker.toUpperCase()))
      && (!filtro.ano || (p.data_recebimento ?? p.data_pagamento_prevista ?? p.data_com ?? '').startsWith(filtro.ano)))
    .sort((a, b) => (b.data_recebimento ?? b.data_pagamento_prevista ?? b.data_com ?? '').localeCompare(a.data_recebimento ?? a.data_pagamento_prevista ?? a.data_com ?? ''))
  const anos = [...new Set(provs.map((p) => (p.data_recebimento ?? p.data_pagamento_prevista ?? p.data_com ?? '').slice(0, 4)).filter(Boolean))].sort().reverse()
  const maxMes = Math.max(...r.evolucao.map((e) => e.liquido.toNumber()), 0)

  return (
    <div className="pilha">
      <section className="grade-kpi">
        <Kpi titulo={`Recebido em ${ano}`} valor={brl(r.recebidoAno.liquido)} rodape={`líquido · bruto ${brl(r.recebidoAno.bruto)}`} />
        <Kpi titulo="Média mensal · 12 meses completos" valor={brl(r.medias.completosLiquido)} rodape={`líquido · bruto ${brl(r.medias.completosBruto)} · móvel ${brl(r.medias.movelLiquido)}`} />
        <Kpi titulo={`IR retido em ${ano}`} valor={brl(r.recebidoAno.irrf)} rodape="conforme lançado" />
        <Kpi titulo="A receber (anunciado)" valor={brl(r.totalAReceber)} rodape={`estimado à parte: ${brl(r.totalEstimado)}`} />
      </section>

      <div className="barra-carteira">
        <nav className="abas sub" role="tablist">
          {([['resumo', 'Resumo'], ['lancamentos', 'Lançamentos'], ['calendario', 'Calendário']] as [Sub, string][]).map(([k, t]) => (
            <button key={k} role="tab" aria-selected={sub === k} className={sub === k ? 'ativo' : ''} onClick={() => setSub(k)}>{t}</button>
          ))}
        </nav>
        <button className="btn-primario" onClick={() => { setForm({ editando: null }); setSub('lancamentos') }}>+ Novo provento</button>
      </div>
      {aviso && <div className="alerta critico" role="alert">{aviso} <button className="link" onClick={() => setAviso(null)}>Fechar</button></div>}

      {sub === 'resumo' && (
        <>
          <section className="cartao">
            <h2>Renda passiva recebida — últimos 12 meses</h2>
            <div className="grafico-barras" role="img" aria-label="Proventos líquidos por mês">
              {r.evolucao.map((e) => (
                <div key={e.mes} className="coluna" title={`${rotuloMes(e.mes)}: ${brl(e.liquido)}`}>
                  <span className="valor">{e.liquido.gt(0) ? brl(e.liquido).replace('R$', '').trim() : ''}</span>
                  <div className="barra-v" style={{ height: maxMes ? `${(e.liquido.toNumber() / maxMes) * 100}%` : 0 }} />
                  <span className="mes">{rotuloMes(e.mes)}</span>
                </div>
              ))}
            </div>
            <p className="suave">Acumulado em 12 meses: <strong>{brl(r.evolucao.at(-1)?.acumulado ?? 0)}</strong>. Só créditos efetivos; amortizações e restituições de capital ficam fora.</p>
          </section>
          <div className="grade-2">
            <section className="cartao">
              <h2>Histórico anual</h2>
              {r.porAno.size === 0 ? <p className="suave">Nenhum crédito registrado.</p> : (
                <table className="tabela">
                  <thead><tr><th>Ano</th><th className="num">Bruto</th><th className="num">IR retido</th><th className="num">Líquido</th></tr></thead>
                  <tbody>{[...r.porAno.entries()].sort(([a], [b]) => b.localeCompare(a)).map(([a, t]) => (
                    <tr key={a}><td>{a}</td><td className="num">{brl(t.bruto)}</td><td className="num">{brl(t.irrf)}</td><td className="num"><strong>{brl(t.liquido)}</strong></td></tr>
                  ))}</tbody>
                </table>
              )}
            </section>
            <section className="cartao">
              <h2>Por instituição</h2>
              {r.porInstituicao.size === 0 ? <p className="suave">Nenhum crédito registrado.</p> : (
                <table className="tabela">
                  <tbody>{[...r.porInstituicao.entries()].map(([k, t]) => (
                    <tr key={k}><td>{k}</td><td className="num"><strong>{brl(t.liquido)}</strong></td></tr>
                  ))}</tbody>
                </table>
              )}
              {r.capitalDevolvido.bruto.gt(0) && <p className="suave">Capital devolvido (amortizações/restituições): {brl(r.capitalDevolvido.liquido)}</p>}
            </section>
          </div>
          <section className="cartao">
            <h2>Próximos recebimentos</h2>
            {r.aReceber.length === 0 && r.estimados.length === 0 ? <p className="suave">Nada anunciado ou estimado.</p> : (
              <ul className="lista-ops">
                {[...r.aReceber, ...r.estimados].map((x) => (
                  <li key={x.provento.id}>
                    <Selo status={x.provento.status} />
                    <div className="op-info"><strong>{x.provento.ticker}</strong> <span className="suave">{ROTULO_PROVENTO[x.provento.tipo_provento]} · {x.provento.instituicao}</span>
                      <div className="suave">{x.data ? `previsto para ${dataBr(x.data)}` : 'sem data de pagamento'}</div></div>
                    <strong className="num">{brl(x.liquidoEstimado)}</strong>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}

      {sub === 'lancamentos' && (
        <>
          {form && <FormProvento key={form.editando?.id ?? 'novo'} carteiraId={carteiraId} operacoes={operacoes} movimentos={movimentos} aliquotas={aliquotas} proventosTitular={titular}
            editando={form.editando} onSalvar={salvar} onCancelar={() => setForm(null)} />}
          {credito && <FormCredito provento={credito} recebimentos={recs} onCancelar={() => setCredito(null)}
            onSalvar={async (c) => { await repo.registrarRecebimento(c); setCredito(null); await recarregar() }} />}
          <section className="cartao filtros">
            <select aria-label="Situação" value={filtro.status} onChange={(e) => setFiltro({ ...filtro, status: e.target.value })}>
              <option value="">Todas as situações</option>{Object.entries(ROTULO_STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
            <select aria-label="Tipo" value={filtro.tipo} onChange={(e) => setFiltro({ ...filtro, tipo: e.target.value })}>
              <option value="">Todos os tipos</option>{Object.entries(ROTULO_PROVENTO).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
            <select aria-label="Ano" value={filtro.ano} onChange={(e) => setFiltro({ ...filtro, ano: e.target.value })}>
              <option value="">Todos os anos</option>{anos.map((a) => <option key={a}>{a}</option>)}
            </select>
            <input aria-label="Ativo" placeholder="Ativo" value={filtro.ticker} onChange={(e) => setFiltro({ ...filtro, ticker: e.target.value })} />
          </section>
          <section className="cartao">
            {filtrados.length === 0 ? <p className="suave">Nenhum provento {provs.length ? 'com esses filtros' : 'cadastrado'}.</p> : (
              <ul className="lista-ops">
                {filtrados.map((p) => {
                  const creditos = recs.filter((x) => x.provento_id === p.id).sort((a, b) => a.data_recebimento.localeCompare(b.data_recebimento))
                  return (
                    <li key={p.id} className="item-provento">
                      <Selo status={p.status} />
                      <div className="op-info">
                        <strong>{p.ticker}</strong> <span className="suave">{ROTULO_PROVENTO[p.tipo_provento]} · {p.instituicao}{!contaComoRenda(p.tipo_provento) && ' · não é renda'}</span>
                        <div className="suave">
                          {p.data_com && `data-com ${dataBr(p.data_com)} · `}{qtd(p.quantidade_base)} × R$ {String(p.valor_unitario).replace('.', ',')} ·
                          bruto {brl(p.valor_bruto)} · IR {brl(p.valor_irrf)}{Number(p.imposto_exterior || 0) + Number(p.taxas_depositaria || 0) > 0 && ` · exterior/depositária ${brl(new Big(p.imposto_exterior || 0).plus(p.taxas_depositaria || 0))}`} · líquido <strong>{brl(valorLiquido(p))}</strong>
                          {p.origem === 'importacao' && ' · importado'}
                        </div>
                        {(() => { const dif = divergenciaQuantidade(p, operacoes, movimentos); return dif && (
                          <div className="msg-item aviso">Quantidade difere da posição registrada na data-com ({dif.gt(0) ? '+' : ''}{qtd(dif)}). Vale o informado pela instituição; confira as operações.</div>
                        ) })()}
                        {creditos.length > 0 && (
                          <ul className="creditos">{creditos.map((c) => (
                            <li key={c.id}>Crédito em {dataBr(c.data_recebimento)}: {brl(new Big(c.valor_bruto).minus(c.valor_irrf).minus(c.outras_deducoes))} líquido
                              <button className="link" onClick={() => excluirCredito(c.id)}>excluir</button></li>
                          ))}</ul>
                        )}
                      </div>
                      <div className="op-acoes">
                        {['anunciado', 'estimado', 'parcialmente_recebido'].includes(p.status) && <button onClick={() => setCredito(p)}>Registrar crédito</button>}
                        <button onClick={() => setForm({ editando: p })}>Editar</button>
                        <button className="perigo" onClick={() => excluir(p)}>Excluir</button>
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}
          </section>
        </>
      )}

      {sub === 'calendario' && (
        <section className="cartao">
          {agendaPorMes(provs).length === 0 ? <p className="suave">Sem datas cadastradas.</p> : agendaPorMes(provs).map(([m, l]) => (
            <div key={m} className={'mes-agenda' + (m === hoje().slice(0, 7) ? ' atual' : '')}>
              <h3>{rotuloMes(m)}</h3>
              <ul>{l.sort((a, b) => (a.data_recebimento ?? a.data_pagamento_prevista ?? '').localeCompare(b.data_recebimento ?? b.data_pagamento_prevista ?? '')).map((p) => (
                <li key={p.id}><Selo status={p.status} /><span><strong>{p.ticker}</strong> {ROTULO_PROVENTO[p.tipo_provento]}</span>
                  <span className="suave">{dataBr((p.status === 'recebido' ? p.data_recebimento : p.data_pagamento_prevista ?? p.data_recebimento) ?? p.data_com!)}</span>
                  <strong className="num">{brl(valorLiquido(p))}</strong></li>
              ))}</ul>
            </div>
          ))}
          <p className="suave">Datas de crédito para recebidos, previstas para anunciados e estimados.</p>
        </section>
      )}
    </div>
  )
}

function FormCredito({ provento: p, recebimentos, onSalvar, onCancelar }: {
  provento: Provento; recebimentos: Recebimento[]; onSalvar: (c: Omit<Recebimento, 'id'>) => Promise<void>; onCancelar: () => void
}) {
  const ja = recebimentos.filter((r) => r.provento_id === p.id)
  const pendBruto = new Big(p.valor_bruto).minus(ja.reduce((s, r) => s.plus(r.valor_bruto), new Big(0)))
  const irRestante = new Big(p.valor_irrf).minus(ja.reduce((s, r) => s.plus(r.valor_irrf), new Big(0)))
  const [data, setData] = useState(p.data_pagamento_prevista && p.data_pagamento_prevista <= hoje() ? p.data_pagamento_prevista : hoje())
  const [bruto, setBruto] = useState(pendBruto.toFixed(2).replace('.', ','))
  const [ir, setIr] = useState((irRestante.gt(0) ? irRestante : new Big(0)).toFixed(2).replace('.', ','))
  const [erro, setErro] = useState<string | null>(null)
  async function enviar(e: FormEvent) {
    e.preventDefault()
    const b = lerDecimal(bruto); const i = lerDecimal(ir || '0')
    if (!b || new Big(b).lte(0) || i === null) return setErro('Valores inválidos.')
    if (new Big(b).gt(pendBruto)) return setErro(`O crédito passa do saldo a receber (${brl(pendBruto)}).`)
    if (p.data_com && data < p.data_com) return setErro('Data do crédito anterior à data-com.')
    try { await onSalvar({ provento_id: p.id, data_recebimento: data, valor_bruto: b, valor_irrf: i, outras_deducoes: '0' }) }
    catch (x) { setErro((x as Error).message) }
  }
  return (
    <form className="cartao form-op" onSubmit={enviar}>
      <h2>Registrar crédito · {p.ticker}</h2>
      <p className="suave">Saldo a receber: {brl(pendBruto)} bruto. Para pagamento parcial, informe só o valor creditado.</p>
      <div className="grade-form">
        <label>Data do crédito<input type="date" required value={data} max={hoje()} onChange={(e) => setData(e.target.value)} /></label>
        <label>Valor bruto creditado (R$)<input inputMode="decimal" required value={bruto} onChange={(e) => setBruto(e.target.value)} /></label>
        <label>IRRF retido neste crédito (R$)<input inputMode="decimal" value={ir} onChange={(e) => setIr(e.target.value)} /></label>
      </div>
      {erro && <div className="alerta critico">{erro}</div>}
      <div className="acoes">
        <button type="button" className="btn-secundario" onClick={onCancelar}>Cancelar</button>
        <button className="btn-primario">Registrar crédito</button>
      </div>
    </form>
  )
}

function Selo({ status }: { status: StatusProvento }) {
  return <span className={`selo-status ${status}`}>{ROTULO_STATUS[status]}</span>
}

function Kpi({ titulo, valor, rodape }: { titulo: string; valor: string; rodape: string }) {
  return <div className="cartao kpi"><span className="kpi-titulo">{titulo}</span><strong className="kpi-valor">{valor}</strong><span className="kpi-rodape">{rodape}</span></div>
}


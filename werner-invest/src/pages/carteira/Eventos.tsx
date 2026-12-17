/**
 * Eventos corporativos (desdobramento, grupamento, bonificação) e transferências de custódia (v0.5.0).
 * Implementação: Claude · Especificação: ChatGPT. Somente registro; nada movimenta recursos.
 */
import { useState, type FormEvent } from 'react'
import Big from 'big.js'
import {
  INSTITUICOES_SUGERIDAS, ROTULO_EVENTO, ROTULO_NATUREZA_FRACOES, TICKER_VALIDO, calcularCarteira, divergenciasCustodia, normInstituicao, normTicker,
  validarMudanca, type EventoCorporativo, type Movimentos, type NaturezaFracoes, type Operacao, type TipoEvento, type Transferencia,
} from '../../lib/carteira'
import { repositorio, type NovaTransferencia, type NovoEvento } from '../../lib/repositorioCarteira'
import { brl, dataBr, lerDecimal, qtd } from '../../lib/formato'

type Props = { carteiraId: string; operacoes: Operacao[]; movimentos: Required<Movimentos>; onAlterado: () => Promise<void> }
const campo = (v: unknown) => (v === undefined || v === null ? '' : String(v).replace('.', ','))

export function Eventos({ carteiraId, operacoes, movimentos, onAlterado }: Props) {
  const [form, setForm] = useState<null | { tipo: 'evento'; e: EventoCorporativo | null } | { tipo: 'transf'; t: Transferencia | null }>(null)
  const [aviso, setAviso] = useState<string | null>(null)
  const repo = repositorio!
  const tickers = [...new Set(operacoes.map((o) => o.ticker))].sort()

  async function excluir(texto: string, depois: Movimentos, acao: () => Promise<void>) {
    const problemas = validarMudanca(operacoes, operacoes, movimentos, depois)
    if (problemas.length) { setAviso(problemas[0].mensagem + ' Ajuste as vendas posteriores primeiro.'); return }
    if (!window.confirm(texto)) return
    try { await acao(); setAviso(null); await onAlterado() } catch (e) { setAviso((e as Error).message) }
  }

  const linhas = [
    ...movimentos.eventos.map((e) => ({ data: e.data_com, k: 'e' as const, e })),
    ...movimentos.transferencias.map((t) => ({ data: t.data, k: 't' as const, t })),
  ].sort((a, b) => (a.data < b.data ? 1 : -1))

  return (
    <div className="pilha">
      <div className="acoes esquerda">
        <button className="btn-primario" onClick={() => setForm({ tipo: 'evento', e: null })}>+ Evento corporativo</button>
        <button className="btn-secundario" onClick={() => setForm({ tipo: 'transf', t: null })}>+ Transferência de custódia</button>
      </div>
      {aviso && <div className="alerta critico" role="alert">{aviso} <button className="link" onClick={() => setAviso(null)}>Fechar</button></div>}
      {form?.tipo === 'evento' && (
        <FormEvento key={form.e?.id ?? 'novo'} carteiraId={carteiraId} tickers={tickers} operacoes={operacoes} movimentos={movimentos} editando={form.e}
          onSalvar={async (e) => { await repo.salvarEvento(e); setForm(null); await onAlterado() }} onCancelar={() => setForm(null)} />
      )}
      {form?.tipo === 'transf' && (
        <FormTransferencia key={form.t?.id ?? 'nova'} carteiraId={carteiraId} tickers={tickers} operacoes={operacoes} movimentos={movimentos} editando={form.t}
          onSalvar={async (t) => { await repo.salvarTransferencia(t); setForm(null); await onAlterado() }} onCancelar={() => setForm(null)} />
      )}
      <section className="cartao">
        {linhas.length === 0 ? (
          <p className="suave">Nenhum evento ou transferência. Desdobramentos, grupamentos e bonificações mudam a quantidade a partir da data-com;
            transferências só mudam a instituição onde as ações estão.</p>
        ) : (
          <ul className="lista-ops">
            {linhas.map((l) => l.k === 'e' ? (
              <li key={l.e.id}>
                <span className="etiqueta-op evento">E</span>
                <div className="op-info">
                  <strong>{l.e.ticker}</strong> <span className="suave">{ROTULO_EVENTO[l.e.tipo_evento]} · {campo(l.e.proporcao_de)} → {campo(l.e.proporcao_para)}</span>
                  <div className="suave">data-com {dataBr(l.e.data_com)}
                    {l.e.tipo_evento === 'bonificacao' && <> · custo atribuído {brl(l.e.custo_atribuido_unitario ?? 0)}/ação</>}
                    {l.e.data_efetivacao && <> · efetivação {dataBr(l.e.data_efetivacao)}</>}
                    {l.e.valor_fracoes != null ? <> · frações vendidas por {brl(l.e.valor_fracoes)}{l.e.data_credito_fracoes && <> em {dataBr(l.e.data_credito_fracoes)}</>}
                      {' '}· natureza: {ROTULO_NATUREZA_FRACOES[l.e.natureza_fiscal_fracoes ?? 'a_confirmar'].toLowerCase()}</> : null}</div>
                </div>
                <div className="op-acoes">
                  <button onClick={() => setForm({ tipo: 'evento', e: l.e })}>Editar</button>
                  <button className="perigo" onClick={() => excluir(`Excluir ${ROTULO_EVENTO[l.e.tipo_evento].toLowerCase()} de ${l.e.ticker}?`,
                    { ...movimentos, eventos: movimentos.eventos.filter((x) => x.id !== l.e.id) }, () => repo.excluirEvento(l.e.id))}>Excluir</button>
                </div>
              </li>
            ) : (
              <li key={l.t.id}>
                <span className="etiqueta-op transf">T</span>
                <div className="op-info">
                  <strong>{l.t.ticker}</strong> <span className="suave">Transferência · {l.t.instituicao_origem} → {l.t.instituicao_destino}</span>
                  <div className="suave">{dataBr(l.t.data)} · {qtd(l.t.quantidade)} · sem efeito no preço médio
                    {l.t.status === 'em_transito' ? <strong> · em trânsito</strong> : l.t.data_conclusao ? <> · chegou em {dataBr(l.t.data_conclusao)}</> : null}</div>
                </div>
                <div className="op-acoes">
                  {l.t.status === 'em_transito' && <button onClick={async () => {
                    const d = window.prompt('Data em que as ações apareceram na instituição de destino (AAAA-MM-DD):', new Date().toISOString().slice(0, 10))
                    if (!d) return
                    if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || d < l.t.data) { setAviso('Data de conclusão inválida (formato AAAA-MM-DD, não antes da saída).'); return }
                    try { const { id, criado_em: _c, ...resto } = l.t; await repo.salvarTransferencia({ ...resto, id, status: 'concluida', data_conclusao: d }); await onAlterado() } catch (x) { setAviso((x as Error).message) }
                  }}>Marcar como concluída</button>}
                  <button onClick={() => setForm({ tipo: 'transf', t: l.t })}>Editar</button>
                  <button className="perigo" onClick={() => excluir(`Excluir a transferência de ${qtd(l.t.quantidade)} ${l.t.ticker}?`,
                    { ...movimentos, transferencias: movimentos.transferencias.filter((x) => x.id !== l.t.id) }, () => repo.excluirTransferencia(l.t.id))}>Excluir</button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}

type FormProps<T, N> = {
  carteiraId: string; tickers: string[]; operacoes: Operacao[]; movimentos: Required<Movimentos>
  editando: T | null; onSalvar: (n: N) => Promise<void>; onCancelar: () => void
}

function FormEvento({ carteiraId, tickers, operacoes, movimentos, editando: e, onSalvar, onCancelar }: FormProps<EventoCorporativo, NovoEvento>) {
  const [ticker, setTicker] = useState(e?.ticker ?? '')
  const [tipo, setTipo] = useState<TipoEvento>(e?.tipo_evento ?? 'desdobramento')
  const [dataCom, setDataCom] = useState(e?.data_com ?? '')
  const [dataEx, setDataEx] = useState(e?.data_ex ?? '')
  const [de, setDe] = useState(campo(e?.proporcao_de ?? 1))
  const [para, setPara] = useState(campo(e?.proporcao_para ?? 2))
  const [custo, setCusto] = useState(campo(e?.custo_atribuido_unitario))
  const [fracoes, setFracoes] = useState(campo(e?.valor_fracoes))
  const [dataEfet, setDataEfet] = useState(e?.data_efetivacao ?? '')
  const [dataCred, setDataCred] = useState(e?.data_credito_fracoes ?? '')
  const [natureza, setNatureza] = useState<NaturezaFracoes>(e?.natureza_fiscal_fracoes ?? 'a_confirmar')
  const [dataAlien, setDataAlien] = useState(e?.data_alienacao_fracoes ?? '')
  const [justif, setJustif] = useState(e?.justificativa_natureza_fracoes ?? '')
  const [obs, setObs] = useState(e?.observacoes ?? '')
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)
  const t = normTicker(ticker)

  const nDe = lerDecimal(de)
  const nPara = lerDecimal(para)
  const rascunho: EventoCorporativo | null = TICKER_VALIDO.test(t) && dataCom && nDe && nPara
    ? { id: e?.id ?? 'rascunho', carteira_id: carteiraId, ticker: t, tipo_evento: tipo, data_com: dataCom, proporcao_de: nDe, proporcao_para: nPara,
        custo_atribuido_unitario: lerDecimal(custo), valor_fracoes: fracoes.trim() ? lerDecimal(fracoes) : null, criado_em: e?.criado_em ?? 'zz' }
    : null
  const depois: Movimentos = rascunho ? { ...movimentos, eventos: [...movimentos.eventos.filter((x) => x.id !== e?.id), rascunho] } : movimentos
  const antes = calcularCarteira(operacoes.filter((o) => o.data <= dataCom), { ...movimentos, eventos: movimentos.eventos.filter((x) => x.id !== e?.id && x.data_com < dataCom) })
    .posicoes.find((p) => p.ticker === t)
  const efeito = rascunho ? calcularCarteira(operacoes.filter((o) => o.data <= dataCom), {
    ...depois, eventos: (depois.eventos ?? []).filter((x) => x.data_com <= dataCom), transferencias: movimentos.transferencias.filter((x) => x.data <= dataCom),
  }).posicoes.find((p) => p.ticker === t) : undefined

  function mudarTipo(v: TipoEvento) {
    setTipo(v)
    if (!e) { if (v === 'desdobramento') { setDe('1'); setPara('2') } else if (v === 'grupamento') { setDe('10'); setPara('1') } else { setDe('10'); setPara('1') } }
  }

  async function enviar(ev: FormEvent) {
    ev.preventDefault(); setErro(null)
    if (!TICKER_VALIDO.test(t)) return setErro('Código inválido.')
    if (!dataCom) return setErro('Informe a data-com.')
    if (dataEx && dataEx <= dataCom) return setErro('A data-ex deve ser posterior à data-com.')
    if (!nDe || !nPara || new Big(nDe).lte(0) || new Big(nPara).lte(0)) return setErro('Informe a proporção (de → para).')
    if (tipo === 'desdobramento' && !new Big(nPara).gt(nDe)) return setErro('No desdobramento, “para” é maior que “de” (ex.: 1 → 2).')
    if (tipo === 'grupamento' && !new Big(nPara).lt(nDe)) return setErro('No grupamento, “para” é menor que “de” (ex.: 10 → 1).')
    const cu = lerDecimal(custo)
    if (tipo === 'bonificacao' && (cu === null || custo.trim() === '')) return setErro('Informe o custo atribuído por ação, conforme o comunicado da empresa (não é presumido zero).')
    if (fracoes.trim() && lerDecimal(fracoes) === null) return setErro('Valor das frações inválido.')
    if (dataEfet && dataEfet < dataCom) return setErro('A efetivação não pode ser antes da data-com.')
    if (dataCred && dataCred < dataCom) return setErro('O crédito das frações não pode ser antes da data-com.')
    if (dataAlien && dataAlien < dataCom) return setErro('A alienação das frações não pode ser antes da data-com.')
    if (fracoes.trim() && natureza !== 'a_confirmar' && justif.trim().length < 3) return setErro('Informe a justificativa ou a fonte da natureza fiscal (ex.: aviso aos acionistas, informe da corretora).')
    const problemas = validarMudanca(operacoes, operacoes, movimentos, depois)
    if (problemas.length) return setErro(problemas[0].mensagem)
    setSalvando(true)
    try {
      await onSalvar({ id: e?.id, carteira_id: carteiraId, ticker: t, tipo_evento: tipo, data_com: dataCom, data_ex: dataEx || null,
        proporcao_de: nDe, proporcao_para: nPara, custo_atribuido_unitario: tipo === 'bonificacao' ? cu : null,
        valor_fracoes: fracoes.trim() ? lerDecimal(fracoes) : null, data_efetivacao: dataEfet || null, data_credito_fracoes: dataCred || null,
        data_alienacao_fracoes: fracoes.trim() ? dataAlien || null : null,
        natureza_fiscal_fracoes: natureza, justificativa_natureza_fracoes: fracoes.trim() && justif.trim() ? justif.trim() : null, observacoes: obs.trim() || null, origem: e?.origem ?? 'manual' })
    } catch (x) { setErro((x as Error).message) } finally { setSalvando(false) }
  }

  return (
    <form className="cartao form-op" onSubmit={enviar}>
      <h2>{e ? 'Editar evento corporativo' : 'Novo evento corporativo'}</h2>
      <div className="grade-form">
        <label>Código (ticker)
          <input required list="tickers-ev" value={ticker} onChange={(x) => setTicker(x.target.value)} onBlur={() => setTicker(t)} />
          <datalist id="tickers-ev">{tickers.map((x) => <option key={x} value={x} />)}</datalist>
        </label>
        <label>Tipo
          <select value={tipo} onChange={(x) => mudarTipo(x.target.value as TipoEvento)}>
            {Object.entries(ROTULO_EVENTO).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </label>
        <label>Data-com<input type="date" required value={dataCom} onChange={(x) => setDataCom(x.target.value)} /></label>
        <label>Data-ex<input type="date" value={dataEx} onChange={(x) => setDataEx(x.target.value)} /></label>
        <label>Efetivação na custódia<input type="date" value={dataEfet} onChange={(x) => setDataEfet(x.target.value)} />
          <span className="check">quando as novas ações aparecem na corretora</span></label>
        <label>Proporção: de<input inputMode="decimal" required value={de} onChange={(x) => setDe(x.target.value)} /></label>
        <label>para<input inputMode="decimal" required value={para} onChange={(x) => setPara(x.target.value)} />
          <span className="check">{tipo === 'bonificacao' ? `${para || '?'} ação nova a cada ${de || '?'}` : `cada ${de || '?'} vira ${para || '?'}`}</span>
        </label>
        {tipo === 'bonificacao' && (
          <label>Custo atribuído por ação (R$)<input inputMode="decimal" value={custo} placeholder="do comunicado da empresa" onChange={(x) => setCusto(x.target.value)} /></label>
        )}
        <label>Valor recebido pelas frações (R$)<input inputMode="decimal" value={fracoes} placeholder="vazio = aguardando leilão" onChange={(x) => setFracoes(x.target.value)} /></label>
        {fracoes.trim() && <>
          <label>Data da alienação (leilão)<input type="date" value={dataAlien} onChange={(x) => setDataAlien(x.target.value)} />
            <span className="check">define o mês da apuração</span></label>
          <label>Data do crédito das frações<input type="date" value={dataCred} onChange={(x) => setDataCred(x.target.value)} />
            <span className="check">quando o dinheiro entrou (usada só se faltar a data da alienação)</span></label>
          <label>Natureza fiscal das frações
            <select value={natureza} onChange={(x) => setNatureza(x.target.value as NaturezaFracoes)}>
              {Object.entries(ROTULO_NATUREZA_FRACOES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
            <span className="check">confirme com o informe da corretora ou um contador; “a confirmar” deixa o mês incompleto. BDR, ETF e FII nunca têm a isenção de R$ 20 mil; units ficam em conferência.</span></label>
          {natureza !== 'a_confirmar' && <label className="largo">Justificativa ou fonte da natureza fiscal<input maxLength={500} required value={justif}
            placeholder="ex.: aviso aos acionistas de 01/03/2026; informe de rendimentos da corretora" onChange={(x) => setJustif(x.target.value)} /></label>}
        </>}
        <label className="largo">Observações<input maxLength={500} value={obs} onChange={(x) => setObs(x.target.value)} /></label>
      </div>
      {antes && efeito && (
        <p className="resumo-op">Na data-com: {qtd(antes.quantidade)} → <strong>{qtd(efeito.quantidade)}</strong> ações
          {' '}· custo {brl(antes.custoTotal)} → <strong>{brl(efeito.custoTotal)}</strong>
          {efeito.fracoesPendentes.gt(0) && <span className="suave"> · frações pendentes: {qtd(efeito.fracoesPendentes)}</span>}</p>
      )}
      {erro && <div className="alerta critico" role="alert">{erro}</div>}
      <div className="acoes">
        <button type="button" className="btn-secundario" onClick={onCancelar}>Cancelar</button>
        <button className="btn-primario" disabled={salvando}>{salvando ? 'Salvando…' : 'Salvar evento'}</button>
      </div>
    </form>
  )
}

function FormTransferencia({ carteiraId, tickers, operacoes, movimentos, editando: e, onSalvar, onCancelar }: FormProps<Transferencia, NovaTransferencia>) {
  const [ticker, setTicker] = useState(e?.ticker ?? '')
  const [data, setData] = useState(e?.data ?? '')
  const [quantidade, setQuantidade] = useState(campo(e?.quantidade))
  const [de, setDe] = useState(e?.instituicao_origem ?? 'Clear')
  const [para, setPara] = useState(e?.instituicao_destino ?? 'Banco Inter')
  const [obs, setObs] = useState(e?.observacoes ?? '')
  const [confirmo, setConfirmo] = useState(false)
  const [transito, setTransito] = useState(e?.status === 'em_transito')
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)
  const t = normTicker(ticker)
  const q = lerDecimal(quantidade)

  const rascunho: Transferencia | null = TICKER_VALIDO.test(t) && data && q
    ? { id: e?.id ?? 'rascunho', carteira_id: carteiraId, ticker: t, data, quantidade: q, instituicao_origem: normInstituicao(de), instituicao_destino: normInstituicao(para), criado_em: e?.criado_em ?? 'zz' }
    : null
  const depois: Movimentos = rascunho ? { ...movimentos, transferencias: [...movimentos.transferencias.filter((x) => x.id !== e?.id), rascunho] } : movimentos
  const divergencias = rascunho ? divergenciasCustodia(operacoes, operacoes, movimentos, depois) : []

  async function enviar(ev: FormEvent) {
    ev.preventDefault(); setErro(null)
    if (!TICKER_VALIDO.test(t)) return setErro('Código inválido.')
    if (!data) return setErro('Informe a data.')
    if (!q || new Big(q).lte(0)) return setErro('Informe a quantidade.')
    if (normInstituicao(de).toLowerCase() === normInstituicao(para).toLowerCase()) return setErro('Origem e destino precisam ser instituições diferentes.')
    const problemas = validarMudanca(operacoes, operacoes, movimentos, depois)
    if (problemas.length) return setErro(problemas[0].mensagem)
    if (divergencias.length && !confirmo) return setErro('Confirme a transferência: a instituição de origem não tem toda essa quantidade registrada.')
    setSalvando(true)
    try {
      await onSalvar({ id: e?.id, carteira_id: carteiraId, ticker: t, data, quantidade: q, instituicao_origem: normInstituicao(de),
        instituicao_destino: normInstituicao(para), status: transito ? 'em_transito' : 'concluida', data_conclusao: transito ? null : (e?.data_conclusao ?? null),
        observacoes: [obs.trim(), divergencias.length ? 'Divergência de custódia confirmada pelo usuário.' : ''].filter(Boolean).join(' ').slice(0, 500) || null,
        origem: e?.origem ?? 'manual' })
    } catch (x) { setErro((x as Error).message) } finally { setSalvando(false) }
  }

  return (
    <form className="cartao form-op" onSubmit={enviar}>
      <h2>{e ? 'Editar transferência' : 'Nova transferência de custódia'}</h2>
      <p className="suave">Ações que mudaram de instituição (mesmo titular). Não é compra nem venda: não altera o preço médio nem gera resultado.</p>
      <div className="grade-form">
        <label>Código (ticker)
          <input required list="tickers-tr" value={ticker} onChange={(x) => setTicker(x.target.value)} onBlur={() => setTicker(t)} />
          <datalist id="tickers-tr">{tickers.map((x) => <option key={x} value={x} />)}</datalist>
        </label>
        <label>Data<input type="date" required value={data} onChange={(x) => setData(x.target.value)} /></label>
        <label>Quantidade<input inputMode="decimal" required value={quantidade} onChange={(x) => setQuantidade(x.target.value)} /></label>
        <label>De (instituição)<input required list="inst-tr" value={de} onChange={(x) => setDe(x.target.value)} /></label>
        <label>Para (instituição)<input required list="inst-tr" value={para} onChange={(x) => setPara(x.target.value)} /></label>
        <datalist id="inst-tr">{INSTITUICOES_SUGERIDAS.map((i) => <option key={i} value={i} />)}</datalist>
        <label className="check-confirma largo"><input type="checkbox" checked={transito} onChange={(x) => setTransito(x.target.checked)} /> Ainda em trânsito (saiu da origem e não apareceu no destino)</label>
        <label className="largo">Observações<input maxLength={400} value={obs} onChange={(x) => setObs(x.target.value)} /></label>
      </div>
      {divergencias.map((d, i) => <div key={i} className="alerta atencao">{d.mensagem}</div>)}
      {divergencias.length > 0 && <p className="suave">Confirmar registra a transferência, mas não regulariza a custódia: o aviso continua até as quantidades por instituição baterem.</p>}
      {divergencias.length > 0 && (
        <label className="check-confirma"><input type="checkbox" checked={confirmo} onChange={(x) => setConfirmo(x.target.checked)} /> Confirmo a transferência (custódia anterior não registrada)</label>
      )}
      {erro && <div className="alerta critico" role="alert">{erro}</div>}
      <div className="acoes">
        <button type="button" className="btn-secundario" onClick={onCancelar}>Cancelar</button>
        <button className="btn-primario" disabled={salvando}>{salvando ? 'Salvando…' : 'Salvar transferência'}</button>
      </div>
    </form>
  )
}

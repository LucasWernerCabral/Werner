import { useState, type FormEvent } from 'react'
import Big from 'big.js'
import { INSTITUICOES_SUGERIDAS, ROTULO_ATIVO, TICKER_VALIDO, normInstituicao, normTicker, sugerirTipoAtivo, type Movimentos, type Operacao, type TipoAtivo } from '../../lib/carteira'
import {
  ROTULO_PROVENTO, cnpjValido, estimarIRDividendo, estimarIRRF, normCnpj, quantidadeNaDataCom, raizEmpresa, situacaoTributaria, tipoProventoPadrao, valorBrutoProvento,
  type AliquotaIR, type Provento, type StatusProvento, type TipoProvento,
} from '../../lib/proventos'
import type { NovoProvento } from '../../lib/repositorioCarteira'
import { brl, lerDecimal, qtd } from '../../lib/formato'

const hoje = () => new Date().toLocaleDateString('sv-SE')
const campo = (v: unknown) => (v === undefined || v === null ? '' : String(v).replace('.', ','))

type Props = {
  carteiraId: string
  operacoes: Operacao[]
  movimentos?: Movimentos
  aliquotas: AliquotaIR[]
  proventosTitular: Provento[]
  editando: Provento | null
  onSalvar: (p: NovoProvento) => Promise<void>
  onCancelar: () => void
}

export function FormProvento({ carteiraId, operacoes, movimentos = {}, aliquotas, proventosTitular, editando: e, onSalvar, onCancelar }: Props) {
  const tickers = [...new Set(operacoes.map((o) => o.ticker))].sort()
  const [ticker, setTicker] = useState(e?.ticker ?? '')
  const [instituicao, setInstituicao] = useState(e?.instituicao ?? 'Banco Inter')
  const [tipoAtivo, setTipoAtivo] = useState<TipoAtivo>(e?.tipo_ativo ?? 'acao')
  const [tipo, setTipo] = useState<TipoProvento>(e?.tipo_provento ?? 'dividendo')
  const [status, setStatus] = useState<StatusProvento>(e?.status ?? 'anunciado')
  const [dataAnuncio, setDataAnuncio] = useState(e?.data_anuncio ?? '')
  const [dataCom, setDataCom] = useState(e?.data_com ?? '')
  const [dataEx, setDataEx] = useState(e?.data_ex ?? '')
  const [dataPrev, setDataPrev] = useState(e?.data_pagamento_prevista ?? '')
  const [dataRec, setDataRec] = useState(e?.data_recebimento ?? '')
  const [quantidade, setQuantidade] = useState(campo(e?.quantidade_base))
  const [unitario, setUnitario] = useState(campo(e?.valor_unitario))
  const [irrf, setIrrf] = useState(e ? campo(e.valor_irrf) : '')
  const [outras, setOutras] = useState(campo(e?.outras_deducoes ?? '0'))
  const [fonte, setFonte] = useState(e?.fonte ?? '')
  const [idExterno, setIdExterno] = useState(e?.identificador_externo ?? '')
  const [obs, setObs] = useState(e?.observacoes ?? '')
  const [impExt, setImpExt] = useState(campo(e?.imposto_exterior ?? '0'))
  const [taxaDep, setTaxaDep] = useState(campo(e?.taxas_depositaria ?? '0'))
  const [moeda, setMoeda] = useState(e?.moeda_original ?? 'USD')
  const [brutoMoeda, setBrutoMoeda] = useState(campo(e?.valor_bruto_moeda))
  const [cambio, setCambio] = useState(campo(e?.taxa_cambio))
  const [cnpj, setCnpj] = useState(e?.cnpj_pagador ?? '')
  const [excecao, setExcecao] = useState<'' | 'sim' | 'nao'>(e?.excecao_lucros_ate_2025 === true ? 'sim' : e?.excecao_lucros_ate_2025 === false ? 'nao' : '')
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)

  const t = normTicker(ticker)
  const dataRef = dataCom || dataPrev || dataRec || hoje()
  const trib = situacaoTributaria(aliquotas, tipo, tipoAtivo, dataRef)
  const regra = trib.regra
  const ehBdr = tipoAtivo === 'bdr'
  const q = lerDecimal(quantidade)
  const u = lerDecimal(unitario)
  const bruto = q && u ? valorBrutoProvento(q, u) : null
  const irrfInformado = irrf.trim() ? lerDecimal(irrf) : null
  const ehDividendoComLimite = tipo === 'dividendo' && !!regra?.limite_mensal_por_fonte
  const cnpjNorm = normCnpj(cnpj)
  const excecaoBool = excecao === 'sim' ? true : excecao === 'nao' ? false : null
  // Lei 15.270/2025: pagadora só por CNPJ; mês pelo crédito ou pagamento previsto
  const estDiv = ehDividendoComLimite && bruto
    ? estimarIRDividendo({ id: e?.id, valor_bruto: bruto.toString(), data_pagamento: dataRec || dataPrev || dataRef,
        cnpj_pagador: cnpjValido(cnpjNorm) ? cnpjNorm : null, excecao_lucros_ate_2025: excecaoBool }, regra, proventosTitular)
    : null
  const irrfEstimado = bruto ? (estDiv ? estDiv.irrf : estimarIRRF(bruto.toString(), regra)) : null
  // Só sugestão visual: outros dividendos do mês com código parecido (não usado no cálculo)
  const parecidos = tipo === 'dividendo' && TICKER_VALIDO.test(t)
    ? proventosTitular.filter((p) => p.id !== e?.id && p.tipo_provento === 'dividendo' && p.ticker !== t && raizEmpresa(p.ticker) === raizEmpresa(t)).map((p) => p.ticker)
    : []
  const irrfFinal = irrfInformado ?? irrfEstimado
  const liquido = bruto ? bruto.minus(irrfFinal ?? 0).minus(lerDecimal(outras || '0') ?? 0)
    .minus(ehBdr ? lerDecimal(impExt || '0') ?? 0 : 0).minus(ehBdr ? lerDecimal(taxaDep || '0') ?? 0 : 0) : null
  const posicaoCom = dataCom && TICKER_VALIDO.test(t) ? quantidadeNaDataCom(operacoes, t, dataCom, instituicao, movimentos) : null

  function escolherTicker(v: string) {
    setTicker(v)
    const n = normTicker(v)
    const op = operacoes.find((o) => o.ticker === n)
    const ativo = op?.tipo_ativo ?? sugerirTipoAtivo(n)
    setTipoAtivo(ativo)
    if (!e) setTipo(tipoProventoPadrao(ativo))
  }

  async function enviar(ev: FormEvent) {
    ev.preventDefault()
    setErro(null)
    const inst = normInstituicao(instituicao)
    const ded = lerDecimal(outras || '0')
    if (!TICKER_VALIDO.test(t)) return setErro('Código inválido.')
    if (!q || new Big(q).lte(0)) return setErro('Informe a quantidade elegível.')
    if (!u || new Big(u).lte(0)) return setErro('Informe o valor por cota/ação.')
    if (irrf.trim() && irrfInformado === null) return setErro('IRRF inválido.')
    if (ded === null) return setErro('Outras deduções inválidas.')
    const ie = ehBdr ? lerDecimal(impExt || '0') : '0'
    const td = ehBdr ? lerDecimal(taxaDep || '0') : '0'
    if (ie === null || td === null) return setErro('Imposto no exterior ou taxa da depositária inválidos.')
    if (!dataCom && !dataPrev && !dataRec) return setErro('Informe ao menos a data-com, a data prevista ou a data de recebimento.')
    if (status === 'recebido' && !dataRec) return setErro('Informe a data em que o valor foi creditado.')
    if (dataEx && dataCom && dataEx <= dataCom) return setErro('A data-ex deve ser posterior à data-com.')
    if (liquido && liquido.lt(0)) return setErro('IRRF e deduções não podem passar do valor bruto.')
    if (cnpj.trim() && !cnpjValido(cnpjNorm)) return setErro('CNPJ da pagadora inválido (confira os dígitos).')
    const novo: NovoProvento = {
      id: e?.id, carteira_id: carteiraId, instituicao: inst, ticker: t, tipo_ativo: tipoAtivo, tipo_provento: tipo, status,
      data_anuncio: dataAnuncio || null, data_com: dataCom || null, data_ex: dataEx || null,
      data_pagamento_prevista: dataPrev || null, data_recebimento: status === 'recebido' || e?.data_recebimento ? (dataRec || null) : null,
      quantidade_base: q, valor_unitario: u, valor_bruto: bruto!.toString(),
      aliquota_ir: regra && irrfInformado === null && irrfEstimado ? (irrfEstimado.gt(0) ? String(regra.aliquota) : '0') : null,
      valor_irrf: irrfInformado ?? (irrfEstimado ? irrfEstimado.toString() : '0'), outras_deducoes: ded,
      imposto_exterior: ie, taxas_depositaria: td,
      moeda_original: ehBdr && moeda.trim() ? moeda.trim().toUpperCase().slice(0, 3) : null,
      valor_bruto_moeda: ehBdr ? lerDecimal(brutoMoeda) : null, taxa_cambio: ehBdr ? lerDecimal(cambio) : null,
      cnpj_pagador: cnpj.trim() ? cnpjNorm : null, excecao_lucros_ate_2025: tipo === 'dividendo' ? excecaoBool : null,
      origem: e?.origem ?? 'manual', fonte: fonte.trim() || null, identificador_externo: idExterno.trim() || null, observacoes: obs.trim() || null,
    }
    setSalvando(true)
    try { await onSalvar(novo) } catch (x) { setErro(traduzir((x as Error).message)) } finally { setSalvando(false) }
  }

  const statusOpcoes: StatusProvento[] = e?.status === 'parcialmente_recebido'
    ? ['parcialmente_recebido', 'recebido'] : ['estimado', 'anunciado', 'recebido', ...(e ? ['cancelado' as const] : [])]

  return (
    <form className="cartao form-op" onSubmit={enviar}>
      <h2>{e ? 'Editar provento' : 'Novo provento'}</h2>
      <div className="grade-form">
        <label>Código (ticker)
          <input required list="tickers-carteira" value={ticker} onChange={(x) => escolherTicker(x.target.value)} onBlur={() => setTicker(t)} />
          <datalist id="tickers-carteira">{tickers.map((x) => <option key={x} value={x} />)}</datalist>
        </label>
        <label>Instituição<input required list="inst-prov" value={instituicao} onChange={(x) => setInstituicao(x.target.value)} />
          <datalist id="inst-prov">{INSTITUICOES_SUGERIDAS.map((i) => <option key={i} value={i} />)}</datalist>
        </label>
        <label>Tipo de ativo
          <select value={tipoAtivo} onChange={(x) => setTipoAtivo(x.target.value as TipoAtivo)}>
            {Object.entries(ROTULO_ATIVO).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </label>
        <label>Tipo de provento
          <select value={tipo} onChange={(x) => setTipo(x.target.value as TipoProvento)}>
            {Object.entries(ROTULO_PROVENTO).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </label>
        <label>Situação
          <select value={status} onChange={(x) => setStatus(x.target.value as StatusProvento)}>
            {statusOpcoes.map((s) => <option key={s} value={s}>{{ estimado: 'Estimado (projeção)', anunciado: 'Anunciado pela empresa', parcialmente_recebido: 'Parcialmente recebido', recebido: 'Recebido', cancelado: 'Cancelado' }[s]}</option>)}
          </select>
        </label>
        <label>Data do anúncio<input type="date" value={dataAnuncio} onChange={(x) => setDataAnuncio(x.target.value)} /></label>
        <label>Data-com<input type="date" value={dataCom} onChange={(x) => setDataCom(x.target.value)} /></label>
        <label>Data-ex<input type="date" value={dataEx} onChange={(x) => setDataEx(x.target.value)} /></label>
        <label>Pagamento previsto<input type="date" value={dataPrev} onChange={(x) => setDataPrev(x.target.value)} /></label>
        {(status === 'recebido' || e?.data_recebimento) && (
          <label>Data do crédito<input type="date" value={dataRec} max={hoje()} onChange={(x) => setDataRec(x.target.value)} required={status === 'recebido'} /></label>
        )}
        <label>Quantidade elegível
          <input required inputMode="decimal" value={quantidade} onChange={(x) => setQuantidade(x.target.value)} />
          {posicaoCom && (
            <span className="check">Posição em {instituicao || '—'} na data-com: {qtd(posicaoCom)}
              {posicaoCom.gt(0) && <button type="button" className="link" onClick={() => setQuantidade(campo(posicaoCom.toString()))}>usar</button>}
            </span>
          )}
        </label>
        <label>Valor por cota/ação (R$)<input required inputMode="decimal" value={unitario} onChange={(x) => setUnitario(x.target.value)} /></label>
        <label>IRRF retido (R$)
          <input inputMode="decimal" value={irrf} placeholder={irrfEstimado ? `estimado ${campo(irrfEstimado.toFixed(2))}` : 'conforme extrato'} onChange={(x) => setIrrf(x.target.value)} />
          {trib.tipo === 'automatica' && regra && (
            <span className="check">{estDiv
              ? <>{estDiv.situacao === 'a_confirmar' ? <strong>Tributação a confirmar. </strong> : null}{estDiv.motivo} ({regra.fundamento}). O valor do extrato prevalece.</>
              : <>Regra vigente: {campo(Number(regra.aliquota))}% ({regra.fundamento}). O valor do extrato prevalece.</>}</span>
          )}
          {trib.tipo === 'sem_regra' && <span className="check">Sem regra cadastrada: informe o IR retido do extrato. Nenhuma isenção é presumida.</span>}
        </label>
        {trib.tipo === 'a_confirmar' && (
          <div className="alerta atencao largo">
            <strong>Tributação a confirmar.</strong> Há regras condicionais para este tipo; o sistema não aplica nenhuma automaticamente. Informe o IR retido conforme o extrato.
            <ul className="regras">{trib.candidatas.map((r, i) => (
              <li key={i}>{campo(Number(r.aliquota))}% · {r.fundamento}{r.condicoes ? ` — ${r.condicoes}` : ''}{r.fonte_oficial && <> · <a href={r.fonte_oficial} target="_blank" rel="noreferrer">fonte oficial</a></>}</li>
            ))}</ul>
          </div>
        )}
        {tipo === 'dividendo' && (<>
          <label>CNPJ da pagadora
            <input maxLength={18} value={cnpj} placeholder="opcional; necessário acima de R$ 50 mil/mês" onChange={(x) => setCnpj(x.target.value)} />
            {cnpj.trim() && !cnpjValido(cnpjNorm) && <span className="check erro-texto">CNPJ inválido.</span>}
            {!cnpj.trim() && parecidos.length > 0 && <span className="check">Há dividendos de {[...new Set(parecidos)].join(', ')}: talvez a mesma empresa. Só o CNPJ confirma.</span>}
          </label>
          <label>Lucros de resultados até 2025?
            <select value={excecao} onChange={(x) => setExcecao(x.target.value as typeof excecao)}>
              <option value="">Não informado</option>
              <option value="sim">Sim: apurados até 2025 e aprovados até 31/12/2025</option>
              <option value="nao">Não</option>
            </select>
          </label>
        </>)}
        <label>Outras deduções (R$)<input inputMode="decimal" value={outras} onChange={(x) => setOutras(x.target.value)} /></label>
        {ehBdr && (<>
          <label>Imposto retido no exterior (R$)<input inputMode="decimal" value={impExt} onChange={(x) => setImpExt(x.target.value)} /></label>
          <label>Taxas da depositária (R$)<input inputMode="decimal" value={taxaDep} onChange={(x) => setTaxaDep(x.target.value)} /></label>
          <label>Moeda de origem<input maxLength={3} value={moeda} onChange={(x) => setMoeda(x.target.value)} /></label>
          <label>Valor bruto na moeda<input inputMode="decimal" value={brutoMoeda} onChange={(x) => setBrutoMoeda(x.target.value)} /></label>
          <label>Câmbio usado (R$ por unidade)<input inputMode="decimal" value={cambio} onChange={(x) => setCambio(x.target.value)} /></label>
        </>)}
        <label>Fonte<input maxLength={200} value={fonte} placeholder="Ex.: extrato Inter, RI da empresa" onChange={(x) => setFonte(x.target.value)} /></label>
        <label>Identificador externo<input maxLength={120} value={idExterno} placeholder="opcional, evita duplicar importações" onChange={(x) => setIdExterno(x.target.value)} /></label>
        <label className="largo">Observações<input maxLength={500} value={obs} onChange={(x) => setObs(x.target.value)} /></label>
      </div>
      {bruto && (
        <p className="resumo-op">Bruto <strong>{brl(bruto)}</strong> · IRRF <strong>{irrfFinal ? brl(irrfFinal) : '—'}</strong>
          {irrfInformado === null && irrfEstimado && <span className="suave"> (estimado)</span>} · líquido <strong>{liquido ? brl(liquido) : '—'}</strong></p>
      )}
      {(tipo === 'amortizacao' || tipo === 'restituicao_capital') && (
        <div className="alerta info">{ROTULO_PROVENTO[tipo]} devolve capital: fica registrada, mas não entra como renda passiva.</div>
      )}
      {erro && <div className="alerta critico" role="alert">{erro}</div>}
      <div className="acoes">
        <button type="button" className="btn-secundario" onClick={onCancelar}>Cancelar</button>
        <button className="btn-primario" disabled={salvando}>{salvando ? 'Salvando…' : 'Salvar provento'}</button>
      </div>
    </form>
  )
}

function traduzir(m: string): string {
  if (/sem_duplicidade|identificador_externo/.test(m)) return 'Este provento já está cadastrado (mesma instituição, ativo, tipo, data e valor).'
  if (/bruto_confere/.test(m)) return 'O valor bruto não confere com quantidade × valor unitário.'
  if (/datas_ordem/.test(m)) return 'Confira a ordem das datas (anúncio ≤ data-com < data-ex; pagamento e crédito depois da data-com).'
  if (/row-level security/i.test(m)) return 'Sem permissão para esta carteira.'
  return m
}

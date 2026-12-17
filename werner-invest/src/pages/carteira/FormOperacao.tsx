import { useState, type FormEvent } from 'react'
import Big from 'big.js'
import {
  INSTITUICOES_SUGERIDAS, ROTULO_ATIVO, TICKER_VALIDO, custosDaOperacao, estimarTaxaB3, normInstituicao,
  normTicker, sugerirTipoAtivo, validarMudanca, divergenciasCustodia, type Movimentos, type Operacao, type TipoAtivo, type TipoOperacao,
} from '../../lib/carteira'
import type { NovaOperacao } from '../../lib/repositorioCarteira'
import { brl, lerDecimal } from '../../lib/formato'

const hoje = () => new Date().toLocaleDateString('sv-SE') // AAAA-MM-DD no fuso local
const paraCampo = (v: unknown) => (v === undefined || v === null ? '' : String(v).replace('.', ','))

type Props = {
  carteiraId: string
  operacoes: Operacao[]
  movimentos?: Movimentos
  editando: Operacao | null
  onSalvar: (op: NovaOperacao) => Promise<void>
  onCancelar: () => void
}

export function FormOperacao({ carteiraId, operacoes, movimentos = {}, editando, onSalvar, onCancelar }: Props) {
  const e = editando
  const [tipoOp, setTipoOp] = useState<TipoOperacao>(e?.tipo_operacao ?? 'compra')
  const [data, setData] = useState(e?.data ?? hoje())
  const [ticker, setTicker] = useState(e?.ticker ?? '')
  const [tipoAtivo, setTipoAtivo] = useState<TipoAtivo>(e?.tipo_ativo ?? 'acao')
  const [tipoManual, setTipoManual] = useState(Boolean(e))
  const [instituicao, setInstituicao] = useState(e?.instituicao ?? 'Banco Inter')
  const [quantidade, setQuantidade] = useState(paraCampo(e?.quantidade))
  const [preco, setPreco] = useState(paraCampo(e?.preco_unitario))
  const [taxaNota, setTaxaNota] = useState(e?.origem_taxa_b3 === 'nota_corretagem')
  const [taxa, setTaxa] = useState(paraCampo(e?.taxa_b3))
  const [corretagem, setCorretagem] = useState(paraCampo(e?.corretagem ?? '0'))
  const [outras, setOutras] = useState(paraCampo(e?.outras_taxas ?? '0'))
  const [obs, setObs] = useState(e?.observacoes ?? '')
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)
  const [custodia, setCustodia] = useState<string | null>(null)
  const [confirmaCustodia, setConfirmaCustodia] = useState(false)

  const q = lerDecimal(quantidade)
  const p = lerDecimal(preco)
  const taxaEstimada = q && p ? estimarTaxaB3(q, p) : null
  const taxaFinal = taxaNota ? lerDecimal(taxa) : taxaEstimada?.toString() ?? null

  const resumo = (() => {
    if (!q || !p || taxaFinal === null) return null
    const bruto = new Big(q).times(p).round(2)
    const custos = custosDaOperacao({ taxa_b3: taxaFinal, corretagem: lerDecimal(corretagem) ?? 0, outras_taxas: lerDecimal(outras) ?? 0 })
    return { bruto, custos, total: tipoOp === 'compra' ? bruto.plus(custos) : bruto.minus(custos) }
  })()

  function mudarTicker(v: string) {
    setTicker(v)
    if (!tipoManual) setTipoAtivo(sugerirTipoAtivo(v))
  }

  async function enviar(ev: FormEvent) {
    ev.preventDefault()
    setErro(null)
    const t = normTicker(ticker)
    const inst = normInstituicao(instituicao)
    const corr = lerDecimal(corretagem || '0')
    const out = lerDecimal(outras || '0')
    if (!TICKER_VALIDO.test(t)) return setErro('Código inválido. Use o código da B3, por exemplo TAEE11 ou BBAS3.')
    if (!inst) return setErro('Informe a instituição financeira.')
    if (!q || new Big(q).lte(0)) return setErro('Quantidade inválida.')
    if (!p || new Big(p).lte(0)) return setErro('Preço unitário inválido.')
    if (taxaFinal === null || corr === null || out === null) return setErro('Confira os valores de taxas.')
    if (data > hoje()) return setErro('A data não pode ser futura.')

    const nova: NovaOperacao = {
      id: e?.id, carteira_id: carteiraId, instituicao: inst, ticker: t, tipo_ativo: tipoAtivo, tipo_operacao: tipoOp,
      data, quantidade: q, preco_unitario: p, taxa_b3: taxaFinal, corretagem: corr, outras_taxas: out,
      origem_taxa_b3: taxaNota ? 'nota_corretagem' : 'estimada', observacoes: obs.trim() || null,
    }
    // Validação local antes do banco (o banco valida de novo, na transação)
    const comoOp: Operacao = { ...nova, id: e?.id ?? 'nova', criado_em: e?.criado_em ?? '9999' }
    const depois = e ? operacoes.map((o) => (o.id === e.id ? comoOp : o)) : [...operacoes, comoOp]
    const problemas = validarMudanca(operacoes, depois, movimentos)
    if (problemas.length) return setErro(problemas[0].mensagem)
    // D-011: venda acima do que consta na instituição exige confirmação; nada é presumido
    const divergencias = divergenciasCustodia(operacoes, depois, movimentos)
    if (divergencias.length && !confirmaCustodia) {
      setCustodia(divergencias[0].mensagem)
      return
    }
    if (divergencias.length) {
      nova.observacoes = [nova.observacoes, 'Divergência de custódia confirmada pelo usuário.'].filter(Boolean).join(' ').slice(0, 500)
    }

    setSalvando(true)
    try { await onSalvar(nova) } catch (x) { setErro(traduzirErro((x as Error).message)) } finally { setSalvando(false) }
  }

  return (
    <form className="cartao form-op" onSubmit={enviar}>
      <h2>{e ? 'Editar operação' : 'Nova operação'}</h2>
      <div className="segmentado" role="radiogroup" aria-label="Tipo de operação">
        {(['compra', 'venda'] as const).map((t) => (
          <button type="button" key={t} role="radio" aria-checked={tipoOp === t}
            className={tipoOp === t ? `ativo ${t}` : ''} onClick={() => setTipoOp(t)}>{t === 'compra' ? 'Compra' : 'Venda'}</button>
        ))}
      </div>
      <div className="grade-form">
        <label>Data<input type="date" required value={data} max={hoje()} onChange={(x) => setData(x.target.value)} /></label>
        <label>Código (ticker)<input required value={ticker} placeholder="TAEE11" autoCapitalize="characters"
          onChange={(x) => mudarTicker(x.target.value)} onBlur={() => setTicker(normTicker(ticker))} /></label>
        <label>Tipo de ativo
          <select value={tipoAtivo} onChange={(x) => { setTipoAtivo(x.target.value as TipoAtivo); setTipoManual(true) }}>
            {Object.entries(ROTULO_ATIVO).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </label>
        <label>Instituição<input required list="instituicoes" value={instituicao} onChange={(x) => setInstituicao(x.target.value)} />
          <datalist id="instituicoes">{INSTITUICOES_SUGERIDAS.map((i) => <option key={i} value={i} />)}</datalist>
        </label>
        <label>Quantidade<input required inputMode="decimal" value={quantidade} onChange={(x) => setQuantidade(x.target.value)} /></label>
        <label>Preço unitário (R$)<input required inputMode="decimal" value={preco} onChange={(x) => setPreco(x.target.value)} /></label>
        <label>Taxa B3 (R$)
          {taxaNota
            ? <input inputMode="decimal" required value={taxa} onChange={(x) => setTaxa(x.target.value)} />
            : <input readOnly value={taxaEstimada ? paraCampo(taxaEstimada.toFixed(2)) : ''} placeholder="automática" />}
          <span className="check">
            <input type="checkbox" checked={taxaNota} onChange={(x) => { setTaxaNota(x.target.checked); if (x.target.checked && taxaEstimada) setTaxa(paraCampo(taxaEstimada.toFixed(2))) }} />
            Usar valor da nota de corretagem
          </span>
        </label>
        <label>Corretagem (R$)<input inputMode="decimal" value={corretagem} onChange={(x) => setCorretagem(x.target.value)} /></label>
        <label>Outras taxas (R$)<input inputMode="decimal" value={outras} onChange={(x) => setOutras(x.target.value)} /></label>
        <label className="largo">Observações<input maxLength={500} value={obs} onChange={(x) => setObs(x.target.value)} /></label>
      </div>
      {resumo && (
        <p className="resumo-op">
          Valor bruto <strong>{brl(resumo.bruto)}</strong> · custos <strong>{brl(resumo.custos)}</strong> ·
          {tipoOp === 'compra' ? ' total pago ' : ' valor líquido '}<strong>{brl(resumo.total)}</strong>
          {!taxaNota && <span className="suave"> (taxa B3 estimada em 0,030%)</span>}
        </p>
      )}
      {custodia && (
        <div className="alerta atencao" role="alert">
          <strong>Divergência de custódia.</strong> {custodia} A plataforma não presume transferência entre instituições.
          <label className="check-confirma">
            <input type="checkbox" checked={confirmaCustodia} onChange={(x) => setConfirmaCustodia(x.target.checked)} />
            Confirmo que a venda está correta e quero registrar mesmo assim
          </label>
        </div>
      )}
      {erro && <div className="alerta critico" role="alert">{erro}</div>}
      <div className="acoes">
        <button type="button" className="btn-secundario" onClick={onCancelar}>Cancelar</button>
        <button className="btn-primario" disabled={salvando}>{salvando ? 'Salvando…' : 'Salvar operação'}</button>
      </div>
      <p className="rodape-legal">Isto só registra a operação. A plataforma não envia ordens à corretora.</p>
    </form>
  )
}

function traduzirErro(msg: string): string {
  if (/excede a posição/.test(msg)) return msg
  if (/row-level security/i.test(msg)) return 'Sem permissão para esta carteira.'
  if (/ticker_check|operacoes_ticker/.test(msg)) return 'Código de ativo inválido.'
  return 'Não foi possível salvar: ' + msg
}

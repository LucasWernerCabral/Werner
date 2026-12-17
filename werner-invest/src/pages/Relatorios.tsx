/**
 * Relatórios (Fase 08, parcial) — auxiliar de IR: apuração mensal de vendas, bens em 31/12 e proventos do ano.
 * Considera TODAS as carteiras do titular (o IR é por CPF). Exporta CSV (Excel) e imprime/salva em PDF pelo navegador.
 * Implementação: Claude (v0.6.0). Regras marcadas "a confirmar" aguardam a revisão do ChatGPT.
 */
import { useEffect, useMemo, useState } from 'react'
import Big from 'big.js'
import { ROTULO_ATIVO, type EventoCorporativo, type Operacao, type Transferencia } from '../lib/carteira'
import { REGRAS_IR_VENDA, auxiliarAnual, paraCSV, type ClasseEtf, type ControleMensal, type MesApurado, type RetencaoEtfRf, type ResumoProventosAno, type SaldoFiscalInicial, type SituacaoDarf } from '../lib/apuracaoIR'
import { ROTULO_PROVENTO, type Provento, type Recebimento, type TipoProvento } from '../lib/proventos'
import { repositorio, type ReversaoRegistrada } from '../lib/repositorioCarteira'
import { brl, dataBr, qtd } from '../lib/formato'

type Dados = { ops: Operacao[]; eventos: EventoCorporativo[]; transferencias: Transferencia[]; proventos: Provento[]; recebimentos: Recebimento[]
  classesEtf: Record<string, ClasseEtf | null | undefined>; units: Record<string, boolean | null | undefined>; saldo: SaldoFiscalInicial | null; controles: ControleMensal[]; reversoes: ReversaoRegistrada[]; retencoes: RetencaoEtfRf[] }
const ROTULO_DARF: Record<SituacaoDarf, string> = { sem_darf: 'sem DARF', abaixo_minimo: 'abaixo de R$ 10 (acumula)', a_pagar: 'a pagar', pago: 'pago', pago_parcial: 'pago em parte', nao_definitivo: 'não definitivo' }
const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']
const nomeMes = (m: string) => `${MESES[Number(m.slice(5, 7)) - 1]}/${m.slice(0, 4)}`
const num = (b: Big) => b.round(2, Big.roundHalfUp).toNumber()

export function Relatorios() {
  const [dados, setDados] = useState<Dados | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [ano, setAno] = useState(new Date().getFullYear())

  useEffect(() => {
    if (!repositorio) return
    const r = repositorio
    ;(async () => {
      const cs = await r.listarCarteiras()
      const partes = await Promise.all(cs.map(async (c) => Promise.all([
        r.listarOperacoes(c.id), r.listarEventos(c.id), r.listarTransferencias(c.id), r.listarProventos(c.id), r.listarRecebimentos(c.id)])))
      const [ativos, saldo, controles, reversoes, retencoes] = await Promise.all([r.listarAtivosCadastro(), r.obterSaldoFiscalInicial(), r.listarControlesApuracao(), r.listarReversoes(), r.listarRetencoesEtfRf()])
      setDados({
        classesEtf: Object.fromEntries(ativos.filter((a) => a.tipo_ativo === 'etf').map((a) => [a.ticker, a.classe_etf])), units: Object.fromEntries(ativos.map((a) => [a.ticker, a.unit])), saldo, controles, reversoes, retencoes,
        ops: partes.flatMap((p) => p[0]), eventos: partes.flatMap((p) => p[1]), transferencias: partes.flatMap((p) => p[2]),
        proventos: partes.flatMap((p) => p[3]), recebimentos: partes.flatMap((p) => p[4]),
      })
    })().catch((e: Error) => setErro(e.message))
  }, [])

  const aux = useMemo(() => dados && auxiliarAnual(ano, dados.ops, { eventos: dados.eventos, transferencias: dados.transferencias }, dados.proventos, dados.recebimentos,
    { classesEtf: dados.classesEtf, units: dados.units, saldoInicial: dados.saldo, controles: dados.controles, retencoesEtfRf: dados.retencoes }),
    [dados, ano])

  if (!repositorio) return <div className="alerta atencao">Os relatórios precisam do Supabase configurado (passo 3 do PASSO-A-PASSO).</div>
  if (erro) return <div className="alerta critico">Erro ao carregar: {erro}</div>
  if (!dados || !aux) return <p className="suave">Carregando…</p>

  const anos = [...new Set([...dados.ops.map((o) => Number(o.data.slice(0, 4))), new Date().getFullYear()])].sort((a, b) => b - a)

  function baixarCSV() {
    const L: (string | number)[][] = [[`Werner Invest — auxiliar de IR ${ano} (conferir antes de declarar; não substitui o programa da Receita)`], []]
    L.push(['APURAÇÃO MENSAL'], ['Mês', 'Vendas de ações', 'Vendas totais', 'Ações isentas?', 'Ganho isento', 'Resultado comum', 'Resultado FII',
      'Prejuízo a compensar comum', 'Prejuízo a compensar FII', 'Imposto', 'IRRF estimado', 'IRRF retido informado', 'IRRF compensado', 'DARF 6015', 'Vencimento', 'Situação do DARF', 'Apuração', 'Pendências'])
    for (const m of aux!.meses) L.push([nomeMes(m.mes), num(m.vendasAcoes), num(m.vendasTotal), m.isentoAcoes ? 'sim' : 'não', num(m.ganhoIsento),
      num(m.resultado.comum), num(m.resultado.fii), num(m.prejuizoAcumulado.comum), num(m.prejuizoAcumulado.fii), num(m.imposto),
      num(m.irrfEstimado), m.irrfRetido ? num(m.irrfRetido) : '', num(m.irrfCompensado), num(m.darf), dataBr(m.vencimento), ROTULO_DARF[m.situacaoDarf],
      m.situacao === 'incompleta' ? 'incompleta' : m.dependeDeIncompleto ? 'depende de mês incompleto' : 'completa', m.pendencias.join(' | ')])
    L.push([], [`BENS E DIREITOS EM 31/12/${ano}`], ['Código', 'Tipo', 'Quantidade', 'Custo de aquisição', 'Instituições'])
    for (const b of aux!.bens) L.push([b.ticker, ROTULO_ATIVO[b.tipoAtivo], b.quantidade.toNumber(), num(b.custo),
      Object.entries(b.porInstituicao).map(([k, v]) => `${k}: ${v.toString()}`).join(' / ')])
    const bloco = (titulo: string, itens: ResumoProventosAno[]) => {
      L.push([], [titulo], ['Código', 'Tipo', 'CNPJ da pagadora', 'Bruto', 'IRRF', 'Líquido'])
      for (const p of itens) L.push([p.ticker, ROTULO_PROVENTO[p.tipo as TipoProvento] ?? p.tipo, p.cnpj ?? '', num(p.bruto), num(p.irrf), num(p.liquido)])
    }
    bloco('DIVIDENDOS RECEBIDOS', aux!.dividendos)
    bloco('JCP (TRIBUTAÇÃO EXCLUSIVA)', aux!.jcp)
    bloco('RENDIMENTOS DE FII (classificar conforme o informe do fundo)', aux!.rendimentosFii)
    bloco('OUTROS PROVENTOS', aux!.outros)
    const blob = new Blob([paraCSV(L)], { type: 'text/csv;charset=utf-8' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob); a.download = `werner-invest-ir-${ano}.csv`; a.click()
    URL.revokeObjectURL(a.href)
  }

  async function salvarControle(c: ControleMensal) {
    await repositorio!.salvarControleApuracao(c)
    setDados({ ...dados!, controles: [...dados!.controles.filter((x) => x.mes !== c.mes), c] })
  }
  async function recarregarRetencoes() {
    setDados({ ...dados!, retencoes: await repositorio!.listarRetencoesEtfRf() })
  }
  async function salvarSaldo(sal: SaldoFiscalInicial | null) {
    await repositorio!.salvarSaldoFiscalInicial(sal)
    setDados({ ...dados!, saldo: sal })
  }

  const aConfirmar = REGRAS_IR_VENDA.filter((r) => r.situacao === 'a_confirmar').length

  return (
    <div className="pilha relatorio">
      <div className="barra-carteira">
        <label className="campo-linha">Ano
          <select value={ano} onChange={(e) => setAno(Number(e.target.value))}>{anos.map((a) => <option key={a}>{a}</option>)}</select>
        </label>
        <div className="acoes nao-imprimir">
          <button className="btn-secundario" onClick={baixarCSV}>Baixar planilha (CSV)</button>
          <button className="btn-primario" onClick={() => window.print()}>Imprimir ou salvar PDF</button>
        </div>
      </div>
      <h2 className="so-impressao">Werner Invest — auxiliar de IR {ano}</h2>
      <div className="alerta atencao">Auxiliar para conferência, calculado a partir do que está cadastrado em todas as suas carteiras.
        Não substitui o programa da Receita nem um contador. {aConfirmar} regra(s) ainda estão “a confirmar” (lista no fim).</div>

      {aux.incompletos > 0 && <div className="alerta critico">{aux.incompletos} mês(es) de {ano} com apuração incompleta ou dependente de mês incompleto: o DARF desses meses não é definitivo. Veja as pendências na tabela.</div>}
      {dados.reversoes.filter((r) => r.primeira_competencia && r.primeira_competencia <= `${ano}-12`).map((r) => (
        <div key={r.id} className="alerta atencao">Uma importação revertida em {dataBr(r.revertido_em.slice(0, 10))} alterou dados a partir de {nomeMes(r.primeira_competencia!)}.
          Relatórios e DARFs emitidos antes dessa data para esse período devem ser conferidos de novo.</div>
      ))}

      <section className="grade-kpi">
        <Kpi titulo={`Imposto apurado em ${ano}`} valor={brl(aux.impostoDevido)} rodape="vendas tributáveis, antes do IRRF" />
        <Kpi titulo="DARFs do ano" valor={brl(aux.darfs)} rodape="código 6015" />
        <Kpi titulo="Ganhos isentos" valor={brl(aux.ganhosIsentos)} rodape="ações, vendas até R$ 20 mil/mês" />
        <Kpi titulo="Proventos líquidos" valor={brl([...aux.dividendos, ...aux.jcp, ...aux.rendimentosFii, ...aux.outros].reduce((s, p) => s.plus(p.liquido), new Big(0)))} rodape="créditos efetivos no ano" />
      </section>

      <section className="cartao">
        <h2>Apuração mensal (renda variável)</h2>
        {aux.meses.length === 0 ? <p className="suave">Nenhuma venda em {ano}.</p> : (
          <div className="tabela-rolavel">
            <table className="tabela">
              <thead><tr><th>Mês</th><th className="num">Vendas de ações</th><th className="num">Resultado comum</th><th className="num">Resultado FII</th>
                <th className="num">Prejuízo a compensar</th><th className="num">Imposto</th><th className="num">IRRF</th><th className="num">DARF</th><th>Vencimento</th><th className="nao-imprimir">Controle</th></tr></thead>
              <tbody>
                {aux.meses.map((m) => <LinhaMes key={m.mes} m={m} salvar={salvarControle} />)}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <SaldoInicial saldo={dados.saldo} salvar={salvarSaldo} />

      {aux.meses.some((m) => m.vendasEtfRf.length > 0) && <RetencoesEtfRf meses={aux.meses} recarregar={recarregarRetencoes} />}

      <section className="cartao">
        <h2>Bens e direitos em 31/12/{ano}</h2>
        {aux.bens.length === 0 ? <p className="suave">Sem posições no fim do ano.</p> : (
          <div className="tabela-rolavel">
            <table className="tabela">
              <thead><tr><th>Ativo</th><th>Tipo</th><th className="num">Quantidade</th><th className="num">Custo de aquisição</th><th>Instituições</th></tr></thead>
              <tbody>{aux.bens.map((b) => (
                <tr key={b.ticker}><td><strong>{b.ticker}</strong></td><td>{ROTULO_ATIVO[b.tipoAtivo]}</td><td className="num">{qtd(b.quantidade)}</td>
                  <td className="num">{brl(b.custo)}</td><td className="suave">{Object.entries(b.porInstituicao).map(([k, v]) => `${k}: ${qtd(v)}`).join(' · ')}</td></tr>
              ))}</tbody>
            </table>
          </div>
        )}
        <p className="suave">Valor a declarar = custo de aquisição (com taxas), não o valor de mercado.</p>
      </section>

      <TabelaProventos titulo="Dividendos recebidos (rendimentos isentos)" itens={aux.dividendos}
        nota="Desde 2026, dividendos acima de R$ 50 mil/mês da mesma empresa têm retenção de 10% (Lei 15.270/2025): confira o informe." />
      <TabelaProventos titulo="Juros sobre capital próprio (tributação exclusiva)" itens={aux.jcp} />
      <TabelaProventos titulo="Rendimentos de FII" itens={aux.rendimentosFii} nota="Classifique como isento ou tributado conforme o informe do fundo (tributação a confirmar)." />
      {aux.outros.length > 0 && <TabelaProventos titulo="Outros proventos" itens={aux.outros} />}

      <section className="cartao">
        <h2>Regras usadas</h2>
        <ul className="regras">
          {REGRAS_IR_VENDA.map((r) => <li key={r.chave}><span className={`etiqueta ${r.situacao === 'aprovada' ? 'positivo' : 'atencao'}`}>{r.situacao === 'aprovada' ? 'aprovada' : 'a confirmar'}</span> {r.descricao} <span className="suave">({r.fundamento})</span></li>)}
        </ul>
        <p className="suave">Vencimento pelo calendário bancário nacional (sem feriados estaduais e municipais). Day trade não é apurado: o mês fica incompleto.</p>
      </section>
    </div>
  )
}

function TabelaProventos({ titulo, itens, nota }: { titulo: string; itens: ResumoProventosAno[]; nota?: string }) {
  return (
    <section className="cartao">
      <h2>{titulo}</h2>
      {itens.length === 0 ? <p className="suave">Nada recebido no ano.</p> : (
        <div className="tabela-rolavel">
          <table className="tabela">
            <thead><tr><th>Ativo</th><th>CNPJ da pagadora</th><th className="num">Bruto</th><th className="num">IRRF</th><th className="num">Líquido</th></tr></thead>
            <tbody>{itens.map((p) => (
              <tr key={p.ticker + p.tipo}><td><strong>{p.ticker}</strong></td><td className="suave">{p.cnpj ?? 'não informado'}</td>
                <td className="num">{brl(p.bruto)}</td><td className="num">{brl(p.irrf)}</td><td className="num">{brl(p.liquido)}</td></tr>
            ))}</tbody>
          </table>
        </div>
      )}
      {nota && <p className="suave">{nota}</p>}
    </section>
  )
}

function Kpi({ titulo, valor, rodape }: { titulo: string; valor: string; rodape: string }) {
  return <div className="cartao kpi"><span className="kpi-titulo">{titulo}</span><strong className="kpi-valor">{valor}</strong><span className="kpi-rodape">{rodape}</span></div>
}

function LinhaMes({ m, salvar }: { m: MesApurado; salvar: (c: ControleMensal) => Promise<void> }) {
  const [aberto, setAberto] = useState(false)
  const [irrf, setIrrf] = useState(m.irrfRetido?.toString() ?? '')
  const [pago, setPago] = useState(m.darfPago?.toString() ?? '')
  const [data, setData] = useState(m.darfPagoData ?? '')
  const [venc, setVenc] = useState(m.vencimentoOficial ? m.vencimento : '')
  const [erro, setErro] = useState<string | null>(null)
  const incompleto = m.situacao === 'incompleta' || m.dependeDeIncompleto
  const ok = async () => {
    if ((pago === '') !== (data === '')) { setErro('Informe valor e data do pagamento juntos.'); return }
    try {
      await salvar({ mes: m.mes, irrf_retido: irrf === '' ? null : irrf.replace(',', '.'), darf_pago_valor: pago === '' ? null : pago.replace(',', '.'), darf_pago_data: data || null,
        vencimento_oficial: venc || null })
      setAberto(false); setErro(null)
    } catch (e) { setErro((e as Error).message) }
  }
  return (
    <>
      <tr className={incompleto ? 'linha-incompleta' : undefined}>
        <td><strong>{nomeMes(m.mes)}</strong>
          {m.situacao === 'incompleta' && <span className="etiqueta atencao">incompleta</span>}
          {m.situacao !== 'incompleta' && m.dependeDeIncompleto && <span className="etiqueta atencao" title="Um mês anterior está incompleto: prejuízos e saldos podem mudar">depende</span>}</td>
        <td className="num">{brl(m.vendasAcoes)}{m.isentoAcoes && m.vendasAcoes.gt(0) && <div className="suave">isento</div>}</td>
        <td className="num">{brl(m.resultado.comum)}{m.ganhoIsento.gt(0) && <div className="suave">+ {brl(m.ganhoIsento)} isento</div>}</td>
        <td className="num">{brl(m.resultado.fii)}</td>
        <td className="num">{brl(m.prejuizoAcumulado.comum)}{m.prejuizoAcumulado.fii.gt(0) && <div className="suave">FII {brl(m.prejuizoAcumulado.fii)}</div>}</td>
        <td className="num">{brl(m.imposto)}</td>
        <td className="num">{m.irrfRetido ? <>{brl(m.irrfRetido)}<div className="suave">retido</div></> : m.irrfEstimado.gt(0) ? <>{brl(m.irrfEstimado)}<div className="suave">estimado, não compensado</div></> : '—'}
          {m.irrfCompensado.gt(0) && <div className="suave">compensado {brl(m.irrfCompensado)}</div>}</td>
        <td className="num"><strong>{m.darf.gt(0) ? brl(m.darf) : '—'}</strong><div className="suave">{ROTULO_DARF[m.situacaoDarf]}</div></td>
        <td>{m.darf.gt(0) ? <>{dataBr(m.vencimento)}<div className="suave">{m.vencimentoOficial ? 'Agenda Tributária' : 'calculado'}</div></> : '—'}{m.darfPagoData && <div className="suave">pago em {dataBr(m.darfPagoData)}</div>}</td>
        <td className="nao-imprimir"><button className="btn-link" onClick={() => setAberto(!aberto)}>{aberto ? 'Fechar' : 'Informar'}</button></td>
      </tr>
      {(m.pendencias.length > 0 || m.notas.length > 0 || m.etfRendaFixa.gt(0)) && (
        <tr className="linha-detalhe"><td colSpan={10}>
          {m.etfRendaFixa.gt(0) && <div className="suave">ETF de renda fixa (fora do DARF, IR retido na fonte pela alíquota do prazo médio da carteira 25/20/15%): vendas {brl(m.etfRendaFixa)}{m.irEtfRfRetido ? `, IR retido confirmado ${brl(m.irEtfRfRetido)}` : ''}{m.irEtfRfPendente.gt(0) ? `, pendente de confirmação ${brl(m.irEtfRfPendente)}` : ''}{m.vendasEtfRfSemRetencao.length ? `; ${m.vendasEtfRfSemRetencao.length} venda(s) sem retenção registrada (veja o quadro de ETF de renda fixa)` : ''}.</div>}
          {m.pendencias.map((x) => <div key={x} className="pendencia">⚠ {x}</div>)}
          {m.notas.map((x) => <div key={x} className="suave">{x}</div>)}
        </td></tr>
      )}
      {aberto && (
        <tr className="linha-detalhe nao-imprimir"><td colSpan={10}>
          <div className="form-controle">
            <label>IRRF retido na nota (R$)<input inputMode="decimal" value={irrf} onChange={(e) => setIrrf(e.target.value)} placeholder={m.irrfEstimado.gt(0) ? `estimado ${m.irrfEstimado.toFixed(2).replace('.', ',')}` : ''} /></label>
            <label>DARF pago (R$)<input inputMode="decimal" value={pago} onChange={(e) => setPago(e.target.value)} /></label>
            <label>Data do pagamento<input type="date" value={data} onChange={(e) => setData(e.target.value)} /></label>
            <label>Vencimento pela Agenda Tributária<input type="date" value={venc} onChange={(e) => setVenc(e.target.value)} title={`Calculado: ${dataBr(m.vencimento)}. Preencha só se a Receita publicar data diferente.`} /></label>
            <button className="btn-primario" onClick={ok}>Salvar</button>
          </div>
          {erro && <div className="alerta critico">{erro}</div>}
        </td></tr>
      )}
    </>
  )
}

function SaldoInicial({ saldo, salvar }: { saldo: SaldoFiscalInicial | null; salvar: (s: SaldoFiscalInicial | null) => Promise<void> }) {
  const vazio = { competencia_inicial: '', prejuizo_comum: '', prejuizo_fii: '', darf_acumulado: '', irrf_a_compensar: '' }
  const [f, setF] = useState<Record<string, string>>(saldo ? Object.fromEntries(Object.entries(saldo).map(([k, v]) => [k, String(v ?? '')])) : vazio)
  const [msg, setMsg] = useState<string | null>(null)
  const n = (v: string) => (v.trim() === '' ? '0' : v.replace(',', '.'))
  const ok = async () => {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(f.competencia_inicial)) { setMsg('Informe o primeiro mês apurado pelo app (ex.: 2026-01).'); return }
    if (Number(n(f.darf_acumulado)) >= 10) { setMsg('Saldo de DARF acumulado deve ser menor que R$ 10.'); return }
    try {
      await salvar({ competencia_inicial: f.competencia_inicial, prejuizo_comum: n(f.prejuizo_comum), prejuizo_fii: n(f.prejuizo_fii), darf_acumulado: n(f.darf_acumulado), irrf_a_compensar: n(f.irrf_a_compensar) })
      setMsg('Saldo inicial salvo.')
    } catch (e) { setMsg((e as Error).message) }
  }
  const campo = (k: string, rot: string, tipo = 'text') => <label>{rot}<input type={tipo} inputMode={tipo === 'month' ? undefined : 'decimal'} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} /></label>
  return (
    <section className="cartao nao-imprimir">
      <h2>Saldo fiscal inicial</h2>
      <p className="suave">Se você já operava antes de usar o Werner Invest, informe os saldos do fim do mês anterior ao primeiro mês que o app deve apurar.
        Vendas antes desse mês ficam fora da apuração (já declaradas por você).</p>
      <div className="form-controle">
        {campo('competencia_inicial', 'Primeiro mês apurado', 'month')}
        {campo('prejuizo_comum', 'Prejuízo a compensar — comum (R$)')}
        {campo('prejuizo_fii', 'Prejuízo a compensar — FII (R$)')}
        {campo('darf_acumulado', 'DARF abaixo de R$ 10 acumulado (R$)')}
        {campo('irrf_a_compensar', 'IRRF retido a compensar no ano (R$)')}
        <button className="btn-primario" onClick={ok}>Salvar saldo</button>
        {saldo && <button className="btn-secundario" onClick={() => { void salvar(null); setF(vazio); setMsg('Saldo inicial removido.') }}>Remover</button>}
      </div>
      {msg && <p className="suave">{msg}</p>}
    </section>
  )
}

const ALIQUOTAS_ETF_RF = ['25', '20', '15']
function RetencoesEtfRf({ meses, recarregar }: { meses: MesApurado[]; recarregar: () => Promise<void> }) {
  const vendas = meses.flatMap((m) => m.vendasEtfRf)
  const retencoes = meses.flatMap((m) => m.retencoesEtfRf)
  const semRet = meses.flatMap((m) => m.vendasEtfRfSemRetencao)
  const [sel, setSel] = useState<string[]>([])
  const [irrf, setIrrf] = useState('')
  const [aliq, setAliq] = useState('')
  const [doc, setDoc] = useState('')
  const [situacao, setSituacao] = useState<'confirmado' | 'pendente' | 'divergente'>('confirmado')
  const [erro, setErro] = useState<string | null>(null)
  const escolhidas = semRet.filter((v) => sel.includes(v.id))
  const soma = (k: 'valor' | 'custoBaixado' | 'resultado') => escolhidas.reduce((t, v) => t.plus(v[k]), new Big(0))
  async function registrar() {
    setErro(null)
    if (!escolhidas.length) return setErro('Marque a(s) venda(s) que a retenção da nota cobre.')
    if (new Set(escolhidas.map((v) => v.ticker)).size > 1) return setErro('Uma retenção cobre vendas de um mesmo ETF.')
    const valor = Number(irrf.replace(',', '.'))
    if (irrf.trim() === '' || !Number.isFinite(valor) || valor < 0) return setErro('Informe o IR retido conforme a nota ou o extrato (nunca estimado).')
    const v0 = escolhidas[0]
    try {
      await repositorio!.salvarRetencaoEtfRf({ data: escolhidas.map((v) => v.data).sort().at(-1)!, instituicao: v0.instituicao, ticker: v0.ticker,
        operacao_ids: escolhidas.map((v) => v.id), valor_alienacao: soma('valor').toFixed(2), custo: soma('custoBaixado').toFixed(2), resultado: soma('resultado').toFixed(2),
        irrf: valor.toFixed(2), aliquota: aliq || null, documento: doc.trim() || null, situacao })
      setSel([]); setIrrf(''); setAliq(''); setDoc(''); await recarregar()
    } catch (e) { setErro((e as Error).message) }
  }
  return (
    <section className="cartao">
      <h2>ETF de renda fixa: IR retido por venda</h2>
      <p className="suave">Fora do DARF 6015. O IR é retido pela instituição (25%, 20% ou 15% conforme o prazo médio da carteira do fundo) e registrado aqui por venda,
        como consta na nota ou no extrato. Uma retenção pode cobrir várias vendas da mesma nota; cada venda só entra uma vez.</p>
      <div className="tabela-rolavel">
        <table className="tabela">
          <thead><tr><th className="nao-imprimir">Cobrir</th><th>Data</th><th>ETF</th><th>Instituição</th><th className="num">Valor</th><th className="num">Custo</th><th className="num">Resultado</th><th>IR retido</th></tr></thead>
          <tbody>{vendas.map((v) => {
            const r = retencoes.find((x) => x.operacao_ids.includes(v.id))
            return (
              <tr key={v.id}>
                <td className="nao-imprimir">{!r && <input type="checkbox" aria-label={`Incluir venda de ${v.ticker} em ${dataBr(v.data)}`} checked={sel.includes(v.id)}
                  onChange={(e) => setSel(e.target.checked ? [...sel, v.id] : sel.filter((x) => x !== v.id))} />}</td>
                <td>{dataBr(v.data)}</td><td><strong>{v.ticker}</strong></td><td>{v.instituicao}</td>
                <td className="num">{brl(v.valor)}</td><td className="num">{brl(v.custoBaixado)}</td><td className="num">{brl(v.resultado)}</td>
                <td>{r ? <>{brl(new Big(r.irrf))}{r.aliquota ? ` (${String(r.aliquota).replace('.', ',')}%)` : ''}<div className="suave">{r.situacao === 'confirmado' ? 'confirmado' : r.situacao === 'divergente' ? 'divergente do documento (conferir)' : 'pendente'}{r.documento ? ` · ${r.documento}` : ''}{r.operacao_ids.length > 1 ? ` · nota com ${r.operacao_ids.length} vendas` : ''}</div>
                  <button className="btn-link nao-imprimir" onClick={async () => { await repositorio!.excluirRetencaoEtfRf(r.id); await recarregar() }}>Excluir registro</button></>
                  : <span className="pendencia">não registrado</span>}</td>
              </tr>
            )
          })}</tbody>
        </table>
      </div>
      {semRet.length > 0 && (
        <div className="form-controle nao-imprimir">
          <label>IR retido (R$)<input inputMode="decimal" value={irrf} onChange={(e) => setIrrf(e.target.value)} placeholder={escolhidas.length ? `${escolhidas.length} venda(s)` : 'marque as vendas'} /></label>
          <label>Alíquota<select value={aliq} onChange={(e) => setAliq(e.target.value)}><option value="">Não informada</option>{ALIQUOTAS_ETF_RF.map((a) => <option key={a} value={a}>{a}%</option>)}</select></label>
          <label>Documento<input maxLength={200} value={doc} onChange={(e) => setDoc(e.target.value)} placeholder="nota nº / extrato" /></label>
          <label>Situação<select value={situacao} onChange={(e) => setSituacao(e.target.value as 'confirmado' | 'pendente' | 'divergente')}><option value="confirmado">Confirmado</option><option value="pendente">Pendente</option><option value="divergente">Divergente do documento</option></select></label>
          <button className="btn-primario" onClick={registrar}>Registrar retenção</button>
        </div>
      )}
      {erro && <div className="alerta critico">{erro}</div>}
    </section>
  )
}

import { useCallback, useEffect, useState, type ChangeEvent } from 'react'
import type { Movimentos, Operacao } from '../../lib/carteira'
import type { Provento, Recebimento } from '../../lib/proventos'
import { lerArquivo } from '../../lib/importacao/leitura'
import { MODELOS_CSV, ROTULO_ORIGEM, VERSOES_PARSER, converter, identificarFormato, type Origem } from '../../lib/importacao/modelos'
import { montarPayload, processarItens, resumirItens, validarPosicoes, type AcaoItem, type ItemProcessado } from '../../lib/importacao/processar'
import { repositorio, type Importacao, type PreviaReversao } from '../../lib/repositorioCarteira'
import { impactoReversao, type ImpactoReversao } from '../../lib/impactoReversao'
import { brl, dataBr, qtd } from '../../lib/formato'

type Props = { carteiraId: string; operacoes: Operacao[]; movimentos?: Movimentos; onAlterado: () => Promise<void> }
type Previa = { nome: string; hash: string; origem: Origem; formato: string; itens: ItemProcessado[]; jaImportado: Importacao | null }

const ROTULO_STATUS: Record<string, string> = {
  novo: 'Novo', duplicado: 'Duplicado', possivel_duplicidade: 'Possível duplicidade', conferencia: 'Conferir', pendente: 'Pendente', erro: 'Erro',
}
const ROTULO_ACAO: Record<AcaoItem, string> = { importado: 'Importar', conciliado: 'Conciliar com o existente', ignorado: 'Ignorar', mantido_pendente: 'Deixar pendente' }
const ROTULO_TIPO: Record<string, string> = {
  operacao: 'Operação', provento_anuncio: 'Anúncio de provento', provento_credito: 'Crédito de provento',
  evento_corporativo: 'Evento corporativo', transferencia: 'Transferência', desconhecido: 'Não suportado',
}

function baixar(nome: string, conteudo: string) {
  const url = URL.createObjectURL(new Blob(['\uFEFF' + conteudo], { type: 'text/csv;charset=utf-8' }))
  const a = document.createElement('a'); a.href = url; a.download = nome; a.click(); URL.revokeObjectURL(url)
}

export function Importacoes({ carteiraId, operacoes, movimentos = {}, onAlterado }: Props) {
  const repo = repositorio!
  const [historico, setHistorico] = useState<Importacao[]>([])
  const [instPadrao, setInstPadrao] = useState('Banco Inter')
  const [previa, setPrevia] = useState<Previa | null>(null)
  const [etapa, setEtapa] = useState<'selecao' | 'previa' | 'concluida'>('selecao')
  const [erro, setErro] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [resultado, setResultado] = useState<string | null>(null)
  const [filtro, setFiltro] = useState<'todos' | 'atencao'>('atencao')

  const carregarHistorico = useCallback(async () => setHistorico(await repo.listarImportacoes(carteiraId)), [repo, carteiraId])
  useEffect(() => { carregarHistorico().catch((e: Error) => setErro(e.message)) }, [carregarHistorico])

  async function escolher(ev: ChangeEvent<HTMLInputElement>) {
    const f = ev.target.files?.[0]
    ev.target.value = ''
    if (!f) return
    setErro(null); setResultado(null); setOcupado(true)
    try {
      if (f.size > 10 * 1024 * 1024) throw new Error('Arquivo maior que 10 MB.')
      // 1. Seleção e leitura (no navegador)
      const lido = await lerArquivo(f.name, new Uint8Array(await f.arrayBuffer()))
      // 2. Identificação
      const fmt = identificarFormato(lido.linhas)
      if (!fmt) throw new Error('Formato não reconhecido. Use um dos modelos abaixo ou o extrato de Negociação da B3.')
      // 3. Normalização e 4. validação/classificação
      const brutos = converter(lido.linhas, fmt.origem, fmt.indiceCabecalho, instPadrao, lido.datas1904)
      if (!brutos.length) throw new Error('O arquivo não tem linhas de dados.')
      const [provs, recs, refs] = await Promise.all([repo.listarProventos(carteiraId), repo.listarRecebimentos(carteiraId), repo.listarReferencias(carteiraId)])
      const itens = await processarItens(brutos, fmt.origem, { operacoes, proventos: provs as Provento[], recebimentos: recs as Recebimento[], referencias: refs, movimentos })
      const jaImportado = historico.find((h) => h.hash_sha256 === lido.hash && h.status === 'confirmada') ?? null
      // 5. Prévia
      setPrevia({ nome: f.name, hash: lido.hash, origem: fmt.origem, formato: lido.formato, itens, jaImportado })
      setEtapa('previa')
    } catch (e) { setErro((e as Error).message) } finally { setOcupado(false) }
  }

  function mudarAcao(linha: number, acao: AcaoItem) {
    if (!previa) return
    setPrevia({ ...previa, itens: previa.itens.map((i) => (i.linha === linha ? { ...i, acao } : i)) })
  }

  // 6. Confirmação (transacional no banco)
  async function confirmar() {
    if (!previa) return
    setErro(null); setOcupado(true)
    try {
      const r = resumirItens(previa.itens)
      await repo.confirmarImportacao({
        carteira_id: carteiraId, instituicao: instPadrao || null, origem: previa.origem, nome_arquivo: previa.nome.slice(0, 200),
        hash_sha256: previa.hash, versao_parser: VERSOES_PARSER[previa.origem], periodo_inicio: r.periodoInicio, periodo_fim: r.periodoFim,
      }, montarPayload(previa.itens))
      setResultado(`Importação concluída: ${r.importar} gravado(s), ${r.conciliar} conciliado(s), ${r.ignorar} ignorado(s), ${r.pendentes} pendente(s).`)
      setPrevia(null); setEtapa('concluida')
      await Promise.all([carregarHistorico(), onAlterado()])
    } catch (e) {
      const m = (e as Error).message
      setErro(/duplicate key|identificador_externo/.test(m) ? 'Algum item já existe na carteira (mesmo identificador). Recarregue a página e importe de novo.' : m)
    } finally { setOcupado(false) }
  }

  const [revisao, setRevisao] = useState<{ imp: Importacao; previa: PreviaReversao; impacto: ImpactoReversao } | null>(null)

  async function prepararReversao(imp: Importacao) {
    setErro(null); setResultado(null); setOcupado(true)
    try {
      const [pv, provs, recs, ativos, saldo, controles] = await Promise.all([repo.previaReversao(imp.id), repo.listarProventos(carteiraId), repo.listarRecebimentos(carteiraId),
        repo.listarAtivosCadastro(), repo.obterSaldoFiscalInicial(), repo.listarControlesApuracao()])
      const impacto = impactoReversao(operacoes, movimentos, provs, recs, pv.remover, {
        classesEtf: Object.fromEntries(ativos.map((a) => [a.ticker, a.classe_etf])), saldoInicial: saldo, controles })
      setRevisao({ imp, previa: pv, impacto })
    } catch (e) { setErro((e as Error).message) } finally { setOcupado(false) }
  }

  async function confirmarReversao() {
    if (!revisao) return
    setErro(null); setOcupado(true)
    try {
      const r = await repo.reverterImportacao(revisao.imp.id, revisao.previa.token)
      setRevisao(null)
      await Promise.all([carregarHistorico(), onAlterado()])
      setResultado(`Importação revertida.${r.preservados.length ? ` ${r.preservados.length} registro(s) preservado(s): ${r.preservados.map((p) => p.motivo).join('; ')}.` : ''}${r.primeira_competencia ? ` Relatórios a partir de ${r.primeira_competencia.split('-').reverse().join('/')} ficam sinalizados.` : ''}`)
    }
    catch (e) { setErro((e as Error).message); setRevisao(null) } finally { setOcupado(false) }
  }

  const resumo = previa ? resumirItens(previa.itens) : null
  const posicao = previa ? validarPosicoes(operacoes, previa.itens, carteiraId, movimentos) : null
  const bloqueado = !previa || !!previa.jaImportado || (posicao?.bloqueios.length ?? 0) > 0 || resumo!.importar + resumo!.conciliar === 0
  const visiveis = previa?.itens.filter((i) => filtro === 'todos' || i.status !== 'novo' || i.mensagens.length > 0) ?? []

  return (
    <div className="pilha">
      {erro && <div className="alerta critico" role="alert">{erro}</div>}
      {resultado && <div className="alerta info" role="status">{resultado}</div>}

      {etapa !== 'previa' && (
        <section className="cartao form-op">
          <h2>Importar planilha</h2>
          <p className="suave">O arquivo é lido no seu navegador. Só os dados normalizados que você confirmar são gravados; o arquivo não é enviado nem guardado.</p>
          <div className="grade-form">
            <label>Instituição (quando o arquivo não informar)
              <input list="inst-imp" value={instPadrao} onChange={(e) => setInstPadrao(e.target.value)} />
              <datalist id="inst-imp"><option value="Banco Inter" /><option value="Clear" /></datalist>
            </label>
            <label className="largo">Arquivo CSV ou XLSX
              <input type="file" accept=".csv,.txt,.xlsx" onChange={escolher} disabled={ocupado} />
            </label>
          </div>
          <p className="suave">Formatos aceitos: modelo de operações, modelo de proventos e extrato de Negociação da Área do Investidor B3.
            {' '}<button className="link" onClick={() => baixar('modelo-operacoes.csv', MODELOS_CSV.operacoes)}>Baixar modelo de operações</button>
            {' · '}<button className="link" onClick={() => baixar('modelo-proventos.csv', MODELOS_CSV.proventos)}>Baixar modelo de proventos</button></p>
          {ocupado && <p className="suave">Lendo o arquivo…</p>}
        </section>
      )}

      {etapa === 'previa' && previa && resumo && posicao && (
        <>
          <section className="cartao">
            <h2>Prévia · {previa.nome}</h2>
            <dl className="lista-def">
              <div><dt>Formato identificado</dt><dd>{ROTULO_ORIGEM[previa.origem]} ({previa.formato.toUpperCase()})</dd></div>
              <div><dt>Período</dt><dd>{resumo.periodoInicio ? `${dataBr(resumo.periodoInicio)} a ${dataBr(resumo.periodoFim!)}` : '—'}</dd></div>
              <div><dt>Linhas</dt><dd>{resumo.total}</dd></div>
              <div><dt>Impressão digital do arquivo</dt><dd className="mono">{previa.hash.slice(0, 16)}…</dd></div>
            </dl>
            <div className="chips">
              <span className="chip">Importar: {resumo.importar}</span><span className="chip">Conciliar: {resumo.conciliar}</span>
              <span className="chip">Ignorar: {resumo.ignorar}</span><span className="chip">Pendentes: {resumo.pendentes}</span>
              {resumo.duplicados > 0 && <span className="chip atencao">Duplicados: {resumo.duplicados}</span>}
              {resumo.possiveis > 0 && <span className="chip atencao">Possíveis duplicidades: {resumo.possiveis}</span>}
              {resumo.conferencia > 0 && <span className="chip atencao">Conferir: {resumo.conferencia}</span>}
              {resumo.erros > 0 && <span className="chip critico">Erros: {resumo.erros}</span>}
            </div>
          </section>
          {previa.jaImportado && <div className="alerta critico">Este arquivo já foi importado em {new Date(previa.jaImportado.criado_em).toLocaleString('pt-BR')}. Reverta aquela importação se quiser importar de novo.</div>}
          {posicao.bloqueios.map((b, i) => <div key={i} className="alerta critico">{b.mensagem} Ajuste as decisões (por exemplo, ignore a venda) ou cadastre as compras anteriores.</div>)}
          {posicao.custodia.map((b, i) => <div key={i} className="alerta atencao">Divergência de custódia: {b.mensagem}</div>)}

          <section className="cartao">
            <div className="barra-carteira">
              <h2>Itens</h2>
              <select value={filtro} onChange={(e) => setFiltro(e.target.value as 'todos' | 'atencao')} aria-label="Filtro">
                <option value="atencao">Só os que pedem atenção</option><option value="todos">Todos</option>
              </select>
            </div>
            {visiveis.length === 0 ? <p className="suave">Nenhum item pede atenção: todos são novos e válidos.</p> : (
              <ul className="lista-ops">
                {visiveis.map((i) => (
                  <li key={i.linha} className="item-provento">
                    <span className={`selo-status imp-${i.status}`}>{ROTULO_STATUS[i.status]}</span>
                    <div className="op-info">
                      <strong>Linha {i.linha}</strong> <span className="suave">{ROTULO_TIPO[i.tipo_registro]}</span>
                      <div className="suave">{descrever(i)}</div>
                      {i.mensagens.map((m, k) => <div key={k} className="msg-item">{m}</div>)}
                    </div>
                    <select value={i.acao} onChange={(e) => mudarAcao(i.linha, e.target.value as AcaoItem)} aria-label={`Ação da linha ${i.linha}`} disabled={i.acoesPossiveis.length < 2}>
                      {i.acoesPossiveis.map((a) => <option key={a} value={a}>{a === 'importado' && i.vinculo_provento_id ? 'Confirmar vínculo e importar' : ROTULO_ACAO[a]}</option>)}
                    </select>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <div className="acoes">
            <button className="btn-secundario" onClick={() => { setPrevia(null); setEtapa('selecao') }}>Cancelar</button>
            <button className="btn-primario" disabled={bloqueado || ocupado} onClick={confirmar}>
              {ocupado ? 'Gravando…' : `Confirmar importação (${resumo.importar + resumo.conciliar})`}
            </button>
          </div>
          <p className="rodape-legal">A confirmação grava tudo ou nada. Pendentes e erros ficam registrados no histórico, sem descarte silencioso.</p>
        </>
      )}

      {revisao && <PreviaImpacto r={revisao} ocupado={ocupado} onConfirmar={confirmarReversao} onCancelar={() => setRevisao(null)} />}

      <section className="cartao">
        <h2>Histórico de importações</h2>
        {historico.length === 0 ? <p className="suave">Nenhuma importação ainda.</p> : (
          <ul className="lista-ops">
            {historico.map((h) => (
              <li key={h.id}>
                <span className={`selo-status ${h.status === 'confirmada' ? 'recebido' : 'cancelado'}`}>{h.status === 'confirmada' ? 'Confirmada' : 'Revertida'}</span>
                <div className="op-info">
                  <strong>{h.nome_arquivo}</strong> <span className="suave">{ROTULO_ORIGEM[h.origem as Origem] ?? h.origem} · {h.versao_parser}</span>
                  <div className="suave">{new Date(h.criado_em).toLocaleString('pt-BR')} · {h.total_importadas} gravado(s), {h.total_conciliadas} conciliado(s), {h.total_ignoradas} ignorado(s), {h.total_pendentes} pendente(s), {h.total_erros} erro(s)
                    {h.revertido_em && ` · revertida em ${new Date(h.revertido_em).toLocaleString('pt-BR')}`}</div>
                </div>
                {h.status === 'confirmada' && <div className="op-acoes"><button className="perigo" disabled={ocupado} onClick={() => prepararReversao(h)}>Reverter…</button></div>}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}

function descrever(i: ItemProcessado): string {
  const d = i.dados
  if (i.tipo_registro === 'operacao' && d.ticker && d.tipo_operacao)
    return `${d.data ? dataBr(d.data) : '?'} · ${d.tipo_operacao} ${d.quantidade ?? '?'} ${d.ticker} a R$ ${String(d.preco_unitario ?? '?').replace('.', ',')} · ${d.instituicao}`
  if (i.tipo_registro.startsWith('provento') && d.ticker)
    return `${d.ticker} · ${d.tipo_provento ?? '?'} · ${d.quantidade_base ?? '?'} × R$ ${String(d.valor_unitario ?? '?').replace('.', ',')} · ${d.data_recebimento ? 'crédito ' + dataBr(d.data_recebimento) : d.data_com ? 'data-com ' + dataBr(d.data_com) : ''}`
  return d.descricao ?? d.ticker ?? ''
}

function PreviaImpacto({ r, ocupado, onConfirmar, onCancelar }: { r: { imp: Importacao; previa: PreviaReversao; impacto: ImpactoReversao }; ocupado: boolean; onConfirmar: () => void; onCancelar: () => void }) {
  const i = r.impacto
  const nada = i.removidos.operacoes + i.removidos.proventos + i.removidos.recebimentos === 0
  return (
    <section className="cartao destaque-reversao" aria-live="polite">
      <h2>Prévia da reversão: {r.imp.nome_arquivo}</h2>
      <p>Sai(em): {i.removidos.operacoes} operação(ões), {i.removidos.proventos} provento(s) e {i.removidos.recebimentos} crédito(s).
        {r.previa.preservados.length > 0 && <> Ficam {r.previa.preservados.length} registro(s): {r.previa.preservados.map((p) => p.motivo).join('; ')}.</>}</p>
      {i.bloqueios.length > 0 && <div className="alerta critico">A reversão deixaria vendas sem posição: {i.bloqueios.join(' ')} Ajuste as vendas antes; o banco vai recusar.</div>}
      {i.posicoes.length > 0 && (
        <div className="tabela-rolavel"><table className="tabela">
          <thead><tr><th>Ativo</th><th className="num">Quantidade</th><th className="num">Custo</th><th className="num">Resultado realizado</th></tr></thead>
          <tbody>{i.posicoes.map((p) => (
            <tr key={p.ticker}><td><strong>{p.ticker}</strong></td><td className="num">{qtd(p.qtdAntes)} → {qtd(p.qtdDepois)}</td>
              <td className="num">{brl(p.custoAntes)} → {brl(p.custoDepois)}</td><td className="num">{brl(p.realizadoAntes)} → {brl(p.realizadoDepois)}</td></tr>
          ))}</tbody>
        </table></div>
      )}
      <ul className="lista-motivos">
        {i.proventos.map((p) => <li key={p.id}>Provento de {p.ticker} (data-com {dataBr(p.dataCom)}): quantidade com direito passa de {qtd(p.antes)} para {qtd(p.depois)}. Confira o valor.</li>)}
        {i.eventos.map((e) => <li key={e.id}>Evento de {e.ticker} em {dataBr(e.dataCom)} passa a valer sobre outra quantidade.</li>)}
        {i.transferencias.map((t) => <li key={t.id}>Transferência de {t.ticker} em {dataBr(t.data)} pode ficar acima da custódia.</li>)}
        {i.competencias.length > 0 && <li>IR: muda a apuração de {i.competencias.map((c) => c.split('-').reverse().join('/')).join(', ')}. DARFs e relatórios desses meses precisam ser conferidos.</li>}
        {nada && <li>Nada será removido.</li>}
      </ul>
      <p className="suave">Ao confirmar, o banco confere de novo, na mesma transação, se a carteira mudou desde esta prévia.</p>
      <div className="acoes">
        <button className="btn-secundario" onClick={onCancelar}>Cancelar</button>
        <button className="perigo" disabled={ocupado || i.bloqueios.length > 0} onClick={onConfirmar}>{ocupado ? 'Revertendo…' : 'Confirmar reversão'}</button>
      </div>
    </section>
  )
}

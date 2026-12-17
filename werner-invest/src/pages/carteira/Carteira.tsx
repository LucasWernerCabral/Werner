import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import Big from 'big.js'
import { ROTULO_ATIVO, calcularCarteira, resumirCarteira, validarMudanca, type EventoCorporativo, type Operacao, type Transferencia } from '../../lib/carteira'
import { repositorio, type Carteira as TCarteira, type NovaOperacao } from '../../lib/repositorioCarteira'
import { brl, brl4, dataBr, qtd } from '../../lib/formato'
import { FormOperacao } from './FormOperacao'
import { Proventos } from './Proventos'
import { Importacoes } from './Importacoes'
import { Eventos } from './Eventos'
import { CadastroAtivos } from './CadastroAtivos'

type Aba = 'geral' | 'ativos' | 'operacoes' | 'eventos' | 'proventos' | 'importacoes'
const ABAS: [Aba, string][] = [['geral', 'Visão geral'], ['ativos', 'Ativos'], ['operacoes', 'Operações'], ['eventos', 'Eventos e custódia'], ['proventos', 'Proventos'], ['importacoes', 'Importações']]

export function Carteira({ abaInicial = 'geral' }: { abaInicial?: Aba }) {
  const [carteiras, setCarteiras] = useState<TCarteira[] | null>(null)
  const [atualId, setAtualId] = useState<string | null>(null)
  const [ops, setOps] = useState<Operacao[]>([])
  const [eventos, setEventos] = useState<EventoCorporativo[]>([])
  const [transferencias, setTransferencias] = useState<Transferencia[]>([])
  const [aba, setAba] = useState<Aba>(abaInicial)
  const [form, setForm] = useState<{ editando: Operacao | null } | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [aviso, setAviso] = useState<string | null>(null)

  useEffect(() => {
    repositorio?.listarCarteiras().then((cs) => { setCarteiras(cs); setAtualId(cs[0]?.id ?? null) })
      .catch((e: Error) => setErro(e.message))
  }, [])

  const recarregar = useCallback(async () => {
    if (!repositorio || !atualId) return
    const [o, e, t] = await Promise.all([repositorio.listarOperacoes(atualId), repositorio.listarEventos(atualId), repositorio.listarTransferencias(atualId)])
    setOps(o); setEventos(e); setTransferencias(t)
  }, [atualId])
  useEffect(() => { recarregar().catch((e: Error) => setErro(e.message)) }, [recarregar])

  const movimentos = useMemo(() => ({ eventos, transferencias }), [eventos, transferencias])
  const calc = useMemo(() => calcularCarteira(ops, movimentos), [ops, movimentos])
  const resumo = useMemo(() => resumirCarteira(calc.posicoes), [calc])

  if (!repositorio) {
    return <div className="alerta atencao">A carteira precisa do Supabase configurado (passo 3 do PASSO-A-PASSO) e da migração 0002 aplicada.</div>
  }
  if (erro) return <div className="alerta critico">Erro ao carregar a carteira: {erro}</div>
  if (!carteiras) return <p className="suave">Carregando…</p>
  if (!atualId) return <CriarCarteira onCriada={(c) => { setCarteiras([c]); setAtualId(c.id) }} />

  async function salvar(op: NovaOperacao) {
    await repositorio!.salvarOperacao(op)
    setForm(null)
    await recarregar()
  }
  const vazia = ops.length === 0 && eventos.length === 0 && transferencias.length === 0
  async function excluirCarteira() {
    const c = carteiras!.find((x) => x.id === atualId)
    if (!c || !window.confirm(`Excluir a carteira "${c.nome}"? Ela está vazia e não pode ser recuperada depois.`)) return
    setAviso(null)
    try {
      await repositorio!.excluirCarteira(c.id)
      const resto = carteiras!.filter((x) => x.id !== c.id)
      setCarteiras(resto); setAtualId(resto[0]?.id ?? null)
    } catch (e) { setAviso((e as Error).message) }
  }
  async function excluir(o: Operacao) {
    const problemas = validarMudanca(ops, ops.filter((x) => x.id !== o.id), movimentos)
    if (problemas.length) { setAviso(problemas[0].mensagem + ' Exclua ou ajuste a venda primeiro.'); return }
    if (!window.confirm(`Excluir ${o.tipo_operacao} de ${qtd(o.quantidade)} ${o.ticker} em ${dataBr(o.data)}?`)) return
    setAviso(null)
    try { await repositorio!.excluirOperacao(o.id); await recarregar() } catch (e) { setAviso((e as Error).message) }
  }

  return (
    <div className="pilha">
      {repositorio.demonstracao && <div className="alerta atencao">Modo demonstração: nada é salvo e os dados somem ao recarregar a página.</div>}

      <div className="barra-carteira">
        {carteiras.length > 1
          ? <select value={atualId} onChange={(e) => setAtualId(e.target.value)} aria-label="Carteira">
              {carteiras.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
            </select>
          : <strong>{carteiras[0].nome}</strong>}
        {vazia && <button className="btn-secundario" onClick={excluirCarteira} title="Disponível só com a carteira vazia">Excluir carteira</button>}
        {aba !== 'proventos' && aba !== 'importacoes' && aba !== 'eventos' && <button className="btn-primario" onClick={() => { setForm({ editando: null }); setAba('operacoes') }}>+ Nova operação</button>}
      </div>

      <nav className="abas" role="tablist">
        {ABAS.map(([k, t]) => <button key={k} role="tab" aria-selected={aba === k} className={aba === k ? 'ativo' : ''} onClick={() => setAba(k)}>{t}</button>)}
      </nav>

      {aba !== 'proventos' && calc.alertas.map((a, i) => <div key={i} className={`alerta ${a.nivel === 'critico' ? 'critico' : 'atencao'}`}>{a.mensagem}</div>)}
      {aviso && <div className="alerta critico" role="alert">{aviso} <button className="link" onClick={() => setAviso(null)}>Fechar</button></div>}

      {aba === 'geral' && (
        <>
          <section className="grade-kpi">
            <Kpi titulo="Custo das posições" valor={brl(resumo.custo)} rodape="inclui taxas de compra" />
            <Kpi titulo="Valor de mercado" valor="—" rodape="sem cotação (Fase 03)" />
            <Kpi titulo="Resultado realizado" valor={brl(resumo.realizado)} rodape="vendas, líquido de custos" sinal={resumo.realizado.toNumber()} />
            <Kpi titulo="Custos pagos" valor={brl(resumo.custos)} rodape="B3, corretagem e outras" />
          </section>
          <div className="grade-2">
            <section className="cartao">
              <h2>Por instituição</h2>
              <Distribuicao itens={Object.entries(resumo.porInstituicao).map(([k, v]) => [k, v.toNumber()])} />
            </section>
            <section className="cartao">
              <h2>Por tipo de ativo</h2>
              <Distribuicao itens={Object.entries(resumo.porTipo).map(([k, v]) => [ROTULO_ATIVO[k as keyof typeof ROTULO_ATIVO], v!.toNumber()])} />
            </section>
          </div>
          <p className="suave">Distribuição pelo custo de aquisição. Valores de mercado entram quando as cotações forem ligadas.</p>
        </>
      )}

      {aba === 'ativos' && (
        <section className="cartao">
          {resumo.abertas.length === 0 ? <Vazio /> : (
            <div className="tabela-rolavel">
              <table className="tabela">
                <thead><tr><th>Ativo</th><th>Tipo</th><th className="num">Qtd.</th><th className="num">Preço médio</th><th className="num">Custo total</th><th>Instituições</th></tr></thead>
                <tbody>
                  {resumo.abertas.map((p) => (
                    <tr key={p.ticker}>
                      <td><strong>{p.ticker}</strong></td><td>{ROTULO_ATIVO[p.tipoAtivo]}</td>
                      <td className="num">{qtd(p.quantidade)}</td><td className="num">{brl4(p.precoMedio)}</td><td className="num">{brl(p.custoTotal)}</td>
                      <td className="suave">{Object.entries(p.porInstituicao).map(([k, v]) => `${k}: ${qtd(v)}`).join(' · ')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
      {aba === 'ativos' && <CadastroAtivos tickers={[...new Set(ops.map((o) => o.ticker))]} />}

      {aba === 'operacoes' && (
        <>
          {form && <FormOperacao key={form.editando?.id ?? 'nova'} carteiraId={atualId} operacoes={ops} movimentos={movimentos} editando={form.editando}
            onSalvar={salvar} onCancelar={() => setForm(null)} />}
          <section className="cartao">
            {ops.length === 0 ? <Vazio /> : (
              <ul className="lista-ops">
                {[...ops].sort((a, b) => (a.data < b.data ? 1 : -1)).map((o) => (
                  <li key={o.id}>
                    <span className={`etiqueta-op ${o.tipo_operacao}`}>{o.tipo_operacao === 'compra' ? 'C' : 'V'}</span>
                    <div className="op-info">
                      <strong>{o.ticker}</strong> <span className="suave">{ROTULO_ATIVO[o.tipo_ativo]} · {o.instituicao}</span>
                      <div className="suave">{dataBr(o.data)} · {qtd(o.quantidade)} × {brl4(new Big(o.preco_unitario))}
                        {' '}· taxa B3 {brl(o.taxa_b3)} {o.origem_taxa_b3 === 'estimada' ? '(estimada)' : '(nota)'}</div>
                    </div>
                    <div className="op-acoes">
                      <button onClick={() => setForm({ editando: o })}>Editar</button>
                      <button className="perigo" onClick={() => excluir(o)}>Excluir</button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}

      {aba === 'eventos' && <Eventos carteiraId={atualId} operacoes={ops} movimentos={movimentos} onAlterado={recarregar} />}
      {aba === 'proventos' && <Proventos carteiraId={atualId} operacoes={ops} movimentos={movimentos} />}
      {aba === 'importacoes' && <Importacoes carteiraId={atualId} operacoes={ops} movimentos={movimentos} onAlterado={recarregar} />}
    </div>
  )
}

function Kpi({ titulo, valor, rodape, sinal }: { titulo: string; valor: string; rodape: string; sinal?: number }) {
  const cor = sinal === undefined || sinal === 0 ? '' : sinal > 0 ? ' positivo' : ' negativo'
  return (
    <div className="cartao kpi">
      <span className="kpi-titulo">{titulo}</span>
      <strong className={'kpi-valor' + cor}>{valor}</strong>
      <span className="kpi-rodape">{rodape}</span>
    </div>
  )
}

function Distribuicao({ itens }: { itens: [string, number][] }) {
  const total = itens.reduce((s, [, v]) => s + v, 0)
  if (!total) return <p className="suave">Sem posições abertas.</p>
  return (
    <ul className="barras">
      {itens.sort((a, b) => b[1] - a[1]).map(([k, v]) => (
        <li key={k}>
          <div className="barra-rotulo"><span>{k}</span><strong>{brl(v)} · {((v / total) * 100).toFixed(1).replace('.', ',')}%</strong></div>
          <div className="barra"><div style={{ width: `${(v / total) * 100}%` }} /></div>
        </li>
      ))}
    </ul>
  )
}

const Vazio = () => <p className="suave">Nenhuma operação cadastrada. Use “+ Nova operação” para registrar sua primeira compra.</p>

function CriarCarteira({ onCriada }: { onCriada: (c: TCarteira) => void }) {
  const [nome, setNome] = useState('Carteira principal')
  const [erro, setErro] = useState<string | null>(null)
  async function criar(e: FormEvent) {
    e.preventDefault()
    try { onCriada(await repositorio!.criarCarteira(nome.trim() || 'Carteira principal')) } catch (x) { setErro((x as Error).message) }
  }
  return (
    <form className="cartao em-breve" onSubmit={criar}>
      <h2>Crie sua carteira</h2>
      <p className="suave">Uma carteira pode reunir operações de várias instituições (Banco Inter, Clear e outras).</p>
      <label className="campo-linha centro">Nome<input value={nome} onChange={(e) => setNome(e.target.value)} maxLength={60} /></label>
      {erro && <div className="alerta critico">{erro}</div>}
      <button className="btn-primario">Criar carteira</button>
    </form>
  )
}

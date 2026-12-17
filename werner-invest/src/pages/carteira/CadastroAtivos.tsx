/**
 * Cadastro de ativos e emissores (v0.5.0): liga o código de negociação à empresa pagadora (CNPJ validado).
 * Usado para identificar a mesma pessoa jurídica no limite mensal de dividendos (D-027).
 */
import type { ClasseEtf } from '../../lib/apuracaoIR'
import { useEffect, useState, type FormEvent } from 'react'
import { ROTULO_ATIVO, normTicker, sugerirTipoAtivo, type TipoAtivo } from '../../lib/carteira'
import { cnpjValido, normCnpj } from '../../lib/proventos'
import { repositorio, type AtivoCadastro } from '../../lib/repositorioCarteira'

const mascaraCnpj = (c: string) => (c.length === 14 ? `${c.slice(0, 2)}.${c.slice(2, 5)}.${c.slice(5, 8)}/${c.slice(8, 12)}-${c.slice(12)}` : c)

export function CadastroAtivos({ tickers }: { tickers: string[] }) {
  const [lista, setLista] = useState<AtivoCadastro[] | null>(null)
  const [editando, setEditando] = useState<string | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const repo = repositorio!
  const carregar = () => repo.listarAtivosCadastro().then(setLista).catch((e: Error) => setErro(e.message))
  useEffect(() => { carregar() }, []) // eslint-disable-line react-hooks/exhaustive-deps

  if (!lista) return null
  const porTicker = new Map(lista.map((a) => [a.ticker, a]))
  const todos = [...new Set([...tickers, ...lista.map((a) => a.ticker)])].sort()

  return (
    <section className="cartao">
      <h2>Cadastro dos ativos</h2>
      <p className="suave">Informe a empresa pagadora (CNPJ) de cada ação. É assim que o sistema sabe quais dividendos vêm da mesma empresa
        para o limite de R$ 50 mil por mês; o código parecido (ITSA3/ITSA4) não basta.</p>
      {erro && <div className="alerta critico">{erro}</div>}
      <ul className="lista-ops">
        {todos.map((t) => {
          const a = porTicker.get(t)
          return (
            <li key={t}>
              {editando === t ? (
                <FormAtivo ticker={t} atual={a} onCancelar={() => setEditando(null)}
                  onSalvo={async () => { setEditando(null); await carregar() }} />
              ) : (
                <>
                  <div className="op-info">
                    <strong>{t}</strong> <span className="suave">{a ? ROTULO_ATIVO[a.tipo_ativo] : ROTULO_ATIVO[sugerirTipoAtivo(t)]}</span>
                    <div className="suave">{a?.emissor ? `${a.emissor.razao_social} · CNPJ ${mascaraCnpj(a.emissor.cnpj)}` : 'Empresa pagadora não informada'}</div>
                    {(a?.tipo_ativo ?? sugerirTipoAtivo(t)) === 'etf' && <div className={a?.classe_etf ? 'suave' : 'pendencia'}>
                      {a?.classe_etf === 'renda_fixa' ? 'ETF de renda fixa' : a?.classe_etf === 'renda_variavel' ? 'ETF de renda variável' : '⚠ Classe do ETF não informada (a apuração de IR fica incompleta)'}</div>}
                  </div>
                  <div className="op-acoes"><button onClick={() => setEditando(t)}>{a?.emissor ? 'Editar' : 'Informar CNPJ'}</button></div>
                </>
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}

function FormAtivo({ ticker, atual, onSalvo, onCancelar }: { ticker: string; atual?: AtivoCadastro; onSalvo: () => Promise<void>; onCancelar: () => void }) {
  const [tipo, setTipo] = useState<TipoAtivo>(atual?.tipo_ativo ?? sugerirTipoAtivo(ticker))
  const [cnpj, setCnpj] = useState(atual?.emissor ? mascaraCnpj(atual.emissor.cnpj) : '')
  const [razao, setRazao] = useState(atual?.emissor?.razao_social ?? '')
  const [classe, setClasse] = useState<ClasseEtf | ''>(atual?.classe_etf ?? '')
  const [unit, setUnit] = useState<'' | 'sim' | 'nao'>(atual?.unit == null ? '' : atual.unit ? 'sim' : 'nao')
  const [erro, setErro] = useState<string | null>(null)

  async function enviar(e: FormEvent) {
    e.preventDefault(); setErro(null)
    if (cnpj.trim() && !cnpjValido(cnpj)) return setErro('CNPJ inválido (confira os dígitos).')
    if (cnpj.trim() && razao.trim().length < 2) return setErro('Informe a razão social.')
    try {
      await repositorio!.salvarAtivoCadastro({ ticker: normTicker(ticker), tipo_ativo: tipo, classe_etf: tipo === 'etf' && classe ? classe : null, unit: tipo === 'acao' && unit ? unit === 'sim' : null, cnpj: cnpj.trim() ? normCnpj(cnpj) : null, razao_social: razao.trim() || null })
      await onSalvo()
    } catch (x) { setErro((x as Error).message) }
  }
  return (
    <form className="form-inline" onSubmit={enviar}>
      <strong>{ticker}</strong>
      <select value={tipo} onChange={(x) => setTipo(x.target.value as TipoAtivo)} aria-label="Tipo de ativo">
        {Object.entries(ROTULO_ATIVO).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
      </select>
      {tipo === 'etf' && (
        <select value={classe} onChange={(x) => setClasse(x.target.value as ClasseEtf | '')} aria-label="Classe do ETF">
          <option value="">Classe do ETF…</option><option value="renda_variavel">Renda variável</option><option value="renda_fixa">Renda fixa</option>
        </select>
      )}
      {tipo === 'acao' && (
        <select value={unit} onChange={(x) => setUnit(x.target.value as '' | 'sim' | 'nao')} aria-label="É unit?">
          <option value="">Unit? (não informado)</option><option value="sim">É unit</option><option value="nao">Não é unit</option>
        </select>
      )}
      <input value={cnpj} maxLength={18} placeholder="CNPJ da empresa" aria-label="CNPJ" onChange={(x) => setCnpj(x.target.value)} />
      <input value={razao} maxLength={200} placeholder="Razão social" aria-label="Razão social" onChange={(x) => setRazao(x.target.value)} />
      <button className="btn-primario">Salvar</button>
      <button type="button" className="btn-secundario" onClick={onCancelar}>Cancelar</button>
      {erro && <div className="alerta critico largo">{erro}</div>}
    </form>
  )
}

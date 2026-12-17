/**
 * Aposentadoria (v0.19.0, pedido do Lucas): importar as contribuições ao INSS (extrato CNIS), escolher a renda desejada,
 * comparar formas de contribuir e achar a regra mais vantajosa ("pulo do gato"); previdência privada como complemento.
 * Simulação consultiva: não substitui o Meu INSS nem um advogado previdenciário. Implementação: Claude · validar com o ChatGPT.
 */
import { useEffect, useMemo, useState } from 'react'
import { repositorioAposentadoria as repo, type ContribuicaoSalva, type PerfilAposentadoria, type PlanoPrevidencia } from '../lib/repositorioAposentadoria'
import {
  ROTULO_CATEGORIA, ROTULO_REGRA, SALARIO_MINIMO, TETO_INSS, complemento, consolidar, custoMensal, dicas, lerCnis, mesBr, mesIdx, salarioParaRenda, simular,
  type CategoriaPlano, type Cenario, type Contribuicao, type Inpc,
} from '../lib/aposentadoria'
import { textoDoPdf } from '../lib/lerPdf'

const brl = (v: number | null | undefined) => (v === null || v === undefined ? '—' : v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }))
const brl0 = (v: number) => 'R$ ' + Math.round(v).toLocaleString('pt-BR')
const anosMeses = (m: number) => `${Math.floor(m / 12)} anos${m % 12 ? ` e ${m % 12} ${m % 12 === 1 ? 'mês' : 'meses'}` : ''}`
const numero = (s: string) => { const n = Number(s.replace(/\./g, '').replace(',', '.')); return s.trim() && Number.isFinite(n) ? n : null }
const hojeMes = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}` }

type Estrategia = { id: string; titulo: string; cenario: Cenario }

export function Aposentadoria() {
  const [perfil, setPerfil] = useState<PerfilAposentadoria | null>(null)
  const [contribs, setContribs] = useState<ContribuicaoSalva[]>([])
  const [planos, setPlanos] = useState<PlanoPrevidencia[]>([])
  const [inpc, setInpc] = useState<Inpc[]>([])
  const [erro, setErro] = useState<string | null>(null)
  const [aviso, setAviso] = useState<string | null>(null)
  const [erroPerfil, setErroPerfil] = useState<string | null>(null)
  const [versao, setVersao] = useState(0)

  useEffect(() => {
    if (!repo) return
    Promise.all([repo.obterPerfil(), repo.listarContribuicoes(), repo.listarPlanos(), repo.carregarInpc()])
      .then(([p, c, pl, i]) => { setPerfil(p); setContribs(c); setPlanos(pl); setInpc(i) })
      .catch((e: Error) => setErro(e.message))
  }, [versao])

  const historico = useMemo(() => consolidar(contribs, inpc), [contribs, inpc])
  const hoje = hojeMes()
  const pronto = !!perfil?.nascimento && !!perfil?.sexo

  const estrategias = useMemo<Estrategia[]>(() => {
    if (!perfil?.nascimento || !perfil.sexo) return []
    const base = { nascimento: perfil.nascimento, sexo: perfil.sexo, historico, hoje }
    const lista: Estrategia[] = [
      { id: 'atual', titulo: `Seu plano: ${ROTULO_CATEGORIA[perfil.plano_categoria]}${perfil.plano_categoria === 'clt' || perfil.plano_categoria === 'individual' ? ` sobre ${brl0(Math.max(perfil.plano_salario ?? SALARIO_MINIMO, SALARIO_MINIMO))}` : ''}`,
        cenario: simular({ ...base, categoria: perfil.plano_categoria, salario: perfil.plano_salario }) },
      { id: 'minimo', titulo: 'Pagar só o mínimo (20% de 1 salário mínimo)', cenario: simular({ ...base, categoria: 'individual', salario: SALARIO_MINIMO }) },
      { id: 'simplificado', titulo: 'Plano simplificado (11% do mínimo)', cenario: simular({ ...base, categoria: 'simplificado', salario: null }) },
      { id: 'teto', titulo: `Contribuir sobre o teto (${brl0(TETO_INSS)})`, cenario: simular({ ...base, categoria: 'individual', salario: TETO_INSS }) },
      { id: 'parar', titulo: 'Parar de contribuir agora', cenario: simular({ ...base, categoria: 'nenhum', salario: null }) },
    ]
    if (perfil.renda_desejada && perfil.renda_desejada > SALARIO_MINIMO) {
      const r = salarioParaRenda(base, perfil.renda_desejada)
      if (r) lista.splice(1, 0, { id: 'renda', titulo: `Para receber ${brl0(perfil.renda_desejada)}: contribuir sobre ${brl0(r.salario)}`, cenario: r.cenario })
    }
    return lista
  }, [perfil, historico, hoje])

  /** Mais vantajosa: chega na renda desejada mais cedo e, empatando, gastando menos; sem renda alvo, a mais cedo com maior benefício. */
  const melhor = useMemo(() => {
    const ok = estrategias.filter((e) => e.cenario.melhor)
    const alvo = perfil?.renda_desejada ?? 0
    const atinge = ok.filter((e) => (e.cenario.melhor!.beneficio ?? 0) >= alvo - 0.5)
    const ord = (a: Estrategia, b: Estrategia) => a.cenario.melhor!.mes! - b.cenario.melhor!.mes! || (a.cenario.custoAte ?? 0) - (b.cenario.custoAte ?? 0)
    if (atinge.length) return [...atinge].sort(ord)[0]
    return [...ok].sort((a, b) => (b.cenario.melhor!.beneficio ?? 0) - (a.cenario.melhor!.beneficio ?? 0) || ord(a, b))[0] ?? null
  }, [estrategias, perfil])

  if (!repo) return <div className="alerta atencao">A aposentadoria precisa do Supabase configurado.</div>
  if (erro) return <div className="alerta critico">Erro: {erro}</div>
  if (!perfil) return <p className="suave">Carregando…</p>

  async function salvarPerfil(p: Partial<PerfilAposentadoria>) {
    setPerfil((x) => (x ? { ...x, ...p } : x))
    setErroPerfil(null)
    try { await repo!.salvarPerfil(p) } catch (e) { setErroPerfil(`Não consegui salvar: ${(e as Error).message}`) }
  }

  const atual = estrategias.find((e) => e.id === 'atual')?.cenario
  const dicasLista = atual ? dicas(historico, melhor?.cenario ?? atual, perfil.sexo ?? 'M') : []

  return (
    <div className="pilha aposentadoria">
      <div className="alerta info pequeno"><strong>Simulação</strong> pelas regras da reforma da Previdência (EC 103/2019) e valores de 2026 (salário mínimo {brl(SALARIO_MINIMO)}, teto {brl(TETO_INSS)}).
        Valores em reais de hoje. Não substitui a contagem oficial do INSS: antes de pedir a aposentadoria ou mudar a forma de contribuir, confira no Meu INSS ou com um advogado previdenciário.</div>
      {aviso && <div className="alerta sucesso pequeno">{aviso}</div>}

      <section className="cartao pilha">
        <h2>Seus dados</h2>
        {erroPerfil && <div className="alerta atencao pequeno">{erroPerfil}</div>}
        <div className="grade-form">
          <label>Data de nascimento
            <CampoData valor={perfil.nascimento} aoMudar={(v) => void salvarPerfil({ nascimento: v })} /></label>
          <label>Sexo (as regras do INSS são diferentes)
            <select value={perfil.sexo ?? ''} onChange={(e) => void salvarPerfil({ sexo: (e.target.value || null) as PerfilAposentadoria['sexo'] })}>
              <option value="">Escolha</option><option value="M">Masculino</option><option value="F">Feminino</option></select></label>
          <label>Com quanto quer se aposentar (R$ por mês, em valores de hoje)
            <CampoNumero valor={perfil.renda_desejada} aoMudar={(v) => void salvarPerfil({ renda_desejada: v === null ? null : Math.min(Math.max(v, 0), 1_000_000) })} /></label>
          <label>Como vai contribuir daqui para frente
            <select value={perfil.plano_categoria} onChange={(e) => void salvarPerfil({ plano_categoria: e.target.value as CategoriaPlano })}>
              {(Object.keys(ROTULO_CATEGORIA) as CategoriaPlano[]).map((c) => <option key={c} value={c}>{ROTULO_CATEGORIA[c]}</option>)}</select></label>
          {(perfil.plano_categoria === 'clt' || perfil.plano_categoria === 'individual') && (
            <label>{perfil.plano_categoria === 'clt' ? 'Salário bruto mensal (R$)' : 'Valor sobre o qual vai contribuir (R$)'}
              <CampoNumero valor={perfil.plano_salario} aoMudar={(v) => void salvarPerfil({ plano_salario: v === null ? null : Math.min(Math.max(v, 0), 1_000_000) })} />
              <span className="pequeno suave">Desconto do INSS: {brl(custoMensal(perfil.plano_categoria, perfil.plano_salario ?? SALARIO_MINIMO))} por mês.</span></label>
          )}
        </div>
      </section>

      <Contribuicoes contribs={contribs} historico={historico} semInpc={historico.semInpc && contribs.some((c) => !c.corrigido)}
        aoMudar={(msg) => { setAviso(msg); setVersao((v) => v + 1) }} aoErro={setErro} />

      {!pronto ? <section className="cartao"><p>Preencha a data de nascimento e o sexo para ver a simulação.</p></section> : (
        <>
          {melhor?.cenario.melhor && (
            <section className="cartao pilha aposentadoria-destaque">
              <span className="pequeno suave">Caminho mais vantajoso para você</span>
              <p className="aposentadoria-grande">Aposentadoria em <strong>{mesBr(melhor.cenario.melhor.mes!)}</strong>, aos <strong>{melhor.cenario.melhor.idadeAnos} anos</strong>,
                recebendo cerca de <strong>{brl(melhor.cenario.melhor.beneficio)}</strong> por mês.</p>
              <p className="pequeno">{melhor.titulo}. Regra: {ROTULO_REGRA[melhor.cenario.melhor.regra].nome.toLowerCase()} ({ROTULO_REGRA[melhor.cenario.melhor.regra].resumo(perfil.sexo!)}).
                {melhor.cenario.custoMensal > 0 && <> Custo: {brl(melhor.cenario.custoMensal)} por mês, {brl0(melhor.cenario.custoAte ?? 0)} até lá.</>}</p>
              {perfil.renda_desejada && (melhor.cenario.melhor.beneficio ?? 0) < perfil.renda_desejada - 0.5 &&
                <div className="alerta atencao pequeno">Pelo INSS não dá para chegar a {brl(perfil.renda_desejada)}: o máximo é o teto ({brl(TETO_INSS)}) e depende do tempo e da média. O que faltar vem da previdência privada e dos investimentos (abaixo).</div>}
            </section>
          )}

          <section className="cartao pilha">
            <h2>Comparação das formas de contribuir</h2>
            <div className="tabela-rolavel">
              <table className="tabela pequeno">
                <thead><tr><th>Estratégia</th><th>Quando</th><th>Idade</th><th>Regra</th><th>Benefício (hoje)</th><th>Custo por mês</th><th>Total até lá</th></tr></thead>
                <tbody>{estrategias.map((e) => {
                  const m = e.cenario.melhor
                  return <tr key={e.id} className={e === melhor ? 'linha-destaque' : undefined}>
                    <td>{e === melhor && <span className="etiqueta">mais vantajosa</span>} {e.titulo}</td>
                    <td>{m ? mesBr(m.mes!) : 'não alcança'}</td><td>{m?.idadeAnos ?? '—'}</td><td>{m ? ROTULO_REGRA[m.regra].nome : '—'}</td>
                    <td>{brl(m?.beneficio)}</td><td>{brl(e.cenario.custoMensal)}</td><td>{e.cenario.custoAte !== null ? brl0(e.cenario.custoAte) : '—'}</td></tr>
                })}</tbody>
              </table>
            </div>
            <p className="pequeno suave">Custos do próprio bolso (na carteira assinada, o desconto do salário; a empresa paga a parte dela à parte). "Total até lá" soma as contribuições futuras, sem juros.</p>
          </section>

          {atual && (
            <section className="cartao pilha">
              <h2>Todas as regras, com o seu plano atual</h2>
              <div className="tabela-rolavel">
                <table className="tabela pequeno">
                  <thead><tr><th>Regra</th><th>Quando</th><th>Idade</th><th>Tempo</th><th>Média</th><th>Percentual</th><th>Benefício</th></tr></thead>
                  <tbody>{atual.regras.map((r) => (
                    <tr key={r.regra}><td><strong>{ROTULO_REGRA[r.regra].nome}</strong><br /><span className="suave">{ROTULO_REGRA[r.regra].resumo(perfil.sexo!)}</span></td>
                      {r.mes === null ? <td colSpan={6} className="suave">{r.motivo ?? 'Não se aplica.'}</td> : <>
                        <td>{mesBr(r.mes)}</td><td>{r.idadeAnos}</td><td>{anosMeses(r.tempoMeses ?? 0)}</td><td>{brl(r.media)}</td><td>{r.coef ? `${r.coef}%` : '—'}</td>
                        <td>{r.beneficio !== null ? brl(r.beneficio) : <span className="suave">{r.motivo}</span>}{r.descartados > 0 && <><br /><span className="suave">com descarte de {r.descartados} meses</span></>}</td></>}
                    </tr>))}</tbody>
                </table>
              </div>
            </section>
          )}

          <section className="cartao pilha">
            <h2>"Pulo do gato": o que pode encurtar o tempo ou aumentar o valor</h2>
            <ul className="aposentadoria-dicas">{dicasLista.map((d) => (
              <li key={d.titulo}><strong>{d.titulo}</strong>{d.ganho && <span className="etiqueta">{d.ganho}</span>}<span className="pequeno">{d.texto}</span></li>))}</ul>
          </section>

          <Previdencia planos={planos} perfil={perfil} cenario={melhor?.cenario ?? null}
            aoMudar={() => setVersao((v) => v + 1)} aoErro={setErro} aoSalvarPerfil={salvarPerfil} />
        </>
      )}
    </div>
  )
}

/** Data de nascimento: só grava quando a data está completa e plausível (o campo muda a cada dígito do ano). */
function CampoData({ valor, aoMudar }: { valor: string | null; aoMudar: (v: string | null) => void }) {
  const [txt, setTxt] = useState(valor ?? '')
  const [invalida, setInvalida] = useState(false)
  const valida = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && Number(v.slice(0, 4)) >= 1930 && Number(v.slice(0, 4)) <= 2015
  return <>
    <input type="date" min="1930-01-01" max="2015-12-31" value={txt}
      onChange={(e) => { const v = e.target.value; setTxt(v); if (valida(v)) { setInvalida(false); if (v !== valor) aoMudar(v) } }}
      onBlur={() => setInvalida(!!txt && !valida(txt))} />
    {invalida && <span className="pequeno" style={{ color: 'var(--critico)' }}>Confira a data (ano entre 1930 e 2015).</span>}
  </>
}

function CampoNumero({ valor, aoMudar }: { valor: number | null; aoMudar: (v: number | null) => void }) {
  const [txt, setTxt] = useState(valor === null ? '' : String(valor).replace('.', ','))
  return <input inputMode="decimal" value={txt} onChange={(e) => setTxt(e.target.value)} onBlur={() => aoMudar(numero(txt))} />
}

function Contribuicoes({ contribs, historico, semInpc, aoMudar, aoErro }: {
  contribs: ContribuicaoSalva[]; historico: ReturnType<typeof consolidar>; semInpc: boolean; aoMudar: (msg: string) => void; aoErro: (e: string) => void
}) {
  const [texto, setTexto] = useState('')
  const [lido, setLido] = useState<Contribuicao[] | null>(null)
  const [lendo, setLendo] = useState(false)
  const [manual, setManual] = useState({ de: '', ate: '', valor: '', simplificado: false })
  const [confirmaApagar, setConfirmaApagar] = useState(false)
  const [erroArquivo, setErroArquivo] = useState<string | null>(null)

  async function arquivo(f: File | undefined) {
    if (!f) return
    setLendo(true); setErroArquivo(null); setLido(null)
    try { const t = f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf') ? await textoDoPdf(f) : await f.text(); setTexto(t); setLido(lerCnis(t).contribuicoes) }
    catch (e) { setErroArquivo(`Não consegui ler o arquivo (${(e as Error).message}). Tente de novo ou cole o texto do extrato no campo abaixo.`) } finally { setLendo(false) }
  }
  async function importar() {
    if (!lido?.length || !repo) return
    try { await repo.substituirContribuicoes('cnis', lido); setLido(null); setTexto(''); aoMudar(`${lido.length} meses importados do extrato CNIS.`) } catch (e) { aoErro((e as Error).message) }
  }
  async function adicionarManual() {
    if (!repo || !/^\d{4}-\d{2}$/.test(manual.de) || !/^\d{4}-\d{2}$/.test(manual.ate || manual.de)) return
    const v = numero(manual.valor); if (v === null || v <= 0) return
    const novos: Contribuicao[] = []
    for (let i = mesIdx(manual.de); i <= mesIdx(manual.ate || manual.de); i++)
      novos.push({ competencia: `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}`, valor: v, corrigido: true, categoria: manual.simplificado ? 'simplificado' : 'normal' })
    const ja = contribs.filter((c) => c.origem === 'manual' && !novos.some((n) => n.competencia === c.competencia))
    try { await repo.substituirContribuicoes('manual', [...ja, ...novos]); setManual({ de: '', ate: '', valor: '', simplificado: false }); aoMudar(`${novos.length} meses lançados à mão.`) } catch (e) { aoErro((e as Error).message) }
  }

  const deCnis = contribs.filter((c) => c.origem === 'cnis').length
  const deManual = contribs.filter((c) => c.origem === 'manual').length
  return (
    <section className="cartao pilha">
      <h2>Suas contribuições ao INSS</h2>
      {contribs.length === 0 ? <p className="pequeno">Nenhuma contribuição ainda. Importe o extrato do INSS (é o jeito mais completo) ou lance períodos à mão.</p> : (
        <dl className="lista-def pequeno">
          <div><dt>Tempo que conta</dt><dd>{anosMeses(historico.meses.size)}</dd></div>
          <div><dt>Período</dt><dd>{historico.primeiro !== null ? `${mesBr(historico.primeiro)} a ${mesBr(historico.ultimo!)}` : '—'}</dd></div>
          <div><dt>Do extrato / lançados à mão</dt><dd>{deCnis} / {deManual} meses</dd></div>
          {historico.abaixoMinimo.length > 0 && <div><dt>Abaixo do mínimo (não contam)</dt><dd>{historico.abaixoMinimo.length} meses</dd></div>}
          {historico.lacunas.length > 0 && <div><dt>Períodos sem contribuição no meio</dt><dd>{historico.lacunas.length}</dd></div>}
        </dl>
      )}
      {semInpc && <div className="alerta atencao pequeno">O índice de correção (INPC) ainda não foi carregado: os valores antigos estão sem correção e a média sai menor do que a real.</div>}
      <details open={contribs.length === 0}>
        <summary><strong>Importar o extrato do INSS (CNIS)</strong></summary>
        <ol className="pequeno">
          <li>No app ou site <strong>Meu INSS</strong>, entre com a conta gov.br.</li>
          <li>Abra <strong>Extrato de Contribuição (CNIS)</strong> e baixe o PDF completo (com as remunerações).</li>
          <li>Escolha o arquivo aqui. Ele é lido no seu aparelho; só os meses e valores são guardados, na sua conta protegida.</li>
        </ol>
        <div className="form-inline">
          <input type="file" accept="application/pdf,.pdf,.txt,text/plain" aria-label="Arquivo do extrato CNIS" onChange={(e) => void arquivo(e.target.files?.[0])} />
        </div>
        <label className="pequeno">Ou cole aqui o texto do extrato
          <textarea rows={4} value={texto} onChange={(e) => { setTexto(e.target.value); setLido(e.target.value.trim() ? lerCnis(e.target.value).contribuicoes : null) }} /></label>
        {lendo && <p className="pequeno suave">Lendo o arquivo…</p>}
        {erroArquivo && <div className="alerta atencao pequeno">{erroArquivo}</div>}
        {lido && (lido.length === 0 ? <div className="alerta atencao pequeno">Não encontrei meses com valores (formato "MM/AAAA 1.234,56"). Confira se o PDF tem as remunerações.</div> : (
          <div className="pilha">
            <p className="pequeno">Encontrei <strong>{lido.length} meses</strong>{lido.some((c) => c.categoria === 'simplificado') ? ` (${lido.filter((c) => c.categoria === 'simplificado').length} só de MEI ou plano simplificado)` : ''}, de {mesBr(mesIdx(lido[0].competencia))} a {mesBr(mesIdx(lido[lido.length - 1].competencia))}. Confira alguns:
              {' '}{lido.slice(-3).map((c) => `${mesBr(mesIdx(c.competencia))}: ${brl(c.valor)}`).join(' · ')}.</p>
            <div className="acoes esquerda"><button className="btn-primario" onClick={() => void importar()}>{deCnis ? 'Substituir o extrato anterior' : 'Importar'}</button></div>
          </div>
        ))}
      </details>
      <details>
        <summary><strong>Lançar um período à mão</strong></summary>
        <p className="pequeno suave">Para períodos que não aparecem no extrato. Informe o valor em reais de hoje (por exemplo, o salário atualizado daquela época).</p>
        <div className="grade-form">
          <label>De (mês)<input type="month" value={manual.de} onChange={(e) => setManual({ ...manual, de: e.target.value })} /></label>
          <label>Até (mês)<input type="month" value={manual.ate} onChange={(e) => setManual({ ...manual, ate: e.target.value })} /></label>
          <label>Salário de contribuição (R$ de hoje)<input inputMode="decimal" value={manual.valor} onChange={(e) => setManual({ ...manual, valor: e.target.value })} /></label>
          <label className="check largo"><input type="checkbox" checked={manual.simplificado} onChange={(e) => setManual({ ...manual, simplificado: e.target.checked })} /> Pago pelo plano simplificado (11%) ou MEI</label>
        </div>
        <div className="acoes esquerda"><button className="btn-secundario" onClick={() => void adicionarManual()}>Adicionar período</button></div>
      </details>
      {contribs.length > 0 && <div className="acoes esquerda">
        {confirmaApagar ? <>
          <span className="pequeno">Apagar todas as contribuições guardadas? Não dá para desfazer (é só importar de novo).</span>
          <button className="btn-secundario" onClick={() => void repo!.excluirContribuicoes().then(() => { setConfirmaApagar(false); aoMudar('Contribuições apagadas.') }).catch((e: Error) => aoErro(e.message))}>Apagar tudo</button>
          <button className="btn-link" onClick={() => setConfirmaApagar(false)}>Cancelar</button></>
          : <button className="btn-link" onClick={() => setConfirmaApagar(true)}>Apagar contribuições</button>}
      </div>}
    </section>
  )
}

const PLANO_VAZIO = { nome: '', instituicao: '', tipo: 'PGBL' as PlanoPrevidencia['tipo'], tributacao: 'regressiva' as PlanoPrevidencia['tributacao'], saldo: '', contribuicao: '', taxa: '' }

function Previdencia({ planos, perfil, cenario, aoMudar, aoErro, aoSalvarPerfil }: {
  planos: PlanoPrevidencia[]; perfil: PerfilAposentadoria; cenario: Cenario | null; aoMudar: () => void; aoErro: (e: string) => void; aoSalvarPerfil: (p: Partial<PerfilAposentadoria>) => Promise<void>
}) {
  const [f, setF] = useState(PLANO_VAZIO)
  const [editando, setEditando] = useState<string | null>(null)
  const saldo = planos.reduce((a, p) => a + p.saldo, 0)
  const aporte = planos.reduce((a, p) => a + p.contribuicao_mensal, 0)
  const m = cenario?.melhor
  const nasc = perfil.nascimento ? mesIdx(perfil.nascimento.slice(0, 7)) : null
  const comp = m && nasc !== null && perfil.renda_desejada
    ? complemento(perfil.renda_desejada - (m.beneficio ?? 0), m.mes! - mesIdx(hojeMes()), Math.max(12, (perfil.idade_fim * 12) - (m.mes! - nasc)), saldo, aporte, perfil.retorno_real_pct)
    : null

  async function salvar() {
    if (!repo || !f.nome.trim()) return
    try {
      await repo.salvarPlano({ id: editando ?? undefined, nome: f.nome.trim(), instituicao: f.instituicao.trim() || null, tipo: f.tipo, tributacao: f.tributacao,
        saldo: numero(f.saldo) ?? 0, data_saldo: new Date().toISOString().slice(0, 10), contribuicao_mensal: numero(f.contribuicao) ?? 0, taxa_adm_pct: numero(f.taxa), observacao: null })
      setF(PLANO_VAZIO); setEditando(null); aoMudar()
    } catch (e) { aoErro((e as Error).message) }
  }

  return (
    <section className="cartao pilha">
      <h2>Previdência privada e complemento da renda</h2>
      {planos.length > 0 && (
        <div className="tabela-rolavel">
          <table className="tabela pequeno">
            <thead><tr><th>Plano</th><th>Tipo</th><th>Tabela de IR</th><th>Saldo</th><th>Por mês</th><th>Taxa adm.</th><th></th></tr></thead>
            <tbody>{planos.map((p) => (
              <tr key={p.id}><td>{p.nome}{p.instituicao && <span className="suave"> · {p.instituicao}</span>}</td><td>{p.tipo === 'fundo_pensao' ? 'Fundo de pensão' : p.tipo}</td>
                <td>{p.tributacao}</td><td>{brl(p.saldo)}</td><td>{brl(p.contribuicao_mensal)}</td><td>{p.taxa_adm_pct !== null ? `${p.taxa_adm_pct.toLocaleString('pt-BR')}% a.a.` : '—'}</td>
                <td><button className="btn-link" onClick={() => { setEditando(p.id); setF({ nome: p.nome, instituicao: p.instituicao ?? '', tipo: p.tipo, tributacao: p.tributacao, saldo: String(p.saldo).replace('.', ','), contribuicao: String(p.contribuicao_mensal).replace('.', ','), taxa: p.taxa_adm_pct === null ? '' : String(p.taxa_adm_pct).replace('.', ',') }) }}>Editar</button>
                  <button className="btn-link" onClick={() => void repo!.excluirPlano(p.id).then(aoMudar).catch((e: Error) => aoErro(e.message))}>Excluir</button></td></tr>))}
              <tr><td><strong>Total</strong></td><td /><td /><td><strong>{brl(saldo)}</strong></td><td><strong>{brl(aporte)}</strong></td><td /><td /></tr>
            </tbody>
          </table>
        </div>
      )}
      <details open={planos.length === 0 || editando !== null}>
        <summary><strong>{editando ? 'Editar plano' : 'Adicionar plano de previdência'}</strong></summary>
        <div className="grade-form">
          <label>Nome do plano<input value={f.nome} maxLength={80} onChange={(e) => setF({ ...f, nome: e.target.value })} /></label>
          <label>Instituição<input value={f.instituicao} maxLength={60} onChange={(e) => setF({ ...f, instituicao: e.target.value })} /></label>
          <label>Tipo<select value={f.tipo} onChange={(e) => setF({ ...f, tipo: e.target.value as PlanoPrevidencia['tipo'] })}>
            <option value="PGBL">PGBL</option><option value="VGBL">VGBL</option><option value="fundo_pensao">Fundo de pensão</option><option value="outro">Outro</option></select></label>
          <label>Tabela de imposto<select value={f.tributacao} onChange={(e) => setF({ ...f, tributacao: e.target.value as PlanoPrevidencia['tributacao'] })}>
            <option value="regressiva">Regressiva (cai até 10% depois de 10 anos)</option><option value="progressiva">Progressiva (tabela do IR)</option></select></label>
          <label>Saldo atual (R$)<input inputMode="decimal" value={f.saldo} onChange={(e) => setF({ ...f, saldo: e.target.value })} /></label>
          <label>Contribuição mensal (R$)<input inputMode="decimal" value={f.contribuicao} onChange={(e) => setF({ ...f, contribuicao: e.target.value })} /></label>
          <label>Taxa de administração (% ao ano)<input inputMode="decimal" value={f.taxa} onChange={(e) => setF({ ...f, taxa: e.target.value })} /></label>
        </div>
        <div className="acoes esquerda">
          <button className="btn-primario" onClick={() => void salvar()}>{editando ? 'Salvar plano' : 'Adicionar plano'}</button>
          {editando && <button className="btn-link" onClick={() => { setEditando(null); setF(PLANO_VAZIO) }}>Cancelar</button>}
        </div>
      </details>

      {!perfil.renda_desejada ? <p className="pequeno">Informe com quanto quer se aposentar (em "Seus dados") para calcular quanto falta juntar.</p>
        : !comp ? <p className="pequeno">Importe as contribuições para calcular o complemento.</p> : comp.falta <= 0
          ? <div className="alerta sucesso pequeno">Pelo INSS você já chega à renda desejada ({brl(perfil.renda_desejada)}). A previdência privada e os investimentos viram uma folga.</div>
          : (
            <div className="pilha">
              <p>Para receber {brl(perfil.renda_desejada)} por mês, faltam <strong>{brl(comp.falta)}</strong> além do INSS. Para pagar isso dos {m!.idadeAnos} aos {perfil.idade_fim} anos,
                você precisa ter juntado cerca de <strong>{brl0(comp.capitalNecessario)}</strong> (em reais de hoje) até {mesBr(m!.mes!)}.</p>
              <dl className="lista-def pequeno">
                <div><dt>Com os planos e contribuições de hoje, você terá</dt><dd>{brl0(comp.saldoProjetado)}</dd></div>
                <div><dt>Falta guardar por mês (previdência ou investimentos)</dt><dd><strong>{comp.aporteExtra > 0 ? brl(comp.aporteExtra) : 'nada: já chega'}</strong></dd></div>
              </dl>
              <div className="grade-form">
                <label>Rendimento acima da inflação (% ao ano)<CampoNumero valor={perfil.retorno_real_pct} aoMudar={(v) => void aoSalvarPerfil({ retorno_real_pct: Math.min(15, Math.max(-5, v ?? 4)) })} /></label>
                <label>Renda até qual idade<CampoNumero valor={perfil.idade_fim} aoMudar={(v) => void aoSalvarPerfil({ idade_fim: Math.min(110, Math.max(70, Math.round(v ?? 90))) })} /></label>
              </div>
              <p className="pequeno suave">Sem imposto de renda no resgate e com rendimento constante; taxas de administração acima de 1% ao ano comem boa parte do ganho. O aporte mensal do Aporte do dia também conta como investimento para essa meta.</p>
            </div>
          )}
    </section>
  )
}

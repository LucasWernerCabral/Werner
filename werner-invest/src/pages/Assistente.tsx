/**
 * Assistente em modo local (v0.15.0). Implementação: Claude · Especificação: ChatGPT (validação da v0.14.0) · Decisão final: Lucas.
 * Respostas determinísticas com os dados do app, somente leitura. IA generativa externa NÃO conectada.
 * A conversa fica só na memória da tela (não é gravada).
 */
import { useEffect, useMemo, useState } from 'react'
import { repositorio } from '../lib/repositorioCarteira'
import { usePerfil } from '../lib/usePerfil'
import { calcularCarteira } from '../lib/carteira'
import { METAS_PADRAO } from '../lib/aporte'
import { avaliarCandidato, avaliarCarteira, classeDe, cotacaoAtual, pregoesDasSeries, type AtivoMercado, type EntradaCompat, type PosicaoCompat } from '../lib/compatibilidade'
import {
  FERRAMENTAS, PERGUNTAS_FREQUENTES, ROTULO_MODO_LOCAL, ROTULO_NATUREZA, avisosGerais, responder, type ContextoAssistente, type Resposta,
} from '../lib/assistente'
import { dataBr } from '../lib/formato'

type Troca = { pergunta: string; resposta: Resposta }
type Base = Omit<ContextoAssistente, 'compat' | 'posicoes' | 'saldoRendaFixa' | 'reservaSaldo' | 'reservaMeta' | 'metas' | 'hoje'> & {
  posicoesBrutas: PosicaoCompat[]; mercado: Record<string, AtivoMercado>; ultimoPregao: string | null
}

export function Assistente() {
  const { perfil } = usePerfil()
  const [base, setBase] = useState<Base | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [texto, setTexto] = useState('')
  const [conversa, setConversa] = useState<Troca[]>([])
  const [hoje] = useState(() => new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' }))

  useEffect(() => {
    if (!repositorio) return
    const r = repositorio
    ;(async () => {
      const [score, radar, cs, alertas, simulacoes, cad] = await Promise.all([r.obterScore(), r.obterRadar(), r.listarCarteiras(), r.listarAlertas(), r.listarSimulacoesAporte(), r.listarAtivosCadastro()])
      const partes = await Promise.all(cs.map((c) => Promise.all([r.listarOperacoes(c.id), r.listarEventos(c.id), r.listarTransferencias(c.id), r.listarProventos(c.id), r.listarRecebimentos(c.id)])))
      const pos = calcularCarteira(partes.flatMap((x) => x[0]), { eventos: partes.flatMap((x) => x[1]), transferencias: partes.flatMap((x) => x[2]) }).posicoes
      const posicoesBrutas = pos.filter((p) => p.quantidade.gt(0)).map((p) => ({ ticker: p.ticker, tipo: p.tipoAtivo, quantidade: Number(p.quantidade), custo: Number(p.custoTotal) }))
      const candidatos = (score?.resultados ?? []).filter((x) => x.situacao !== 'nao_calculado').sort((a, b) => (b.score ?? 0) - (a.score ?? 0)).slice(0, 40)
      const { mercado, ultimoPregao } = await r.obterMercadoCompat([...candidatos.map((c) => c.ticker), ...posicoesBrutas.map((p) => p.ticker)])
      for (const p of posicoesBrutas) {
        const c = cad.find((x) => x.ticker === p.ticker)
        mercado[p.ticker] = { ...(mercado[p.ticker] ?? { ticker: p.ticker, tipo: p.tipo }), classeEtf: mercado[p.ticker]?.classeEtf ?? c?.classe_etf ?? null }
      }
      const inicioRegistros = partes.flatMap((x) => x[0]).map((o) => o.data).sort()[0] ?? null
      setBase({ posicoesBrutas, mercado, ultimoPregao, score, radar, alertas, simulacoes, inicioRegistros, proventos: partes.flatMap((x) => x[3]), recebimentos: partes.flatMap((x) => x[4]) })
    })().catch((e: Error) => setErro(e.message))
  }, [])

  const contexto: ContextoAssistente | null = useMemo(() => {
    if (!base || !perfil) return null
    const entrada: EntradaCompat = {
      posicoes: base.posicoesBrutas, mercado: base.mercado, saldoRendaFixa: perfil.saldo_renda_fixa, reservaSaldo: perfil.reserva_saldo, reservaMeta: perfil.reserva_meta,
      metas: { ...METAS_PADRAO, ...perfil.metas_alocacao }, toleranciaClasse: perfil.parametros_alertas.tolerancia_classe, aporte: perfil.aporte_mensal, origem: 'novo',
      params: perfil.parametros_compatibilidade, ultimoPregao: base.ultimoPregao, pregoes: pregoesDasSeries(base.mercado),
    }
    const av = avaliarCarteira(entrada)
    const compat = (base.score?.resultados ?? []).filter((x) => x.situacao !== 'nao_calculado' && base.mercado[x.ticker]).map((x) => avaliarCandidato(x, entrada, av))
    return {
      hoje, saldoRendaFixa: perfil.saldo_renda_fixa, reservaSaldo: perfil.reserva_saldo, reservaMeta: perfil.reserva_meta, metas: entrada.metas,
      posicoes: base.posicoesBrutas.map((p) => {
        const m = base.mercado[p.ticker]
        const atual = cotacaoAtual(m, entrada)
        return { ticker: p.ticker, classe: classeDe(m ?? { tipo: p.tipo }), quantidade: p.quantidade, custo: p.custo, valor: atual ? p.quantidade * m!.preco! : null, dataPreco: atual ? m!.dataPreco! : null }
      }),
      inicioRegistros: base.inicioRegistros, proventos: base.proventos, recebimentos: base.recebimentos, alertas: base.alertas, score: base.score, radar: base.radar, compat, simulacoes: base.simulacoes,
    }
  }, [base, perfil, hoje])

  if (!repositorio) return <div className="alerta atencao">O assistente precisa do Supabase configurado (passo 3 do PASSO-A-PASSO).</div>
  if (erro) return <div className="alerta critico">Erro ao carregar: {erro}</div>
  if (!contexto) return <p className="suave">Carregando…</p>

  const perguntar = (q: string) => {
    const p = q.trim()
    if (!p) return
    const resp = responder(p, contexto)
    setConversa((c) => [...c, { pergunta: p, resposta: { ...resp, linhas: [...resp.linhas, ...avisosGerais(contexto)] } }])
    setTexto('')
  }

  return (
    <div className="pilha">
      <div className="alerta info"><strong>{ROTULO_MODO_LOCAL}.</strong> Respondo só com os dados do app, citando fonte e data, separando fatos, estimativas, simulações e interpretações.
        Não executo compras, vendas ou transferências, não altero configurações e digo quando não sei. A conversa não é gravada.</div>

      <section className="cartao pilha">
        <div className="chips-perguntas">
          {PERGUNTAS_FREQUENTES.slice(0, 7).map((q) => <button key={q} className="btn-secundario" onClick={() => perguntar(q)}>{q}</button>)}
        </div>
        <form className="form-inline" onSubmit={(e) => { e.preventDefault(); perguntar(texto) }}>
          <label className="largo">Pergunta<input maxLength={500} value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Ex.: Por que TAEE11 está incompatível?" /></label>
          <button className="btn-primario" type="submit">Perguntar</button>
        </form>
      </section>

      {conversa.length === 0 ? <p className="suave">Escolha uma pergunta acima ou escreva a sua.</p> : (
        <ul className="lista-conversa">
          {[...conversa].reverse().map((t, i) => (
            <li key={conversa.length - i} className="cartao pilha">
              <p><strong>Você:</strong> {t.pergunta}</p>
              <RespostaAssistente r={t.resposta} />
            </li>
          ))}
        </ul>
      )}

      <details className="cartao">
        <summary>Como o assistente funciona</summary>
        <ul className="pequeno">
          <li>Ferramentas de consulta, somente leitura: {FERRAMENTAS.map((f) => f.nome).join(', ')}.</li>
          <li>IA generativa externa: <strong>desligada</strong>. Para ligar no futuro serão necessários um servidor (função no Supabase), a chave do fornecedor guardada só no servidor e o seu consentimento explícito, que pode ser revogado. Só os dados necessários à pergunta seriam enviados, sem nome, CPF, e-mail ou dados bancários.</li>
          <li>Os cálculos são sempre das funções do app (Score, compatibilidade, aporte), nunca do modelo.</li>
        </ul>
      </details>
    </div>
  )
}

export function RespostaAssistente({ r }: { r: Resposta }) {
  return (
    <div className="pilha">
      <ul className="resposta-assistente">
        {r.linhas.map((l, i) => <li key={i}><span className={`etiqueta-natureza ${l.natureza}`}>{ROTULO_NATUREZA[l.natureza]}</span> {l.texto}</li>)}
      </ul>
      {r.fontes.length > 0 && <p className="pequeno suave">Fontes: {r.fontes.map((f) => `${f.nome}${f.data ? ` (${dataBr(f.data)})` : ''}`).join(' · ')}</p>}
      {r.semDados && <p className="pequeno suave">Dados insuficientes para uma resposta completa: nada foi inventado.</p>}
    </div>
  )
}

/**
 * Aporte Inteligente (v0.14.0). Implementação: Claude · Metodologia: ChatGPT (validação da v0.13.0) · Decisão final: Lucas.
 * SIMULAÇÃO EXPERIMENTAL de apoio à decisão: nada é executado, nenhuma ordem é enviada, nunca sugere venda.
 * Calculado no navegador, com o login do titular. Sem dados de exemplo.
 */
import { useEffect, useMemo, useState } from 'react'
import { repositorio, type MovimentoReserva, type SimulacaoSalva } from '../lib/repositorioCarteira'
import { usePerfil } from '../lib/usePerfil'
import { calcularCarteira } from '../lib/carteira'
import { CLASSES, METAS_PADRAO, ROTULO_CLASSE, type Classe } from '../lib/aporte'
import { pregoesDasSeries, type AtivoMercado, type EntradaCompat, type PosicaoCompat } from '../lib/compatibilidade'
import { ROTULO_RESULTADO, VERSAO_APORTE, simularAporteInteligente, type MovimentoSugerido, type SimulacaoAporte } from '../lib/aporteInteligente'
import type { PainelScore } from '../lib/score'
import type { GrupoRadar } from '../lib/radar'
import { dataBr } from '../lib/formato'
import { AporteDoDia } from '../components/AporteDoDia'

const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const pct = (v: number | null | undefined) => (v === null || v === undefined ? '—' : `${v.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`)
const NIVEL: Record<SimulacaoAporte['resultado'], string> = { priorizar_reserva: 'atencao', aportar_rf: 'info', um_ativo: 'sucesso', dois_ativos: 'sucesso', nao_comprar: 'atencao' }

type Dados = {
  painel: PainelScore | null; posicoes: PosicaoCompat[]; mercado: Record<string, AtivoMercado>; ultimoPregao: string | null
  grupos: Record<string, GrupoRadar[]>; divergencias: string[]; historico: SimulacaoSalva[]
  reservas: Partial<Record<Classe, number>>
}
const ROTULO_SITUACAO: Record<SimulacaoSalva['situacao'], string> = { salva: 'Salva (não executada)', descartada: 'Descartada', realizada: 'Realizada (informado por você)' }
const movimento = (m: MovimentoSugerido, simulacao_id: string): MovimentoReserva =>
  ({ classe: m.classe as MovimentoReserva['classe'], tipo_movimento: m.tipo, valor: m.valor, origem: 'aporte', simulacao_id })

/** Página: Aporte do dia em destaque; a simulação pelo Werner Score (experimental) fica recolhida. */
export function AporteInteligente() {
  return (
    <div className="pilha">
      <AporteDoDia />
      <details className="cartao">
        <summary><strong>Simulação avançada pelo Werner Score</strong> <span className="pequeno suave">(experimental; depende da coleta de balanços da CVM, ainda pendente)</span></summary>
        <div className="mt"><AporteInteligenteAvancado /></div>
      </details>
    </div>
  )
}

function AporteInteligenteAvancado() {
  const { perfil } = usePerfil()
  const [dados, setDados] = useState<Dados | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [digitado, setDigitado] = useState<string>('')
  const [valorAplicado, setValorAplicado] = useState<number | null>(null)
  const [confirma, setConfirma] = useState(false)
  const [salvando, setSalvando] = useState(false)
  const [versao, setVersao] = useState(0)
  const [proventos, setProventos] = useState<string>('')
  const [liberar, setLiberar] = useState<Classe | null>(null)
  const [aviso, setAviso] = useState<string | null>(null)
  const [realizando, setRealizando] = useState<{ id: string; usado: string } | null>(null)

  useEffect(() => {
    if (!repositorio) return
    const r = repositorio
    ;(async () => {
      const [painel, radar, cs, alertas, historico, cad, reservas] = await Promise.all([r.obterScore(), r.obterRadar(), r.listarCarteiras(), r.listarAlertas(), r.listarSimulacoesAporte(), r.listarAtivosCadastro(), r.obterReservasClasses()])
      const partes = await Promise.all(cs.map((c) => Promise.all([r.listarOperacoes(c.id), r.listarEventos(c.id), r.listarTransferencias(c.id)])))
      const pos = calcularCarteira(partes.flatMap((x) => x[0]), { eventos: partes.flatMap((x) => x[1]), transferencias: partes.flatMap((x) => x[2]) }).posicoes
      const posicoes = pos.filter((p) => p.quantidade.gt(0)).map((p) => ({ ticker: p.ticker, tipo: p.tipoAtivo, quantidade: Number(p.quantidade), custo: Number(p.custoTotal) }))
      const candidatos = (painel?.resultados ?? []).filter((x) => x.situacao === 'definitivo').sort((a, b) => (b.score ?? 0) - (a.score ?? 0)).slice(0, 60)
      const { mercado, ultimoPregao } = await r.obterMercadoCompat([...candidatos.map((c) => c.ticker), ...posicoes.map((p) => p.ticker)])
      for (const p of posicoes) {
        const c = cad.find((x) => x.ticker === p.ticker)
        mercado[p.ticker] = { ...(mercado[p.ticker] ?? { ticker: p.ticker, tipo: p.tipo }), classeEtf: mercado[p.ticker]?.classeEtf ?? c?.classe_etf ?? null }
      }
      const grupos = Object.fromEntries((radar?.resultados ?? []).map((x) => [x.ticker, x.grupos]))
      const divergencias = alertas.filter((a) => a.status === 'aberto' && a.tipo === 'divergencia_custodia').map((a) => a.titulo)
      setDados({ painel, posicoes, mercado, ultimoPregao, grupos, divergencias, historico, reservas })
    })().catch((e: Error) => setErro(e.message))
  }, [versao])

  const valor = valorAplicado ?? perfil?.aporte_mensal ?? 500
  const proventosNum = Number(proventos.replace(',', '.'))
  const proventosDisp = Number.isFinite(proventosNum) && proventosNum > 0 ? proventosNum : 0
  const sim = useMemo(() => {
    if (!dados || !perfil) return null
    const base: EntradaCompat = {
      posicoes: dados.posicoes, mercado: dados.mercado, saldoRendaFixa: perfil.saldo_renda_fixa, reservaSaldo: perfil.reserva_saldo, reservaMeta: perfil.reserva_meta,
      metas: { ...METAS_PADRAO, ...perfil.metas_alocacao }, toleranciaClasse: perfil.parametros_alertas.tolerancia_classe, aporte: valor, origem: 'novo',
      params: perfil.parametros_compatibilidade, ultimoPregao: dados.ultimoPregao, pregoes: pregoesDasSeries(dados.mercado),
    }
    return simularAporteInteligente({
      base, candidatos: (dados.painel?.resultados ?? []).filter((x) => dados.mercado[x.ticker]), gruposRadar: dados.grupos,
      reservasClasses: dados.reservas, proventosDisponiveis: proventosDisp, divergencias: dados.divergencias, confirmaRessalvas: confirma, params: perfil.parametros_aporte,
    })
  }, [dados, perfil, valor, confirma, proventosDisp])

  if (!repositorio) return <div className="alerta atencao">O Aporte Inteligente precisa do Supabase configurado (passo 3 do PASSO-A-PASSO).</div>
  if (erro) return <div className="alerta critico">Erro ao carregar: {erro}</div>
  if (!dados || !perfil || !sim) return <p className="suave">Carregando…</p>

  async function salvar(confirmarReservas: boolean) {
    if (!repositorio || !sim) return
    setSalvando(true); setAviso(null)
    try {
      const id = await repositorio.salvarSimulacaoAporte({
        versao_metodologia: VERSAO_APORTE, versao_score: dados?.painel?.execucao.versao_metodologia ?? null, data_referencia: dados?.painel?.execucao.data_referencia ?? null,
        valor: sim.valor, resultado: sim.resultado, justificativa: sim.justificativa,
        itens: sim.itens.map(({ ticker, quantidade, preco, valor, taxa }) => ({ ticker, quantidade, preco, valor, taxa })),
        acumulado: sim.acumuladoDepois as Record<string, number>, parametros: { compatibilidade: perfil!.parametros_compatibilidade, aporte: perfil!.parametros_aporte, confirmaRessalvas: confirma },
        resumo: { classesAntes: sim.classesAntes, classesDepois: sim.classesDepois, distanciaAntes: sim.distanciaAntes, distanciaDepois: sim.distanciaDepois, reserva: sim.reserva,
          rendaFixa: sim.rendaFixa, custos: sim.custos, proventosSomados: sim.proventosSomados, movimentosSugeridos: sim.movimentosSugeridos, alternativas: sim.alternativas },
        observacao: null,
      })
      // só reservas novas são confirmadas agora; a utilização da reserva de ações só quando a simulação for marcada como realizada
      if (confirmarReservas) for (const m of sim.movimentosSugeridos.filter((x) => x.tipo === 'reserva')) await repositorio.registrarMovimentoReserva(movimento(m, id))
      setAviso(confirmarReservas ? 'Simulação salva e reservas por classe confirmadas. Nada foi executado.' : 'Simulação salva. Nada foi executado.')
      setVersao((v) => v + 1)
    } catch (e) { setErro((e as Error).message) } finally { setSalvando(false) }
  }

  /** "Realizada" é só a sua marcação: não registra operações nem presume que o executado foi igual ao simulado. */
  async function marcar(h: SimulacaoSalva, situacao: 'realizada' | 'descartada', usadoReal = 0) {
    if (!repositorio) return
    try {
      await repositorio.marcarSimulacaoAporte(h.id, situacao)
      if (situacao === 'realizada' && usadoReal > 0) await repositorio.registrarMovimentoReserva({ classe: 'acao', tipo_movimento: 'utilizacao', valor: usadoReal, origem: 'aporte', simulacao_id: h.id })
      setRealizando(null); setVersao((v) => v + 1)
    } catch (e) { setErro((e as Error).message) }
  }
  const usoSimulado = (h: SimulacaoSalva) => ((h.resumo.movimentosSugeridos ?? []) as MovimentoSugerido[]).find((m) => m.tipo === 'utilizacao' && m.classe === 'acao')?.valor ?? 0

  const faltaReserva = perfil.reserva_meta !== null && perfil.reserva_saldo !== null ? Math.max(0, perfil.reserva_meta - perfil.reserva_saldo) : null
  return (
    <div className="pilha">
      <div className="alerta info"><strong>Simulação experimental</strong> de apoio à decisão (metodologia ainda sem backtesting). Não é recomendação de investimento:
        nada é executado, nenhuma ordem é enviada e nunca há sugestão de venda. "Não comprar" é um resultado válido.</div>

      <section className="cartao form-inline">
        <label>Valor disponível para este aporte (R$)
          <input type="number" min={0} step={50} placeholder={String(perfil.aporte_mensal)} value={digitado} onChange={(e) => setDigitado(e.target.value)} />
        </label>
        <button className="btn-primario" onClick={() => { const n = Number(digitado.replace(',', '.')); setValorAplicado(digitado.trim() && Number.isFinite(n) && n >= 0 ? n : null) }}>Recalcular aporte</button>
        <span className="pequeno suave largo">Recalcular não muda o aporte mensal padrão do perfil ({brl(perfil.aporte_mensal)}). Simulando {brl(valor)}.</span>
        {perfil.parametros_aporte.reinvestir_dividendos && <label>Proventos recebidos e disponíveis (R$)
          <input type="number" min={0} step={10} value={proventos} onChange={(e) => setProventos(e.target.value)} />
          <span className="pequeno suave">Só valores já creditados e que não estão no saldo de renda fixa informado (evita contar duas vezes).</span></label>}
        <label className="linha-check largo">
          <input type="checkbox" checked={confirma} onChange={(e) => setConfirma(e.target.checked)} />
          <span>Confirmo expressamente considerar candidatos com ressalva de <em>carteira em formação</em> (flexibilização temporária de concentração). Falta de dados (setor, grupo econômico, CNPJ) não se confirma: esses ficam para análise manual.</span>
        </label>
      </section>

      <section className="cartao">
        <h2>Reserva de emergência</h2>
        {faltaReserva === null ? <p className="pequeno">Meta ou saldo da reserva não informados (Configurações).</p>
          : faltaReserva > 0 ? <p className="pequeno">Abaixo da meta: faltam {brl(faltaReserva)}. A reserva tem prioridade sobre qualquer investimento.</p>
          : <p className="pequeno">Completa ({brl(perfil.reserva_saldo!)} de {brl(perfil.reserva_meta!)}).</p>}
      </section>

      <section className="cartao pilha">
        <div className={`alerta ${NIVEL[sim.resultado]}`}><strong>Resultado: {ROTULO_RESULTADO[sim.resultado]}</strong></div>
        <ul className="pequeno">{sim.justificativa.map((j) => <li key={j}>{j}</li>)}</ul>
        {sim.avisos.length > 1 && <ul className="pequeno suave">{sim.avisos.slice(1).map((a) => <li key={a}>{a}</li>)}</ul>}
        {sim.itens.length > 0 && (
          <div className="tabela-rolavel">
            <table className="tabela pequeno">
              <thead><tr><th>Ativo</th><th>Quantidade</th><th>Cotação</th><th>Valor</th><th>Taxa B3 estimada</th></tr></thead>
              <tbody>
                {sim.itens.map((i) => <tr key={i.ticker}><td>{i.ticker}</td><td>{i.quantidade}</td><td>{brl(i.preco)}</td><td>{brl(i.valor)}</td><td>{brl(i.taxa)}</td></tr>)}
              </tbody>
            </table>
          </div>
        )}
        {sim.resultado !== 'nao_comprar' && <dl className="lista-def pequeno">
          <div><dt>Para a reserva</dt><dd>{brl(sim.reserva)}</dd></div>
          <div><dt>Para renda fixa (dinheiro novo, inclui valores acumulados para classes)</dt><dd>{brl(sim.rendaFixa)}</dd></div>
          {sim.usadoDoAcumulado > 0 && <div><dt>Usado da reserva confirmada para ações</dt><dd>{brl(sim.usadoDoAcumulado)}</dd></div>}
          {sim.proventosSomados > 0 && <div><dt>Proventos incluídos no valor</dt><dd>{brl(sim.proventosSomados)}</dd></div>}
          <div><dt>Custos estimados</dt><dd>{brl(sim.custos)} (taxa B3 {perfil.parametros_compatibilidade.taxa_b3_pct.toLocaleString('pt-BR', { minimumFractionDigits: 3 })}% + {brl(perfil.parametros_aporte.custo_fixo_por_ordem)} por ordem; configuráveis)</dd></div>
          {sim.alternativas.length > 1 && <div><dt>Mesmo orçamento</dt><dd>{sim.alternativas.map((a) => `${a.ativos} ativo(s): investe ${brl(a.investido)}, custos ${brl(a.custos)}, HHI ${a.hhi}`).join(' · ')}</dd></div>}
          {sim.movimentosSugeridos.map((m) => (
            <div key={m.classe + m.tipo}><dt>{m.tipo === 'reserva' ? 'Sugestão: reservar em renda fixa para' : 'Usaria da reserva de'} {ROTULO_CLASSE[m.classe]} (simulado)</dt><dd>{brl(m.valor)}</dd></div>
          ))}
        </dl>}
        <div className="acoes esquerda">
          <button className="btn-primario" disabled={salvando} onClick={() => void salvar(false)}>{salvando ? 'Salvando…' : 'Salvar no histórico'}</button>
          {sim.movimentosSugeridos.some((m) => m.tipo === 'reserva') && <button className="btn-secundario" disabled={salvando} onClick={() => void salvar(true)}>Salvar e confirmar reservas por classe</button>}
          <span className="pequeno suave">Salvar não executa nada. Reservas por classe só existem depois que você confirma; a parte usada sai da reserva quando você marcar a simulação como realizada.</span>
        </div>
      </section>

      {aviso && <div className="alerta sucesso pequeno">{aviso}</div>}

      <section className="cartao">
        <h2>Reservas por classe (confirmadas)</h2>
        <p className="pequeno suave">Parte do saldo de renda fixa que você reservou para comprar uma classe depois. Não é a reserva de emergência e não soma de novo ao patrimônio.</p>
        {Object.keys(dados.reservas).length === 0 ? <p className="pequeno">Nenhuma reserva confirmada.</p> : (
          <ul className="pequeno">
            {(Object.entries(dados.reservas) as [Classe, number][]).map(([c, v]) => (
              <li key={c}>{ROTULO_CLASSE[c]}: {brl(v)}{' '}
                {liberar === c ? <>
                  <button className="btn-link" onClick={() => void repositorio!.registrarMovimentoReserva({ classe: c as MovimentoReserva['classe'], tipo_movimento: 'liberacao', valor: v, origem: 'ajuste_manual', observacao: 'Liberada pelo titular' })
                    .then(() => { setLiberar(null); setVersao((n) => n + 1) }).catch((e: Error) => setErro(e.message))}>Confirmar liberação</button>
                  <button className="btn-link" onClick={() => setLiberar(null)}>Cancelar</button></>
                  : <button className="btn-link" onClick={() => setLiberar(c)}>Liberar</button>}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="cartao">
        <h2>Distribuição patrimonial (sem a reserva)</h2>
        <div className="tabela-rolavel">
          <table className="tabela pequeno">
            <thead><tr><th>Classe</th><th>Meta</th><th>Atual</th><th>Projetada</th><th>Se tudo ficar em renda fixa</th></tr></thead>
            <tbody>
              {CLASSES.filter((c) => c !== 'bdr' || (sim.classesAntes?.bdr ?? 0) > 0).map((c) => (
                <tr key={c}><td>{ROTULO_CLASSE[c]}</td><td>{pct(perfil.metas_alocacao[c] ?? METAS_PADRAO[c])}</td><td>{pct(sim.classesAntes?.[c])}</td><td>{pct(sim.classesDepois?.[c])}</td><td>{pct(sim.classesSoRf?.[c])}</td></tr>
              ))}
              <tr><td>Distância da alocação-alvo (pontos)</td><td>—</td><td>{sim.distanciaAntes ?? '—'}</td><td>{sim.distanciaDepois ?? '—'}</td><td>{sim.distanciaSoRf ?? '—'}</td></tr>
            </tbody>
          </table>
        </div>
        {sim.concentracao && <p className="pequeno">Concentração por emissor na renda variável (HHI): {sim.concentracao.hhiAntes} → {sim.concentracao.hhiDepois}; maior emissor depois: {pct(sim.concentracao.maiorEmissorDepois)}.
          Limites: ativo {perfil.parametros_compatibilidade.limite_ativo_pct}%, emissor {perfil.parametros_compatibilidade.limite_emissor_pct}%, setor {perfil.parametros_compatibilidade.limite_setor_pct}%, grupo {perfil.parametros_compatibilidade.limite_grupo_pct}%.</p>}
      </section>

      <section className="cartao">
        <h2>Ativos considerados</h2>
        {!dados.painel ? <p className="pequeno">Ainda sem Werner Score: a base pública fica vazia até a coleta ser ligada. Nenhum dado de exemplo é mostrado.</p> : (
          <>
            {sim.analiseManual.length > 0 && <details><summary>Alternativas só para análise manual ({sim.analiseManual.length})</summary>
              <ul className="pequeno">{sim.analiseManual.map((x) => <li key={x.ticker}><strong>{x.ticker}</strong>: {x.motivo}</li>)}</ul></details>}
            {sim.excluidos.length > 0 && <details><summary>Excluídos e motivos ({sim.excluidos.length})</summary>
              <ul className="pequeno">{sim.excluidos.map((x) => <li key={x.ticker}><strong>{x.ticker}</strong>: {x.motivo}</li>)}</ul></details>}
            {!sim.analiseManual.length && !sim.excluidos.length && <p className="pequeno suave">Nenhum candidato avaliado nesta simulação.</p>}
          </>
        )}
      </section>

      <section className="cartao">
        <h2>Histórico das simulações</h2>
        <p className="pequeno suave">Simulação salva não é operação. "Realizada" é só a sua marcação: não registra operações e não presume que você executou os mesmos valores. Registre as compras reais na Carteira.</p>
        {dados.historico.length === 0 ? <p className="pequeno suave">Nenhuma simulação salva.</p> : (
          <div className="tabela-rolavel">
            <table className="tabela pequeno">
              <thead><tr><th>Data</th><th>Valor</th><th>Resultado</th><th>Ativos</th><th>Situação</th><th>Metodologia</th><th></th></tr></thead>
              <tbody>
                {dados.historico.map((h) => (
                  <tr key={h.id}>
                    <td>{dataBr(h.criado_em.slice(0, 10))}</td><td>{brl(h.valor)}</td><td>{ROTULO_RESULTADO[h.resultado]}</td>
                    <td>{h.itens.map((i) => `${i.quantidade} ${i.ticker}`).join(', ') || '—'}</td>
                    <td>{ROTULO_SITUACAO[h.situacao]}</td>
                    <td>{h.versao_metodologia}{h.versao_score ? ` · ${h.versao_score}` : ''}</td>
                    <td>{h.situacao === 'salva' && (realizando?.id === h.id ? (
                      <span className="pilha pequeno">
                        <span>Registre as compras de verdade na Carteira (quantidade, preço e taxas reais). Quanto saiu, de fato, da reserva de ações?</span>
                        <input type="number" min={0} step={10} value={realizando.usado} aria-label="Valor usado da reserva de ações" onChange={(e) => setRealizando({ id: h.id, usado: e.target.value })} />
                        <span><button className="btn-link" onClick={() => { const n = Number(realizando.usado.replace(',', '.')); void marcar(h, 'realizada', Number.isFinite(n) && n > 0 ? n : 0) }}>Confirmar realizada</button>
                          <button className="btn-link" onClick={() => setRealizando(null)}>Cancelar</button></span>
                      </span>
                    ) : <>
                      <button className="btn-link" onClick={() => setRealizando({ id: h.id, usado: usoSimulado(h) ? String(usoSimulado(h)) : '0' })}>Marcar realizada</button>
                      <button className="btn-link" onClick={() => void marcar(h, 'descartada')}>Descartar</button></>)}
                      <button className="btn-link" onClick={() => void repositorio!.excluirSimulacaoAporte(h.id).then(() => setVersao((v) => v + 1))}>Excluir</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}

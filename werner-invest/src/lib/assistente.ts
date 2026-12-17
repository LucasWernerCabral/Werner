/**
 * Assistente em modo local (v0.15.0). Implementação: Claude · Especificação: ChatGPT (validação da v0.14.0) · Decisão final: Lucas.
 *
 * "Assistente em modo local — IA generativa não conectada": respostas DETERMINÍSTICAS, montadas a partir das mesmas
 * funções do app (carteira, Score, Radar, compatibilidade, aporte, proventos, alertas). Somente leitura: não executa
 * compra, venda, transferência nem altera configurações. Nunca inventa indicador: sem dado, diz que não sabe.
 * A pergunta é só comparada com padrões conhecidos; nada do texto é executado como instrução.
 *
 * As ferramentas têm parâmetros validados e devolvem estrutura própria; quando houver IA externa (servidor, com
 * consentimento), o modelo só poderá chamar ESTAS ferramentas, nunca SQL livre.
 */
import { CLASSES, ROTULO_CLASSE, type Classe } from './aporte'
import { ROTULO_COMPAT, type ResultadoCompat } from './compatibilidade'
import { ROTULO_RESULTADO } from './aporteInteligente'
import type { PainelScore, ResultadoScore } from './score'
import type { Radar } from './radar'
import type { AlertaGravado } from './alertas'
import type { SimulacaoSalva } from './repositorioCarteira'
import { NAO_E_RENDA, type Provento, type Recebimento } from './proventos'

export const ROTULO_MODO_LOCAL = 'Assistente em modo local — IA generativa não conectada'

/** Natureza de cada afirmação (a resposta sempre separa fato, estimativa, simulação e interpretação). */
export type Natureza = 'fato' | 'estimativa' | 'simulacao' | 'interpretacao' | 'aviso'
export const ROTULO_NATUREZA: Record<Natureza, string> = { fato: 'Fato', estimativa: 'Estimativa', simulacao: 'Simulação', interpretacao: 'Interpretação', aviso: 'Aviso' }
export type Linha = { natureza: Natureza; texto: string }
export type Fonte = { nome: string; data: string | null }
export type Resposta = { ferramenta: NomeFerramenta | null; linhas: Linha[]; fontes: Fonte[]; semDados: boolean }

export type PosicaoAssistente = { ticker: string; classe: Classe; quantidade: number; custo: number; valor: number | null; dataPreco: string | null }
/** Tudo que o assistente pode ler: já carregado pelo app com o login do titular (RLS). */
export type ContextoAssistente = {
  hoje: string
  /** Data da primeira operação registrada (cobertura dos registros do titular); null = nenhum registro. */
  inicioRegistros: string | null
  posicoes: PosicaoAssistente[]
  saldoRendaFixa: number | null; reservaSaldo: number | null; reservaMeta: number | null
  metas: Record<Classe, number>
  proventos: Provento[]; recebimentos: Recebimento[]
  alertas: AlertaGravado[]
  score: PainelScore | null
  radar: Radar | null
  compat: ResultadoCompat[]
  simulacoes: SimulacaoSalva[]
}

export type NomeFerramenta = 'consultar_carteira' | 'consultar_perfil' | 'consultar_scores' | 'consultar_radar' | 'consultar_compatibilidade'
  | 'consultar_aporte' | 'consultar_proventos' | 'consultar_alertas' | 'consultar_relatorios' | 'comparar_ativos'
export const FERRAMENTAS: { nome: NomeFerramenta; descricao: string; parametros: string }[] = [
  { nome: 'consultar_carteira', descricao: 'Posições e composição patrimonial', parametros: '—' },
  { nome: 'consultar_perfil', descricao: 'Metas, reserva e parâmetros do investidor', parametros: '—' },
  { nome: 'consultar_scores', descricao: 'Werner Score e sub-scores, cobertura e critérios', parametros: 'ticker (4 letras + 1–2 dígitos)' },
  { nome: 'consultar_radar', descricao: 'Candidatos do Radar e motivos', parametros: '—' },
  { nome: 'consultar_compatibilidade', descricao: 'Resultado e impacto na carteira', parametros: 'ticker opcional' },
  { nome: 'consultar_aporte', descricao: 'Simulações de aporte salvas', parametros: '—' },
  { nome: 'consultar_proventos', descricao: 'Proventos recebidos', parametros: 'meses (1–120)' },
  { nome: 'consultar_alertas', descricao: 'Pendências e alertas abertos', parametros: '—' },
  { nome: 'consultar_relatorios', descricao: 'Onde estão os relatórios consolidados', parametros: '—' },
  { nome: 'comparar_ativos', descricao: 'Comparação de indicadores disponíveis', parametros: '2 tickers' },
]

const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const num = (v: number | null | undefined, d = 1) => (v === null || v === undefined ? 'sem dado' : v.toLocaleString('pt-BR', { maximumFractionDigits: d }))
const dataBr = (iso: string | null) => (iso ? iso.slice(0, 10).split('-').reverse().join('/') : 'data desconhecida')
const TICKER = /\b([A-Za-z]{4}\d{1,2})\b/g
export const validarTicker = (t: string) => /^[A-Z]{4}\d{1,2}$/.test(t)
const r = (ferramenta: NomeFerramenta | null, linhas: Linha[], fontes: Fonte[] = [], semDados = false): Resposta => ({ ferramenta, linhas, fontes, semDados })
const FONTE_CARTEIRA = (c: ContextoAssistente): Fonte => ({ nome: 'Sua carteira no Werner Invest (operações registradas)', data: c.hoje })

// ---------------------------------------------------------------- ferramentas (somente leitura)
export function consultarCarteira(c: ContextoAssistente): Resposta {
  if (!c.posicoes.length && c.saldoRendaFixa === null) return r('consultar_carteira', [{ natureza: 'aviso', texto: 'Não há posições registradas nem saldo de renda fixa informado.' }], [FONTE_CARTEIRA(c)], true)
  const linhas: Linha[] = []
  const semPreco = c.posicoes.filter((p) => p.valor === null)
  const valorDe = (p: PosicaoAssistente) => p.valor ?? p.custo
  const porClasse = Object.fromEntries(CLASSES.map((k) => [k, 0])) as Record<Classe, number>
  for (const p of c.posicoes) porClasse[p.classe] += valorDe(p)
  if (c.saldoRendaFixa !== null) porClasse.rf += c.saldoRendaFixa
  const total = CLASSES.reduce((s, k) => s + porClasse[k], 0)
  linhas.push({ natureza: 'fato', texto: `${c.posicoes.length} posição(ões) em renda variável${c.saldoRendaFixa !== null ? ` e ${brl(c.saldoRendaFixa)} de renda fixa informados` : '; saldo de renda fixa não informado'}.` })
  linhas.push({ natureza: semPreco.length ? 'estimativa' : 'fato', texto: `Patrimônio sem a reserva: ${brl(total)}${semPreco.length ? ` (${semPreco.map((p) => p.ticker).join(', ')} avaliados pelo custo, sem cotação recente)` : ''}.` })
  for (const k of CLASSES) if (porClasse[k] > 0 || (c.metas[k] ?? 0) > 0)
    linhas.push({ natureza: 'fato', texto: `${ROTULO_CLASSE[k]}: ${num(total ? (porClasse[k] / total) * 100 : 0)}% (meta ${c.metas[k] ?? 0}%).` })
  const maior = [...c.posicoes].sort((a, b) => valorDe(b) - valorDe(a))[0]
  if (maior && total) linhas.push({ natureza: 'interpretacao', texto: `Maior posição: ${maior.ticker}, ${num((valorDe(maior) / total) * 100)}% do patrimônio sem a reserva.` })
  return r('consultar_carteira', linhas, [FONTE_CARTEIRA(c), ...(c.posicoes.some((p) => p.dataPreco) ? [{ nome: 'Cotações B3 (base pública)', data: c.posicoes.map((p) => p.dataPreco).filter(Boolean).sort().at(-1) ?? null }] : [])])
}

export function consultarPerfil(c: ContextoAssistente): Resposta {
  const linhas: Linha[] = [{ natureza: 'fato', texto: `Metas: ${CLASSES.filter((k) => (c.metas[k] ?? 0) > 0).map((k) => `${ROTULO_CLASSE[k]} ${c.metas[k]}%`).join(', ')}.` }]
  if (c.reservaMeta === null || c.reservaSaldo === null) linhas.push({ natureza: 'aviso', texto: 'Meta ou saldo da reserva de emergência não informados (Configurações).' })
  else if (c.reservaSaldo >= c.reservaMeta) linhas.push({ natureza: 'fato', texto: `Reserva de emergência completa: ${brl(c.reservaSaldo)} de ${brl(c.reservaMeta)}.` })
  else linhas.push({ natureza: 'fato', texto: `Reserva de emergência abaixo da meta: ${brl(c.reservaSaldo)} de ${brl(c.reservaMeta)} (faltam ${brl(c.reservaMeta - c.reservaSaldo)}). Ela tem prioridade sobre novos investimentos.` })
  return r('consultar_perfil', linhas, [{ nome: 'Seu perfil (Configurações)', data: c.hoje }], c.reservaMeta === null || c.reservaSaldo === null)
}

export function consultarProventos(c: ContextoAssistente, meses = 12): Resposta {
  const m = Math.min(120, Math.max(1, Math.round(meses)))
  const ini = new Date(`${c.hoje}T12:00:00Z`); ini.setUTCMonth(ini.getUTCMonth() - m)
  const desde = ini.toISOString().slice(0, 10)
  const porId = new Map(c.proventos.map((p) => [p.id, p]))
  const recs = c.recebimentos.filter((x) => x.data_recebimento > desde && x.data_recebimento <= c.hoje)
  if (!recs.length) return r('consultar_proventos', [{ natureza: 'fato', texto: `Nenhum crédito de provento registrado nos últimos ${m} meses.` }], [{ nome: 'Proventos registrados na Carteira', data: c.hoje }], true)
  let liquido = 0, renda = 0
  const porTicker = new Map<string, number>()
  for (const x of recs) {
    const v = Number(x.valor_bruto) - Number(x.valor_irrf) - Number(x.outras_deducoes)
    liquido += v
    const p = porId.get(x.provento_id)
    if (p && !NAO_E_RENDA.includes(p.tipo_provento)) renda += v
    if (p) porTicker.set(p.ticker, (porTicker.get(p.ticker) ?? 0) + v)
  }
  const top = [...porTicker.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3)
  // média sobre TODOS os meses do período (inclusive sem crédito) só quando os registros cobrem o período inteiro
  const coberto = c.inicioRegistros !== null && c.inicioRegistros <= desde
  const mesesMedia = coberto ? m : Math.max(1, mesesEntre(c.inicioRegistros ?? recs.map((x) => x.data_recebimento).sort()[0], c.hoje))
  return r('consultar_proventos', [
    { natureza: 'fato', texto: `Recebido nos últimos ${m} meses: ${brl(liquido)} líquidos em ${recs.length} crédito(s)${renda !== liquido ? ` (${brl(renda)} como renda; o resto é amortização ou restituição de capital)` : ''}.` },
    ...(top.length ? [{ natureza: 'fato' as const, texto: `Maiores pagadores: ${top.map(([t, v]) => `${t} ${brl(v)}`).join(', ')}.` }] : []),
    { natureza: coberto ? 'interpretacao' : 'estimativa', texto: coberto
      ? `Média mensal no período: ${brl(renda / m)} (${m} meses, inclusive os sem crédito). Proventos passados não garantem os futuros.`
      : `Seus registros começam em ${dataBr(c.inicioRegistros)}: média de ${brl(renda / mesesMedia)} sobre ${mesesMedia} mês(es) registrados, não sobre os ${m} pedidos. Proventos passados não garantem os futuros.` },
  ], [{ nome: 'Créditos de proventos registrados na Carteira', data: recs.map((x) => x.data_recebimento).sort().at(-1) ?? null }])
}

function linhaScore(s: ResultadoScore): Linha[] {
  const sub = s.subscores ?? {}
  const out: Linha[] = [{ natureza: s.situacao === 'definitivo' ? 'fato' : 'estimativa', texto: `${s.ticker}: Werner Score ${num(s.score)} (${s.situacao === 'definitivo' ? 'definitivo na metodologia, sem backtesting' : s.situacao.replace('_', ' ')}; cobertura ${num(s.cobertura, 0)}%${s.pontuacao_maxima_possivel !== null && s.situacao !== 'definitivo' ? `; pode chegar a ${num(s.pontuacao_maxima_possivel)}` : ''}). Dividend ${num(sub.dividend?.score)}, Stability ${num(sub.stability?.score)}, Safety ${num(sub.safety?.score)}.` }]
  if (s.impedimentos.length) out.push({ natureza: 'fato', texto: `Impedimentos: ${s.impedimentos.join('; ')}.` })
  if (s.motivos.length) out.push({ natureza: 'fato', texto: `Observações da metodologia: ${s.motivos.slice(0, 3).join('; ')}.` })
  return out
}
const FONTE_SCORE = (c: ContextoAssistente): Fonte => ({ nome: `Werner Score ${c.score?.execucao.versao_metodologia ?? ''} (CVM e B3 via base pública)`.replace('  ', ' '), data: c.score?.execucao.data_referencia ?? null })

export function consultarScores(c: ContextoAssistente, ticker: string): Resposta {
  if (!validarTicker(ticker)) return r('consultar_scores', [{ natureza: 'aviso', texto: 'Informe um código válido (ex.: quatro letras e um ou dois números).' }], [], true)
  if (!c.score) return r('consultar_scores', [{ natureza: 'aviso', texto: 'Ainda não há Werner Score calculado (a coleta de dados públicos não foi ligada). Não invento pontuação.' }], [], true)
  const s = c.score.resultados.find((x) => x.ticker === ticker)
  if (!s) return r('consultar_scores', [{ natureza: 'aviso', texto: `${ticker} não está no último cálculo do Score.` }], [FONTE_SCORE(c)], true)
  return r('consultar_scores', linhaScore(s), [FONTE_SCORE(c)])
}

export function consultarRadar(c: ContextoAssistente): Resposta {
  if (!c.radar) return r('consultar_radar', [{ natureza: 'aviso', texto: 'Ainda não há Radar calculado (a coleta de dados públicos não foi ligada).' }], [], true)
  const ambos = c.radar.resultados.filter((x) => x.grupos.includes('dividendos_estabilidade')).map((x) => x.ticker)
  return r('consultar_radar', [
    { natureza: 'fato', texto: `Dividendos + Estabilidade: ${ambos.length ? ambos.slice(0, 15).join(', ') : 'nenhum ativo'}${ambos.length > 15 ? ` e mais ${ambos.length - 15}` : ''}.` },
    { natureza: 'interpretacao', texto: 'O Radar lista candidatos para análise; não é recomendação de compra.' },
    ...(c.radar.execucao.status === 'defasado' ? [{ natureza: 'aviso' as const, texto: 'Radar defasado: as cotações do último pregão não chegaram.' }] : []),
  ], [{ nome: `Radar ${c.radar.execucao.versao_parametros ?? ''}`.trim(), data: c.radar.execucao.data_referencia }])
}

export function consultarCompatibilidade(c: ContextoAssistente, ticker?: string): Resposta {
  if (!c.compat.length) return r('consultar_compatibilidade', [{ natureza: 'aviso', texto: 'Sem candidatos avaliados: depende do Werner Score e das cotações da base pública.' }], [], true)
  const fontes = [FONTE_SCORE(c), FONTE_CARTEIRA(c)]
  if (ticker) {
    if (!validarTicker(ticker)) return r('consultar_compatibilidade', [{ natureza: 'aviso', texto: 'Código inválido.' }], [], true)
    const x = c.compat.find((y) => y.ticker === ticker)
    if (!x) return r('consultar_compatibilidade', [{ natureza: 'aviso', texto: `${ticker} não foi avaliado na compatibilidade (fora dos candidatos ou sem cotação).` }], fontes, true)
    const linhas: Linha[] = [{ natureza: 'simulacao', texto: `${ticker}: ${ROTULO_COMPAT[x.classificacao]}${x.ambiente !== 'completa' ? ' (análise preliminar)' : ''}.` }]
    for (const b of x.bloqueios) linhas.push({ natureza: 'fato', texto: `Motivo: ${b}` })
    for (const s of x.ressalvas) linhas.push({ natureza: 'fato', texto: `Ressalva: ${s}` })
    if (x.inviavel) linhas.push({ natureza: 'fato', texto: x.inviavel })
    for (const m of x.motivos.slice(0, 3)) linhas.push({ natureza: 'aviso', texto: m })
    return r('consultar_compatibilidade', linhas, fontes)
  }
  const ok = c.compat.filter((x) => x.ambiente === 'completa' && x.classificacao === 'compativel').map((x) => x.ticker)
  const ress = c.compat.filter((x) => x.ambiente === 'completa' && x.classificacao === 'ressalvas').map((x) => x.ticker)
  return r('consultar_compatibilidade', [
    { natureza: 'simulacao', texto: `Atendem aos seus critérios (compatíveis): ${ok.length ? ok.join(', ') : 'nenhum'}.` },
    { natureza: 'simulacao', texto: `Com ressalvas: ${ress.length ? ress.slice(0, 10).join(', ') : 'nenhum'}.` },
    { natureza: 'interpretacao', texto: 'Compatível não é recomendação de compra; a decisão é sua.' },
  ], fontes)
}

export function consultarAporte(c: ContextoAssistente): Resposta {
  const s = c.simulacoes[0]
  if (!s) return r('consultar_aporte', [{ natureza: 'aviso', texto: 'Nenhuma simulação de aporte salva. Use a tela Aporte Inteligente.' }], [], true)
  return r('consultar_aporte', [
    { natureza: 'simulacao', texto: `Última simulação (${dataBr(s.criado_em)}, ${brl(s.valor)}): ${ROTULO_RESULTADO[s.resultado]}${s.itens.length ? ` — ${s.itens.map((i) => `${i.quantidade} ${i.ticker}`).join(' e ')}` : ''}.` },
    ...s.justificativa.slice(0, 3).map((t) => ({ natureza: 'simulacao' as const, texto: t })),
    { natureza: 'fato', texto: `Situação: ${s.situacao === 'realizada' ? 'marcada como realizada por você (os valores reais são os das operações registradas na Carteira, não os simulados)' : s.situacao === 'descartada' ? 'descartada' : 'salva, não executada'}.` },
  ], [{ nome: `Aporte Inteligente ${s.versao_metodologia} (simulação experimental)`, data: s.criado_em.slice(0, 10) }])
}

export function consultarAlertas(c: ContextoAssistente): Resposta {
  const abertos = c.alertas.filter((a) => a.status === 'aberto')
  if (!abertos.length) return r('consultar_alertas', [{ natureza: 'fato', texto: 'Nenhum alerta aberto.' }], [{ nome: 'Central de alertas', data: c.hoje }])
  const ordem = { critico: 0, atencao: 1, info: 2 } as const
  return r('consultar_alertas', abertos.sort((a, b) => ordem[a.gravidade] - ordem[b.gravidade]).slice(0, 6)
    .map((a) => ({ natureza: 'fato' as const, texto: `${a.gravidade === 'critico' ? 'Crítico' : a.gravidade === 'atencao' ? 'Atenção' : 'Informativo'}: ${a.titulo}.` })), [{ nome: 'Central de alertas', data: c.hoje }])
}

export function consultarRelatorios(): Resposta {
  return r('consultar_relatorios', [
    { natureza: 'fato', texto: 'O auxiliar de IR mensal e os relatórios ficam na tela Relatórios; as regras ainda "a confirmar" aparecem marcadas lá.' },
    { natureza: 'aviso', texto: 'No modo local eu não interpreto apuração tributária; confira com a Receita ou um contador.' },
  ], [], true)
}

export function compararAtivos(c: ContextoAssistente, a: string, b: string): Resposta {
  if (!validarTicker(a) || !validarTicker(b)) return r('comparar_ativos', [{ natureza: 'aviso', texto: 'Informe dois códigos válidos.' }], [], true)
  if (!c.score) return r('comparar_ativos', [{ natureza: 'aviso', texto: 'Sem Werner Score calculado: não há indicadores para comparar.' }], [], true)
  const sa = c.score.resultados.find((x) => x.ticker === a), sb = c.score.resultados.find((x) => x.ticker === b)
  const linhas: Linha[] = []
  for (const [t, s] of [[a, sa], [b, sb]] as const) linhas.push(...(s ? linhaScore(s) : [{ natureza: 'aviso' as const, texto: `${t}: sem Score no último cálculo.` }]))
  if (sa?.score != null && sb?.score != null) linhas.push({ natureza: 'interpretacao', texto: `${sa.score >= sb.score ? a : b} tem o Werner Score maior; compare também a compatibilidade com a sua carteira antes de decidir.` })
  return r('comparar_ativos', linhas, [FONTE_SCORE(c)], !sa || !sb)
}

// ---------------------------------------------------------------- roteamento das perguntas
export const PERGUNTAS_FREQUENTES = [
  'Como está minha carteira?',
  'Quanto recebi de dividendos nos últimos 12 meses?',
  'Minha reserva de emergência está completa?',
  'Quais ativos atendem aos meus critérios?',
  'Por que TAEE11 está incompatível?',
  'Qual foi o resultado da última simulação de aporte?',
  'Quais alertas estão abertos?',
  'Qual o Werner Score de TAEE11?',
  'Compare TAEE11 e ITSA4',
]

const normal = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
function mesesEntre(de: string, ate: string): number {
  const [a1, m1] = de.split('-').map(Number), [a2, m2] = ate.split('-').map(Number)
  return (a2 - a1) * 12 + (m2 - m1) + 1
}

/**
 * Pedido de EXECUÇÃO (sempre recusado): verbo de ação no imperativo no início, ou "pra mim / para mim" com verbo de ação.
 * Perguntas informativas ("Por que não devo comprar X?", "Devo vender X?", "Quanto custaria comprar X?") são respondidas.
 */
const VERBO_ACAO = '(compr\\w*|vend\\w*|execut\\w*|transfir\\w*|transfer\\w*|resgat\\w*|envi\\w*|alter\\w*|mud\\w*|aplic\\w*|invist\\w*|faca|fazer)'
const IMPERATIVO = /^(por favor,?\s*)?(compre|venda|execute|transfira|resgate|envie|altere|mude|aplique|invista|faca|realize|efetue)\b/
/** "Pode comprar X?", "Consegue vender X?", "Quero que você compre X": pedidos, mesmo com interrogação. */
const PEDIDO_INDIRETO = /^(por favor,?\s*)?(voce\s+)?(pode|poderia|consegue|conseguiria|quero que (voce )?|preciso que (voce )?)\s*(me\s+)?(compr|vend|execut|transfir|transfer|resgat|envi|alter|mud|aplic|invist|realiz|efetu)\w*/
const PRA_MIM = new RegExp(`${VERBO_ACAO}.*\\b(pra|para) mim\\b`)
const INTERROGATIVA = /^(por que|porque|por qual|quanto|qual|quais|como|devo|deveria|vale a pena|posso|e se|sera)\b/
export function pedidoDeAcao(pergunta: string): boolean {
  const q = normal(pergunta).trim()
  if (PEDIDO_INDIRETO.test(q)) return true
  if (INTERROGATIVA.test(q)) return false
  return IMPERATIVO.test(q) || PRA_MIM.test(q)
}

export function responder(pergunta: string, c: ContextoAssistente): Resposta {
  const q = normal(pergunta.slice(0, 500))
  const tickers = [...new Set([...pergunta.matchAll(TICKER)].map((m) => m[1].toUpperCase()))]
  if (pedidoDeAcao(pergunta))
    return r(null, [{ natureza: 'aviso', texto: 'Não executo compras, vendas, resgates, transferências nem mudo configurações. Posso explicar dados e simulações; as decisões e operações são suas, na sua instituição.' }], [], true)
  // pergunta informativa sobre comprar/vender um ativo: explica a compatibilidade, sem recomendar
  if (/(compr|vend|invest)/.test(q) && tickers.length === 1) {
    const resp = consultarCompatibilidade(c, tickers[0])
    return { ...resp, linhas: [...resp.linhas, { natureza: 'interpretacao', texto: 'Isto explica a análise do app; não é recomendação de compra ou venda. A decisão é sua.' }] }
  }
  if (/compar/.test(q) && tickers.length >= 2) return compararAtivos(c, tickers[0], tickers[1])
  if (/(por que|porque|motivo).*(incompat|ressalva|nao (e|esta) compat|fora)/.test(q) || (/(incompat|compativel|compatibilidade)/.test(q) && tickers.length === 1))
    return consultarCompatibilidade(c, tickers[0])
  if (/(atend|criterio|compativeis|quais ativos|candidat)/.test(q)) return consultarCompatibilidade(c)
  if (/score/.test(q) && tickers.length) return consultarScores(c, tickers[0])
  if (/radar/.test(q)) return consultarRadar(c)
  if (/(dividend|provent|jcp|rendiment|recebi)/.test(q)) {
    const m = q.match(/(\d{1,3})\s*mes/)
    return consultarProventos(c, m ? Number(m[1]) : /\bano\b/.test(q) ? 12 : 12)
  }
  if (/reserva/.test(q) || /(meta|perfil)/.test(q)) return consultarPerfil(c)
  if (/(aporte|simulac)/.test(q)) return consultarAporte(c)
  if (/(alerta|pendenc)/.test(q)) return consultarAlertas(c)
  if (/(relatorio|imposto|\bir\b|darf)/.test(q)) return consultarRelatorios()
  if (/(carteira|posic|patrimonio|composic)/.test(q)) return consultarCarteira(c)
  if (tickers.length === 1) return consultarScores(c, tickers[0])
  return r(null, [
    { natureza: 'aviso', texto: 'No modo local eu só respondo perguntas conhecidas, com dados do app. Não sei responder esta sem inventar.' },
    { natureza: 'aviso', texto: `Exemplos: ${PERGUNTAS_FREQUENTES.slice(0, 4).join(' · ')}` },
  ], [], true)
}

/** Aviso de dados desatualizados para acrescentar a qualquer resposta. */
export function avisosGerais(c: ContextoAssistente): Linha[] {
  const out: Linha[] = []
  const semPreco = c.posicoes.filter((p) => p.valor === null).length
  if (semPreco) out.push({ natureza: 'aviso', texto: `${semPreco} posição(ões) sem cotação recente: valores pelo custo.` })
  if (c.score?.execucao.status === 'defasado') out.push({ natureza: 'aviso', texto: 'Werner Score defasado.' })
  return out
}

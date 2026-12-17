/**
 * Classificação dos itens importados (prévia), antes de qualquer gravação.
 * Duplicidade em três níveis (especificação ChatGPT, v0.4.0):
 *   1. hash do arquivo já confirmado  → bloqueia a importação inteira;
 *   2. identificador externo já existe → "duplicado" (ignorado por padrão);
 *   3. impressão digital financeira igual a um registro existente → "possível duplicidade":
 *      conciliar, importar mesmo assim ou ignorar. Nunca exclui negócio legítimo automaticamente.
 * D-019: valor informado diverge de quantidade × preço em mais de R$ 0,01 → "conferência".
 * D-021: quantidade do provento diferente da posição na data-com → aviso.
 */
import Big from 'big.js'
import { calcularCarteira, divergenciasCustodia, validarMudanca, type Movimentos, type Operacao } from '../carteira'
import { quantidadeNaDataCom, type Provento, type Recebimento } from '../proventos'
import { sha256Hex } from './leitura'
import type { ItemBruto, Origem, TipoRegistro } from './modelos'

export type StatusItem = 'novo' | 'duplicado' | 'possivel_duplicidade' | 'conferencia' | 'pendente' | 'erro'
export type AcaoItem = 'importado' | 'ignorado' | 'conciliado' | 'mantido_pendente'

export type ItemProcessado = ItemBruto & {
  fingerprint: string | null
  identificador_externo: string | null
  /** D-023: true = código oficial da linha na origem; false = sintético (não prova duplicidade). */
  identificador_oficial?: boolean
  status: StatusItem
  acao: AcaoItem
  acoesPossiveis: AcaoItem[]
  /** Registro existente para conciliação (possível duplicidade). */
  conciliar_operacao_id?: string
  conciliar_provento_id?: string
  /** Anúncio existente que este crédito quita (correspondência segura). */
  vinculo_provento_id?: string
  descricaoVinculo?: string
}

export const TOLERANCIA = new Big('0.01')
const n = (v: unknown) => (v === null || v === undefined || v === '' ? '' : new Big(v as string).toString())

/** Impressão digital financeira: mesmos dados econômicos → mesmo valor, independente da origem. */
export function textoFingerprint(tipo: TipoRegistro, d: Record<string, unknown>): string | null {
  if (tipo === 'operacao') return ['op', d.data, d.ticker, d.tipo_operacao, n(d.quantidade), n(d.preco_unitario), d.instituicao].join('|')
  if (tipo === 'provento_anuncio') return ['pa', d.ticker, d.tipo_provento, d.data_com ?? d.data_pagamento_prevista, n(d.valor_unitario), d.instituicao].join('|')
  if (tipo === 'provento_credito') return ['pc', d.ticker, d.tipo_provento, d.data_recebimento, n(d.valor_bruto), d.instituicao].join('|')
  return null
}
export const fingerprintDe = async (tipo: TipoRegistro, d: Record<string, unknown>) => {
  const t = textoFingerprint(tipo, d)
  return t ? sha256Hex(t) : null
}

type Existentes = { operacoes: Operacao[]; proventos: Provento[]; recebimentos: Recebimento[]; referencias?: string[]; movimentos?: Movimentos }

export async function processarItens(brutos: ItemBruto[], origem: Origem, existentes: Existentes): Promise<ItemProcessado[]> {
  // Identificadores já usados na carteira
  const idsExistentes = new Set<string>([
    ...existentes.operacoes.map((o) => o.identificador_externo),
    ...existentes.proventos.map((p) => p.identificador_externo),
    ...existentes.recebimentos.map((r) => r.identificador_externo),
    ...(existentes.referencias ?? []),
  ].filter((x): x is string => !!x))

  // Impressões digitais dos registros existentes (inclusive manuais, calculadas na hora)
  const fpsExistentes = new Map<string, { id: string; tipo: 'op' | 'prov'; desc: string }[]>()
  const addFp = (fp: string | null, v: { id: string; tipo: 'op' | 'prov'; desc: string }) => {
    if (!fp) return
    if (!fpsExistentes.has(fp)) fpsExistentes.set(fp, [])
    fpsExistentes.get(fp)!.push(v)
  }
  for (const o of existentes.operacoes) {
    addFp(o.fingerprint ?? await fingerprintDe('operacao', { ...o }), { id: o.id, tipo: 'op', desc: `${o.tipo_operacao} ${o.ticker} ${o.data} (${o.origem === 'importacao' ? 'importada' : 'manual'})` })
  }
  for (const p of existentes.proventos) {
    const tipo: TipoRegistro = p.status === 'recebido' && p.data_recebimento ? 'provento_credito' : 'provento_anuncio'
    addFp(p.fingerprint ?? await fingerprintDe(tipo, { ...p }), { id: p.id, tipo: 'prov', desc: `${p.tipo_provento} ${p.ticker} (${p.status})` })
  }

  const ocorrencias = new Map<string, number>()
  const usadosNaConciliacao = new Set<string>()
  const saida: ItemProcessado[] = []

  for (const b of brutos) {
    const base = { ...b, mensagens: [...b.mensagens] }
    if (b.erro) { saida.push({ ...base, fingerprint: null, identificador_externo: null, status: 'erro', acao: 'ignorado', acoesPossiveis: ['ignorado'] }); continue }
    if (!['operacao', 'provento_anuncio', 'provento_credito'].includes(b.tipo_registro)) {
      saida.push({ ...base, fingerprint: null, identificador_externo: null, status: 'pendente', acao: 'mantido_pendente', acoesPossiveis: ['mantido_pendente', 'ignorado'] })
      continue
    }
    const fp = await fingerprintDe(b.tipo_registro, b.dados)
    const occ = (ocorrencias.get(fp!) ?? 0) + 1
    ocorrencias.set(fp!, occ)
    // D-023 revisada: identificador OFICIAL (código da linha na origem) × SINTÉTICO (impressão digital + ocorrência).
    // Só o oficial prova duplicidade; o sintético repetido é apenas "possível duplicidade".
    const oficial = !!b.idOrigem
    let idExt = oficial ? `${origem}:${b.idOrigem}` : `${origem}:sintetico:${fp!.slice(0, 20)}:${occ}`
    const item: ItemProcessado = { ...base, fingerprint: fp, identificador_externo: idExt, identificador_oficial: oficial, status: 'novo', acao: 'importado', acoesPossiveis: ['importado', 'ignorado'] }

    if (oficial && idsExistentes.has(idExt)) {
      item.status = 'duplicado'; item.acao = 'ignorado'; item.acoesPossiveis = ['ignorado']
      item.mensagens.push('Já importado antes (mesmo identificador oficial da origem).')
      saida.push(item); continue
    }
    if (!oficial && idsExistentes.has(idExt)) {
      // Escolhe a próxima ocorrência livre, para que "importar mesmo assim" não colida com o registro anterior
      let k = occ
      while (idsExistentes.has(`${origem}:sintetico:${fp!.slice(0, 20)}:${k}`)) k++
      idExt = `${origem}:sintetico:${fp!.slice(0, 20)}:${k}`
      item.identificador_externo = idExt
      item.status = 'possivel_duplicidade'; item.acao = 'ignorado'; item.acoesPossiveis = ['ignorado', 'importado']
      item.mensagens.push('Mesmo conteúdo de uma linha importada antes. Sem código oficial da origem, isso não prova duplicidade: confira (pode ser um negócio repetido legítimo).')
    }
    idsExistentes.add(idExt)

    const candidatos = (fpsExistentes.get(fp!) ?? []).filter((c) => !usadosNaConciliacao.has(c.id))
    if (candidatos.length && item.status === 'novo') {
      const c = candidatos[0]
      usadosNaConciliacao.add(c.id)
      item.status = 'possivel_duplicidade'; item.acao = 'conciliado'; item.acoesPossiveis = ['conciliado', 'importado', 'ignorado']
      if (c.tipo === 'op') item.conciliar_operacao_id = c.id; else item.conciliar_provento_id = c.id
      item.descricaoVinculo = c.desc
      item.mensagens.push(`Igual a um registro existente: ${c.desc}. Sugestão: conciliar (não duplica).`)
    }

    // D-019: valor informado × calculado
    if (b.valorInformado && item.status === 'novo') {
      const calc = b.tipo_registro === 'operacao'
        ? new Big(b.dados.quantidade!).times(b.dados.preco_unitario!).round(2, Big.roundHalfUp)
        : new Big(b.dados.quantidade_base!).times(b.dados.valor_unitario!).round(2, Big.roundHalfUp)
      if (calc.minus(b.valorInformado).abs().gt(TOLERANCIA)) {
        item.status = 'conferencia'; item.acao = 'mantido_pendente'; item.acoesPossiveis = ['mantido_pendente', 'importado', 'ignorado']
        item.mensagens.push(`Valor informado R$ ${b.valorInformado} difere do calculado R$ ${calc.toString()} em mais de R$ 0,01. Confira antes de importar.`)
      }
    }

    // Crédito: tenta vincular a um anúncio existente com correspondência segura (exatamente um candidato)
    if (b.tipo_registro === 'provento_credito' && item.status === 'novo') {
      const d = b.dados
      const recebidoPor = new Map<string, Big>()
      for (const r of existentes.recebimentos) recebidoPor.set(r.provento_id, (recebidoPor.get(r.provento_id) ?? new Big(0)).plus(r.valor_bruto))
      const anuncios = existentes.proventos.filter((p) =>
        ['anunciado', 'parcialmente_recebido', 'estimado'].includes(p.status) && p.ticker === d.ticker && p.tipo_provento === d.tipo_provento
        && p.instituicao === d.instituicao && (!p.data_com || p.data_com <= d.data_recebimento!)
        && new Big(p.valor_bruto).minus(recebidoPor.get(p.id) ?? 0).gte(d.valor_bruto!)
        && (!p.data_pagamento_prevista || Math.abs(diasEntre(p.data_pagamento_prevista, d.data_recebimento!)) <= 7))
      if (anuncios.length === 1) {
        // D-024 revisada: candidato único não garante correspondência → sempre pede confirmação
        item.vinculo_provento_id = anuncios[0].id
        item.descricaoVinculo = `anúncio de ${anuncios[0].ticker} (${anuncios[0].data_pagamento_prevista ?? anuncios[0].data_com})`
        item.status = 'conferencia'; item.acao = 'mantido_pendente'; item.acoesPossiveis = ['importado', 'mantido_pendente', 'ignorado']
        item.mensagens.push(`Correspondência inferida com o ${item.descricaoVinculo} (mesmo ativo, tipo, instituição e saldo; pagamento até 7 dias de diferença). Confirme: “Importar” quita esse anúncio.`)
      } else if (anuncios.length > 1) {
        item.status = 'conferencia'; item.acao = 'mantido_pendente'; item.acoesPossiveis = ['mantido_pendente', 'importado', 'ignorado']
        item.mensagens.push(`Há ${anuncios.length} anúncios compatíveis: vínculo não é seguro. Confira; se importar, vira um provento recebido novo.`)
      }
    }

    // D-021: quantidade do provento × posição na data-com
    if (b.tipo_registro !== 'operacao' && b.dados.data_com) {
      const pos = quantidadeNaDataCom(existentes.operacoes, b.dados.ticker!, b.dados.data_com, b.dados.instituicao!, existentes.movimentos)
      if (!pos.eq(b.dados.quantidade_base!)) item.mensagens.push(`Quantidade ${b.dados.quantidade_base} difere da posição registrada na data-com (${pos.toString()}). Vale o informado pela instituição.`)
    }
    saida.push(item)
  }
  return saida
}

function diasEntre(a: string, b: string) {
  return (Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 864e5
}

/** Operações que entram na carteira com as decisões atuais (para validar posição antes de confirmar). */
export function operacoesSimuladas(itens: ItemProcessado[], carteiraId: string): Operacao[] {
  return itens.filter((i) => i.tipo_registro === 'operacao' && i.acao === 'importado').map((i) => ({
    id: `import-${i.linha}`, carteira_id: carteiraId, instituicao: i.dados.instituicao!, ticker: i.dados.ticker!,
    tipo_ativo: i.dados.tipo_ativo as Operacao['tipo_ativo'], tipo_operacao: i.dados.tipo_operacao as Operacao['tipo_operacao'],
    data: i.dados.data!, quantidade: i.dados.quantidade!, preco_unitario: i.dados.preco_unitario!, taxa_b3: i.dados.taxa_b3 ?? '0',
    corretagem: i.dados.corretagem ?? '0', outras_taxas: i.dados.outras_taxas ?? '0',
    origem_taxa_b3: (i.dados.origem_taxa_b3 as Operacao['origem_taxa_b3']) ?? 'estimada', criado_em: `z${String(i.linha).padStart(8, '0')}`,
  }))
}

/** Problemas de posição (bloqueiam) e divergências de custódia (avisam) com as decisões atuais. */
export function validarPosicoes(existentes: Operacao[], itens: ItemProcessado[], carteiraId: string, m: Movimentos = {}) {
  const depois = [...existentes, ...operacoesSimuladas(itens, carteiraId)]
  return { bloqueios: validarMudanca(existentes, depois, m), custodia: divergenciasCustodia(existentes, depois, m), posicoes: calcularCarteira(depois, m).posicoes }
}

export function resumirItens(itens: ItemProcessado[]) {
  const conta = (f: (i: ItemProcessado) => boolean) => itens.filter(f).length
  const datas = itens.map((i) => i.dados.data ?? i.dados.data_recebimento ?? i.dados.data_com ?? i.dados.data_pagamento_prevista).filter((x): x is string => !!x).sort()
  return {
    total: itens.length,
    importar: conta((i) => i.acao === 'importado'), conciliar: conta((i) => i.acao === 'conciliado'),
    ignorar: conta((i) => i.acao === 'ignorado'), pendentes: conta((i) => i.acao === 'mantido_pendente'),
    erros: conta((i) => i.status === 'erro'), duplicados: conta((i) => i.status === 'duplicado'),
    possiveis: conta((i) => i.status === 'possivel_duplicidade'), conferencia: conta((i) => i.status === 'conferencia'),
    periodoInicio: datas[0] ?? null, periodoFim: datas.at(-1) ?? null,
  }
}

/** Monta os itens para a função confirmar_importacao do banco (só dados normalizados). */
export function montarPayload(itens: ItemProcessado[]) {
  return itens.map((i) => ({
    linha: i.linha, tipo_registro: i.tipo_registro, status: i.status, acao: i.acao, mensagens: i.mensagens,
    identificador_externo: i.acao === 'ignorado' && i.status === 'erro' ? null : i.identificador_externo,
    fingerprint: i.fingerprint,
    dados: i.dados,
    vinculo_operacao_id: i.acao === 'conciliado' ? i.conciliar_operacao_id ?? null : null,
    vinculo_provento_id: i.acao === 'conciliado' ? i.conciliar_provento_id ?? null
      : i.acao === 'importado' && i.tipo_registro === 'provento_credito' ? i.vinculo_provento_id ?? null : null,
  }))
}

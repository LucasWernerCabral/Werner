/**
 * Adaptadores de formato. Cada um transforma linhas da planilha em itens brutos normalizados.
 * v0.4.0: modelos próprios (operações e proventos) + extrato de Negociação da Área do Investidor B3.
 * Banco Inter, Clear e extrato de Movimentação da B3 ficam para a próxima versão (adaptadores).
 */
import Big from 'big.js'
import { estimarTaxaB3, normInstituicao, normTicker, sugerirTipoAtivo, TICKER_VALIDO, type TipoAtivo } from '../carteira'
import type { TipoProvento } from '../proventos'
import { chave, lerData as lerDataBase, lerNumero, lerTipoAtivo, lerTipoOperacao, lerTipoProvento, mapearCabecalho } from './normalizacao'

export type Origem = 'modelo_operacoes' | 'modelo_proventos' | 'b3_negociacao'
export type TipoRegistro = 'operacao' | 'provento_anuncio' | 'provento_credito' | 'evento_corporativo' | 'transferencia' | 'desconhecido'

export const VERSOES_PARSER: Record<Origem, string> = {
  modelo_operacoes: 'modelo_operacoes@1',
  modelo_proventos: 'modelo_proventos@1',
  b3_negociacao: 'b3_negociacao@1',
}
export const ROTULO_ORIGEM: Record<Origem, string> = {
  modelo_operacoes: 'Modelo Werner — operações',
  modelo_proventos: 'Modelo Werner — proventos',
  b3_negociacao: 'B3 — extrato de Negociação',
}

export type ItemBruto = {
  linha: number // número da linha no arquivo (1 = cabeçalho)
  tipo_registro: TipoRegistro
  dados: Record<string, string | null>
  idOrigem?: string // identificador da própria linha, se o arquivo tiver
  valorInformado?: string | null // valor total informado no arquivo (conferência D-019)
  mensagens: string[]
  erro: boolean
}

const AP_OPERACOES = {
  data: ['data', 'datadonegocio', 'datanegocio', 'datadopregao', 'datapregao', 'dataoperacao', 'datadaoperacao'],
  tipo: ['tipo', 'tipodemovimentacao', 'tipomovimentacao', 'cv', 'operacao', 'compravenda', 'tipooperacao', 'tipodeoperacao'],
  ticker: ['ticker', 'ativo', 'codigo', 'codigodenegociacao', 'codigonegociacao', 'papel', 'codigodoativo'],
  tipo_ativo: ['tipoativo', 'tipodeativo', 'classe', 'categoria'],
  quantidade: ['quantidade', 'qtd', 'qtde', 'quant'],
  preco: ['preco', 'precounitario', 'valorunitario', 'preconegocio'],
  valor: ['valor', 'valortotal', 'total', 'valordaoperacao', 'valoroperacao'],
  taxa_b3: ['taxab3', 'taxasb3', 'emolumentos', 'taxas'],
  corretagem: ['corretagem'],
  outras_taxas: ['outrastaxas', 'outros', 'outroscustos'],
  instituicao: ['instituicao', 'corretora', 'banco', 'instituicaofinanceira'],
  identificador: ['identificador', 'id', 'identificadorexterno', 'numeronegocio', 'nota'],
  observacoes: ['observacoes', 'observacao', 'obs'],
  mercado: ['mercado'],
}
const AP_PROVENTOS = {
  registro: ['registro', 'tiporegistro', 'natureza'],
  ticker: ['ticker', 'ativo', 'codigo', 'papel', 'codigodenegociacao'],
  tipo_ativo: ['tipoativo', 'tipodeativo', 'classe'],
  tipo_provento: ['tipoprovento', 'tipodeprovento', 'provento', 'evento'],
  status: ['status', 'situacao'],
  data_anuncio: ['dataanuncio', 'datadoanuncio', 'dataaprovacao'],
  data_com: ['datacom', 'dataex_com', 'dataultimodiacom'],
  data_ex: ['dataex'],
  data_pagamento: ['datapagamento', 'datadepagamento', 'pagamentoprevisto', 'datapagamentoprevista', 'previsao'],
  data_credito: ['datacredito', 'datadocredito', 'datarecebimento', 'datadorecebimento'],
  quantidade: ['quantidade', 'qtd', 'quantidadebase', 'quantidadeelegivel'],
  valor_unitario: ['valorunitario', 'valorporacao', 'valorporcota', 'precounitario'],
  valor_bruto: ['valorbruto', 'bruto', 'valor', 'valortotal'],
  irrf: ['irrf', 'ir', 'irretido', 'impostoretido'],
  outras_deducoes: ['outrasdeducoes', 'deducoes'],
  instituicao: ['instituicao', 'corretora', 'banco'],
  identificador: ['identificador', 'id', 'identificadorexterno'],
  observacoes: ['observacoes', 'observacao', 'obs'],
}

/** Procura o cabeçalho nas 15 primeiras linhas e identifica o formato. */
export function identificarFormato(linhas: string[][]): { origem: Origem; indiceCabecalho: number } | null {
  for (let i = 0; i < Math.min(linhas.length, 15); i++) {
    const k = linhas[i].map(chave)
    if (k.includes('datadonegocio') && k.includes('codigodenegociacao')) return { origem: 'b3_negociacao', indiceCabecalho: i }
    if ((k.includes('registro') || k.includes('tipoprovento')) && k.some((x) => AP_PROVENTOS.valor_unitario.includes(x))) return { origem: 'modelo_proventos', indiceCabecalho: i }
    const m = mapearCabecalho(linhas[i], AP_OPERACOES)
    if (m.data !== undefined && m.tipo !== undefined && m.ticker !== undefined && m.quantidade !== undefined) return { origem: 'modelo_operacoes', indiceCabecalho: i }
  }
  return null
}

const hoje = () => new Date().toLocaleDateString('sv-SE')

export function converter(linhas: string[][], origem: Origem, indiceCabecalho: number, instituicaoPadrao = '', datas1904 = false): ItemBruto[] {
  const lerD = (v: unknown) => lerDataBase(v, datas1904)
  return origem === 'modelo_proventos'
    ? converterProventos(linhas, indiceCabecalho, instituicaoPadrao, lerD)
    : converterOperacoes(linhas, indiceCabecalho, instituicaoPadrao, lerD)
}

function converterOperacoes(linhas: string[][], hi: number, instPadrao: string, lerData: (v: unknown) => string | null): ItemBruto[] {
  const mapa = mapearCabecalho(linhas[hi], AP_OPERACOES)
  return linhas.slice(hi + 1).map((r, i): ItemBruto => {
    const linha = hi + i + 2
    const g = (c: keyof typeof AP_OPERACOES) => (mapa[c] === undefined ? '' : r[mapa[c]!] ?? '')
    const msgs: string[] = []
    const tipoTxt = g('tipo')
    const mercado = chave(g('mercado'))
    const tipo = lerTipoOperacao(tipoTxt)
    const ticker = normTicker(g('ticker'))
    // Eventos e transferências conhecidos ficam pendentes, nunca descartados em silêncio
    const k = chave(tipoTxt)
    if (/desdobr|grupam|bonific|subscri|incorpor|fracao|atualizacao/.test(k)) {
      return { linha, tipo_registro: 'evento_corporativo', dados: { ticker, descricao: tipoTxt }, mensagens: [`Evento “${tipoTxt}” ainda não é suportado: fica pendente.`], erro: false }
    }
    if (/transfer/.test(k)) {
      return { linha, tipo_registro: 'transferencia', dados: { ticker, descricao: tipoTxt }, mensagens: ['Transferência de custódia ainda não é suportada: fica pendente.'], erro: false }
    }
    if (mercado && /opcao|futuro|termo/.test(mercado)) {
      return { linha, tipo_registro: 'desconhecido', dados: { ticker, descricao: g('mercado') }, mensagens: [`Mercado “${g('mercado')}” não é suportado (perfil conservador): fica pendente.`], erro: false }
    }
    const data = lerData(g('data'))
    const qtd = lerNumero(g('quantidade'), true)
    let preco = lerNumero(g('preco'))
    const valor = lerNumero(g('valor'))
    if ((!preco || new Big(preco).eq(0)) && valor && qtd && !new Big(qtd).eq(0)) preco = new Big(valor).abs().div(new Big(qtd).abs()).round(6).toString()
    if (!data) msgs.push(`Data inválida: “${g('data')}”.`)
    else if (data > hoje()) msgs.push('Data no futuro.')
    if (!tipo) msgs.push(`Tipo “${tipoTxt}” não reconhecido (use Compra ou Venda).`)
    if (!TICKER_VALIDO.test(ticker)) msgs.push(`Código “${g('ticker')}” inválido.`)
    if (!qtd || new Big(qtd).lte(0)) msgs.push('Quantidade inválida.')
    if (!preco || new Big(preco).lte(0)) msgs.push('Preço inválido.')
    const instituicao = normInstituicao(g('instituicao') || instPadrao)
    if (!instituicao) msgs.push('Instituição não informada.')
    const erro = msgs.length > 0
    const taxaInf = lerNumero(g('taxa_b3'))
    const taxa = taxaInf ?? (!erro ? estimarTaxaB3(qtd!, preco!).toString() : null)
    return {
      linha, tipo_registro: 'operacao', erro, mensagens: msgs,
      idOrigem: g('identificador') || undefined,
      valorInformado: valor ? new Big(valor).abs().toString() : null,
      dados: {
        data, ticker, tipo_operacao: tipo, instituicao,
        tipo_ativo: lerTipoAtivo(g('tipo_ativo')) ?? (ticker ? sugerirTipoAtivo(ticker) : null),
        quantidade: qtd ? new Big(qtd).abs().toString() : null, preco_unitario: preco,
        taxa_b3: taxa, origem_taxa_b3: taxaInf ? 'nota_corretagem' : 'estimada',
        corretagem: lerNumero(g('corretagem')) ?? '0', outras_taxas: lerNumero(g('outras_taxas')) ?? '0',
        observacoes: g('observacoes') || null,
      },
    }
  })
}

function converterProventos(linhas: string[][], hi: number, instPadrao: string, lerData: (v: unknown) => string | null): ItemBruto[] {
  const mapa = mapearCabecalho(linhas[hi], AP_PROVENTOS)
  return linhas.slice(hi + 1).map((r, i): ItemBruto => {
    const linha = hi + i + 2
    const g = (c: keyof typeof AP_PROVENTOS) => (mapa[c] === undefined ? '' : r[mapa[c]!] ?? '')
    const msgs: string[] = []
    const reg = chave(g('registro'))
    const ticker = normTicker(g('ticker'))
    const tipoAtivo: TipoAtivo = lerTipoAtivo(g('tipo_ativo')) ?? sugerirTipoAtivo(ticker)
    const tipoProv: TipoProvento | null = lerTipoProvento(g('tipo_provento'))
    const dataCredito = lerData(g('data_credito'))
    const ehCredito = /credito|recebido|pago/.test(reg) || (!reg && !!dataCredito)
    const qtd = lerNumero(g('quantidade'), true)
    const unit = lerNumero(g('valor_unitario'))
    let bruto = lerNumero(g('valor_bruto'))
    const calculado = qtd && unit ? new Big(qtd).times(unit).round(2, Big.roundHalfUp).toString() : null
    if (!bruto) bruto = calculado
    const dataCom = lerData(g('data_com'))
    const dataPag = lerData(g('data_pagamento'))
    if (!TICKER_VALIDO.test(ticker)) msgs.push(`Código “${g('ticker')}” inválido.`)
    if (!tipoProv) msgs.push(`Tipo de provento “${g('tipo_provento')}” não reconhecido.`)
    if (!qtd || new Big(qtd).lte(0)) msgs.push('Quantidade inválida.')
    if (!unit || new Big(unit).lte(0)) msgs.push('Valor unitário inválido.')
    if (ehCredito && !dataCredito) msgs.push('Crédito sem data de crédito.')
    if (dataCredito && dataCredito > hoje()) msgs.push('Data de crédito no futuro.')
    if (!dataCom && !dataPag && !dataCredito) msgs.push('Sem data-com, data de pagamento ou de crédito.')
    const instituicao = normInstituicao(g('instituicao') || instPadrao)
    if (!instituicao) msgs.push('Instituição não informada.')
    const st = chave(g('status'))
    return {
      linha, tipo_registro: ehCredito ? 'provento_credito' : 'provento_anuncio', erro: msgs.length > 0, mensagens: msgs,
      idOrigem: g('identificador') || undefined,
      valorInformado: lerNumero(g('valor_bruto')),
      dados: {
        instituicao, ticker, tipo_ativo: tipoAtivo, tipo_provento: tipoProv,
        status: ehCredito ? 'recebido' : st.startsWith('estim') ? 'estimado' : 'anunciado',
        data_anuncio: lerData(g('data_anuncio')), data_com: dataCom, data_ex: lerData(g('data_ex')),
        data_pagamento_prevista: dataPag, data_recebimento: ehCredito ? dataCredito : null,
        quantidade_base: qtd, valor_unitario: unit, valor_bruto: calculado ?? bruto,
        valor_irrf: lerNumero(g('irrf')) ?? '0', outras_deducoes: lerNumero(g('outras_deducoes')) ?? '0',
        observacoes: g('observacoes') || null, fonte: 'Importação de planilha',
      },
    }
  })
}

/** Conteúdo dos modelos para download (CSV com ponto e vírgula, padrão brasileiro). */
export const MODELOS_CSV = {
  operacoes: 'data;tipo;ticker;tipo_ativo;quantidade;preco;valor;taxa_b3;corretagem;outras_taxas;instituicao;identificador;observacoes\n' +
    '10/01/2026;Compra;TAEE11;acao;10;35,50;355,00;;0;0;Banco Inter;;exemplo: apague esta linha\n',
  proventos: 'registro;ticker;tipo_ativo;tipo_provento;status;data_com;data_ex;data_pagamento;data_credito;quantidade;valor_unitario;valor_bruto;irrf;outras_deducoes;instituicao;identificador;observacoes\n' +
    'anuncio;TAEE11;acao;dividendo;anunciado;10/03/2026;11/03/2026;15/04/2026;;10;0,80;8,00;;;Banco Inter;;exemplo: apague esta linha\n' +
    'credito;TAEE11;acao;dividendo;;10/03/2026;;;15/04/2026;10;0,80;8,00;0;0;Banco Inter;;exemplo: apague esta linha\n',
}

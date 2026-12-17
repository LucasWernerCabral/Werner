import { describe, expect, it } from 'vitest'
import { strToU8, zipSync } from 'fflate'
import { estimarTaxaB3, type Operacao } from '../carteira'
import type { Provento } from '../proventos'
import { LIMITES, decodificarTexto, lerArquivo, lerCSV, sanitizar, sha256Hex } from './leitura'
import { converter, identificarFormato } from './modelos'
import { lerData, lerNumero } from './normalizacao'
import { montarPayload, processarItens, resumirItens, validarPosicoes } from './processar'

describe('normalização', () => {
  it('números em formatos BR e US, sem ponto flutuante', () => {
    expect(lerNumero('R$ 1.234,56')).toBe('1234.56')
    expect(lerNumero('1,234.56')).toBe('1234.56')
    expect(lerNumero('28.50')).toBe('28.5')
    expect(lerNumero('1.000', true)).toBe('1000')
    expect(lerNumero('(10,00)')).toBe('-10')
    expect(lerNumero('0,0234567891')).toBe('0.0234567891')
    expect(lerNumero('abc')).toBeNull()
    expect(lerNumero('')).toBeNull()
  })
  it('datas dd/mm/aaaa, ISO, aa, série do Excel; recusa data impossível', () => {
    expect(lerData('05/03/2026')).toBe('2026-03-05')
    expect(lerData('2026-03-05')).toBe('2026-03-05')
    expect(lerData('5-3-26')).toBe('2026-03-05')
    expect(lerData('46086')).toBe('2026-03-05')
    expect(lerData('31/02/2026')).toBeNull()
    expect(lerData('ontem')).toBeNull()
  })
})

describe('leitura de arquivos', () => {
  it('CSV com ponto e vírgula, vírgula, tabulação e BOM', () => {
    expect(lerCSV('\uFEFFa;b\n1;"2;3"\n')).toEqual([['a', 'b'], ['1', '2;3']])
    expect(lerCSV('a,b\n1,2\n')).toEqual([['a', 'b'], ['1', '2']])
    expect(lerCSV('a\tb\n1\t2\n')).toEqual([['a', 'b'], ['1', '2']])
  })
  it('Windows-1252 é detectado', () => {
    const bytes = new Uint8Array([0x4e, 0x65, 0x67, 0x6f, 0x63, 0x69, 0x61, 0xe7, 0xe3, 0x6f]) // "Negociação" em cp1252
    expect(decodificarTexto(bytes)).toBe('Negociação')
  })
  it('XLSX: lê a primeira planilha com textos compartilhados e números', async () => {
    const xlsx = zipSync({
      'xl/workbook.xml': strToU8('<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Negociação" sheetId="1" r:id="rId1"/></sheets></workbook>'),
      'xl/_rels/workbook.xml.rels': strToU8('<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>'),
      'xl/sharedStrings.xml': strToU8('<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><si><t>data</t></si><si><t>ticker</t></si><si><t>BBAS3</t></si></sst>'),
      'xl/worksheets/sheet1.xml': strToU8('<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row><row r="2"><c r="A2"><v>46086</v></c><c r="C2" t="s"><v>2</v></c></row></sheetData></worksheet>'),
    })
    const r = await lerArquivo('x.xlsx', xlsx)
    expect(r.formato).toBe('xlsx')
    expect(r.linhas).toEqual([['data', 'ticker'], ['46086', '', 'BBAS3']])
    expect(r.hash).toMatch(/^[0-9a-f]{64}$/)
  })
  it('SHA-256 conhecido', async () => {
    expect(await sha256Hex('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
  })
})

describe('D-022 — proteção na leitura', () => {
  const W = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"'
  const planilha = (sheet: string, workbookPr = '') => zipSync({
    'xl/workbook.xml': strToU8(`<workbook ${W}>${workbookPr}<sheets><sheet name="a" sheetId="1"/></sheets></workbook>`),
    'xl/worksheets/sheet1.xml': strToU8(`<worksheet ${W}><sheetData>${sheet}</sheetData></worksheet>`),
  })
  it('ZIP bomb: conteúdo que descompacta demais é recusado antes de abrir', async () => {
    const enorme = new Uint8Array(LIMITES.bytesDescompactadosPorParte + 10) // zeros comprimem muito
    const bomba = zipSync({ 'xl/worksheets/sheet1.xml': enorme }, { level: 9 })
    expect(bomba.length).toBeLessThan(LIMITES.bytesArquivo)
    await expect(lerArquivo('b.xlsx', bomba)).rejects.toThrow(/segurança/)
  })
  it('arquivo grande demais e arquivos com macro são recusados', async () => {
    await expect(lerArquivo('g.csv', new Uint8Array(LIMITES.bytesArquivo + 1))).rejects.toThrow(/10 MB/)
    await expect(lerArquivo('m.xlsm', planilha(''))).rejects.toThrow(/macros/)
    const comVba = zipSync({ 'xl/workbook.xml': strToU8(`<workbook ${W}/>`), 'xl/vbaProject.bin': new Uint8Array([1, 2, 3]) })
    await expect(lerArquivo('m.xlsx', comVba)).rejects.toThrow(/macros/)
  })
  it('fórmulas não são executadas: vale o último valor salvo; sem valor, célula vazia', async () => {
    const r = await lerArquivo('f.xlsx', planilha('<row r="1"><c r="A1"><f>1+1</f><v>2</v></c><c r="B1"><f>HYPERLINK("x")</f></c></row>'))
    expect(r.linhas).toEqual([['2', '']])
  })
  it('células que começam com = ou @ são neutralizadas', () => {
    expect(sanitizar([['=CMD()', '@SUM(1)', '-5', 'texto']])).toEqual([["'=CMD()", "'@SUM(1)", '-5', 'texto']])
  })
  it('limite de linhas', () => {
    expect(() => sanitizar(Array.from({ length: LIMITES.linhas + 1 }, () => ['x']))).toThrow(/linhas/)
  })
  it('datas do Excel em base 1904 são convertidas corretamente', async () => {
    const r = await lerArquivo('d.xlsx', planilha('<row r="1"><c r="A1"><v>44624</v></c></row>', '<workbookPr date1904="1"/>'))
    expect(r.datas1904).toBe(true)
    expect(lerData(r.linhas[0][0], true)).toBe('2026-03-05')
    expect(lerData('46086', false)).toBe('2026-03-05')
  })
})

const B3 = [
  ['Data do Negócio', 'Tipo de Movimentação', 'Mercado', 'Prazo/Vencimento', 'Instituição', 'Código de Negociação', 'Quantidade', 'Preço', 'Valor'],
  ['05/03/2026', 'Compra', 'Mercado Fracionário', '-', 'INTER DISTRIBUIDORA DE TITULOS E VALORES MOBILIARIOS LTDA', 'TAEE11F', '7', 'R$ 35,10', 'R$ 245,70'],
  ['06/03/2026', 'Venda', 'Mercado à Vista', '-', 'CLEAR CORRETORA - GRUPO XP', 'BBAS3', '100', '27,5', '2.750,00'],
  ['07/03/2026', 'Compra', 'Opção de Compra', '-', 'INTER DTVM', 'PETRC40', '100', '1,00', '100,00'],
]

describe('identificação e adaptadores', () => {
  it('reconhece os três formatos', () => {
    expect(identificarFormato(B3)?.origem).toBe('b3_negociacao')
    expect(identificarFormato([['data', 'tipo', 'ticker', 'quantidade', 'preco']])?.origem).toBe('modelo_operacoes')
    expect(identificarFormato([['titulo do relatorio'], ['registro', 'ticker', 'tipo_provento', 'valor_unitario']])).toEqual({ origem: 'modelo_proventos', indiceCabecalho: 1 })
    expect(identificarFormato([['qualquer', 'coisa']])).toBeNull()
  })
  it('B3 Negociação: fracionário, instituição normalizada, taxa estimada, opção fica pendente', () => {
    const itens = converter(B3, 'b3_negociacao', 0)
    expect(itens[0].dados).toMatchObject({ ticker: 'TAEE11', instituicao: 'Banco Inter', tipo_operacao: 'compra', quantidade: '7', preco_unitario: '35.1', taxa_b3: '0.07', origem_taxa_b3: 'estimada', tipo_ativo: 'acao' })
    expect(itens[1].dados).toMatchObject({ ticker: 'BBAS3', instituicao: 'Clear', tipo_operacao: 'venda' })
    expect(itens[2].tipo_registro).toBe('desconhecido')
    expect(itens[0].linha).toBe(2)
  })
  it('eventos e transferências ficam pendentes; linhas ruins viram erro com motivo', () => {
    const itens = converter([
      ['data', 'tipo', 'ticker', 'quantidade', 'preco', 'instituicao'],
      ['01/02/2026', 'Desdobramento', 'ITSA4', '2', '', 'Inter'],
      ['01/02/2026', 'Transferência', 'ITSA4', '10', '', 'Inter'],
      ['32/02/2026', 'Compra', 'XX', '0', '-1', ''],
    ], 'modelo_operacoes', 0)
    expect(itens.map((i) => i.tipo_registro)).toEqual(['evento_corporativo', 'transferencia', 'operacao'])
    expect(itens[2].erro).toBe(true)
    expect(itens[2].mensagens.length).toBeGreaterThanOrEqual(4)
  })
  it('modelo de proventos separa anúncios e créditos', () => {
    const itens = converter([
      ['registro', 'ticker', 'tipo_provento', 'data_com', 'data_pagamento', 'data_credito', 'quantidade', 'valor_unitario', 'valor_bruto', 'irrf', 'instituicao'],
      ['anuncio', 'TAEE11', 'dividendo', '10/03/2026', '15/04/2026', '', '10', '0,80', '8,00', '', 'Inter'],
      ['credito', 'ITSA4', 'JCP', '01/03/2026', '', '01/04/2026', '100', '0,10', '10,00', '1,75', 'Inter'],
    ], 'modelo_proventos', 0)
    expect(itens.map((i) => i.tipo_registro)).toEqual(['provento_anuncio', 'provento_credito'])
    expect(itens[1].dados).toMatchObject({ tipo_provento: 'jcp', status: 'recebido', valor_irrf: '1.75', data_recebimento: '2026-04-01' })
  })
})

let k = 0
const op = (o: Partial<Operacao>): Operacao => {
  const r = { id: `o${++k}`, carteira_id: 'c', instituicao: 'Banco Inter', ticker: 'BBAS3', tipo_ativo: 'acao' as const,
    tipo_operacao: 'compra' as const, data: '2026-01-10', quantidade: '100', preco_unitario: '20', taxa_b3: '0', corretagem: '0',
    outras_taxas: '0', origem_taxa_b3: 'estimada' as const, criado_em: `x${k}`, origem: 'manual' as const, ...o }
  return { ...r, taxa_b3: estimarTaxaB3(r.quantidade, r.preco_unitario).toString() }
}
const OPS_CSV = (linhas: string[][]) => converter([['data', 'tipo', 'ticker', 'quantidade', 'preco', 'valor', 'instituicao', 'identificador'], ...linhas], 'modelo_operacoes', 0)

describe('classificação e duplicidades', () => {
  it('possível duplicidade com operação manual → conciliar; negócio repetido legítimo → novo', async () => {
    const manual = op({})
    const itens = await processarItens(OPS_CSV([
      ['10/01/2026', 'Compra', 'BBAS3', '100', '20', '', 'Inter', ''],
      ['10/01/2026', 'Compra', 'BBAS3', '100', '20', '', 'Inter', ''],
    ]), 'modelo_operacoes', { operacoes: [manual], proventos: [], recebimentos: [] })
    expect(itens[0]).toMatchObject({ status: 'possivel_duplicidade', acao: 'conciliado', conciliar_operacao_id: manual.id })
    expect(itens[1]).toMatchObject({ status: 'novo', acao: 'importado' })
    expect(itens[0].identificador_externo).not.toBe(itens[1].identificador_externo)
    expect(itens[0].fingerprint).toBe(itens[1].fingerprint)
  })
  it('identificador já existente → duplicado e ignorado', async () => {
    const primeira = await processarItens(OPS_CSV([['10/01/2026', 'Compra', 'BBAS3', '100', '20', '', 'Inter', 'N123']]), 'modelo_operacoes', { operacoes: [], proventos: [], recebimentos: [] })
    const existente = op({ identificador_externo: primeira[0].identificador_externo, fingerprint: primeira[0].fingerprint, origem: 'importacao' })
    const segunda = await processarItens(OPS_CSV([['10/01/2026', 'Compra', 'BBAS3', '100', '20', '', 'Inter', 'N123']]), 'modelo_operacoes', { operacoes: [existente], proventos: [], recebimentos: [] })
    expect(segunda[0]).toMatchObject({ status: 'duplicado', acao: 'ignorado', identificador_externo: 'modelo_operacoes:N123' })
  })
  it('D-023: identificador sintético repetido é só possível duplicidade, com novo id livre se importar', async () => {
    const linha = ['10/01/2026', 'Compra', 'BBAS3', '100', '20', '', 'Inter', '']
    const primeira = await processarItens(OPS_CSV([linha]), 'modelo_operacoes', { operacoes: [], proventos: [], recebimentos: [] })
    expect(primeira[0].identificador_externo).toMatch(/^modelo_operacoes:sintetico:[0-9a-f]{20}:1$/)
    expect(primeira[0].identificador_oficial).toBe(false)
    const existente = op({ id: 'x1', identificador_externo: primeira[0].identificador_externo, fingerprint: primeira[0].fingerprint, origem: 'importacao' })
    const segunda = await processarItens(OPS_CSV([linha]), 'modelo_operacoes', { operacoes: [existente], proventos: [], recebimentos: [] })
    expect(segunda[0]).toMatchObject({ status: 'possivel_duplicidade', acao: 'ignorado' })
    expect(segunda[0].acoesPossiveis).toContain('importado')
    expect(segunda[0].identificador_externo).toMatch(/:2$/)
  })
  it('D-019: valor total divergente em mais de R$ 0,01 vai para conferência', async () => {
    const itens = await processarItens(OPS_CSV([
      ['10/01/2026', 'Compra', 'ITSA4', '3', '10,10', '30,30', 'Inter', ''],
      ['10/01/2026', 'Compra', 'ITSA3', '3', '10,10', '30,50', 'Inter', ''],
    ]), 'modelo_operacoes', { operacoes: [], proventos: [], recebimentos: [] })
    expect(itens.map((i) => i.status)).toEqual(['novo', 'conferencia'])
    expect(itens[1].acao).toBe('mantido_pendente')
  })
  it('valida posição com as decisões e aponta divergência de custódia', async () => {
    const existentes = [op({ quantidade: '100', instituicao: 'Clear' })]
    const itens = await processarItens(OPS_CSV([
      ['01/02/2026', 'Venda', 'BBAS3', '50', '25', '', 'Inter', ''],
      ['02/02/2026', 'Venda', 'BBAS3', '80', '25', '', 'Inter', ''],
    ]), 'modelo_operacoes', { operacoes: existentes, proventos: [], recebimentos: [] })
    const v = validarPosicoes(existentes, itens, 'c')
    expect(v.bloqueios).toHaveLength(1)
    expect(v.custodia.length).toBeGreaterThan(0)
    itens[1].acao = 'ignorado'
    expect(validarPosicoes(existentes, itens, 'c').bloqueios).toHaveLength(0)
  })
})

describe('proventos importados', () => {
  const anuncio = (o: Partial<Provento>): Provento => ({
    id: `p${++k}`, carteira_id: 'c', instituicao: 'Banco Inter', ticker: 'TAEE11', tipo_ativo: 'acao', tipo_provento: 'dividendo',
    status: 'anunciado', data_anuncio: null, data_com: '2026-03-10', data_ex: null, data_pagamento_prevista: '2026-04-15', data_recebimento: null,
    quantidade_base: '10', valor_unitario: '0.8', valor_bruto: '8', aliquota_ir: null, valor_irrf: '0', outras_deducoes: '0',
    origem: 'manual', fonte: null, identificador_externo: null, observacoes: null, ...o,
  })
  const CRED = (vb = '8,00', data = '15/04/2026') => converter([
    ['registro', 'ticker', 'tipo_provento', 'data_com', 'data_credito', 'quantidade', 'valor_unitario', 'valor_bruto', 'instituicao'],
    ['credito', 'TAEE11', 'dividendo', '10/03/2026', data, '10', '0,80', vb, 'Inter'],
  ], 'modelo_proventos', 0)

  it('D-024: crédito com um único anúncio compatível é sugerido, mas só vincula após confirmação', async () => {
    const a = anuncio({})
    const itens = await processarItens(CRED(), 'modelo_proventos', { operacoes: [], proventos: [a], recebimentos: [] })
    expect(itens[0]).toMatchObject({ status: 'conferencia', acao: 'mantido_pendente', vinculo_provento_id: a.id })
    expect(montarPayload(itens)[0].vinculo_provento_id).toBeNull()
    itens[0].acao = 'importado' // usuário confirma
    expect(montarPayload(itens)[0].vinculo_provento_id).toBe(a.id)
  })
  it('dois anúncios compatíveis → conferência, sem vínculo automático', async () => {
    const itens = await processarItens(CRED(), 'modelo_proventos', { operacoes: [], proventos: [anuncio({}), anuncio({ valor_unitario: '0.9', valor_bruto: '9', quantidade_base: '10' })], recebimentos: [] })
    expect(itens[0].status).toBe('conferencia')
    expect(itens[0].vinculo_provento_id).toBeUndefined()
  })
  it('D-021: avisa quando a quantidade difere da posição na data-com', async () => {
    const itens = await processarItens(CRED(), 'modelo_proventos', { operacoes: [op({ ticker: 'TAEE11', quantidade: '12' })], proventos: [], recebimentos: [] })
    expect(itens[0].mensagens.join(' ')).toMatch(/difere da posição registrada na data-com \(12\)/)
  })
  it('resumo conta ações e período', async () => {
    const itens = await processarItens(CRED(), 'modelo_proventos', { operacoes: [], proventos: [], recebimentos: [] })
    expect(resumirItens(itens)).toMatchObject({ total: 1, importar: 1, periodoInicio: '2026-04-15' })
  })
})

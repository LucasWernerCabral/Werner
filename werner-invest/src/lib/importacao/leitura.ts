/**
 * Leitura de arquivos no navegador (nada é enviado ao servidor nesta etapa).
 *  - CSV: Papa Parse, separador detectado; UTF-8 com recuo para Windows-1252.
 *  - XLSX: descompactado com fflate e lido como XML (primeira planilha), sem bibliotecas pesadas.
 *  - Hash SHA-256 do arquivo pela Web Crypto API.
 *
 * D-022 (aprovada com ressalvas pelo ChatGPT, v0.4.1): limites de tamanho, de linhas e de conteúdo
 * descompactado (proteção contra ZIP bomb); datas do Excel em base 1900 ou 1904; fórmulas nunca são
 * executadas (só o último valor salvo é lido) e arquivos com macros são recusados; células que começam
 * com "=" ou "@" são neutralizadas (não viram fórmula se o dado for exportado de novo).
 */
import Papa from 'papaparse'
import { unzipSync, strFromU8 } from 'fflate'

export type Planilha = { linhas: string[][]; formato: 'csv' | 'xlsx'; /** Excel com datas a partir de 1904 (Mac antigo). */ datas1904?: boolean }

export const LIMITES = {
  bytesArquivo: 10 * 1024 * 1024,
  linhas: 20_000,
  colunas: 200,
  entradasZip: 2_000,
  bytesDescompactadosPorParte: 50 * 1024 * 1024,
  bytesDescompactadosTotal: 100 * 1024 * 1024,
  /** Razão máxima entre tamanho descompactado e compactado de uma parte (XML comum fica bem abaixo de 100). */
  razaoCompressao: 200,
}

export async function sha256Hex(dados: ArrayBuffer | Uint8Array | string): Promise<string> {
  const bytes = typeof dados === 'string' ? new TextEncoder().encode(dados) : dados instanceof Uint8Array ? dados : new Uint8Array(dados)
  const h = await crypto.subtle.digest('SHA-256', bytes as BufferSource)
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

export function decodificarTexto(bytes: Uint8Array): string {
  const utf8 = new TextDecoder('utf-8').decode(bytes)
  // Muitos sistemas brasileiros exportam em Windows-1252; o caractere de substituição denuncia.
  return utf8.includes('\uFFFD') ? new TextDecoder('windows-1252').decode(bytes) : utf8
}

export function lerCSV(texto: string): string[][] {
  const r = Papa.parse<string[]>(texto.replace(/^\uFEFF/, ''), { skipEmptyLines: 'greedy', delimitersToGuess: [';', '\t', ',', '|'] })
  return r.data.map((l) => l.map((c) => String(c ?? '').trim()))
}

const ehZip = (b: Uint8Array) => b[0] === 0x50 && b[1] === 0x4b

/** Lê a primeira planilha de um .xlsx. Datas vêm como número de série do Excel (tratadas na normalização). */
export function lerXLSX(bytes: Uint8Array): { linhas: string[][]; datas1904: boolean } {
  let entradas = 0
  let total = 0
  const arquivos = unzipSync(bytes, {
    filter: (f) => {
      if (++entradas > LIMITES.entradasZip) throw new Error('Arquivo .xlsx com partes demais: recusado por segurança.')
      if (/vbaProject\.bin$|\.bin$/i.test(f.name) && /vba|macro/i.test(f.name)) throw new Error('Arquivo com macros não é aceito. Salve como .xlsx comum ou .csv.')
      const usar = f.name.startsWith('xl/') && f.name.endsWith('.xml') && !f.name.startsWith('xl/media/')
      if (!usar) return false
      if (f.originalSize > LIMITES.bytesDescompactadosPorParte || (f.size > 0 && f.originalSize / f.size > LIMITES.razaoCompressao && f.originalSize > 1_000_000)) {
        throw new Error('Conteúdo compactado suspeito (descompactado grande demais): arquivo recusado por segurança.')
      }
      total += f.originalSize
      if (total > LIMITES.bytesDescompactadosTotal) throw new Error('Conteúdo descompactado passa do limite: arquivo recusado por segurança.')
      return true
    },
  })
  const tamanhoReal = Object.values(arquivos).reduce((t, a) => t + a.length, 0)
  if (tamanhoReal > LIMITES.bytesDescompactadosTotal) throw new Error('Conteúdo descompactado passa do limite: arquivo recusado por segurança.')
  const xml = (nome: string) => (arquivos[nome] ? new DOMParser().parseFromString(strFromU8(arquivos[nome]), 'application/xml') : null)
  const compartilhadas = [...(xml('xl/sharedStrings.xml')?.getElementsByTagName('si') ?? [])]
    .map((si) => [...si.getElementsByTagName('t')].map((t) => t.textContent ?? '').join(''))
  // Primeira planilha pela ordem do workbook
  const wb = xml('xl/workbook.xml')
  const pr = wb?.getElementsByTagName('workbookPr')[0]
  const datas1904 = pr ? ['1', 'true'].includes(pr.getAttribute('date1904') ?? '') : false
  const rels = xml('xl/_rels/workbook.xml.rels')
  let caminho = 'xl/worksheets/sheet1.xml'
  const primeira = wb?.getElementsByTagName('sheet')[0]
  const rid = primeira?.getAttribute('r:id') ?? primeira?.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id')
  if (rid && rels) {
    const alvo = [...rels.getElementsByTagName('Relationship')].find((r) => r.getAttribute('Id') === rid)?.getAttribute('Target')
    if (alvo) caminho = alvo.startsWith('/') ? alvo.slice(1) : 'xl/' + alvo.replace(/^\.\//, '')
  }
  const sheet = xml(caminho)
  if (!sheet) throw new Error('Planilha não encontrada no arquivo .xlsx.')
  const linhas: string[][] = []
  for (const row of sheet.getElementsByTagName('row')) {
    if (linhas.length > LIMITES.linhas + 50) throw new Error(`Mais de ${LIMITES.linhas} linhas: divida o arquivo.`)
    const linha: string[] = []
    for (const c of row.getElementsByTagName('c')) {
      const ref = c.getAttribute('r') ?? ''
      const col = colunaIndice(ref.replace(/\d+/g, ''))
      const tipo = c.getAttribute('t')
      // Só o valor salvo (<v>); a fórmula (<f>) nunca é lida nem executada
      let v = c.getElementsByTagName('v')[0]?.textContent ?? ''
      if (tipo === 's') v = compartilhadas[Number(v)] ?? ''
      else if (tipo === 'inlineStr') v = [...c.getElementsByTagName('t')].map((t) => t.textContent ?? '').join('')
      if (col >= LIMITES.colunas) continue
      linha[col >= 0 ? col : linha.length] = v.trim()
    }
    const r = Number(row.getAttribute('r') ?? linhas.length + 1)
    linhas[r - 1] = Array.from(linha, (x) => x ?? '')
  }
  return { linhas: Array.from(linhas, (l) => l ?? []).filter((l) => l.some((c) => c !== '')), datas1904 }
}

/** Neutraliza conteúdo que planilhas interpretariam como fórmula e aplica os limites de linhas/colunas. */
export function sanitizar(linhas: string[][]): string[][] {
  if (linhas.length > LIMITES.linhas) throw new Error(`Mais de ${LIMITES.linhas} linhas: divida o arquivo.`)
  return linhas.map((l) => l.slice(0, LIMITES.colunas).map((c) => (/^[=@]/.test(c) ? `'${c}` : c)))
}

function colunaIndice(letras: string): number {
  if (!letras) return -1
  return [...letras.toUpperCase()].reduce((n, ch) => n * 26 + (ch.charCodeAt(0) - 64), 0) - 1
}

export async function lerArquivo(nome: string, bytes: Uint8Array): Promise<Planilha & { hash: string }> {
  if (bytes.length > LIMITES.bytesArquivo) throw new Error('Arquivo maior que 10 MB.')
  if (/\.(xlsm|xlsb|xltm)$/i.test(nome)) throw new Error('Arquivo com macros ou binário não é aceito. Salve como .xlsx comum ou .csv.')
  const hash = await sha256Hex(bytes)
  if (/\.xlsx$/i.test(nome) || ehZip(bytes)) {
    if (!ehZip(bytes)) throw new Error('O arquivo .xlsx parece corrompido.')
    const x = lerXLSX(bytes)
    return { linhas: sanitizar(x.linhas), formato: 'xlsx', datas1904: x.datas1904, hash }
  }
  if (/\.xls$/i.test(nome)) throw new Error('Formato .xls antigo não é suportado. Salve como .xlsx ou .csv.')
  return { linhas: sanitizar(lerCSV(decodificarTexto(bytes))), formato: 'csv', hash }
}

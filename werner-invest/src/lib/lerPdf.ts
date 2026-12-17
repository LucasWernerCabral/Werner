/** Extrai o texto de um PDF no próprio aparelho (o arquivo não sai do navegador). pdf.js é carregado só quando usado. */
export async function textoDoPdf(arquivo: File): Promise<string> {
  const pdfjs = await import('pdfjs-dist')
  pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString()
  const tarefa = pdfjs.getDocument({ data: new Uint8Array(await arquivo.arrayBuffer()) })
  const doc = await tarefa.promise
  const partes: string[] = []
  for (let p = 1; p <= doc.numPages; p++) {
    const conteudo = await (await doc.getPage(p)).getTextContent()
    for (const it of conteudo.items) if ('str' in it) partes.push(it.str + (it.hasEOL ? '\n' : ' '))
    partes.push('\n')
  }
  await tarefa.destroy().catch(() => undefined)
  return partes.join('')
}

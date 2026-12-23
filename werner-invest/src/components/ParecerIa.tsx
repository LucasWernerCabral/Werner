/** Botão e resultado do parecer da IA. O texto da IA aparece sempre identificado e separado das regras calculadas. */
import { useState } from 'react'
import { pedirParecer, type RespostaIa, type Veredito } from '../lib/parecerIa'
import type { PerfilBusca } from '../lib/buscaPerfil'
import { fmtDataHora } from '../lib/mercado'

const VEREDITO: Record<Veredito, { rotulo: string; classe: string }> = {
  favoravel: { rotulo: 'Favorável', classe: 'positivo' }, atencao: { rotulo: 'Atenção', classe: 'atencao' }, evitar: { rotulo: 'Evitar', classe: 'critico' },
}

/** Use com `key` por perfil + ações: ao mudar o pedido, o parecer antigo some. */
export function ParecerIa({ perfil, tickers }: { perfil: PerfilBusca; tickers: string[] }) {
  const [r, setR] = useState<RespostaIa | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [pedindo, setPedindo] = useState(false)
  async function pedir() {
    setPedindo(true); setErro(null)
    try { setR(await pedirParecer(perfil, tickers)) } catch (e) { setErro((e as Error).message) } finally { setPedindo(false) }
  }
  const varias = tickers.length > 1
  return (
    <div className="parecer-ia" aria-live="polite">
      {!r && <button type="button" className="btn-secundario" onClick={() => void pedir()} disabled={pedindo}>{pedindo ? 'A IA está analisando… pode levar até 2 minutos' : varias ? 'Pedir análise da IA' : `Pedir análise da IA sobre ${tickers[0]}`}</button>}
      {!r && <p className="pequeno suave">A IA (Google Gemini) pesquisa notícias e resultados das empresas. Vão para o Google só o perfil e os dados públicos das ações, nunca a sua carteira.</p>}
      {erro && <div className="alerta atencao pequeno">{erro}</div>}
      {r && (
        <>
          <p><span className="etiqueta info">Texto da IA</span> <span className="pequeno suave">{r.modelo} · {fmtDataHora(r.em)}</span></p>
          {varias && <p><strong>{r.parecer.melhor ? `Melhor para o perfil, segundo a IA: ${r.parecer.melhor}` : 'A IA não indicou nenhuma destas ações agora.'}</strong></p>}
          <p>{r.parecer.resumo}</p>
          <ul className="parecer-ia-lista">{r.parecer.analises.map((a) => (
            <li key={a.ticker}>
              <span><strong>{a.ticker}</strong> <span className={`etiqueta ${VEREDITO[a.veredito].classe}`}>{VEREDITO[a.veredito].rotulo}</span></span>
              <span className="pequeno">{a.motivo}</span>
              {a.risco && <span className="pequeno"><strong>Risco:</strong> {a.risco}</span>}
            </li>
          ))}</ul>
          {!r.pesquisou && <div className="alerta atencao pequeno">Esta análise foi feita sem pesquisar notícias. Confira as novidades da empresa antes de comprar.</div>}
          {r.fontes.length > 0 && <p className="pequeno">Fontes: {r.fontes.map((f, k) => <span key={f.url}>{k > 0 && ', '}<a href={f.url} target="_blank" rel="noreferrer">{f.titulo}</a></span>)}</p>}
          {/* Os termos do Google exigem mostrar as pesquisas sugeridas; o HTML fica isolado, sem scripts. */}
          {r.sugestoes && <iframe title="Pesquisas relacionadas no Google" sandbox="allow-popups allow-popups-to-escape-sandbox" srcDoc={`<base target="_blank">${r.sugestoes}`} />}
          <p className="pequeno suave">A IA pode errar. Confira nas fontes antes de comprar. Não é recomendação de analista autorizado pela CVM. O texto não fica salvo.</p>
          <button type="button" className="btn-secundario" onClick={() => void pedir()} disabled={pedindo}>{pedindo ? 'Analisando…' : 'Analisar de novo'}</button>
        </>
      )}
    </div>
  )
}

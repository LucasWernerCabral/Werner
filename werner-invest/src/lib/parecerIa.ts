/** Parecer da IA (v0.22.0): chama a função do servidor `parecer-ia`. Vão só o perfil e os códigos das ações. */
import type { PerfilBusca } from './buscaPerfil'
import { modoDemo, supabase } from './supabase'

export type Veredito = 'favoravel' | 'atencao' | 'evitar'
export type RespostaIa = {
  parecer: { melhor: string | null; resumo: string; analises: { ticker: string; veredito: Veredito; motivo: string; risco: string }[] }
  fontes: { titulo: string; url: string }[]; sugestoes: string | null; pesquisou: boolean; modelo: string; em: string
}
export const MENSAGENS: Record<string, string> = {
  sem_chave: 'A IA ainda não está ligada: falta cadastrar a chave do Google Gemini no Supabase.',
  chave_invalida: 'O Google recusou a chave da IA. Confira se ela foi copiada inteira no Supabase.',
  limite: 'O limite grátis da IA foi atingido. Tente de novo mais tarde.',
  dados: 'Não encontrei os indicadores destas ações para enviar à IA.',
  login: 'Sua sessão expirou. Entre de novo e repita o pedido.',
  ia: 'A IA não respondeu direito agora. Tente de novo em alguns minutos.',
}

export async function pedirParecer(perfil: PerfilBusca, tickers: string[]): Promise<RespostaIa> {
  if (modoDemo) {
    return { parecer: { melhor: tickers[0], resumo: 'Exemplo fictício: na plataforma com login, a IA pesquisa notícias e resultados das empresas e resume aqui.',
      analises: tickers.map((ticker, k) => ({ ticker, veredito: k === 0 ? 'favoravel' : 'atencao', motivo: 'Texto de exemplo sobre uma empresa inventada.', risco: 'Risco de exemplo.' })) },
      fontes: [], sugestoes: null, pesquisou: false, modelo: 'exemplo fictício', em: new Date().toISOString() }
  }
  if (!supabase) throw new Error(MENSAGENS.ia)
  const { data, error, response } = await supabase.functions.invoke('parecer-ia', { body: { perfil, tickers } })
  if (error) throw new Error(response?.status === 401 ? MENSAGENS.login : MENSAGENS.ia)
  if (!data?.ok) throw new Error(MENSAGENS[data?.codigo as string] ?? MENSAGENS.ia)
  return data as RespostaIa
}

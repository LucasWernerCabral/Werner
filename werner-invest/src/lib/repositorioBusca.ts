/** Dados da busca por perfil: indicadores com variação de 12 meses e escolhas do mês (0030). */
import { carregarIndicadoresAporte, carregarSerie, recortar, variacao } from './mercado'
import { modoDemo, supabase } from './supabase'
import { mesAtual, type IndicadorBusca, type PerfilBusca } from './buscaPerfil'

export type Escolha = { mes: string; ticker: string; perfil: PerfilBusca }

export async function carregarIndicadoresBusca(): Promise<IndicadorBusca[]> {
  const ind = await carregarIndicadoresAporte()
  if (modoDemo) {
    return Promise.all(ind.map(async (i) => ({ ...i, var12m: variacao(recortar(await carregarSerie(i.ticker, 'acao'), '1A'))?.pct ?? null })))
  }
  if (!supabase) return []
  const { data, error } = await supabase.from('mercado_retornos').select('ticker, var_12m_pct').limit(1000)
  if (error) throw new Error(error.message)
  const v = new Map((data ?? []).map((x) => [x.ticker as string, x.var_12m_pct == null ? null : Number(x.var_12m_pct)]))
  return ind.map((i) => ({ ...i, var12m: v.get(i.ticker) ?? null }))
}

let escolhasDemo: Escolha[] = []
/** Escolhas dos últimos 12 meses. */
export async function listarEscolhas(): Promise<Escolha[]> {
  if (modoDemo) return [...escolhasDemo]
  if (!supabase) return []
  const desde = `${Number(mesAtual().slice(0, 4)) - 1}${mesAtual().slice(4)}`
  const { data, error } = await supabase.from('escolhas_mes').select('mes, ticker, perfil').gte('mes', desde).order('mes', { ascending: false }).order('ticker')
  if (error) throw new Error(error.message)
  return (data ?? []) as Escolha[]
}
export async function marcarEscolha(ticker: string, perfil: PerfilBusca): Promise<void> {
  const nova = { mes: mesAtual(), ticker, perfil }
  if (modoDemo) { escolhasDemo = [...escolhasDemo.filter((e) => e.mes !== nova.mes || e.ticker !== ticker), nova]; return }
  const { error } = await supabase!.from('escolhas_mes').insert(nova)
  if (error && error.code !== '23505') throw new Error(error.message)
}
export async function desmarcarEscolha(ticker: string, mes: string): Promise<void> {
  if (modoDemo) { escolhasDemo = escolhasDemo.filter((e) => e.mes !== mes || e.ticker !== ticker); return }
  const { error } = await supabase!.from('escolhas_mes').delete().eq('ticker', ticker).eq('mes', mes)
  if (error) throw new Error(error.message)
}

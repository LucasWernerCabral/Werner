/**
 * Dados da aposentadoria (v0.19.0): perfil, contribuições ao INSS e planos de previdência privada.
 * Supabase com RLS por dono (só o titular), ou memória na demonstração (dados fictícios, nada é salvo).
 */
import { modoDemo, supabase } from './supabase'
import type { CategoriaPlano, Contribuicao, Inpc, Sexo } from './aposentadoria'

export type PerfilAposentadoria = {
  nascimento: string | null; sexo: Sexo | null; renda_desejada: number | null
  plano_categoria: CategoriaPlano; plano_salario: number | null; retorno_real_pct: number; idade_fim: number
}
export type PlanoPrevidencia = {
  id: string; nome: string; instituicao: string | null; tipo: 'PGBL' | 'VGBL' | 'fundo_pensao' | 'outro'; tributacao: 'regressiva' | 'progressiva'
  saldo: number; data_saldo: string | null; contribuicao_mensal: number; taxa_adm_pct: number | null; observacao: string | null
}
export type ContribuicaoSalva = Contribuicao & { origem: 'cnis' | 'manual' }

export interface RepositorioAposentadoria {
  readonly demonstracao: boolean
  obterPerfil(): Promise<PerfilAposentadoria>
  salvarPerfil(p: Partial<PerfilAposentadoria>): Promise<void>
  listarContribuicoes(): Promise<ContribuicaoSalva[]>
  /** Troca todas as contribuições de uma origem (ex.: novo extrato CNIS substitui o anterior). */
  substituirContribuicoes(origem: 'cnis' | 'manual', lista: Contribuicao[]): Promise<void>
  excluirContribuicoes(origem?: 'cnis' | 'manual'): Promise<void>
  listarPlanos(): Promise<PlanoPrevidencia[]>
  salvarPlano(p: Omit<PlanoPrevidencia, 'id'> & { id?: string }): Promise<void>
  excluirPlano(id: string): Promise<void>
  carregarInpc(): Promise<Inpc[]>
}

export const PERFIL_PADRAO: PerfilAposentadoria = { nascimento: null, sexo: null, renda_desejada: null, plano_categoria: 'clt', plano_salario: null, retorno_real_pct: 4, idade_fim: 90 }
const num = (v: unknown) => (v === null || v === undefined ? null : Number(v))
const competencia = (d: string) => d.slice(0, 7)

function viaSupabase(): RepositorioAposentadoria {
  const sb = supabase!
  const falha = (e: { message: string } | null) => { if (e) throw new Error(e.message) }
  return {
    demonstracao: false,
    async obterPerfil() {
      const { data, error } = await sb.from('aposentadoria_perfil').select('*').maybeSingle()
      falha(error)
      if (!data) return { ...PERFIL_PADRAO }
      return { nascimento: data.nascimento, sexo: data.sexo, renda_desejada: num(data.renda_desejada), plano_categoria: data.plano_categoria, plano_salario: num(data.plano_salario),
        retorno_real_pct: Number(data.retorno_real_pct), idade_fim: Number(data.idade_fim) }
    },
    async salvarPerfil(p) {
      const { data: u } = await sb.auth.getUser()
      if (!u.user) throw new Error('Sessão expirada: entre de novo.')
      const { error } = await sb.from('aposentadoria_perfil').upsert({ dono_id: u.user.id, ...p, atualizado_em: new Date().toISOString() })
      falha(error)
    },
    async listarContribuicoes() {
      const out: ContribuicaoSalva[] = []
      for (let de = 0; ; de += 1000) {
        const { data, error } = await sb.from('aposentadoria_contribuicoes').select('competencia, valor, origem, categoria, corrigido').order('competencia').range(de, de + 999)
        falha(error)
        out.push(...(data ?? []).map((x) => ({ competencia: competencia(x.competencia as string), valor: Number(x.valor), origem: x.origem, categoria: x.categoria, corrigido: x.corrigido })))
        if (!data || data.length < 1000) break
      }
      return out
    },
    async substituirContribuicoes(origem, lista) {
      const { error: e1 } = await sb.from('aposentadoria_contribuicoes').delete().eq('origem', origem)
      falha(e1)
      for (let i = 0; i < lista.length; i += 500) {
        const { error } = await sb.from('aposentadoria_contribuicoes').insert(lista.slice(i, i + 500).map((c) => ({
          competencia: `${c.competencia}-01`, valor: c.valor, origem, categoria: c.categoria ?? 'normal', corrigido: !!c.corrigido })))
        falha(error)
      }
    },
    async excluirContribuicoes(origem) {
      let q = sb.from('aposentadoria_contribuicoes').delete().gte('competencia', '1900-01-01')
      if (origem) q = q.eq('origem', origem)
      const { error } = await q
      falha(error)
    },
    async listarPlanos() {
      const { data, error } = await sb.from('previdencia_planos').select('*').order('criado_em')
      falha(error)
      return (data ?? []).map((x) => ({ id: x.id, nome: x.nome, instituicao: x.instituicao, tipo: x.tipo, tributacao: x.tributacao, saldo: Number(x.saldo), data_saldo: x.data_saldo,
        contribuicao_mensal: Number(x.contribuicao_mensal), taxa_adm_pct: num(x.taxa_adm_pct), observacao: x.observacao }))
    },
    async salvarPlano(p) {
      const { id, ...resto } = p
      const { error } = id ? await sb.from('previdencia_planos').update({ ...resto, atualizado_em: new Date().toISOString() }).eq('id', id)
        : await sb.from('previdencia_planos').insert(resto)
      falha(error)
    },
    async excluirPlano(id) { const { error } = await sb.from('previdencia_planos').delete().eq('id', id); falha(error) },
    async carregarInpc() {
      const { data, error } = await sb.from('mercado_macroeconomia').select('data, valor').eq('serie', 'inpc_mensal').order('data').limit(1000)
      falha(error)
      return (data ?? []).map((x) => ({ competencia: competencia(x.data as string), pct: Number(x.valor) }))
    },
  }
}

/** Demonstração: pessoa fictícia (homem, 34 anos, carteira assinada desde 2012), nada é salvo. */
function emMemoria(): RepositorioAposentadoria {
  let perfil: PerfilAposentadoria = { ...PERFIL_PADRAO, nascimento: '1992-06-15', sexo: 'M', renda_desejada: 5000, plano_categoria: 'clt', plano_salario: 3500 }
  const ficticias: ContribuicaoSalva[] = []
  for (let a = 2012; a <= 2026; a++) for (let m = 1; m <= 12; m++) {
    if ((a === 2016 && m >= 3 && m <= 9) || (a === 2026 && m === 12)) continue // um buraco no extrato, para a demonstração
    ficticias.push({ competencia: `${a}-${String(m).padStart(2, '0')}`, valor: Math.round(1200 * Math.pow(1.07, a - 2012) * 100) / 100, origem: 'cnis' })
  }
  let contribs = ficticias
  let planos: PlanoPrevidencia[] = [{ id: 'demo-1', nome: 'PGBL Exemplo', instituicao: 'Seguradora Demo', tipo: 'PGBL', tributacao: 'regressiva', saldo: 8000, data_saldo: '2026-12-01', contribuicao_mensal: 150, taxa_adm_pct: 0.8, observacao: null }]
  const inpc: Inpc[] = []
  for (let a = 1994; a <= 2026; a++) for (let m = 1; m <= 12; m++) if (a * 12 + m >= 1994 * 12 + 7 && a * 12 + m <= 2026 * 12 + 11) inpc.push({ competencia: `${a}-${String(m).padStart(2, '0')}`, pct: 0.42 })
  return {
    demonstracao: true,
    async obterPerfil() { return { ...perfil } },
    async salvarPerfil(p) { perfil = { ...perfil, ...p } },
    async listarContribuicoes() { return contribs.map((c) => ({ ...c })) },
    async substituirContribuicoes(origem, lista) { contribs = [...contribs.filter((c) => c.origem !== origem), ...lista.map((c) => ({ ...c, origem }))] },
    async excluirContribuicoes(origem) { contribs = origem ? contribs.filter((c) => c.origem !== origem) : [] },
    async listarPlanos() { return planos.map((p) => ({ ...p })) },
    async salvarPlano(p) { planos = p.id ? planos.map((x) => (x.id === p.id ? { ...x, ...p, id: x.id } : x)) : [...planos, { ...p, id: `demo-${Date.now()}` }] },
    async excluirPlano(id) { planos = planos.filter((p) => p.id !== id) },
    async carregarInpc() { return inpc },
  }
}

export const repositorioAposentadoria: RepositorioAposentadoria | null = supabase ? viaSupabase() : modoDemo ? emMemoria() : null

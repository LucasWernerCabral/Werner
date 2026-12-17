import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

/** true quando o .env.local foi preenchido com um projeto Supabase real */
export const supabaseConfigurado = Boolean(
  url && anonKey && !url.includes('SEU-PROJETO'),
)

/** Cliente Supabase, ou null quando ainda não há projeto configurado. */
export const supabase: SupabaseClient | null = supabaseConfigurado
  ? createClient(url!, anonKey!, {
      auth: { persistSession: true, autoRefreshToken: true },
    })
  : null

/**
 * Modo demonstração: em `npm run dev` com VITE_MODO_DEMO=true no .env.local, ou no build
 * da demonstração pública (abaixo). Serve para ver as telas sem Supabase;
 * nada é salvo e os dados somem ao recarregar.
 */
export const demoPublica = import.meta.env.VITE_DEMO_PUBLICA === 'true'
/**
 * Demonstração pública (Hub Werner, GitHub Pages): build separado com VITE_DEMO_PUBLICA=true e SEM Supabase.
 * Só dados fictícios no aparelho, com aviso fixo na tela; nunca conecta ao banco real.
 */
export const modoDemo = ((import.meta.env.DEV && import.meta.env.VITE_MODO_DEMO === 'true') || demoPublica) && !supabase

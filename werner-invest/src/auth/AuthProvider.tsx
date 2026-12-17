import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { modoDemo, supabase } from '../lib/supabase'

type AuthCtx = {
  session: Session | null
  carregando: boolean
  entrar: (email: string, senha: string) => Promise<string | null>
  enviarLinkMagico: (email: string) => Promise<string | null>
  recuperarSenha: (email: string) => Promise<string | null>
  sair: () => Promise<void>
}

const Ctx = createContext<AuthCtx | null>(null)

const sessaoDemo = { user: { email: 'demonstracao@local' } } as Session

const semSupabase = 'Supabase ainda não configurado. Veja docs/PASSO-A-PASSO.md.'

/** Traduz mensagens comuns do Supabase Auth para português. */
function traduzir(msg: string): string {
  if (/invalid login credentials/i.test(msg)) return 'E-mail ou senha incorretos.'
  if (/email not confirmed/i.test(msg)) return 'Confirme seu e-mail antes de entrar.'
  if (/rate limit/i.test(msg)) return 'Muitas tentativas. Aguarde alguns minutos.'
  return msg
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(modoDemo ? sessaoDemo : null)
  const [carregando, setCarregando] = useState(Boolean(supabase))

  useEffect(() => {
    if (!supabase) return
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      setCarregando(false)
    })
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s))
    return () => data.subscription.unsubscribe()
  }, [])

  const value: AuthCtx = {
    session,
    carregando,
    async entrar(email, senha) {
      if (!supabase) return semSupabase
      const { error } = await supabase.auth.signInWithPassword({ email, password: senha })
      return error ? traduzir(error.message) : null
    },
    async enviarLinkMagico(email) {
      if (!supabase) return semSupabase
      // shouldCreateUser:false → só usuários já cadastrados pelo administrador entram
      const { error } = await supabase.auth.signInWithOtp({
        email,
        options: { shouldCreateUser: false, emailRedirectTo: window.location.origin + window.location.pathname },
      })
      return error ? traduzir(error.message) : null
    },
    async recuperarSenha(email) {
      if (!supabase) return semSupabase
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: window.location.origin + window.location.pathname,
      })
      return error ? traduzir(error.message) : null
    },
    async sair() {
      if (modoDemo) return setSession(null)
      await supabase?.auth.signOut()
    },
  }
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useAuth() {
  const c = useContext(Ctx)
  if (!c) throw new Error('useAuth fora do AuthProvider')
  return c
}

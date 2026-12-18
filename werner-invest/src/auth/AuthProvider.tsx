import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { modoDemo, supabase } from '../lib/supabase'

type AuthCtx = {
  session: Session | null
  carregando: boolean
  entrar: (email: string, senha: string) => Promise<string | null>
  enviarLinkMagico: (email: string) => Promise<string | null>
  recuperarSenha: (email: string) => Promise<string | null>
  /** true depois que o usuário abre o link de redefinição de senha: o app mostra a tela de nova senha */
  recuperandoSenha: boolean
  definirNovaSenha: (senha: string) => Promise<string | null>
  sair: () => Promise<void>
}

const CHAVE_RECUPERACAO = 'werner.nova-senha'
/** Regras mínimas da nova senha (o Supabase também confere do lado do servidor). */
export function problemaNaSenha(senha: string): string | null {
  if (senha.length < 10) return 'Use pelo menos 10 caracteres.'
  if (!/[a-zA-Z]/.test(senha) || !/[0-9]/.test(senha)) return 'Misture letras e números.'
  return null
}

const Ctx = createContext<AuthCtx | null>(null)

const sessaoDemo = { user: { email: 'demonstracao@local' } } as Session

const semSupabase = 'Supabase ainda não configurado. Veja docs/PASSO-A-PASSO.md.'

/** Traduz mensagens comuns do Supabase Auth para português. */
function traduzir(msg: string): string {
  if (/invalid login credentials/i.test(msg)) return 'E-mail ou senha incorretos.'
  if (/email not confirmed/i.test(msg)) return 'Confirme seu e-mail antes de entrar.'
  if (/rate limit/i.test(msg)) return 'Muitas tentativas. Aguarde alguns minutos.'
  if (/same password|different from the old/i.test(msg)) return 'A nova senha precisa ser diferente da anterior.'
  if (/weak|password should/i.test(msg)) return 'Senha fraca. Use uma senha mais longa, com letras e números.'
  if (/expired|invalid.*(token|link)/i.test(msg)) return 'O link expirou ou já foi usado. Peça um novo em "Esqueci a senha".'
  return msg
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(modoDemo ? sessaoDemo : null)
  const [carregando, setCarregando] = useState(Boolean(supabase))
  const [recuperandoSenha, setRecuperando] = useState(() => {
    try { return sessionStorage.getItem(CHAVE_RECUPERACAO) === '1' } catch { return false }
  })

  useEffect(() => {
    if (!supabase) return
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      setCarregando(false)
    })
    const { data } = supabase.auth.onAuthStateChange((evento, s) => {
      setSession(s)
      // o link de "Esqueci a senha" entra com uma sessão de recuperação: antes de liberar o app, pede a nova senha
      if (evento === 'PASSWORD_RECOVERY') {
        try { sessionStorage.setItem(CHAVE_RECUPERACAO, '1') } catch { /* navegador sem sessionStorage */ }
        setRecuperando(true)
      }
      if (evento === 'SIGNED_OUT') {
        try { sessionStorage.removeItem(CHAVE_RECUPERACAO) } catch { /* idem */ }
        setRecuperando(false)
      }
    })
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
    recuperandoSenha,
    async definirNovaSenha(senha) {
      if (!supabase) return semSupabase
      const problema = problemaNaSenha(senha)
      if (problema) return problema
      const { error } = await supabase.auth.updateUser({ password: senha })
      if (error) return traduzir(error.message)
      try { sessionStorage.removeItem(CHAVE_RECUPERACAO) } catch { /* idem */ }
      setRecuperando(false)
      // encerra as outras sessões abertas com a senha antiga
      await supabase.auth.signOut({ scope: 'others' }).catch(() => undefined)
      return null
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

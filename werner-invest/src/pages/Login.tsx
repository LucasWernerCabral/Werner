import { useState, type FormEvent } from 'react'
import { Navigate } from 'react-router-dom'
import { useAuth } from '../auth/AuthProvider'
import { supabaseConfigurado } from '../lib/supabase'
import { Marca } from '../components/Layout'

type Modo = 'senha' | 'link' | 'recuperar'

export function Login() {
  const { session, entrar, enviarLinkMagico, recuperarSenha } = useAuth()
  const [modo, setModo] = useState<Modo>('senha')
  const [email, setEmail] = useState('')
  const [senha, setSenha] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const [aviso, setAviso] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)

  if (session) return <Navigate to="/" replace />

  async function enviar(e: FormEvent) {
    e.preventDefault()
    setErro(null); setAviso(null); setEnviando(true)
    const r = modo === 'senha' ? await entrar(email, senha)
      : modo === 'link' ? await enviarLinkMagico(email)
      : await recuperarSenha(email)
    setEnviando(false)
    if (r) setErro(r)
    else if (modo === 'link') setAviso('Se o e-mail estiver cadastrado, você receberá um link de acesso.')
    else if (modo === 'recuperar') setAviso('Se o e-mail estiver cadastrado, você receberá instruções para redefinir a senha.')
  }

  return (
    <div className="login-fundo">
      <form className="login-card" onSubmit={enviar}>
        <Marca />
        <h1>Entrar</h1>
        <p className="suave">Central pessoal de inteligência financeira.</p>

        {!supabaseConfigurado && (
          <div className="alerta atencao" role="status">
            O login ainda não está ligado a um projeto Supabase. Siga o passo 3 de <code>docs/PASSO-A-PASSO.md</code>.
          </div>
        )}

        <label>E-mail
          <input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        {modo === 'senha' && (
          <label>Senha
            <input type="password" required autoComplete="current-password" value={senha} onChange={(e) => setSenha(e.target.value)} />
          </label>
        )}

        {erro && <div className="alerta critico" role="alert">{erro}</div>}
        {aviso && <div className="alerta info" role="status">{aviso}</div>}

        <button className="btn-primario" disabled={enviando}>
          {enviando ? 'Aguarde…' : modo === 'senha' ? 'Entrar' : modo === 'link' ? 'Enviar link de acesso' : 'Enviar instruções'}
        </button>

        <div className="login-opcoes">
          {modo !== 'senha' && <button type="button" onClick={() => setModo('senha')}>Entrar com senha</button>}
          {modo !== 'link' && <button type="button" onClick={() => setModo('link')}>Receber link por e-mail</button>}
          {modo !== 'recuperar' && <button type="button" onClick={() => setModo('recuperar')}>Esqueci a senha</button>}
        </div>
        <p className="rodape-legal">Acesso restrito. Não há cadastro público: contas são criadas pelo administrador.</p>
      </form>
    </div>
  )
}

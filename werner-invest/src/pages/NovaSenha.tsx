import { useState, type FormEvent } from 'react'
import { problemaNaSenha, useAuth } from '../auth/AuthProvider'
import { Marca } from '../components/Layout'

/** Tela aberta pelo link de "Esqueci a senha": só libera o app depois que a nova senha é gravada. */
export function NovaSenha() {
  const { definirNovaSenha, sair } = useAuth()
  const [senha, setSenha] = useState('')
  const [confirmacao, setConfirmacao] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)

  async function enviar(e: FormEvent) {
    e.preventDefault()
    setErro(null)
    if (senha !== confirmacao) return setErro('As duas senhas não são iguais.')
    const problema = problemaNaSenha(senha)
    if (problema) return setErro(problema)
    setEnviando(true)
    const r = await definirNovaSenha(senha)
    setEnviando(false)
    if (r) setErro(r)
  }

  return (
    <div className="login-fundo">
      <form className="login-card" onSubmit={enviar}>
        <Marca />
        <h1>Nova senha</h1>
        <p className="suave">Defina a nova senha para continuar. O link de redefinição vale uma vez só e expira.</p>
        <label>Nova senha
          <input type="password" required minLength={10} autoComplete="new-password" value={senha} onChange={(e) => setSenha(e.target.value)} />
        </label>
        <label>Repita a nova senha
          <input type="password" required minLength={10} autoComplete="new-password" value={confirmacao} onChange={(e) => setConfirmacao(e.target.value)} />
        </label>
        {erro && <div className="alerta critico" role="alert">{erro}</div>}
        <button className="btn-primario" disabled={enviando}>{enviando ? 'Aguarde…' : 'Salvar nova senha'}</button>
        <div className="login-opcoes">
          <button type="button" onClick={() => sair()}>Cancelar e sair</button>
        </div>
      </form>
    </div>
  )
}

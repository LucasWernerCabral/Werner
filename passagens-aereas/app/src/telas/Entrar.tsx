import { useEffect, useState, type FormEvent } from 'react';
import { NOME_PAPEL } from '../dados/permissoes';
import type { Perfil, Repositorio } from '../dados/tipos';
import { Icone, iniciais, mensagem } from '../ui';

const css = `
.entrar{min-height:100dvh;display:grid;grid-template-columns:minmax(0,1.05fr) minmax(0,1fr)}
.entrar .arte{position:relative;overflow:hidden;color:#fff;padding:clamp(28px,5vw,64px);display:flex;flex-direction:column;justify-content:flex-end;gap:14px;
  background:radial-gradient(110% 80% at 100% 0%,rgba(45,212,191,.38),transparent 60%),linear-gradient(150deg,#0b3b4f 0%,#0e5c6b 58%,#0d9488 100%)}
.entrar .arte h1{color:#fff;font:italic 800 clamp(36px,6vw,58px)/1.02 var(--hf);letter-spacing:-.02em;max-width:12ch}
.entrar .arte p{margin:0;color:#d4f0ec;font-size:clamp(16px,2vw,18px);max-width:44ch}
.entrar .rota{position:absolute;inset:0;width:100%;height:100%;opacity:.9}
.entrar .selo{display:inline-flex;gap:8px;align-items:center;font-size:13px;font-weight:600;color:#99f6e4;letter-spacing:.02em}
.entrar .lado-form{display:grid;place-items:center;padding:28px 18px max(28px,env(safe-area-inset-bottom))}
.entrar .caixa{width:min(440px,100%)}
.entrar .caixa h2{font-size:26px;font-weight:700;margin-bottom:6px}
.entrar .caixa>p{color:var(--muted);margin:0 0 18px}
.entrar .abas{display:flex;gap:4px;background:var(--soft);padding:4px;border-radius:12px;margin-bottom:18px}
.entrar .abas button{flex:1;min-height:40px;border:0;border-radius:9px;background:none;font-weight:600;color:var(--muted);cursor:pointer}
.entrar .abas button[aria-selected=true]{background:var(--card);color:var(--ink);box-shadow:var(--sh)}
.entrar .conta{display:flex;align-items:center;gap:12px;width:100%;text-align:left;padding:12px;border-radius:14px;border:1px solid var(--line);background:var(--card);cursor:pointer;margin-bottom:10px}
.entrar .conta:hover{border-color:var(--brand)}
.entrar .conta b{display:block}
.entrar .conta small{color:var(--muted);font-size:13px}
.entrar .conta .seta{margin-left:auto;color:var(--brand-ink)}
.entrar .ou{display:flex;align-items:center;gap:10px;color:var(--muted);font-size:13px;margin:18px 0 12px}
.entrar .ou::before,.entrar .ou::after{content:"";flex:1;height:1px;background:var(--line)}
@media (max-width:820px){.entrar .rota text{display:none}.entrar .rota{opacity:.55}.entrar{grid-template-columns:minmax(0,1fr)}.entrar .arte{min-height:38vh;padding-top:max(28px,env(safe-area-inset-top))}}
`;

function Arte() {
  return (
    <div className="arte">
      <svg className="rota" viewBox="0 0 600 600" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <g fill="none" stroke="rgba(255,255,255,.22)" strokeWidth="2" strokeDasharray="2 10" strokeLinecap="round">
          <path d="M70 470 C 200 300, 380 380, 540 120" />
          <path d="M70 470 C 160 420, 300 470, 560 430" />
          <path d="M70 470 C 120 280, 220 160, 360 90" />
        </g>
        <g fill="#fff">
          <circle cx="70" cy="470" r="7" /><circle cx="540" cy="120" r="5" opacity=".8" /><circle cx="560" cy="430" r="5" opacity=".8" /><circle cx="360" cy="90" r="5" opacity=".8" />
        </g>
        <g fill="rgba(255,255,255,.85)" fontFamily="Inter,system-ui,sans-serif" fontSize="15" fontWeight="600">
          <text x="84" y="496">MCZ</text><text x="500" y="108">LIS</text><text x="520" y="460">GRU</text><text x="330" y="78">EZE</text>
        </g>
        <path d="M455 205 l26 -8 l-8 26 l-5 -11 z" fill="#fff" />
      </svg>
      <span className="selo"><Icone nome="aviao" tam={16} />Passagens Aéreas Inteligente</span>
      <h1>Os destinos mais baratos a partir de Maceió</h1>
      <p>Pesquisa em várias fontes, monitoramento automático e alertas no WhatsApp.</p>
    </div>
  );
}

export function Entrar({ repo, previa }: { repo: Repositorio; previa: string }) {
  return (
    <div className="entrar">
      <style>{css}</style>
      <Arte />
      <div className="lado-form">
        <div className="caixa">{repo.modo === 'demo' ? <EntrarDemo repo={repo} previa={previa} /> : <EntrarSupabase repo={repo} />}</div>
      </div>
    </div>
  );
}

function EntrarDemo({ repo, previa }: { repo: Repositorio; previa: string }) {
  const [contas, setContas] = useState<Perfil[]>([]);
  const [nome, setNome] = useState('');
  const [email, setEmail] = useState('');
  const [erro, setErro] = useState('');
  useEffect(() => { repo.contasDemo?.().then(setContas); }, [repo]);

  async function criar(ev: FormEvent) {
    ev.preventDefault();
    setErro('');
    try { await repo.criarConta(nome, email, ''); } catch (e) { setErro(mensagem(e)); }
  }

  return (
    <>
      <h2>Entrar</h2>
      <p>
        Demonstração da Fase 1: os dados ficam só neste navegador.
        {previa === 'publica' && ' Nesta prévia pública os números de WhatsApp aparecem ocultos.'}
      </p>
      {contas.map((c) => (
        <button key={c.id} type="button" className="conta" onClick={() => repo.entrarComo?.(c.id)}>
          <span className="av">{iniciais(c.nome)}</span>
          <span><b>{c.nome}</b><small>{c.ativo ? NOME_PAPEL[c.papel] : 'Conta desativada'} · {c.email}</small></span>
          <span className="seta"><Icone nome="seta" /></span>
        </button>
      ))}
      <div className="ou">ou crie uma conta de teste</div>
      <form onSubmit={criar}>
        <label className="campo"><span>Nome</span><input value={nome} onChange={(e) => setNome(e.target.value)} autoComplete="name" /></label>
        <label className="campo"><span>E-mail</span><input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
          <small>Se houver um convite para este e-mail, o acesso entra sozinho.</small></label>
        {erro && <p className="erro-msg">{erro}</p>}
        <button className="btn pri" type="submit" style={{ width: '100%' }}>Criar conta</button>
      </form>
    </>
  );
}

function EntrarSupabase({ repo }: { repo: Repositorio }) {
  const [aba, setAba] = useState<'entrar' | 'criar' | 'esqueci'>('entrar');
  const [nome, setNome] = useState('');
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [erro, setErro] = useState('');
  const [aviso, setAviso] = useState('');
  const [ocupado, setOcupado] = useState(false);

  async function enviar(ev: FormEvent) {
    ev.preventDefault();
    setErro(''); setAviso(''); setOcupado(true);
    try {
      if (aba === 'entrar') await repo.entrar(email, senha);
      else if (aba === 'criar') {
        if (senha.length < 8) throw new Error('Use uma senha com pelo menos 8 caracteres.');
        const r = await repo.criarConta(nome, email, senha);
        if (r.confirmarEmail) setAviso('Conta criada. Confirme pelo link que enviamos para o seu e-mail e depois entre.');
      } else {
        await repo.recuperarSenha(email);
        setAviso('Se houver uma conta com esse e-mail, chega um link para criar uma nova senha.');
      }
    } catch (e) { setErro(mensagem(e)); }
    setOcupado(false);
  }

  return (
    <>
      <h2>{aba === 'entrar' ? 'Entrar' : aba === 'criar' ? 'Criar conta' : 'Nova senha'}</h2>
      <p>{aba === 'criar' ? 'Use o e-mail que recebeu o convite: o acesso aos projetos entra sozinho.' : 'Acesso individual, com permissões por projeto.'}</p>
      <div className="abas" role="tablist">
        {(['entrar', 'criar', 'esqueci'] as const).map((a) => (
          <button key={a} type="button" role="tab" aria-selected={aba === a} onClick={() => { setAba(a); setErro(''); setAviso(''); }}>
            {a === 'entrar' ? 'Entrar' : a === 'criar' ? 'Criar conta' : 'Esqueci a senha'}
          </button>
        ))}
      </div>
      <form onSubmit={enviar}>
        {aba === 'criar' && <label className="campo"><span>Nome</span><input value={nome} onChange={(e) => setNome(e.target.value)} autoComplete="name" required /></label>}
        <label className="campo"><span>E-mail</span><input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" /></label>
        {aba !== 'esqueci' && (
          <label className="campo"><span>Senha</span><input type="password" required value={senha} onChange={(e) => setSenha(e.target.value)} autoComplete={aba === 'criar' ? 'new-password' : 'current-password'} /></label>
        )}
        {erro && <p className="erro-msg">{erro}</p>}
        {aviso && <div className="aviso info"><Icone nome="info" />{aviso}</div>}
        <button className="btn pri" type="submit" disabled={ocupado} style={{ width: '100%' }}>
          {aba === 'entrar' ? 'Entrar' : aba === 'criar' ? 'Criar conta' : 'Enviar link'}
        </button>
      </form>
    </>
  );
}

export function NovaSenha({ repo, aoConcluir }: { repo: Repositorio; aoConcluir: () => void }) {
  const [senha, setSenha] = useState('');
  const [erro, setErro] = useState('');
  return (
    <div className="entrar">
      <style>{css}</style>
      <Arte />
      <div className="lado-form">
        <form className="caixa" onSubmit={async (ev) => {
          ev.preventDefault(); setErro('');
          try {
            if (senha.length < 8) throw new Error('Use uma senha com pelo menos 8 caracteres.');
            await repo.definirSenha(senha); aoConcluir();
          } catch (e) { setErro(mensagem(e)); }
        }}>
          <h2>Criar nova senha</h2>
          <p>Escolha a nova senha da sua conta.</p>
          <label className="campo"><span>Nova senha</span><input type="password" value={senha} onChange={(e) => setSenha(e.target.value)} autoComplete="new-password" required /></label>
          {erro && <p className="erro-msg">{erro}</p>}
          <button className="btn pri" type="submit" style={{ width: '100%' }}>Salvar senha</button>
        </form>
      </div>
    </div>
  );
}

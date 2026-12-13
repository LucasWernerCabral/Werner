import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Ctx, type Contexto } from './contexto';
import { PREVIA } from './dados';
import { NOME_PAPEL } from './dados/permissoes';
import type { Perfil, ProjetoAcessivel, Repositorio } from './dados/tipos';
import { GRUPOS, MODULOS, moduloPorId, type IdModulo } from './modulos';
import { Configuracoes } from './telas/Configuracoes';
import { Contatos } from './telas/Contatos';
import { EmConstrucao } from './telas/EmConstrucao';
import { Entrar, NovaSenha } from './telas/Entrar';
import { Integracoes } from './telas/Integracoes';
import { Painel } from './telas/Painel';
import { Usuarios } from './telas/Usuarios';
import { Icone, iniciais, mensagem } from './ui';

type Estado =
  | { tipo: 'carregando' }
  | { tipo: 'erro'; msg: string }
  | { tipo: 'fora' }
  | { tipo: 'nova-senha' }
  | { tipo: 'dentro'; eu: Perfil; projetos: ProjetoAcessivel[] };

function lerHash(): IdModulo {
  const h = location.hash.replace(/^#\/?/, '');
  return moduloPorId(h)?.id ?? 'painel';
}

export function App({ repo }: { repo: Repositorio }) {
  const [estado, setEstado] = useState<Estado>({ tipo: 'carregando' });
  const [rota, setRota] = useState<IdModulo>(lerHash);
  const [projetoId, setProjetoId] = useState<string>(() => { try { return localStorage.getItem('pa-projeto') ?? ''; } catch { return ''; } });
  const [versao, setVersao] = useState(0);
  const [menu, setMenu] = useState(false);
  const [toast, setToast] = useState('');
  const timer = useRef<number>(0);

  const carregar = useCallback(async () => {
    try {
      if (repo.modo === 'supabase' && sessionStorage.getItem('pa-nova-senha')) { setEstado({ tipo: 'nova-senha' }); return; }
      const s = await repo.sessao();
      if (!s) { setEstado({ tipo: 'fora' }); return; }
      const projetos = s.usuario.ativo ? await repo.projetos() : [];
      setEstado({ tipo: 'dentro', eu: s.usuario, projetos });
    } catch (e) {
      setEstado({ tipo: 'erro', msg: mensagem(e) });
    }
  }, [repo]);

  useEffect(() => {
    carregar();
    return repo.aoMudarSessao(() => { carregar(); setVersao((v) => v + 1); });
  }, [repo, carregar]);

  useEffect(() => {
    const f = () => { setRota(lerHash()); setMenu(false); window.scrollTo(0, 0); };
    addEventListener('hashchange', f);
    return () => removeEventListener('hashchange', f);
  }, []);

  const avisar = useCallback((msg: string) => {
    setToast(msg);
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setToast(''), 3200);
  }, []);

  const ctx = useMemo<Contexto | null>(() => {
    if (estado.tipo !== 'dentro' || estado.projetos.length === 0) return null;
    const projeto = estado.projetos.find((p) => p.id === projetoId) ?? estado.projetos[0];
    const admin = estado.eu.papel === 'admin' && estado.eu.ativo;
    return {
      repo,
      eu: estado.eu,
      projeto,
      projetos: estado.projetos,
      admin,
      podeEditar: admin || projeto.meuPapel === 'dono' || projeto.meuPapel === 'editor',
      podeGerir: admin || projeto.meuPapel === 'dono',
      versao,
      atualizar: () => { setVersao((v) => v + 1); carregar(); },
      avisar,
      ir: (id) => { location.hash = id; },
      trocarProjeto: (id) => { setProjetoId(id); try { localStorage.setItem('pa-projeto', id); } catch { /* sem armazenamento */ } setVersao((v) => v + 1); },
    };
  }, [estado, projetoId, repo, versao, avisar, carregar]);

  if (estado.tipo === 'carregando') return <div className="vazio" style={{ paddingTop: '30vh' }}>Carregando…</div>;
  if (estado.tipo === 'erro') {
    return (
      <div className="principal" style={{ margin: '10vh auto', maxWidth: 520 }}>
        <div className="card"><h2><Icone nome="alerta" />Não foi possível abrir</h2><p className="muted">{estado.msg}</p>
          <button className="btn pri" type="button" onClick={carregar}>Tentar de novo</button></div>
      </div>
    );
  }
  if (estado.tipo === 'fora') return <Entrar repo={repo} previa={PREVIA} />;
  if (estado.tipo === 'nova-senha') return <NovaSenha repo={repo} aoConcluir={carregar} />;
  if (!estado.eu.ativo || !ctx) {
    return (
      <div className="principal" style={{ margin: '10vh auto', maxWidth: 560 }}>
        <div className="card">
          <h2><Icone nome="cadeado" />{estado.eu.ativo ? 'Sem acesso a projetos ainda' : 'Conta desativada'}</h2>
          <p className="muted">
            {estado.eu.ativo
              ? `Olá, ${estado.eu.nome}. Sua conta (${estado.eu.email}) foi criada, mas ainda não tem acesso a nenhum projeto. Peça ao administrador para liberar.`
              : 'Esta conta foi desativada pelo administrador. Fale com ele para voltar a ter acesso.'}
          </p>
          <button className="btn" type="button" onClick={() => repo.sair()}><Icone nome="sair" />Sair</button>
        </div>
      </div>
    );
  }

  const atual = moduloPorId(rota)!;
  const tela = (() => {
    switch (rota) {
      case 'painel': return <Painel />;
      case 'contatos': return <Contatos />;
      case 'usuarios': return <Usuarios />;
      case 'integracoes': return <Integracoes />;
      case 'configuracoes': return <Configuracoes />;
      default: return <EmConstrucao modulo={atual} />;
    }
  })();
  const href = (id: IdModulo) => '#' + id;
  const papel = ctx.admin ? NOME_PAPEL.admin : NOME_PAPEL[ctx.projeto.meuPapel];

  return (
    <Ctx.Provider value={ctx}>
      <div className={'app' + (menu ? ' menu' : '')}>
        <aside className="lado" aria-label="Menu" onClick={(ev) => { if ((ev.target as HTMLElement).closest('a')) setMenu(false); }}>
          <div className="logo-marca">
            <div className="logo"><Icone nome="aviao" tam={22} /></div>
            <div><b>Passagens Aéreas</b><small>Inteligente</small></div>
          </div>
          <div className="proj">
            Projeto
            {ctx.projetos.length > 1 ? (
              <select value={ctx.projeto.id} onChange={(ev) => ctx.trocarProjeto(ev.target.value)} aria-label="Projeto">
                {ctx.projetos.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
              </select>
            ) : <b>{ctx.projeto.nome}</b>}
          </div>
          <nav className="nav">
            {GRUPOS.map((g) => (
              <div key={g} style={{ display: 'contents' }}>
                <h4>{g}</h4>
                {MODULOS.filter((m) => m.grupo === g).map((m) => (
                  <a key={m.id} href={href(m.id)} className={m.id === rota ? 'on' : ''} aria-current={m.id === rota ? 'page' : undefined}>
                    <Icone nome={m.icone} />{m.nome}
                    {!m.pronto && <span className="fase">Fase {m.fase}</span>}
                  </a>
                ))}
              </div>
            ))}
          </nav>
          <div className="eu">
            <div className="av">{iniciais(ctx.eu.nome)}</div>
            <div style={{ minWidth: 0 }}><b>{ctx.eu.nome}</b><small>{papel}</small></div>
            <button type="button" title="Sair" aria-label="Sair" onClick={() => repo.sair()}><Icone nome="sair" /></button>
          </div>
        </aside>

        {menu && <div className="veu" onClick={() => setMenu(false)} aria-hidden="true" />}
        <div>
          <header className="topo">
            <button type="button" aria-label="Abrir menu" onClick={() => setMenu(true)}><Icone nome="menu" /></button>
            <b>{atual.nome}</b>
          </header>
          <main className="principal" key={rota + ctx.projeto.id}>{tela}</main>
        </div>

        <nav className="rodape" aria-label="Atalhos">
          {(['painel', 'explorador', 'tarefas', 'contatos'] as IdModulo[]).map((id) => {
            const m = moduloPorId(id)!;
            return <a key={id} href={href(id)} className={rota === id ? 'on' : ''}><Icone nome={m.icone} />{m.curto}</a>;
          })}
          <button type="button" onClick={() => setMenu(true)}><Icone nome="grade" />Menu</button>
        </nav>
      </div>
      {toast && <div className="toast" role="status">{toast}</div>}
    </Ctx.Provider>
  );
}

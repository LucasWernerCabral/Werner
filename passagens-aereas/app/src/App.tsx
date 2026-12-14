import { useCallback, useEffect, useMemo, useRef, useState, type ComponentType } from 'react';
import { Ctx, type Contexto, type Entrega } from './contexto';
import { PREVIA } from './dados';
import type { Perfil, Preferencias, Repositorio } from './dados/tipos';
import { ABAS, abaDe, moduloPorId, type IdModulo } from './modulos';
import { Alertas } from './telas/Alertas';
import { Buscar } from './telas/Buscar';
import { Inicio } from './telas/Inicio';
import { Mais } from './telas/Mais';
import { Vigiando } from './telas/Vigiando';
import { Calendario } from './telas/Calendario';
import { Comparador } from './telas/Comparador';
import { Configuracoes } from './telas/Configuracoes';
import { Contatos } from './telas/Contatos';
import { Entrar, NovaSenha } from './telas/Entrar';
import { Explorador } from './telas/Explorador';
import { Historico } from './telas/Historico';
import { IA } from './telas/IA';
import { Integracoes } from './telas/Integracoes';
import { Mapa } from './telas/Mapa';
import { Painel } from './telas/Painel';
import { Pesquisa } from './telas/Pesquisa';
import { Relatorios } from './telas/Relatorios';
import { Tarefas } from './telas/Tarefas';
import { Icone, iniciais, mensagem } from './ui';

type Estado =
  | { tipo: 'carregando' }
  | { tipo: 'erro'; msg: string }
  | { tipo: 'fora' }
  | { tipo: 'nova-senha' }
  | { tipo: 'sem-acesso'; eu: Perfil }
  | { tipo: 'dentro'; eu: Perfil; prefs: Preferencias };

function lerHash(): IdModulo {
  return moduloPorId(location.hash.replace(/^#\/?/, ''))?.id ?? 'inicio';
}

const TELAS: Record<IdModulo, ComponentType> = {
  inicio: Inicio, buscar: Buscar, vigiando: Vigiando, mais: Mais,
  painel: Painel, pesquisa: Pesquisa, explorador: Explorador, mapa: Mapa, calendario: Calendario, comparador: Comparador,
  tarefas: Tarefas, alertas: Alertas, contatos: Contatos, historico: Historico, relatorios: Relatorios, ia: IA,
  integracoes: Integracoes, configuracoes: Configuracoes,
};

export function App({ repo }: { repo: Repositorio }) {
  const [estado, setEstado] = useState<Estado>({ tipo: 'carregando' });
  const [rota, setRota] = useState<IdModulo>(lerHash);
  const [versao, setVersao] = useState(0);
  const [toast, setToast] = useState('');
  const timer = useRef<number>(0);
  const entrega = useRef<{ para: IdModulo; e: Entrega } | null>(null);
  const [nonce, setNonce] = useState(0);

  const carregar = useCallback(async () => {
    try {
      if (repo.modo === 'supabase' && sessionStorage.getItem('pa-nova-senha')) { setEstado({ tipo: 'nova-senha' }); return; }
      const s = await repo.sessao();
      if (!s) { setEstado({ tipo: 'fora' }); return; }
      if (!s.autorizado) { setEstado({ tipo: 'sem-acesso', eu: s.usuario }); return; }
      setEstado({ tipo: 'dentro', eu: s.usuario, prefs: await repo.preferencias() });
    } catch (e) {
      setEstado({ tipo: 'erro', msg: mensagem(e) });
    }
  }, [repo]);

  useEffect(() => {
    carregar();
    return repo.aoMudarSessao(() => { carregar(); setVersao((v) => v + 1); });
  }, [repo, carregar]);

  useEffect(() => {
    const f = () => {
      const r = lerHash();
      if (entrega.current && entrega.current.para !== r) entrega.current = null;
      setRota(r); window.scrollTo(0, 0);
    };
    addEventListener('hashchange', f);
    return () => removeEventListener('hashchange', f);
  }, []);

  const avisar = useCallback((msg: string) => {
    setToast(msg);
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setToast(''), 3600);
  }, []);

  const ctx = useMemo<Contexto | null>(() => {
    if (estado.tipo !== 'dentro') return null;
    return {
      repo, eu: estado.eu, prefs: estado.prefs, versao, avisar,
      atualizar: () => { setVersao((v) => v + 1); carregar(); },
      ir: (id, e) => {
        entrega.current = e ? { para: id, e } : null;
        if (lerHash() === id) { setNonce((n) => n + 1); window.scrollTo(0, 0); } else location.hash = id;
      },
      // a entrega vale enquanto a tela de destino estiver aberta (pode ser lida mais de uma vez)
      receber: (tipo) => {
        const x = entrega.current;
        return x && x.para === lerHash() && x.e.tipo === tipo ? (x.e as never) : null;
      },
    };
  }, [estado, repo, versao, avisar, carregar]);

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
  if (estado.tipo === 'sem-acesso' || !ctx) {
    const eu = estado.tipo === 'sem-acesso' ? estado.eu : null;
    return (
      <div className="principal" style={{ margin: '10vh auto', maxWidth: 560 }}>
        <div className="card">
          <h2><Icone nome="cadeado" />Acesso restrito</h2>
          <p className="muted">A conta {eu?.email} foi criada, mas este e-mail não está na lista de quem pode usar a plataforma.</p>
          <button className="btn" type="button" onClick={() => repo.sair()}><Icone nome="sair" />Sair</button>
        </div>
      </div>
    );
  }

  const Tela = TELAS[rota];
  const aba = abaDe(rota);
  const ehAba = rota === aba;
  const href = (id: IdModulo) => '#' + id;

  return (
    <Ctx.Provider value={ctx}>
      <div className="app">
        <header className="barra">
          <a className="marca" href="#inicio" aria-label="Passagens Aéreas: início">
            <span className="logo"><Icone nome="aviao" tam={20} /></span>
            <b>Passagens</b>
          </a>
          <nav className="abas-app" aria-label="Principal">
            {ABAS.map((a) => (
              <a key={a.id} href={href(a.id)} className={aba === a.id ? 'on' : ''} aria-current={aba === a.id ? 'page' : undefined}>
                <Icone nome={a.icone} tam={20} />{a.nome}
              </a>
            ))}
          </nav>
          <div className="conta">
            <span className="av" title={ctx.eu.email}>{iniciais(ctx.eu.nome)}</span>
            <button type="button" title="Sair" aria-label="Sair" onClick={() => repo.sair()}><Icone nome="sair" /></button>
          </div>
        </header>
        <main className="principal" key={rota + ':' + nonce}>
          {repo.modo === 'demo' && <div className="aviso-sim"><Icone nome="info" tam={18} />Demonstração: os preços são simulados e nenhuma mensagem é enviada de verdade.</div>}
          {!ehAba && <a className="voltar" href={href(aba)}><Icone nome="voltar" tam={18} />{ABAS.find((a) => a.id === aba)?.nome}</a>}
          <Tela />
        </main>
        <nav className="rodape" aria-label="Principal">
          {ABAS.map((a) => (
            <a key={a.id} href={href(a.id)} className={aba === a.id ? 'on' : ''} aria-current={aba === a.id ? 'page' : undefined}>
              <Icone nome={a.icone} tam={24} />{a.nome}
            </a>
          ))}
        </nav>
      </div>
      {toast && <div className="toast" role="status">{toast}</div>}
    </Ctx.Provider>
  );
}

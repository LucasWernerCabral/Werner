import { useState, type FormEvent } from 'react';
import { useApp } from '../contexto';
import { DESCRICAO_PAPEL, NOME_PAPEL } from '../dados/permissoes';
import type { Convite, Membro, PapelGlobal, PapelProjeto, Perfil } from '../dados/tipos';
import { Cabecalho, Chave, Confirmar, Icone, Janela, Vazio, data, iniciais, mensagem, useCarregar } from '../ui';

const PAPEIS: PapelProjeto[] = ['dono', 'editor', 'leitor'];

export function Usuarios() {
  const { repo, eu, projeto, admin, podeGerir, versao, atualizar, avisar } = useApp();
  const { dados, erro } = useCarregar(async () => {
    const [perfis, membros, convites] = await Promise.all([repo.perfis(), repo.membros(projeto.id), podeGerir ? repo.convites() : Promise.resolve([] as Convite[])]);
    return { perfis, membros, convites: convites.filter((c) => !c.usado_em) };
  }, [repo, projeto.id, versao, podeGerir]);
  const [gerindo, setGerindo] = useState<Perfil | null>(null);
  const [convidando, setConvidando] = useState(false);
  const [cancelando, setCancelando] = useState<Convite | null>(null);

  const papelDe = (m: Membro[], id: string) => m.find((x) => x.usuario_id === id)?.papel ?? null;
  const pessoas = dados ? dados.perfis.filter((p) => admin || papelDe(dados.membros, p.id) !== null) : [];

  return (
    <>
      <Cabecalho titulo="Usuários e permissões" texto={`Quem acessa a plataforma e o que pode fazer em ${projeto.nome}.`}>
        {podeGerir && <button className="btn pri" type="button" onClick={() => setConvidando(true)}><Icone nome="mais" />Convidar pessoa</button>}
      </Cabecalho>
      {!podeGerir && <div className="aviso info"><Icone nome="info" />Só o administrador e o dono do projeto alteram permissões. Aqui você vê quem tem acesso.</div>}
      {erro && <div className="aviso"><Icone nome="alerta" />{erro}</div>}

      <div className="dupla">
        <section className="card">
          <h2><Icone nome="pessoas" />Pessoas</h2>
          {!dados ? <Vazio>Carregando…</Vazio> : (
            <div className="lista">
              {pessoas.map((p) => {
                const papel = papelDe(dados.membros, p.id);
                return (
                  <div className="item" key={p.id}>
                    <div className="av">{iniciais(p.nome)}</div>
                    <div className="txt">
                      <b>{p.nome}{p.id === eu.id && <span className="muted" style={{ fontWeight: 400 }}> · você</span>}</b>
                      <small>{p.email}</small>
                      <div className="chips">
                        {p.papel === 'admin' && <span className="chip destaque">Administrador</span>}
                        <span className={'chip ' + (papel ? 'marca' : '')}>{papel ? NOME_PAPEL[papel] + ' do projeto' : 'Sem acesso ao projeto'}</span>
                        {!p.ativo && <span className="chip erro">Desativado</span>}
                      </div>
                    </div>
                    {podeGerir && <div className="acoes-item"><button className="btn peq" type="button" onClick={() => setGerindo(p)}>Gerenciar</button></div>}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <div className="pilha" style={{ alignContent: 'start' }}>
          <section className="card">
            <h2><Icone nome="cadeado" />Perfis de acesso</h2>
            <div className="lista">
              <div className="item"><div className="txt"><b>Administrador</b><small>Vê e administra tudo: todos os projetos, pessoas e integrações.</small></div></div>
              {PAPEIS.map((p) => <div className="item" key={p}><div className="txt"><b>{NOME_PAPEL[p]}</b><small>{DESCRICAO_PAPEL[p]}.</small></div></div>)}
            </div>
          </section>
          {podeGerir && dados && (
            <section className="card">
              <h2><Icone nome="relogio" />Convites pendentes</h2>
              {dados.convites.length === 0 ? <Vazio>Nenhum convite esperando.</Vazio> : (
                <div className="lista">
                  {dados.convites.map((c) => (
                    <div className="item" key={c.id}>
                      <div className="txt"><b>{c.email}</b>
                        <small>{c.papel_projeto ? NOME_PAPEL[c.papel_projeto] : 'Sem projeto'}{c.papel_global === 'admin' ? ' · administrador' : ''} · desde {data(c.criado_em)}</small></div>
                      <button className="btn leve" type="button" onClick={() => setCancelando(c)}>Cancelar</button>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}
        </div>
      </div>

      {gerindo && dados && <Gerir pessoa={gerindo} papel={papelDe(dados.membros, gerindo.id)} aoFechar={() => setGerindo(null)} />}
      {convidando && <Convidar aoFechar={() => setConvidando(false)} />}
      {cancelando && (
        <Confirmar titulo="Cancelar convite?" texto={`${cancelando.email} não vai receber o acesso ao criar a conta.`} botao="Cancelar convite" perigo
          aoFechar={() => setCancelando(null)}
          aoConfirmar={async () => { await repo.cancelarConvite(cancelando.id); avisar('Convite cancelado.'); atualizar(); }} />
      )}
    </>
  );
}

function Gerir({ pessoa, papel, aoFechar }: { pessoa: Perfil; papel: PapelProjeto | null; aoFechar: () => void }) {
  const { repo, projeto, admin, eu, atualizar, avisar } = useApp();
  const [acesso, setAcesso] = useState<PapelProjeto | ''>(papel ?? '');
  const [perfil, setPerfil] = useState<PapelGlobal>(pessoa.papel);
  const [ativo, setAtivo] = useState(pessoa.ativo);
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(false);

  async function salvar(ev: FormEvent) {
    ev.preventDefault();
    setErro(''); setOcupado(true);
    try {
      if (admin && (perfil !== pessoa.papel || ativo !== pessoa.ativo)) await repo.atualizarPerfil(pessoa.id, { papel: perfil, ativo });
      if ((acesso || null) !== papel) await repo.definirAcesso(projeto.id, pessoa.id, acesso || null);
      avisar('Permissões salvas.');
      atualizar();
      aoFechar();
    } catch (e) { setErro(mensagem(e)); setOcupado(false); }
  }

  return (
    <Janela titulo={pessoa.nome} texto={pessoa.email} aoFechar={aoFechar}>
      <form onSubmit={salvar}>
        <label className="campo"><span>Acesso a {projeto.nome}</span>
          <select value={acesso} onChange={(e) => setAcesso(e.target.value as PapelProjeto | '')}>
            {PAPEIS.map((p) => <option key={p} value={p}>{NOME_PAPEL[p]} – {DESCRICAO_PAPEL[p].toLowerCase()}</option>)}
            <option value="">Sem acesso</option>
          </select>
        </label>
        {admin && (
          <>
            <label className="campo"><span>Perfil na plataforma</span>
              <select value={perfil} onChange={(e) => setPerfil(e.target.value as PapelGlobal)}>
                <option value="usuario">Usuário – vê só os projetos liberados</option>
                <option value="admin">Administrador – vê e administra tudo</option>
              </select>
            </label>
            <div className="marcar" style={{ alignItems: 'center' }}>
              <span style={{ flex: 1 }}><b>Conta ativa</b><small>{pessoa.id === eu.id ? 'Esta é a sua conta.' : 'Desativada, a pessoa perde o acesso a tudo.'}</small></span>
              <Chave ligada={ativo} aoMudar={setAtivo} rotulo="Conta ativa" />
            </div>
          </>
        )}
        {erro && <p className="erro-msg">{erro}</p>}
        <div className="botoes">
          <button className="btn" type="button" onClick={aoFechar}>Cancelar</button>
          <button className="btn pri" type="submit" disabled={ocupado}>Salvar</button>
        </div>
      </form>
    </Janela>
  );
}

function Convidar({ aoFechar }: { aoFechar: () => void }) {
  const { repo, projeto, admin, atualizar, avisar } = useApp();
  const [email, setEmail] = useState('');
  const [acesso, setAcesso] = useState<PapelProjeto | ''>('leitor');
  const [perfil, setPerfil] = useState<PapelGlobal>('usuario');
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const endereco = location.origin + location.pathname;

  async function enviar(ev: FormEvent) {
    ev.preventDefault();
    setErro('');
    if (!acesso && perfil !== 'admin') { setErro('Escolha o acesso ao projeto.'); return; }
    setOcupado(true);
    try {
      await repo.convidar({ email, papel_global: perfil, projeto_id: acesso ? projeto.id : null, papel_projeto: acesso || null });
      avisar('Convite registrado.');
      atualizar();
      aoFechar();
    } catch (e) { setErro(mensagem(e)); setOcupado(false); }
  }

  return (
    <Janela titulo="Convidar pessoa" aoFechar={aoFechar}
      texto={repo.modo === 'demo'
        ? 'Na demonstração, saia e crie uma conta com este e-mail na tela de entrada: o acesso entra sozinho.'
        : 'Mande o endereço da plataforma para a pessoa. Ela cria a conta com este e-mail e o acesso entra sozinho. Se ela já tiver conta, vale na hora.'}>
      <form onSubmit={enviar}>
        <label className="campo"><span>E-mail</span><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="off" /></label>
        <label className="campo"><span>Acesso a {projeto.nome}</span>
          <select value={acesso} onChange={(e) => setAcesso(e.target.value as PapelProjeto | '')}>
            {PAPEIS.map((p) => <option key={p} value={p}>{NOME_PAPEL[p]} – {DESCRICAO_PAPEL[p].toLowerCase()}</option>)}
            {admin && <option value="">Nenhum (só para administrador)</option>}
          </select>
        </label>
        {admin && (
          <label className="campo"><span>Perfil na plataforma</span>
            <select value={perfil} onChange={(e) => setPerfil(e.target.value as PapelGlobal)}>
              <option value="usuario">Usuário</option>
              <option value="admin">Administrador</option>
            </select>
          </label>
        )}
        {repo.modo === 'supabase' && <div className="aviso info"><Icone nome="info" /><span>Endereço para mandar: <b style={{ overflowWrap: 'anywhere' }}>{endereco}</b></span></div>}
        {erro && <p className="erro-msg">{erro}</p>}
        <div className="botoes">
          <button className="btn" type="button" onClick={aoFechar}>Cancelar</button>
          <button className="btn pri" type="submit" disabled={ocupado}>Convidar</button>
        </div>
      </form>
    </Janela>
  );
}

// Modo demonstração: tudo fica no navegador e segue as mesmas regras do banco
// (permissões, convites, registro de atividades, pelo menos um administrador).
import { compartilhaProjeto, ehAdmin, podeEditarProjeto, podeGerirProjeto, podeVerProjeto } from './permissoes';
import { CONTATOS_PUBLICOS, PROJETO_PRINCIPAL, contatosIniciaisDoAmbiente, fontesIniciais } from './sementes';
import { validarE164 } from './telefone';
import {
  ErroApp,
  type Atividade, type Contato, type ContatoEntrada, type Convite, type Fonte, type Membro, type NovoConvite,
  type Perfil, type Preferencias, type Projeto, type ProjetoAcessivel, type Repositorio, type Sessao,
} from './tipos';

export interface EstadoDemo {
  versao: 1;
  sessaoId: string | null;
  perfis: Perfil[];
  projetos: Projeto[];
  membros: Membro[];
  convites: Convite[];
  contatos: Contato[];
  fontes: Fonte[];
  preferencias: Record<string, Preferencias>;
  atividades: Atividade[];
  proxAtividade: number;
}

export interface Armazenamento {
  ler(): string | null;
  gravar(v: string): void;
  apagar(): void;
}

const SEM_PERMISSAO = 'Você não tem permissão para isso.';
const PREF_PADRAO: Preferencias = { moeda: 'BRL', origem_padrao: 'MCZ', aeroportos_proximos: ['REC', 'AJU'] };
const NOME_PAPEL_LOG: Record<string, string> = { dono: 'dono', editor: 'editor', leitor: 'leitor', admin: 'administrador', usuario: 'usuário' };

function novoId(): string {
  try {
    return crypto.randomUUID();
  } catch {
    return 'id-' + Math.random().toString(36).slice(2) + Date.now().toString(36);
  }
}

export function armazenamentoNavegador(chave: string): Armazenamento {
  let memoria: string | null = null;
  return {
    ler() {
      try { return localStorage.getItem(chave) ?? memoria; } catch { return memoria; }
    },
    gravar(v) {
      memoria = v;
      try { localStorage.setItem(chave, v); } catch { /* sem localStorage: fica só na memória desta aba */ }
    },
    apagar() {
      memoria = null;
      try { localStorage.removeItem(chave); } catch { /* idem */ }
    },
  };
}

export function armazenamentoMemoria(): Armazenamento {
  let v: string | null = null;
  return { ler: () => v, gravar: (x) => { v = x; }, apagar: () => { v = null; } };
}

/** Estado inicial: Lucas como administrador e dono, um visitante só leitor e os dois contatos do WhatsApp. */
export function estadoInicial(agora = new Date()): EstadoDemo {
  const t = (minAtras: number) => new Date(agora.getTime() - minAtras * 60000).toISOString();
  const lucas: Perfil = { id: 'demo-lucas', nome: 'Lucas Werner', email: 'lucas@demonstracao.local', papel: 'admin', ativo: true, criado_em: t(60) };
  const visitante: Perfil = { id: 'demo-visitante', nome: 'Visitante', email: 'visitante@demonstracao.local', papel: 'usuario', ativo: true, criado_em: t(50) };
  const privados = contatosIniciaisDoAmbiente();
  const base = privados
    ? privados.map((c) => ({ nome: c.nome, telefone: c.telefone, oculto: undefined as string | undefined }))
    : CONTATOS_PUBLICOS.map((c) => ({ nome: c.nome, telefone: '', oculto: `+55 (82) 9••••-${c.final}` }));
  const contatos: Contato[] = base.map((c, i) => ({
    id: `demo-contato-${i + 1}`,
    projeto_id: PROJETO_PRINCIPAL.id,
    nome: c.nome,
    telefone: c.telefone,
    ...(c.oculto ? { telefone_oculto: c.oculto } : {}),
    ativo: true,
    envio_inicio: '08:00',
    envio_fim: '22:00',
    consentimento_em: null,
    consentimento_obs: '',
    criado_em: t(40 - i),
    atualizado_em: t(40 - i),
  }));
  const atividades: Atividade[] = [
    { id: 1, projeto_id: null, usuario_id: lucas.id, acao: 'conta', detalhe: 'Primeira conta criada: Lucas Werner entrou como administrador', criado_em: t(60) },
    { id: 2, projeto_id: PROJETO_PRINCIPAL.id, usuario_id: lucas.id, acao: 'permissao', detalhe: 'Acesso ao projeto: Visitante como leitor', criado_em: t(50) },
    ...contatos.map((c, i) => ({ id: 3 + i, projeto_id: PROJETO_PRINCIPAL.id, usuario_id: lucas.id, acao: 'contato', detalhe: 'Contato do WhatsApp incluído: ' + c.nome, criado_em: c.criado_em })),
  ];
  return {
    versao: 1,
    sessaoId: null,
    perfis: [lucas, visitante],
    projetos: [PROJETO_PRINCIPAL],
    membros: [
      { projeto_id: PROJETO_PRINCIPAL.id, usuario_id: lucas.id, papel: 'dono' },
      { projeto_id: PROJETO_PRINCIPAL.id, usuario_id: visitante.id, papel: 'leitor' },
    ],
    convites: [],
    contatos,
    fontes: fontesIniciais(t(60)),
    preferencias: { [lucas.id]: { ...PREF_PADRAO }, [visitante.id]: { ...PREF_PADRAO } },
    atividades,
    proxAtividade: atividades.length + 1,
  };
}

function validarEstado(x: unknown): x is EstadoDemo {
  const e = x as EstadoDemo;
  return !!e && e.versao === 1 && Array.isArray(e.perfis) && Array.isArray(e.projetos) && Array.isArray(e.membros)
    && Array.isArray(e.convites) && Array.isArray(e.contatos) && Array.isArray(e.fontes) && Array.isArray(e.atividades)
    && typeof e.preferencias === 'object' && typeof e.proxAtividade === 'number';
}

export function criarRepositorioDemo(arm: Armazenamento, relogio: () => Date = () => new Date()): Repositorio {
  let e: EstadoDemo = (() => {
    const bruto = arm.ler();
    if (bruto) {
      try {
        const lido = JSON.parse(bruto);
        if (validarEstado(lido)) return lido;
      } catch { /* dado corrompido: recomeça */ }
    }
    return estadoInicial(relogio());
  })();
  const ouvintes = new Set<() => void>();
  const agora = () => relogio().toISOString();
  const salvar = () => arm.gravar(JSON.stringify(e));
  const avisar = () => ouvintes.forEach((cb) => cb());

  const eu = (): Perfil | null => e.perfis.find((p) => p.id === e.sessaoId) ?? null;
  const exigirSessao = (): Perfil => {
    const u = eu();
    if (!u) throw new ErroApp('Entre na sua conta para continuar.');
    return u;
  };
  const exigir = (ok: boolean) => { if (!ok) throw new ErroApp(SEM_PERMISSAO); };
  const registrar = (projeto_id: string | null, acao: string, detalhe: string) => {
    e.atividades.push({ id: e.proxAtividade++, projeto_id, usuario_id: e.sessaoId, acao, detalhe, criado_em: agora() });
    if (e.atividades.length > 500) e.atividades = e.atividades.slice(-500);
  };
  const nomeDe = (id: string) => e.perfis.find((p) => p.id === id)?.nome ?? 'usuário';

  function aplicarConvitesDe(perfil: Perfil) {
    for (const c of e.convites.filter((x) => x.email === perfil.email && !x.usado_em)) {
      if (c.papel_global === 'admin') perfil.papel = 'admin';
      if (c.projeto_id && c.papel_projeto) {
        const m = e.membros.find((x) => x.projeto_id === c.projeto_id && x.usuario_id === perfil.id);
        if (m) m.papel = c.papel_projeto;
        else e.membros.push({ projeto_id: c.projeto_id, usuario_id: perfil.id, papel: c.papel_projeto });
      }
      c.usado_em = agora();
    }
  }

  const repo: Repositorio = {
    modo: 'demo',

    async sessao(): Promise<Sessao | null> {
      const u = eu();
      return u ? { usuario: { ...u } } : null;
    },
    aoMudarSessao(cb) {
      ouvintes.add(cb);
      return () => { ouvintes.delete(cb); };
    },
    async entrar(email) {
      const p = e.perfis.find((x) => x.email === email.trim().toLowerCase());
      if (!p) throw new ErroApp('Não há conta com esse e-mail. Use "Criar conta".');
      e.sessaoId = p.id;
      salvar(); avisar();
    },
    async criarConta(nome, email) {
      const em = email.trim().toLowerCase();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em)) throw new ErroApp('E-mail inválido.');
      if (e.perfis.some((p) => p.email === em)) throw new ErroApp('Já existe uma conta com esse e-mail.');
      const primeiro = e.perfis.length === 0;
      const perfil: Perfil = {
        id: novoId(), nome: (nome.trim() || em.split('@')[0]).slice(0, 80), email: em,
        papel: primeiro ? 'admin' : 'usuario', ativo: true, criado_em: agora(),
      };
      e.perfis.push(perfil);
      e.preferencias[perfil.id] = { ...PREF_PADRAO };
      if (primeiro) e.projetos.forEach((p) => e.membros.push({ projeto_id: p.id, usuario_id: perfil.id, papel: 'dono' }));
      else aplicarConvitesDe(perfil);
      e.sessaoId = perfil.id;
      registrar(null, 'conta', primeiro ? `Primeira conta criada: ${perfil.nome} entrou como administrador` : `Conta criada: ${perfil.nome}`);
      salvar(); avisar();
      return { confirmarEmail: false };
    },
    async recuperarSenha() {
      throw new ErroApp('Na demonstração não há senha: escolha a conta e entre.');
    },
    async definirSenha() { /* sem senha na demonstração */ },
    async sair() {
      e.sessaoId = null;
      salvar(); avisar();
    },
    async contasDemo() {
      return e.perfis.map((p) => ({ ...p }));
    },
    async entrarComo(id) {
      if (!e.perfis.some((p) => p.id === id)) throw new ErroApp('Conta não encontrada.');
      e.sessaoId = id;
      salvar(); avisar();
    },
    exportar() {
      return JSON.stringify({ ...e, sessaoId: null }, null, 1);
    },
    importar(json) {
      let lido: unknown;
      try { lido = JSON.parse(json); } catch { throw new ErroApp('O texto colado não é uma cópia válida.'); }
      if (!validarEstado(lido)) throw new ErroApp('O texto colado não é uma cópia desta demonstração.');
      e = { ...lido, sessaoId: e.sessaoId && lido.perfis.some((p) => p.id === e.sessaoId) ? e.sessaoId : null };
      salvar(); avisar();
    },
    reiniciar() {
      e = estadoInicial(relogio());
      arm.apagar();
      salvar(); avisar();
    },

    async projetos(): Promise<ProjetoAcessivel[]> {
      const u = exigirSessao();
      return e.projetos
        .filter((p) => podeVerProjeto(u, e.membros, p.id))
        .map((p) => ({ ...p, meuPapel: ehAdmin(u) ? 'admin' : e.membros.find((m) => m.projeto_id === p.id && m.usuario_id === u.id)!.papel }));
    },
    async perfis() {
      const u = exigirSessao();
      return e.perfis
        .filter((p) => p.id === u.id || ehAdmin(u) || compartilhaProjeto(u, e.membros, p.id))
        .map((p) => ({ ...p }))
        .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
    },
    async membros(projetoId) {
      const u = exigirSessao();
      exigir(podeVerProjeto(u, e.membros, projetoId));
      return e.membros.filter((m) => m.projeto_id === projetoId).map((m) => ({ ...m }));
    },
    async definirAcesso(projetoId, usuarioId, papel) {
      const u = exigirSessao();
      exigir(podeGerirProjeto(u, e.membros, projetoId));
      const i = e.membros.findIndex((m) => m.projeto_id === projetoId && m.usuario_id === usuarioId);
      if (papel === null) {
        if (i < 0) return;
        e.membros.splice(i, 1);
        registrar(projetoId, 'permissao', 'Acesso ao projeto removido: ' + nomeDe(usuarioId));
      } else {
        if (i >= 0 && e.membros[i].papel === papel) return;
        if (i >= 0) e.membros[i].papel = papel;
        else e.membros.push({ projeto_id: projetoId, usuario_id: usuarioId, papel });
        registrar(projetoId, 'permissao', `Acesso ao projeto: ${nomeDe(usuarioId)} como ${NOME_PAPEL_LOG[papel]}`);
      }
      salvar();
    },
    async atualizarPerfil(id, dados) {
      const u = exigirSessao();
      const alvo = e.perfis.find((p) => p.id === id);
      if (!alvo) throw new ErroApp('Pessoa não encontrada.');
      exigir(id === u.id || ehAdmin(u));
      const novo = { ...alvo };
      if (dados.nome !== undefined) {
        const n = dados.nome.trim();
        if (!n || n.length > 80) throw new ErroApp('O nome precisa ter de 1 a 80 letras.');
        novo.nome = n;
      }
      if (ehAdmin(u)) {
        if (dados.papel !== undefined) novo.papel = dados.papel;
        if (dados.ativo !== undefined) novo.ativo = dados.ativo;
      }
      const perdeAdmin = alvo.papel === 'admin' && alvo.ativo && (novo.papel !== 'admin' || !novo.ativo);
      if (perdeAdmin && !e.perfis.some((p) => p.id !== id && p.papel === 'admin' && p.ativo)) {
        throw new ErroApp('É preciso manter pelo menos um administrador ativo.');
      }
      if (alvo.ativo !== novo.ativo) registrar(null, 'usuario', (novo.ativo ? 'Usuário reativado: ' : 'Usuário desativado: ') + novo.nome);
      else if (alvo.papel !== novo.papel) registrar(null, 'usuario', `Perfil de ${novo.nome}: ${NOME_PAPEL_LOG[novo.papel]}`);
      Object.assign(alvo, novo);
      salvar(); avisar();
    },
    async convites() {
      const u = exigirSessao();
      return e.convites
        .filter((c) => ehAdmin(u) || (c.projeto_id !== null && podeGerirProjeto(u, e.membros, c.projeto_id)))
        .map((c) => ({ ...c }));
    },
    async convidar(c: NovoConvite) {
      const u = exigirSessao();
      const email = c.email.trim().toLowerCase();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new ErroApp('E-mail inválido.');
      if ((c.projeto_id === null) !== (c.papel_projeto === null)) throw new ErroApp('Escolha o acesso ao projeto.');
      exigir(ehAdmin(u) || (c.papel_global === 'usuario' && c.projeto_id !== null && podeGerirProjeto(u, e.membros, c.projeto_id)));
      if (e.convites.some((x) => !x.usado_em && x.email === email && x.projeto_id === c.projeto_id)) {
        throw new ErroApp('Já existe um convite pendente para esse e-mail.');
      }
      const conv: Convite = { id: novoId(), email, papel_global: c.papel_global, projeto_id: c.projeto_id, papel_projeto: c.papel_projeto, criado_em: agora(), usado_em: null };
      e.convites.push(conv);
      registrar(conv.projeto_id, 'convite', `Convite para ${email}` + (conv.papel_projeto ? ` como ${NOME_PAPEL_LOG[conv.papel_projeto]}` : ''));
      // quem já tem conta recebe o acesso na hora (o banco faz o mesmo)
      const existente = e.perfis.find((p) => p.email === email);
      if (existente) {
        if (conv.papel_global === 'admin' && existente.papel !== 'admin') {
          existente.papel = 'admin';
          registrar(null, 'usuario', `Perfil de ${existente.nome}: administrador`);
        }
        if (conv.projeto_id && conv.papel_projeto) {
          const m = e.membros.find((x) => x.projeto_id === conv.projeto_id && x.usuario_id === existente.id);
          if (!m || m.papel !== conv.papel_projeto) {
            if (m) m.papel = conv.papel_projeto;
            else e.membros.push({ projeto_id: conv.projeto_id, usuario_id: existente.id, papel: conv.papel_projeto });
            registrar(conv.projeto_id, 'permissao', `Acesso ao projeto: ${existente.nome} como ${NOME_PAPEL_LOG[conv.papel_projeto]}`);
          }
        }
        conv.usado_em = agora();
      }
      salvar();
    },
    async cancelarConvite(id) {
      const u = exigirSessao();
      const c = e.convites.find((x) => x.id === id);
      if (!c || c.usado_em) return;
      exigir(ehAdmin(u) || (c.projeto_id !== null && podeGerirProjeto(u, e.membros, c.projeto_id)));
      e.convites = e.convites.filter((x) => x.id !== id);
      salvar();
    },

    async contatos(projetoId) {
      const u = exigirSessao();
      exigir(podeVerProjeto(u, e.membros, projetoId));
      return e.contatos
        .filter((c) => c.projeto_id === projetoId)
        .map((c) => ({ ...c }))
        .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
    },
    async salvarContato(c: ContatoEntrada) {
      const u = exigirSessao();
      exigir(podeEditarProjeto(u, e.membros, c.projeto_id));
      const nome = c.nome.trim();
      if (!nome || nome.length > 80) throw new ErroApp('O nome precisa ter de 1 a 80 letras.');
      if (!validarE164(c.telefone).ok) throw new ErroApp('Informe o número no formato internacional, ex.: +55 82 99999-0000.');
      if (!/^\d{2}:\d{2}$/.test(c.envio_inicio) || !/^\d{2}:\d{2}$/.test(c.envio_fim)) throw new ErroApp('Horário inválido.');
      if (c.consentimento_obs.length > 300) throw new ErroApp('A observação pode ter até 300 letras.');
      if (e.contatos.some((x) => x.projeto_id === c.projeto_id && x.telefone === c.telefone && x.id !== c.id)) {
        throw new ErroApp('Já existe um contato com esse número neste projeto.');
      }
      const t = agora();
      if (c.id) {
        const atual = e.contatos.find((x) => x.id === c.id && x.projeto_id === c.projeto_id);
        if (!atual) throw new ErroApp('Contato não encontrado.');
        const det = atual.ativo && !c.ativo ? 'Contato do WhatsApp desativado: '
          : !atual.ativo && c.ativo ? 'Contato do WhatsApp reativado: '
          : !atual.consentimento_em && c.consentimento_em ? 'Consentimento registrado: '
          : 'Contato do WhatsApp alterado: ';
        Object.assign(atual, { ...c, nome, atualizado_em: t });
        delete atual.telefone_oculto;
        registrar(c.projeto_id, 'contato', det + nome);
      } else {
        e.contatos.push({ ...c, id: novoId(), nome, criado_em: t, atualizado_em: t });
        registrar(c.projeto_id, 'contato', 'Contato do WhatsApp incluído: ' + nome);
      }
      salvar();
    },
    async excluirContato(id) {
      const u = exigirSessao();
      const c = e.contatos.find((x) => x.id === id);
      if (!c) return;
      exigir(podeEditarProjeto(u, e.membros, c.projeto_id));
      e.contatos = e.contatos.filter((x) => x.id !== id);
      registrar(c.projeto_id, 'contato', 'Contato do WhatsApp excluído: ' + c.nome);
      salvar();
    },

    async fontes() {
      const u = exigirSessao();
      if (!u.ativo) return [];
      return e.fontes.map((f) => ({ ...f })).sort((a, b) => a.ordem - b.ordem || a.nome.localeCompare(b.nome, 'pt-BR'));
    },
    async salvarFonte(f, nova) {
      const u = exigirSessao();
      exigir(ehAdmin(u));
      const nome = f.nome.trim();
      if (!nome || nome.length > 80) throw new ErroApp('O nome precisa ter de 1 a 80 letras.');
      if (f.observacao.length > 300) throw new ErroApp('A observação pode ter até 300 letras.');
      const atual = e.fontes.find((x) => x.id === f.id);
      if (nova) {
        if (!/^[a-z0-9-]{2,40}$/.test(f.id)) throw new ErroApp('Identificador inválido.');
        if (atual) throw new ErroApp('Já existe uma fonte com esse nome.');
        const ordem = Math.max(0, ...e.fontes.filter((x) => x.categoria === f.categoria).map((x) => x.ordem)) + 1;
        e.fontes.push({ ...f, nome, ordem, atualizado_em: agora() });
        registrar(null, 'fonte', 'Fonte incluída: ' + nome);
      } else {
        if (!atual) throw new ErroApp('Fonte não encontrada.');
        const det = atual.habilitada !== f.habilitada ? (f.habilitada ? 'Fonte habilitada: ' : 'Fonte desabilitada: ') : 'Fonte alterada: ';
        const mudou = atual.habilitada !== f.habilitada || atual.situacao !== f.situacao || atual.observacao !== f.observacao || atual.nome !== nome || atual.categoria !== f.categoria;
        Object.assign(atual, { ...f, nome, atualizado_em: agora() });
        if (mudou) registrar(null, 'fonte', det + nome);
      }
      salvar();
    },
    async excluirFonte(id) {
      const u = exigirSessao();
      exigir(ehAdmin(u));
      const f = e.fontes.find((x) => x.id === id);
      if (!f) return;
      e.fontes = e.fontes.filter((x) => x.id !== id);
      registrar(null, 'fonte', 'Fonte excluída: ' + f.nome);
      salvar();
    },

    async atividades(limite) {
      const u = exigirSessao();
      return e.atividades
        .filter((a) => ehAdmin(u) || a.usuario_id === u.id || (a.projeto_id !== null && podeVerProjeto(u, e.membros, a.projeto_id)))
        .slice(-limite)
        .reverse()
        .map((a) => ({ ...a }));
    },
    async preferencias() {
      const u = exigirSessao();
      return { ...PREF_PADRAO, ...e.preferencias[u.id] };
    },
    async salvarPreferencias(p) {
      const u = exigirSessao();
      if (!/^[A-Z]{3}$/.test(p.origem_padrao)) throw new ErroApp('Use o código do aeroporto com 3 letras, ex.: MCZ.');
      if (p.aeroportos_proximos.some((a) => !/^[A-Z]{3}$/.test(a))) throw new ErroApp('Aeroportos próximos: use códigos de 3 letras.');
      e.preferencias[u.id] = { moeda: p.moeda, origem_padrao: p.origem_padrao, aeroportos_proximos: [...new Set(p.aeroportos_proximos)] };
      salvar();
    },
  };
  return repo;
}

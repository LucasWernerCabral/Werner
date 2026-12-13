// Modo Supabase: login pelo Supabase Auth e dados no PostgreSQL, protegidos pelas regras do banco.
import { createClient, type PostgrestError, type SupabaseClient } from '@supabase/supabase-js';
import { ErroApp, type Atividade, type Contato, type Convite, type Fonte, type Membro, type Perfil, type Preferencias, type ProjetoAcessivel, type Repositorio } from './tipos';

function traduzir(err: PostgrestError | { message?: string; code?: string } | null): ErroApp {
  const code = err?.code ?? '';
  const msg = err?.message ?? '';
  if (code === '42501' || /row-level security/i.test(msg)) return new ErroApp('Você não tem permissão para isso.');
  if (code === '23505') return new ErroApp(/contatos/.test(msg) ? 'Já existe um contato com esse número neste projeto.' : 'Esse registro já existe.');
  if (code === '23514') return new ErroApp('Algum dado está fora do formato esperado.');
  if (code === 'P0001') return new ErroApp(msg);
  if (/Invalid login credentials/i.test(msg)) return new ErroApp('E-mail ou senha incorretos.');
  if (/Email not confirmed/i.test(msg)) return new ErroApp('Confirme o e-mail pelo link que chegou na sua caixa de entrada.');
  if (/User already registered/i.test(msg)) return new ErroApp('Já existe uma conta com esse e-mail.');
  if (/Password should be/i.test(msg)) return new ErroApp('A senha precisa ter pelo menos 6 caracteres.');
  if (/Failed to fetch|NetworkError/i.test(msg)) return new ErroApp('Sem conexão com o servidor. Confira a internet e tente de novo.');
  return new ErroApp(msg || 'Não foi possível concluir. Tente de novo.');
}

function ok<T>(r: { data: T | null; error: PostgrestError | null }): T {
  if (r.error) throw traduzir(r.error);
  return r.data as T;
}

export function criarRepositorioSupabase(url: string, chave: string): Repositorio {
  const sb: SupabaseClient = createClient(url, chave, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });

  async function meuId(): Promise<string> {
    const { data } = await sb.auth.getSession();
    const id = data.session?.user.id;
    if (!id) throw new ErroApp('Entre na sua conta para continuar.');
    return id;
  }

  return {
    modo: 'supabase',

    async sessao() {
      const { data } = await sb.auth.getSession();
      const id = data.session?.user.id;
      if (!id) return null;
      const r = await sb.from('perfis').select('*').eq('id', id).maybeSingle();
      if (r.error) throw traduzir(r.error);
      return r.data ? { usuario: r.data as Perfil } : null;
    },
    aoMudarSessao(cb) {
      const { data } = sb.auth.onAuthStateChange((evento) => {
        if (evento === 'PASSWORD_RECOVERY') sessionStorage.setItem('pa-nova-senha', '1');
        setTimeout(cb, 0);
      });
      return () => data.subscription.unsubscribe();
    },
    async entrar(email, senha) {
      const { error } = await sb.auth.signInWithPassword({ email: email.trim().toLowerCase(), password: senha });
      if (error) throw traduzir(error);
    },
    async criarConta(nome, email, senha) {
      const { data, error } = await sb.auth.signUp({
        email: email.trim().toLowerCase(),
        password: senha,
        options: { data: { nome: nome.trim() }, emailRedirectTo: location.origin + location.pathname },
      });
      if (error) throw traduzir(error);
      return { confirmarEmail: !data.session };
    },
    async recuperarSenha(email) {
      const { error } = await sb.auth.resetPasswordForEmail(email.trim().toLowerCase(), { redirectTo: location.origin + location.pathname });
      if (error) throw traduzir(error);
    },
    async definirSenha(senha) {
      const { error } = await sb.auth.updateUser({ password: senha });
      if (error) throw traduzir(error);
      sessionStorage.removeItem('pa-nova-senha');
    },
    async sair() {
      await sb.auth.signOut();
    },

    async projetos() {
      const id = await meuId();
      const [eu, projs, membros] = await Promise.all([
        sb.from('perfis').select('papel, ativo').eq('id', id).single(),
        sb.from('projetos').select('id, slug, nome, descricao').order('nome'),
        sb.from('projeto_membros').select('projeto_id, papel').eq('usuario_id', id),
      ]);
      const admin = ok(eu).papel === 'admin' && ok(eu).ativo;
      const mapa = new Map(ok(membros).map((m) => [m.projeto_id as string, m.papel as Membro['papel']]));
      return ok(projs).map((p) => ({ ...p, meuPapel: admin ? 'admin' : mapa.get(p.id) ?? 'leitor' })) as ProjetoAcessivel[];
    },
    async perfis() {
      return ok(await sb.from('perfis').select('*').order('nome')) as Perfil[];
    },
    async membros(projetoId) {
      return ok(await sb.from('projeto_membros').select('projeto_id, usuario_id, papel').eq('projeto_id', projetoId)) as Membro[];
    },
    async definirAcesso(projetoId, usuarioId, papel) {
      if (papel === null) {
        const r = await sb.from('projeto_membros').delete().eq('projeto_id', projetoId).eq('usuario_id', usuarioId).select();
        ok(r);
        return;
      }
      const r = await sb.from('projeto_membros').upsert({ projeto_id: projetoId, usuario_id: usuarioId, papel }, { onConflict: 'projeto_id,usuario_id' }).select();
      if (!ok(r).length) throw new ErroApp('Você não tem permissão para isso.');
    },
    async atualizarPerfil(id, dados) {
      const r = await sb.from('perfis').update(dados).eq('id', id).select();
      if (!ok(r).length) throw new ErroApp('Você não tem permissão para isso.');
    },
    async convites() {
      return ok(await sb.from('convites').select('*').order('criado_em', { ascending: false })) as Convite[];
    },
    async convidar(c) {
      const id = await meuId();
      ok(await sb.from('convites').insert({ ...c, email: c.email.trim().toLowerCase(), criado_por: id }));
    },
    async cancelarConvite(id) {
      ok(await sb.from('convites').delete().eq('id', id));
    },

    async contatos(projetoId) {
      return ok(await sb.from('contatos_whatsapp').select('*').eq('projeto_id', projetoId).order('nome')).map((c) => ({
        ...c,
        envio_inicio: String(c.envio_inicio).slice(0, 5),
        envio_fim: String(c.envio_fim).slice(0, 5),
      })) as Contato[];
    },
    async salvarContato(c) {
      const { id, ...dados } = c;
      if (id) {
        const r = await sb.from('contatos_whatsapp').update(dados).eq('id', id).select();
        if (!ok(r).length) throw new ErroApp('Você não tem permissão para isso.');
      } else {
        const criado_por = await meuId();
        ok(await sb.from('contatos_whatsapp').insert({ ...dados, criado_por }));
      }
    },
    async excluirContato(id) {
      const r = await sb.from('contatos_whatsapp').delete().eq('id', id).select();
      if (!ok(r).length) throw new ErroApp('Você não tem permissão para isso.');
    },

    async fontes() {
      return ok(await sb.from('fontes').select('*').order('ordem').order('nome')) as Fonte[];
    },
    async salvarFonte(f, nova) {
      if (nova) {
        const ordem = (ok(await sb.from('fontes').select('ordem').eq('categoria', f.categoria).order('ordem', { ascending: false }).limit(1))[0]?.ordem ?? 0) + 1;
        ok(await sb.from('fontes').insert({ ...f, ordem }));
      } else {
        const { id, ...dados } = f;
        const r = await sb.from('fontes').update(dados).eq('id', id).select();
        if (!ok(r).length) throw new ErroApp('Você não tem permissão para isso.');
      }
    },
    async excluirFonte(id) {
      const r = await sb.from('fontes').delete().eq('id', id).select();
      if (!ok(r).length) throw new ErroApp('Você não tem permissão para isso.');
    },

    async atividades(limite) {
      return ok(await sb.from('atividades').select('*').order('criado_em', { ascending: false }).limit(limite)) as Atividade[];
    },
    async preferencias() {
      const id = await meuId();
      const r = ok(await sb.from('preferencias').select('moeda, origem_padrao, aeroportos_proximos').eq('usuario_id', id).maybeSingle());
      return (r ?? { moeda: 'BRL', origem_padrao: 'MCZ', aeroportos_proximos: ['REC', 'AJU'] }) as Preferencias;
    },
    async salvarPreferencias(p) {
      const id = await meuId();
      ok(await sb.from('preferencias').upsert({ usuario_id: id, ...p }, { onConflict: 'usuario_id' }));
    },
  };
}

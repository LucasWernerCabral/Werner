// Modo Supabase: login pelo Supabase Auth, dados no PostgreSQL (regras de acesso no banco)
// e pesquisas, tarefas e WhatsApp pela função "api" do servidor.
import { createClient, type PostgrestError, type SupabaseClient } from '@supabase/supabase-js';
import { proximaExecucao } from '../../../supabase/functions/_shared/alertas.ts';
import { alertaDaLinha, execucaoDaLinha, linhaDaTarefa, mensagemDaLinha, pontoDaLinha, tarefaDaLinha, usoDaLinha } from '../../../supabase/functions/_shared/linhas.ts';
import type { Oferta as OfertaMotor } from './motor';
import { ErroApp, type Atividade, type Configuracoes, type Contato, type Favorito, type Fonte, type PesquisaResumo, type Repositorio, type ResultadoPesquisa, type RotaMonitorada } from './tipos';

function traduzir(err: PostgrestError | { message?: string; code?: string } | null): ErroApp {
  const code = err?.code ?? '';
  const msg = err?.message ?? '';
  if (code === '42501' || /row-level security/i.test(msg)) return new ErroApp('Este e-mail não tem acesso a esses dados.');
  if (code === '23505') return new ErroApp(/contatos/.test(msg) ? 'Já existe um contato com esse número.' : 'Esse registro já existe.');
  if (code === '23514') return new ErroApp('Algum dado está fora do formato esperado.');
  if (/Invalid login credentials/i.test(msg)) return new ErroApp('E-mail ou senha incorretos.');
  if (/Email not confirmed/i.test(msg)) return new ErroApp('Confirme o e-mail pelo link que chegou na sua caixa de entrada.');
  if (/User already registered/i.test(msg)) return new ErroApp('Já existe uma conta com esse e-mail. Use "Entrar".');
  if (/Password should be/i.test(msg)) return new ErroApp('A senha precisa ter pelo menos 8 caracteres.');
  if (/Failed to fetch|NetworkError/i.test(msg)) return new ErroApp('Sem conexão com o servidor. Confira a internet e tente de novo.');
  return new ErroApp(msg || 'Não foi possível concluir. Tente de novo.');
}

function ok<T>(r: { data: T | null; error: PostgrestError | null }): T {
  if (r.error) throw traduzir(r.error);
  return r.data as T;
}

export function criarRepositorioSupabase(url: string, chave: string): Repositorio {
  const sb: SupabaseClient = createClient(url, chave, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });

  async function api<T>(corpo: Record<string, unknown>): Promise<T> {
    const { data, error } = await sb.functions.invoke('api', { body: corpo });
    if (error) {
      let msg = error.message;
      try { const j = await (error as { context?: Response }).context?.json(); if (j?.erro) msg = j.erro; } catch { /* sem corpo */ }
      throw new ErroApp(msg);
    }
    if ((data as { erro?: string })?.erro) throw new ErroApp((data as { erro: string }).erro);
    return data as T;
  }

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
      const [p, a] = await Promise.all([sb.from('perfis').select('id, nome, email').eq('id', id).maybeSingle(), sb.rpc('tem_acesso')]);
      if (p.error) throw traduzir(p.error);
      if (!p.data) return null;
      return { usuario: p.data, autorizado: !!a.data };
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
      const { data, error } = await sb.auth.signUp({ email: email.trim().toLowerCase(), password: senha, options: { data: { nome: nome.trim() }, emailRedirectTo: location.origin + location.pathname } });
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
    async sair() { await sb.auth.signOut(); },
    async atualizarNome(nome) { const id = await meuId(); ok(await sb.from('perfis').update({ nome: nome.trim() }).eq('id', id)); },

    async contatos() {
      return (ok(await sb.from('contatos_whatsapp').select('*').order('nome')) as Contato[]).map((c) => ({ ...c, email: c.email ?? '', envio_inicio: String(c.envio_inicio).slice(0, 5), envio_fim: String(c.envio_fim).slice(0, 5) }));
    },
    async salvarContato(c) {
      const { id, ...resto } = c;
      const dados = { ...resto, email: (resto.email ?? '').trim().toLowerCase() };
      if (id) { const r = await sb.from('contatos_whatsapp').update(dados).eq('id', id).select('id'); if (!ok(r).length) throw new ErroApp('Contato não encontrado.'); }
      else ok(await sb.from('contatos_whatsapp').insert(dados));
    },
    async excluirContato(id) { ok(await sb.from('contatos_whatsapp').delete().eq('id', id)); },
    async enviarTeste(id) {
      const r = await api<{ status?: string; erro?: string; canais?: { canal: string; status: string }[] }>({ acao: 'enviar_teste', contatoId: id });
      const onde = (r.canais ?? []).filter((x) => x.status !== 'falhou').map((x) => (x.canal === 'email' ? 'o e-mail' : 'o WhatsApp'));
      if (r.status === 'enviada') return `Mensagem de teste enviada. Confira ${onde.join(' e ') || 'as mensagens'}.`;
      throw new ErroApp(r.erro || 'Não foi possível enviar.');
    },

    async fontes() { return ok(await sb.from('fontes').select('*').order('ordem').order('nome')) as Fonte[]; },
    async salvarFonte(f, nova) {
      if (nova) {
        const ordem = (ok(await sb.from('fontes').select('ordem').eq('categoria', f.categoria).order('ordem', { ascending: false }).limit(1))[0]?.ordem ?? 0) + 1;
        ok(await sb.from('fontes').insert({ ...f, ordem }));
      } else { const { id, ...d } = f; ok(await sb.from('fontes').update(d).eq('id', id)); }
    },
    async excluirFonte(id) { ok(await sb.from('fontes').delete().eq('id', id)); },
    async uso() { return (ok(await sb.from('uso_integracoes').select('*').order('mes', { ascending: false })) ?? []).map(usoDaLinha); },
    async statusServidor() { return api({ acao: 'status' }); },

    async preferencias() {
      const id = await meuId();
      const r = ok(await sb.from('preferencias').select('moeda, origem_padrao, aeroportos_proximos, adultos_padrao').eq('usuario_id', id).maybeSingle());
      return r ?? { moeda: 'BRL', origem_padrao: 'MCZ', aeroportos_proximos: ['REC', 'AJU'], adultos_padrao: 2 };
    },
    async salvarPreferencias(p) { const id = await meuId(); ok(await sb.from('preferencias').upsert({ usuario_id: id, ...p }, { onConflict: 'usuario_id' })); },
    async configuracoes() {
      const linhas = ok(await sb.from('configuracoes').select('chave, valor')) as { chave: string; valor: unknown }[];
      const m = new Map(linhas.map((l) => [l.chave, l.valor]));
      return {
        limite_tempo_real_mes: Number(m.get('limite_tempo_real_mes') ?? 250), limite_mensagens_mes: Number(m.get('limite_mensagens_mes') ?? 300), horario_relatorio: String(m.get('horario_relatorio') ?? '08:00'),
        canal_whatsapp: m.get('canal_whatsapp') !== false, canal_email: m.get('canal_email') !== false,
      } as Configuracoes;
    },
    async salvarConfiguracoes(c) {
      ok(await sb.from('configuracoes').upsert(Object.entries(c).map(([chave, valor]) => ({ chave, valor })), { onConflict: 'chave' }));
    },
    async atividades(limite) { return ok(await sb.from('atividades').select('*').order('criado_em', { ascending: false }).limit(limite)) as Atividade[]; },

    async pesquisar(p) {
      const r = await api<{ pesquisaId: string; resultado: ResultadoPesquisa }>({ acao: 'pesquisar', parametros: p });
      return { ...r.resultado, pesquisaId: r.pesquisaId };
    },
    async pesquisasRecentes(limite) {
      const l = ok(await sb.from('pesquisas').select('id, parametros, total, criado_em, tarefa_id').order('criado_em', { ascending: false }).limit(limite)) ?? [];
      return l.map((x) => ({ id: x.id, parametros: x.parametros, total: x.total, criadoEm: x.criado_em, tarefaId: x.tarefa_id })) as PesquisaResumo[];
    },
    async resultadoDaPesquisa(id) {
      const p = ok(await sb.from('pesquisas').select('*').eq('id', id).maybeSingle()) as { parametros: ResultadoPesquisa['parametros']; consultas: ResultadoPesquisa['consultas']; avisos: string[]; insights: ResultadoPesquisa['insights']; criado_em: string } | null;
      if (!p) return null;
      const of = ok(await sb.from('ofertas').select('dados').eq('pesquisa_id', id).order('preco_por_pessoa').limit(1000)) ?? [];
      return { parametros: p.parametros, ofertas: of.map((o: { dados: OfertaMotor }) => o.dados), consultas: p.consultas, avisos: p.avisos, insights: p.insights, geradoEm: p.criado_em };
    },

    async tarefas() { return (ok(await sb.from('tarefas').select('*').order('criado_em', { ascending: false })) ?? []).map(tarefaDaLinha); },
    async salvarTarefa(t) {
      const { id, ...resto } = t;
      const linha = linhaDaTarefa({ ...resto, proximaExecucao: undefined });
      linha.proxima_execucao = proximaExecucao({ ...resto, status: t.status }, new Date());
      const r = id ? await sb.from('tarefas').update(linha).eq('id', id).select('*').single() : await sb.from('tarefas').insert(linha).select('*').single();
      return tarefaDaLinha(ok(r));
    },
    async excluirTarefa(id) { ok(await sb.from('tarefas').delete().eq('id', id)); },
    async executarTarefa(id) { return api({ acao: 'executar_tarefa', tarefaId: id }); },
    async execucoes(tarefaId, limite) {
      let q = sb.from('execucoes').select('*').order('inicio', { ascending: false }).limit(limite);
      if (tarefaId) q = q.eq('tarefa_id', tarefaId);
      return (ok(await q) ?? []).map(execucaoDaLinha);
    },
    async alertas(limite) { return (ok(await sb.from('alertas').select('*, tarefas(nome)').order('criado_em', { ascending: false }).limit(limite)) ?? []).map(alertaDaLinha); },
    async mensagens(limite) { return (ok(await sb.from('mensagens').select('*').order('criado_em', { ascending: false }).limit(limite)) ?? []).map(mensagemDaLinha); },

    async rotasMonitoradas() {
      const l = ok(await sb.from('historico_precos').select('chave_rota, origem, destino, preco_por_pessoa, registrado_em').order('registrado_em', { ascending: false }).limit(5000)) ?? [];
      const m = new Map<string, RotaMonitorada>();
      for (const h of l) {
        const r = m.get(h.chave_rota);
        if (r) r.pontos++;
        else m.set(h.chave_rota, { chaveRota: h.chave_rota, origem: h.origem, destino: h.destino, pontos: 1, ultimo: Number(h.preco_por_pessoa), ultimoEm: h.registrado_em });
      }
      return [...m.values()].sort((a, b) => b.pontos - a.pontos);
    },
    async historico(chaveRota) { return (ok(await sb.from('historico_precos').select('*').eq('chave_rota', chaveRota).order('registrado_em').limit(2000)) ?? []).map(pontoDaLinha); },

    async favoritos() { return ok(await sb.from('favoritos').select('*').order('criado_em', { ascending: false })) as Favorito[]; },
    async salvarFavorito(f) { const { id, ...d } = f; ok(id ? await sb.from('favoritos').update(d).eq('id', id) : await sb.from('favoritos').insert(d)); },
    async excluirFavorito(id) { ok(await sb.from('favoritos').delete().eq('id', id)); },
  };
}

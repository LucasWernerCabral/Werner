// Parte do servidor (Supabase Edge Functions, Deno): liga o motor às fontes reais, grava no banco,
// roda as tarefas e manda as mensagens. Usada pelas funções "api" e "agendador".
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';
import { avaliarAlertas, camposDoModelo, dentroDoHorario, pontosParaHistorico, proximaExecucao, textoDoAlerta, textoDoRelatorio } from './alertas.ts';
import { hojeMaceio } from './datas.ts';
import { alertaDaLinha, linhaDoPonto, pontoDaLinha, tarefaDaLinha } from './linhas.ts';
import { executarPesquisa, type Fontes } from './motor.ts';
import { googleFlights, travelpayouts, type Medidor } from './provedores.ts';
import type { Alerta, ParametrosPesquisa, ResultadoPesquisa, Tarefa } from './tipos.ts';
import { enviarEmail, montarEmail } from './email.ts';
import { enviarMensagem, enviarModelo, type ConfigWhatsApp } from './whatsapp.ts';

const env = (k: string) => Deno.env.get(k) ?? '';

export function clienteServico(): SupabaseClient {
  return createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } });
}

export function configWhatsApp(): ConfigWhatsApp | null {
  const token = env('WHATSAPP_TOKEN'), phoneNumberId = env('WHATSAPP_PHONE_NUMBER_ID');
  if (!token || !phoneNumberId) return null;
  return { token, phoneNumberId, modelo: env('WHATSAPP_MODELO') || undefined, idioma: env('WHATSAPP_IDIOMA') || 'pt_BR', versao: env('WHATSAPP_VERSAO') || 'v23.0' };
}

function mesAtual(agora = new Date()): string {
  return hojeMaceio(agora).slice(0, 7);
}

async function config<T>(db: SupabaseClient, chave: string, padrao: T): Promise<T> {
  const { data } = await db.from('configuracoes').select('valor').eq('chave', chave).maybeSingle();
  return (data?.valor as T) ?? padrao;
}

/** Canais ligados em Configurações (padrão: os dois). */
export async function canaisLigados(db: SupabaseClient): Promise<{ whatsapp: boolean; email: boolean }> {
  return { whatsapp: (await config(db, 'canal_whatsapp', true)) !== false, email: (await config(db, 'canal_email', true)) !== false };
}

/** Endereço do programa de e-mail (Google Apps Script), guardado na tabela segredos ou no secret EMAIL_URL. */
export async function urlDoEmail(db: SupabaseClient): Promise<string> {
  if (env('EMAIL_URL')) return env('EMAIL_URL');
  const { data } = await db.from('segredos').select('valor').eq('chave', 'email_url').maybeSingle();
  return data?.valor ?? '';
}

/** Monta as fontes conforme as chaves configuradas, as fontes habilitadas e o limite do mês. */
export async function fontesDoServidor(db: SupabaseClient): Promise<Fontes & { pendencias: Promise<unknown>[] }> {
  const pendencias: Promise<unknown>[] = [];
  const medidor: Medidor = (fonte, ms, ok) => {
    pendencias.push(Promise.resolve(db.rpc('registrar_uso', { p_fonte: fonte, p_ms: Math.round(ms), p_ok: ok, p_custo: 0 })));
    pendencias.push(Promise.resolve(db.from('fontes').update({ situacao: ok ? 'conectada' : 'com_falha' }).eq('id', fonte === 'google_flights' ? 'google-flights' : fonte)));
  };
  const { data: hab } = await db.from('fontes').select('id, habilitada').in('id', ['travelpayouts', 'google-flights']);
  const ligada = (id: string) => hab?.find((f) => f.id === id)?.habilitada !== false;
  const limite = Number(await config(db, 'limite_tempo_real_mes', 250));
  const { data: uso } = await db.from('uso_integracoes').select('consultas').eq('fonte', 'google_flights').eq('mes', mesAtual()).maybeSingle();
  const tp = env('TRAVELPAYOUTS_TOKEN'), serp = env('SERPAPI_KEY');
  return {
    periodo: tp && ligada('travelpayouts') ? travelpayouts({ token: tp, marker: env('TRAVELPAYOUTS_MARKER') || undefined, market: env('TRAVELPAYOUTS_MARKET') || undefined, medidor }) : undefined,
    tempoReal: serp && ligada('google-flights') ? googleFlights({ chave: serp, medidor }) : undefined,
    saldoTempoReal: Math.max(0, limite - (uso?.consultas ?? 0)),
    pendencias,
  };
}

export async function salvarPesquisa(db: SupabaseClient, r: ResultadoPesquisa, opts: { tarefa?: Tarefa | null; usuarioId?: string | null; agora: Date }): Promise<string> {
  const { data, error } = await db.from('pesquisas').insert({
    modalidade: r.parametros.modalidade, parametros: r.parametros, tarefa_id: opts.tarefa?.id ?? null, total: r.ofertas.length,
    consultas: r.consultas, avisos: r.avisos, insights: r.insights ?? {}, criado_por: opts.usuarioId ?? null,
  }).select('id').single();
  if (error) throw new Error('Gravar pesquisa: ' + error.message);
  const linhas = r.ofertas.slice(0, 2000).map((o) => ({
    pesquisa_id: data.id, origem: o.origem, destino: o.destino, ida: o.ida, volta: o.volta ?? null, preco_por_pessoa: o.precoPorPessoa,
    fonte: o.fonte, tipo_preco: o.tipoPreco, nacional: o.nacional, dados: o,
  }));
  for (let i = 0; i < linhas.length; i += 500) {
    const { error: e } = await db.from('ofertas').insert(linhas.slice(i, i + 500));
    if (e) throw new Error('Gravar ofertas: ' + e.message);
  }
  const base = opts.tarefa ?? { id: null, parametros: r.parametros };
  const pontos = pontosParaHistorico(r.ofertas.filter((o) => o.tipoPreco !== 'simulado'), base, opts.agora).map(linhaDoPonto);
  for (let i = 0; i < pontos.length; i += 500) await db.from('historico_precos').insert(pontos.slice(i, i + 500));
  return data.id;
}

export async function pesquisar(db: SupabaseClient, p: ParametrosPesquisa, usuarioId: string, agora = new Date()) {
  const fontes = await fontesDoServidor(db);
  if (!fontes.periodo && !fontes.tempoReal) throw new Error('Nenhuma fonte de preços configurada: cadastre TRAVELPAYOUTS_TOKEN e/ou SERPAPI_KEY nos segredos das funções.');
  const r = await executarPesquisa(p, fontes, agora);
  const id = await salvarPesquisa(db, r, { usuarioId, agora });
  await Promise.allSettled(fontes.pendencias);
  return { pesquisaId: id, resultado: r };
}

interface ContatoLinha { id: string; nome: string; telefone: string; email?: string; ativo: boolean; envio_inicio: string; envio_fim: string; consentimento_em: string | null }

async function contatosDaTarefa(db: SupabaseClient, t: Tarefa): Promise<ContatoLinha[]> {
  if (!t.destinatarios.length) return [];
  const { data } = await db.from('contatos_whatsapp').select('id, nome, telefone, email, ativo, envio_inicio, envio_fim, consentimento_em').in('id', t.destinatarios);
  return (data ?? []).filter((c) => c.ativo && c.consentimento_em);
}

/** Uma mensagem por contato e por canal ligado (WhatsApp e/ou e-mail). Devolve os ids criados. */
export async function criarMensagens(db: SupabaseClient, contatos: ContatoLinha[], m: { tipo: string; conteudo: string; campos: string[]; alertaId?: string | null; tarefaId?: string | null }): Promise<string[]> {
  if (!contatos.length) return [];
  const canais = await canaisLigados(db);
  const base = (c: ContatoLinha) => ({ alerta_id: m.alertaId ?? null, tarefa_id: m.tarefaId ?? null, contato_id: c.id, contato_nome: c.nome, tipo: m.tipo, conteudo: m.conteudo, campos: m.campos, status: 'pendente' });
  const linhas = contatos.flatMap((c) => [
    ...(canais.whatsapp && c.telefone ? [{ ...base(c), canal: 'whatsapp', telefone: c.telefone }] : []),
    ...(canais.email && c.email ? [{ ...base(c), canal: 'email', email: c.email, telefone: '' }] : []),
  ]);
  if (!linhas.length) return [];
  const { data } = await db.from('mensagens').insert(linhas).select('id');
  return (data ?? []).map((x: { id: string }) => x.id);
}

/** Roda uma tarefa: pesquisa, compara com o histórico, gera alertas e prepara as mensagens. */
export async function rodarTarefa(db: SupabaseClient, linha: Record<string, unknown>, agora = new Date()) {
  const t = tarefaDaLinha(linha);
  const { data: exec } = await db.from('execucoes').insert({ tarefa_id: t.id, status: 'rodando', inicio: agora.toISOString() }).select('id').single();
  let status: 'ok' | 'erro' | 'parcial' = 'ok', erro = '', nOfertas = 0, nAlertas = 0;
  let consultas = {};
  try {
    const fontes = await fontesDoServidor(db);
    if (!t.fontes.includes('travelpayouts')) delete fontes.periodo;
    if (!t.fontes.includes('google_flights')) delete fontes.tempoReal;
    if (!fontes.periodo && !fontes.tempoReal) throw new Error('Nenhuma fonte de preços disponível para esta tarefa.');
    const r = await executarPesquisa(t.parametros, fontes, agora);
    consultas = r.consultas; nOfertas = r.ofertas.length;
    if (r.avisos.some((a) => /indisponível/.test(a))) { status = 'parcial'; erro = r.avisos.filter((a) => /indisponível/.test(a)).join(' '); }
    const [{ data: hist }, { data: rec }] = await Promise.all([
      db.from('historico_precos').select('*').eq('tarefa_id', t.id).order('registrado_em', { ascending: false }).limit(5000),
      db.from('alertas').select('*, tarefas(nome)').eq('tarefa_id', t.id).gte('criado_em', new Date(agora.getTime() - 30 * 86400000).toISOString()),
    ]);
    const novos = avaliarAlertas({ tarefa: t, ofertas: r.ofertas, historico: (hist ?? []).map(pontoDaLinha), recentes: (rec ?? []).map(alertaDaLinha), agora });
    await salvarPesquisa(db, r, { tarefa: t, agora });
    if (novos.length) {
      const { data: ins } = await db.from('alertas').insert(novos.map((a) => ({
        tarefa_id: t.id, execucao_id: exec?.id, tipo: a.tipo, chave: a.chave, titulo: a.titulo, oferta: a.oferta,
        preco_anterior: a.precoAnterior, economia_por_pessoa: a.economiaPorPessoa, percentual: a.percentual,
      }))).select('id');
      nAlertas = novos.length;
      if (t.modoEnvio !== 'relatorio_diario') {
        const contatos = await contatosDaTarefa(db, t);
        for (let i = 0; i < novos.length; i++) {
          await criarMensagens(db, contatos, { tipo: 'alerta', conteudo: textoDoAlerta(novos[i], agora), campos: camposDoModelo(novos[i]), alertaId: ins?.[i]?.id, tarefaId: t.id });
        }
      }
    }
    await Promise.allSettled(fontes.pendencias);
  } catch (e) {
    status = 'erro'; erro = (e as Error).message;
  }
  const proxima = proximaExecucao(t, agora);
  const encerrar = t.status === 'ativa' && t.fim && !proxima && t.frequencia !== 'manual';
  await db.from('execucoes').update({ fim: new Date().toISOString(), status, ofertas: nOfertas, alertas: nAlertas, consultas, erro }).eq('id', exec?.id);
  await db.from('tarefas').update({ ultima_execucao: agora.toISOString(), proxima_execucao: proxima, ...(encerrar ? { status: 'encerrada' } : {}) }).eq('id', t.id);

  const contatos = await contatosDaTarefa(db, t);
  if (encerrar) {
    await criarMensagens(db, contatos, { tipo: 'encerramento', conteudo: `Monitoramento encerrado: ${t.nome}. O período configurado terminou.`, campos: [t.nome, 'Monitoramento encerrado', 'O período configurado para esta tarefa terminou', 'https://lucaswernercabral.github.io/Werner/passagens-aereas/app/'], tarefaId: t.id });
  }
  if (status === 'erro') {
    // avisa só quando a tarefa falha 3 vezes seguidas (item 13.2: falhas relevantes)
    const { data: ult } = await db.from('execucoes').select('status').eq('tarefa_id', t.id).order('inicio', { ascending: false }).limit(4);
    const seguidas = (ult ?? []).findIndex((x) => x.status !== 'erro');
    if ((ult ?? []).length >= 3 && (seguidas === -1 ? ult!.length : seguidas) === 3) {
      await criarMensagens(db, contatos, { tipo: 'falha', conteudo: `A tarefa "${t.nome}" falhou 3 vezes seguidas: ${erro}`, campos: [t.nome, 'Falha no monitoramento', erro.slice(0, 300), 'https://lucaswernercabral.github.io/Werner/passagens-aereas/app/'], tarefaId: t.id });
    }
  }
  return { execucaoId: exec?.id, status, erro, ofertas: nOfertas, alertas: nAlertas };
}

/** Envia as mensagens pendentes respeitando consentimento, horário permitido e limite do mês. Reenvia falhas (até 3 tentativas). */
export async function enviarPendentes(db: SupabaseClient, agora = new Date(), somenteIds?: string[]) {
  const cfg = configWhatsApp();
  const urlEmail = await urlDoEmail(db);
  const { count: emailsHoje } = await db.from('mensagens').select('id', { count: 'exact', head: true })
    .eq('canal', 'email').in('status', ['enviada', 'entregue', 'lida']).gte('criado_em', `${hojeMaceio(agora)}T03:00:00Z`);
  let enviadosHoje = emailsHoje ?? 0;
  let q = db.from('mensagens').select('*, contatos_whatsapp(envio_inicio, envio_fim, consentimento_em, ativo)')
    .in('status', ['pendente', 'aguardando_horario', 'falhou']).lt('tentativas', 3).order('criado_em').limit(50);
  if (somenteIds) q = q.in('id', somenteIds);
  const { data } = await q;
  const limite = Number(await config(db, 'limite_mensagens_mes', 300));
  const { count } = await db.from('mensagens').select('id', { count: 'exact', head: true })
    .eq('canal', 'whatsapp').in('status', ['enviada', 'entregue', 'lida']).gte('criado_em', `${mesAtual(agora)}-01T03:00:00Z`);
  let enviadas = count ?? 0;
  const resumo = { enviadas: 0, aguardando: 0, falhas: 0 };
  for (const m of data ?? []) {
    const c = m.contatos_whatsapp;
    if (m.tipo !== 'teste' && (!c || !c.ativo || !c.consentimento_em)) {
      await db.from('mensagens').update({ status: 'falhou', erro: 'Contato inativo ou sem consentimento', tentativas: 3 }).eq('id', m.id);
      continue;
    }
    if ((m.canal ?? 'whatsapp') === 'email') {
      // E-mail: sem horário de silêncio (não toca o celular); o Gmail aceita até 100 por dia.
      if (!urlEmail) { await db.from('mensagens').update({ status: 'falhou', erro: 'E-mail não configurado (programa do Google)', tentativas: m.tentativas + 1 }).eq('id', m.id); resumo.falhas++; continue; }
      if (enviadosHoje >= 95) { await db.from('mensagens').update({ status: 'falhou', erro: 'Limite diário de e-mails do Gmail atingido', tentativas: m.tentativas + 1 }).eq('id', m.id); resumo.falhas++; continue; }
      const t0 = Date.now();
      const r = await enviarEmail(urlEmail, m.email, montarEmail(m));
      await db.rpc('registrar_uso', { p_fonte: 'email', p_ms: Date.now() - t0, p_ok: r.ok, p_custo: 0 });
      if (r.ok) {
        enviadosHoje++; resumo.enviadas++;
        await db.from('mensagens').update({ status: 'enviada', erro: '', tentativas: m.tentativas + 1 }).eq('id', m.id);
        if (m.alerta_id) await db.from('alertas').update({ enviado: true }).eq('id', m.alerta_id);
      } else {
        resumo.falhas++;
        await db.from('mensagens').update({ status: 'falhou', erro: r.erro ?? 'Falha no envio', tentativas: m.tentativas + 1 }).eq('id', m.id);
      }
      continue;
    }
    if (m.tipo !== 'teste' && c && !dentroDoHorario(String(c.envio_inicio).slice(0, 5), String(c.envio_fim).slice(0, 5), agora)) {
      if (m.status !== 'aguardando_horario') await db.from('mensagens').update({ status: 'aguardando_horario' }).eq('id', m.id);
      resumo.aguardando++;
      continue;
    }
    if (!cfg) { await db.from('mensagens').update({ status: 'falhou', erro: 'WhatsApp não configurado (WHATSAPP_TOKEN e WHATSAPP_PHONE_NUMBER_ID)', tentativas: m.tentativas + 1 }).eq('id', m.id); resumo.falhas++; continue; }
    if (enviadas >= limite) { await db.from('mensagens').update({ status: 'falhou', erro: `Limite de ${limite} mensagens no mês atingido`, tentativas: 3 }).eq('id', m.id); resumo.falhas++; continue; }
    const t0 = Date.now();
    const r = m.tipo === 'teste' && !cfg.modelo
      ? await enviarModelo(cfg, m.telefone, [], 'hello_world', 'en_US')
      : await enviarMensagem(cfg, m.telefone, m.conteudo, m.campos ?? []);
    await db.rpc('registrar_uso', { p_fonte: 'whatsapp', p_ms: Date.now() - t0, p_ok: r.ok, p_custo: 0 });
    if (r.ok) {
      enviadas++; resumo.enviadas++;
      await db.from('mensagens').update({ status: 'enviada', wamid: r.wamid, erro: '', tentativas: m.tentativas + 1 }).eq('id', m.id);
      if (m.alerta_id) await db.from('alertas').update({ enviado: true }).eq('id', m.alerta_id);
    } else {
      resumo.falhas++;
      await db.from('mensagens').update({ status: 'falhou', erro: r.erro ?? 'Falha no envio', tentativas: m.tentativas + 1 }).eq('id', m.id);
    }
  }
  return resumo;
}

/** Relatório diário (item 13.2): junta os alertas ainda não enviados de cada tarefa em modo relatório. */
export async function relatorioDiario(db: SupabaseClient, agora = new Date()) {
  const horario = String(await config(db, 'horario_relatorio', '08:00'));
  const local = new Date(agora.getTime() - 3 * 3600000);
  const hm = `${String(local.getUTCHours()).padStart(2, '0')}:${String(local.getUTCMinutes()).padStart(2, '0')}`;
  if (hm < horario) return 0;
  const inicioDoDia = `${hojeMaceio(agora)}T03:00:00Z`;
  const { data: tarefas } = await db.from('tarefas').select('*').in('modo_envio', ['relatorio_diario', 'ambos']).neq('status', 'encerrada');
  let n = 0;
  for (const linha of tarefas ?? []) {
    const t = tarefaDaLinha(linha);
    const { count } = await db.from('mensagens').select('id', { count: 'exact', head: true }).eq('tarefa_id', t.id).eq('tipo', 'relatorio').gte('criado_em', inicioDoDia);
    if (count) continue;
    const { data: al } = await db.from('alertas').select('*, tarefas(nome)').eq('tarefa_id', t.id).gte('criado_em', new Date(agora.getTime() - 86400000).toISOString()).order('criado_em', { ascending: false });
    const alertas: Alerta[] = (al ?? []).map(alertaDaLinha);
    if (!alertas.length) continue;
    const melhor = [...alertas].sort((a, b) => a.oferta.precoPorPessoa - b.oferta.precoPorPessoa)[0];
    const campos = [`Relatório diário: ${t.nome}`, `${alertas.length} oportunidade(s) nas últimas 24 h`,
      `Melhor: ${melhor.oferta.destinoNome}, R$ ${melhor.oferta.precoPorPessoa.toLocaleString('pt-BR')} por pessoa`, melhor.oferta.link];
    await criarMensagens(db, await contatosDaTarefa(db, t), { tipo: 'relatorio', conteudo: textoDoRelatorio(t.nome, alertas), campos, tarefaId: t.id });
    n++;
  }
  return n;
}

export const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

export function json(corpo: unknown, status = 200): Response {
  return new Response(JSON.stringify(corpo), { status, headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8' } });
}

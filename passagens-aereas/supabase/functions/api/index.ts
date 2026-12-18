// Função "api" do servidor.
// - Agendador: o banco chama a cada 15 minutos (pg_cron) com o cabeçalho x-chave-agendador. Roda as tarefas
//   cujo horário chegou, monta o relatório diário e envia as mensagens pendentes.
// - App: exige login e e-mail autorizado. Ações: pesquisar, executar_tarefa, enviar_teste, enviar_pendentes, status.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { canaisLigados, clienteServico, configWhatsApp, enviarPendentes, fontesDoServidor, json, pesquisar, relatorioDiario, rodarTarefa, urlDoEmail } from '../_shared/servidor.ts';

async function agendador(): Promise<Response> {
  const db = clienteServico();
  const agora = new Date();
  const { data: tarefas } = await db.from('tarefas').select('*').eq('status', 'ativa')
    .not('proxima_execucao', 'is', null).lte('proxima_execucao', agora.toISOString()).order('proxima_execucao').limit(4);
  const execucoes = [];
  for (const t of tarefas ?? []) execucoes.push({ tarefa: t.nome, ...(await rodarTarefa(db, t, agora)) });
  // tarefas cujo período acabou sem nova execução
  await db.from('tarefas').update({ status: 'encerrada', proxima_execucao: null }).eq('status', 'ativa').lt('fim', new Date(agora.getTime() - 3 * 3600000).toISOString().slice(0, 10));
  const relatorios = await relatorioDiario(db, agora);
  const envio = await enviarPendentes(db, agora);
  return json({ execucoes, relatorios, envio, em: agora.toISOString() });
}
import { cabecalhosCors, dentroDoLimite, iguaisTempoConstante, origensPermitidas, uuid, validarParametros } from '../_shared/seguranca.ts';

Deno.serve(async (req) => {
  const origem = req.headers.get('Origin');
  const resp = await tratar(req, origem);
  for (const [k, v] of Object.entries(cabecalhosCors(origem))) resp.headers.set(k, v);
  return resp;
});

async function tratar(req: Request, origem: string | null): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response('ok');
  if (req.method !== 'POST') return json({ erro: 'Use POST.' }, 405);
  // pedidos vindos de um site que não é o do app são recusados (o navegador sempre manda Origin em chamadas de outro site)
  if (origem && !origensPermitidas().includes(origem)) return json({ erro: 'Origem não permitida.' }, 403);
  if (Number(req.headers.get('content-length') ?? 0) > 64_000) return json({ erro: 'Pedido grande demais.' }, 413);
  const chaveAgendador = req.headers.get('x-chave-agendador');
  if (chaveAgendador !== null) {
    // a chave é gerada dentro do banco (tabela segredos) e só o banco e o servidor a leem
    const { data } = await clienteServico().from('segredos').select('valor').eq('chave', 'agendador').maybeSingle();
    return data?.valor && iguaisTempoConstante(chaveAgendador, data.valor) ? await agendador() : json({ erro: 'Não autorizado.' }, 401);
  }
  const auth = req.headers.get('Authorization') ?? '';
  const usuario = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
  const { data: u } = await usuario.auth.getUser();
  if (!u.user) return json({ erro: 'Entre na sua conta.' }, 401);
  const { data: ok } = await usuario.rpc('tem_acesso');
  if (!ok) return json({ erro: 'Este e-mail não está autorizado a usar a plataforma.' }, 403);

  const db = clienteServico();
  let corpo: { acao?: string; parametros?: unknown; tarefaId?: string; contatoId?: string; canal?: string };
  try { corpo = await req.json(); } catch { return json({ erro: 'Pedido inválido.' }, 400); }
  try {
    switch (corpo.acao) {
      case 'pesquisar': {
        let p;
        try { p = validarParametros(corpo.parametros); } catch (e) { return json({ erro: (e as Error).message }, 400); }
        if (!(await dentroDoLimite(db, 'pesquisa', u.user.id))) return json({ erro: 'Muitas pesquisas em pouco tempo. Aguarde alguns minutos.' }, 429);
        return json(await pesquisar(db, p, u.user.id));
      }
      case 'executar_tarefa': {
        const id = uuid(corpo.tarefaId);
        if (!id) return json({ erro: 'Tarefa inválida.' }, 400);
        const { data: t } = await db.from('tarefas').select('*').eq('id', id).maybeSingle();
        if (!t) return json({ erro: 'Tarefa não encontrada.' }, 404);
        const r = await rodarTarefa(db, t);
        const envio = await enviarPendentes(db);
        return json({ ...r, envio });
      }
      case 'enviar_teste': {
        const id = uuid(corpo.contatoId);
        if (!id) return json({ erro: 'Contato inválido.' }, 400);
        const { data: c } = await db.from('contatos_whatsapp').select('*').eq('id', id).maybeSingle();
        if (!c) return json({ erro: 'Contato não encontrado.' }, 404);
        if (!(await dentroDoLimite(db, 'teste', c.id))) return json({ erro: 'Muitos testes para este contato na última hora. Aguarde um pouco.' }, 429);
        const conteudo = 'Teste da plataforma Passagens Aéreas Inteligente: as mensagens estão chegando.';
        const campos = ['Mensagem de teste', 'Os alertas de passagens vão chegar assim', 'Nenhuma oferta neste teste', 'https://lucaswernercabral.github.io/Werner/passagens-aereas/app/'];
        const canais = await canaisLigados(db);
        const quer = corpo.canal === 'whatsapp' || corpo.canal === 'email' ? corpo.canal : undefined;
        if (corpo.canal !== undefined && !quer) return json({ erro: 'Canal inválido.' }, 400);
        const destinos = [
          ...((quer ? quer === 'whatsapp' : canais.whatsapp) && c.telefone ? [{ canal: 'whatsapp', telefone: c.telefone }] : []),
          ...((quer ? quer === 'email' : canais.email) && c.email ? [{ canal: 'email', email: c.email, telefone: '' }] : []),
        ];
        if (!destinos.length) return json({ erro: 'Nenhum canal ligado para este contato. Confira o e-mail do contato e os canais em Configurações.' }, 400);
        const { data: ms } = await db.from('mensagens').insert(destinos.map((d) => ({ contato_id: c.id, contato_nome: c.nome, tipo: 'teste', conteudo, campos, ...d }))).select('id');
        const ids = (ms ?? []).map((x: { id: string }) => x.id);
        const envio = await enviarPendentes(db, new Date(), ids);
        const { data: depois } = await db.from('mensagens').select('canal, status, erro').in('id', ids);
        const falhas = (depois ?? []).filter((x) => x.status === 'falhou');
        return json({ envio, canais: depois, status: falhas.length ? 'falhou' : 'enviada', erro: falhas.map((x) => x.erro).join(' · ') });
      }
      case 'enviar_pendentes':
        return json(await enviarPendentes(db));
      case 'status': {
        const f = await fontesDoServidor(db);
        const w = configWhatsApp();
        return json({
          travelpayouts: !!Deno.env.get('TRAVELPAYOUTS_TOKEN'), googleFlights: !!Deno.env.get('SERPAPI_KEY'),
          whatsapp: !!w, modelo: w?.modelo ?? null, saldoTempoReal: f.saldoTempoReal,
          email: !!(await urlDoEmail(db)), canais: await canaisLigados(db),
        });
      }
      default:
        return json({ erro: 'Ação desconhecida.' }, 400);
    }
  } catch (e) {
    // o detalhe fica só no log do servidor; o app recebe uma mensagem genérica
    const msg = (e as Error).message;
    console.error('api', corpo.acao, msg);
    if (/^Nenhuma fonte de preços/.test(msg)) return json({ erro: msg }, 503);
    return json({ erro: 'Erro interno ao processar o pedido. Tente de novo em instantes.' }, 500);
  }
}

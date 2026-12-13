// Função "api" do servidor.
// - Agendador: o banco chama a cada 15 minutos (pg_cron) com o cabeçalho x-chave-agendador. Roda as tarefas
//   cujo horário chegou, monta o relatório diário e envia as mensagens pendentes.
// - App: exige login e e-mail autorizado. Ações: pesquisar, executar_tarefa, enviar_teste, enviar_pendentes, status.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { CORS, clienteServico, configWhatsApp, enviarPendentes, fontesDoServidor, json, pesquisar, relatorioDiario, rodarTarefa } from '../_shared/servidor.ts';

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
import type { ParametrosPesquisa } from '../_shared/tipos.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ erro: 'Use POST.' }, 405);
  const chaveAgendador = req.headers.get('x-chave-agendador');
  if (chaveAgendador !== null) {
    // a chave é gerada dentro do banco (tabela segredos) e só o banco e o servidor a leem
    const { data } = await clienteServico().from('segredos').select('valor').eq('chave', 'agendador').maybeSingle();
    return data?.valor && chaveAgendador === data.valor ? await agendador() : json({ erro: 'Não autorizado.' }, 401);
  }
  const auth = req.headers.get('Authorization') ?? '';
  const usuario = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
  const { data: u } = await usuario.auth.getUser();
  if (!u.user) return json({ erro: 'Entre na sua conta.' }, 401);
  const { data: ok } = await usuario.rpc('tem_acesso');
  if (!ok) return json({ erro: 'Este e-mail não está autorizado a usar a plataforma.' }, 403);

  const db = clienteServico();
  let corpo: { acao?: string; parametros?: ParametrosPesquisa; tarefaId?: string; contatoId?: string };
  try { corpo = await req.json(); } catch { return json({ erro: 'Pedido inválido.' }, 400); }
  try {
    switch (corpo.acao) {
      case 'pesquisar': {
        const p = corpo.parametros;
        if (!p || !Array.isArray(p.origens) || !p.origens.length || !p.adultos) return json({ erro: 'Parâmetros incompletos.' }, 400);
        return json(await pesquisar(db, p, u.user.id));
      }
      case 'executar_tarefa': {
        const { data: t } = await db.from('tarefas').select('*').eq('id', corpo.tarefaId ?? '').maybeSingle();
        if (!t) return json({ erro: 'Tarefa não encontrada.' }, 404);
        const r = await rodarTarefa(db, t);
        const envio = await enviarPendentes(db);
        return json({ ...r, envio });
      }
      case 'enviar_teste': {
        const { data: c } = await db.from('contatos_whatsapp').select('*').eq('id', corpo.contatoId ?? '').maybeSingle();
        if (!c) return json({ erro: 'Contato não encontrado.' }, 404);
        const conteudo = 'Teste da plataforma Passagens Aéreas Inteligente: as mensagens estão chegando.';
        const { data: m } = await db.from('mensagens').insert({
          contato_id: c.id, contato_nome: c.nome, telefone: c.telefone, tipo: 'teste', conteudo,
          campos: ['Mensagem de teste', 'Os alertas de passagens vão chegar assim', 'Nenhuma oferta neste teste', 'https://lucaswernercabral.github.io/Werner/passagens-aereas/app/'],
        }).select('id').single();
        const envio = await enviarPendentes(db, new Date(), [m!.id]);
        const { data: depois } = await db.from('mensagens').select('status, erro').eq('id', m!.id).single();
        return json({ envio, status: depois?.status, erro: depois?.erro });
      }
      case 'enviar_pendentes':
        return json(await enviarPendentes(db));
      case 'status': {
        const f = await fontesDoServidor(db);
        const w = configWhatsApp();
        return json({
          travelpayouts: !!Deno.env.get('TRAVELPAYOUTS_TOKEN'), googleFlights: !!Deno.env.get('SERPAPI_KEY'),
          whatsapp: !!w, modelo: w?.modelo ?? null, saldoTempoReal: f.saldoTempoReal,
        });
      }
      default:
        return json({ erro: 'Ação desconhecida.' }, 400);
    }
  } catch (e) {
    return json({ erro: (e as Error).message }, 500);
  }
});

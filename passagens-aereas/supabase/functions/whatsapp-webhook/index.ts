// Função "whatsapp-webhook": a Meta avisa aqui quando a mensagem foi entregue, lida ou falhou (item 13.5).
// GET: verificação do webhook (WHATSAPP_VERIFY_TOKEN). POST: atualiza o status das mensagens.
// Se WHATSAPP_APP_SECRET estiver configurado, confere a assinatura X-Hub-Signature-256.
import { createClient } from 'npm:@supabase/supabase-js@2';

const STATUS: Record<string, string> = { sent: 'enviada', delivered: 'entregue', read: 'lida', failed: 'falhou' };

async function assinaturaValida(corpo: string, assinatura: string | null, segredo: string): Promise<boolean> {
  if (!assinatura?.startsWith('sha256=')) return false;
  const chave = await crypto.subtle.importKey('raw', new TextEncoder().encode(segredo), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', chave, new TextEncoder().encode(corpo)));
  const hex = [...mac].map((b) => b.toString(16).padStart(2, '0')).join('');
  return hex === assinatura.slice(7);
}

Deno.serve(async (req) => {
  const url = new URL(req.url);
  if (req.method === 'GET') {
    const ok = url.searchParams.get('hub.mode') === 'subscribe' && url.searchParams.get('hub.verify_token') === Deno.env.get('WHATSAPP_VERIFY_TOKEN');
    return new Response(ok ? url.searchParams.get('hub.challenge') ?? '' : 'Proibido', { status: ok ? 200 : 403 });
  }
  const corpo = await req.text();
  const segredo = Deno.env.get('WHATSAPP_APP_SECRET');
  if (segredo && !(await assinaturaValida(corpo, req.headers.get('X-Hub-Signature-256'), segredo))) return new Response('Assinatura inválida', { status: 401 });
  let dados: { entry?: { changes?: { value?: { statuses?: { id: string; status: string; errors?: { title?: string; message?: string }[] }[] } }[] }[] };
  try { dados = JSON.parse(corpo); } catch { return new Response('ok'); }
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
  for (const e of dados.entry ?? []) for (const c of e.changes ?? []) for (const s of c.value?.statuses ?? []) {
    const status = STATUS[s.status];
    if (!status) continue;
    const erro = s.errors?.map((x) => x.message ?? x.title).join('; ') ?? '';
    await db.from('mensagens').update({ status, ...(erro ? { erro } : {}) }).eq('wamid', s.id);
  }
  return new Response('ok');
});

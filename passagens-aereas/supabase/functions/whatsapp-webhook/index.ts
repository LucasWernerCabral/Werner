// Função "whatsapp-webhook": a Meta avisa aqui quando a mensagem foi entregue, lida ou falhou (item 13.5).
// GET: verificação do webhook (WHATSAPP_VERIFY_TOKEN). POST: atualiza o status das mensagens.
// Exige WHATSAPP_APP_SECRET e confere a assinatura X-Hub-Signature-256 de todo POST (sem segredo, recusa).
import { createClient } from 'npm:@supabase/supabase-js@2';
import { iguaisTempoConstante } from '../_shared/seguranca.ts';

const STATUS: Record<string, string> = { sent: 'enviada', delivered: 'entregue', read: 'lida', failed: 'falhou' };

async function assinaturaValida(corpo: string, assinatura: string | null, segredo: string): Promise<boolean> {
  if (!assinatura?.startsWith('sha256=')) return false;
  const chave = await crypto.subtle.importKey('raw', new TextEncoder().encode(segredo), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', chave, new TextEncoder().encode(corpo)));
  const hex = [...mac].map((b) => b.toString(16).padStart(2, '0')).join('');
  return iguaisTempoConstante(hex, assinatura.slice(7).toLowerCase());
}

Deno.serve(async (req) => {
  const url = new URL(req.url);
  if (req.method === 'GET') {
    const esperado = Deno.env.get('WHATSAPP_VERIFY_TOKEN') ?? '';
    const ok = esperado.length >= 16 && url.searchParams.get('hub.mode') === 'subscribe' && iguaisTempoConstante(url.searchParams.get('hub.verify_token') ?? '', esperado);
    return new Response(ok ? url.searchParams.get('hub.challenge') ?? '' : 'Proibido', { status: ok ? 200 : 403 });
  }
  if (req.method !== 'POST') return new Response('Método não permitido', { status: 405 });
  if (Number(req.headers.get('content-length') ?? 0) > 256_000) return new Response('Grande demais', { status: 413 });
  const corpo = await req.text();
  const segredo = Deno.env.get('WHATSAPP_APP_SECRET');
  // sem o segredo não há como saber se o aviso veio mesmo da Meta: recusa em vez de aceitar qualquer um
  if (!segredo) return new Response('Webhook sem WHATSAPP_APP_SECRET configurado', { status: 503 });
  if (!(await assinaturaValida(corpo, req.headers.get('X-Hub-Signature-256'), segredo))) return new Response('Assinatura inválida', { status: 401 });
  let dados: { entry?: { changes?: { value?: { statuses?: { id: string; status: string; errors?: { title?: string; message?: string }[] }[] } }[] }[] };
  try { dados = JSON.parse(corpo); } catch { return new Response('ok'); }
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
  for (const e of dados.entry ?? []) for (const c of e.changes ?? []) for (const s of c.value?.statuses ?? []) {
    const status = STATUS[s.status];
    if (!status || typeof s.id !== 'string' || s.id.length > 200) continue;
    const erro = (s.errors?.map((x) => x.message ?? x.title).join('; ') ?? '').slice(0, 500);
    await db.from('mensagens').update({ status, ...(erro ? { erro } : {}) }).eq('wamid', s.id);
  }
  return new Response('ok');
});

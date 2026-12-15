// Alertas por e-mail: o servidor chama um programa do Google Apps Script na conta do Lucas,
// que envia pelo Gmail dele (sem custo, até 100 e-mails por dia). O programa só aceita os e-mails
// cadastrados nele; o código está no README.

import type { ResultadoEnvio } from './whatsapp.ts';

export const ABERTURA = 'Se liga, achei essas passagens aqui... ✈️';
const APP = 'https://lucaswernercabral.github.io/Werner/passagens-aereas/app/';

export interface Email { assunto: string; texto: string; html: string }

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** Uma linha do texto do WhatsApp em HTML: *negrito*, links clicáveis. */
function linhaHtml(l: string): string {
  return esc(l)
    .replace(/\*([^*\n]+)\*/g, '<b>$1</b>')
    .replace(/(https?:\/\/[^\s<]+)/g, (u) => `<a href="${u}" style="color:#0b7d72">${u.length > 60 ? u.slice(0, 57) + '…' : u}</a>`);
}

function primeiroLink(...textos: string[]): string | null {
  for (const t of textos) { const m = t.match(/https?:\/\/[^\s]+/); if (m) return m[0]; }
  return null;
}

/** Monta o e-mail a partir da mensagem gravada (o mesmo texto e os mesmos 4 campos do WhatsApp). */
export function montarEmail(m: { tipo: string; conteudo: string; campos: string[] }): Email {
  const [c1 = '', c2 = '', c3 = '', c4 = ''] = m.campos ?? [];
  const rota = c2.split(' · ')[0];
  const preco = c3.split(' (')[0];
  const assunto =
    m.tipo === 'alerta' && rota ? `✈️ ${rota}${preco ? ' por ' + preco : ''}` :
    m.tipo === 'relatorio' ? `✈️ ${c1 || 'Relatório de passagens'}` :
    m.tipo === 'teste' ? '✈️ Teste: os alertas de passagens chegam assim' :
    m.tipo === 'falha' ? `⚠️ ${c1 || 'Monitoramento'}: falha no monitoramento` :
    m.tipo === 'encerramento' ? `Monitoramento encerrado: ${c1}` :
    '✈️ Passagens Aéreas Inteligente';
  const link = primeiroLink(c4, m.conteudo) ?? APP;
  const linhas = m.conteudo.split('\n');
  const texto = [ABERTURA, '', m.conteudo, '', `Abrir a plataforma: ${APP}`].join('\n');
  const botao = m.tipo === 'alerta' || m.tipo === 'relatorio' ? 'Ver a passagem' : 'Abrir a plataforma';
  const html = `<!doctype html><html lang="pt-BR"><body style="margin:0;padding:0;background:#eef4f4">
<div style="max-width:560px;margin:0 auto;padding:20px 14px;font-family:Arial,Helvetica,sans-serif;color:#16323a">
<div style="background:#ffffff;border-radius:14px;padding:22px 20px;border:1px solid #d8e5e5">
<p style="margin:0 0 14px;font-size:20px;font-weight:bold">${esc(ABERTURA)}</p>
<div style="font-size:15px;line-height:1.55">${linhas.map((l) => (l.trim() ? linhaHtml(l) : '&nbsp;')).join('<br>')}</div>
<p style="margin:22px 0 4px"><a href="${esc(link)}" style="display:inline-block;background:#0b8a7e;color:#ffffff;text-decoration:none;font-weight:bold;padding:12px 20px;border-radius:10px">${botao}</a></p>
</div>
<p style="font-size:12px;color:#5b7279;margin:14px 4px">Passagens Aéreas Inteligente · <a href="${APP}" style="color:#5b7279">abrir a plataforma</a>. O preço e a disponibilidade podem mudar até a compra.</p>
</div></body></html>`;
  return { assunto: assunto.slice(0, 200), texto, html };
}

/** Envia pelo programa do Google. Responde {ok, restante} ou {ok:false, erro}. */
export async function enviarEmail(url: string, para: string, e: Email, fetcher: typeof fetch = fetch): Promise<ResultadoEnvio & { restante?: number }> {
  try {
    const r = await fetcher(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ para, ...e }), redirect: 'follow' });
    const corpo = await r.text();
    let j: { ok?: boolean; erro?: string; restante?: number } = {};
    try { j = JSON.parse(corpo); } catch { /* o Google devolveu uma página: erro do programa */ }
    if (r.ok && j.ok) return { ok: true, restante: j.restante };
    return { ok: false, erro: j.erro ? `E-mail: ${j.erro}` : `E-mail: o programa do Google respondeu ${r.status}${corpo.includes('<') ? ' (confira se a implantação está como "Qualquer pessoa")' : ''}` };
  } catch (err) {
    return { ok: false, erro: 'E-mail: ' + (err instanceof Error ? err.message : String(err)) };
  }
}

// Envio pela API oficial do WhatsApp Business (Cloud API da Meta), item 13.
// Fora da janela de 24 h após a última mensagem da pessoa, a Meta só aceita modelos aprovados;
// por isso os alertas usam o modelo configurado (WHATSAPP_MODELO). Sem modelo, envia texto livre.

export interface ConfigWhatsApp {
  token: string;
  phoneNumberId: string;
  modelo?: string;
  idioma?: string;
  versao?: string;
  fetcher?: typeof fetch;
}

export interface ResultadoEnvio { ok: boolean; wamid?: string; erro?: string }

async function enviar(cfg: ConfigWhatsApp, corpo: Record<string, unknown>): Promise<ResultadoEnvio> {
  const f = cfg.fetcher ?? fetch;
  try {
    const r = await f(`https://graph.facebook.com/${cfg.versao ?? 'v23.0'}/${cfg.phoneNumberId}/messages`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${cfg.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ messaging_product: 'whatsapp', recipient_type: 'individual', ...corpo }),
    });
    const j = await r.json() as { messages?: { id: string }[]; error?: { message: string; code?: number; error_data?: { details?: string } } };
    if (!r.ok || j.error) {
      const e = j.error;
      const dica = e?.code === 131030 ? ' (o número não está na lista de destinatários do número de teste)'
        : e?.code === 131047 ? ' (fora da janela de 24 h: use um modelo aprovado)'
        : e?.code === 132001 ? ' (modelo não encontrado ou não aprovado)'
        : e?.code === 190 ? ' (token expirado ou inválido)' : '';
      return { ok: false, erro: `${e?.message ?? 'Erro ' + r.status}${e?.error_data?.details ? ': ' + e.error_data.details : ''}${dica}` };
    }
    return { ok: true, wamid: j.messages?.[0]?.id };
  } catch (e) {
    return { ok: false, erro: (e as Error).message };
  }
}

/** Número no formato que a Meta espera: só dígitos, com o código do país. */
export function paraMeta(telefone: string): string {
  return telefone.replace(/\D/g, '');
}

export function enviarModelo(cfg: ConfigWhatsApp, telefone: string, campos: string[], nome = cfg.modelo!, idioma = cfg.idioma ?? 'pt_BR'): Promise<ResultadoEnvio> {
  return enviar(cfg, {
    to: paraMeta(telefone),
    type: 'template',
    template: {
      name: nome,
      language: { code: idioma },
      ...(campos.length ? { components: [{ type: 'body', parameters: campos.map((text) => ({ type: 'text', text })) }] } : {}),
    },
  });
}

export function enviarTexto(cfg: ConfigWhatsApp, telefone: string, texto: string): Promise<ResultadoEnvio> {
  return enviar(cfg, { to: paraMeta(telefone), type: 'text', text: { body: texto.slice(0, 4000), preview_url: true } });
}

/** Alerta e relatório: modelo aprovado quando houver; senão, texto livre (só chega se a pessoa falou com o número nas últimas 24 h). */
export function enviarMensagem(cfg: ConfigWhatsApp, telefone: string, texto: string, campos: string[]): Promise<ResultadoEnvio> {
  return cfg.modelo && campos.length === 4 ? enviarModelo(cfg, telefone, campos) : enviarTexto(cfg, telefone, texto);
}

/** Modelo aprovado pela Meta em 15/12/2026 (enviado como Utilidade; a Meta o classificou como Marketing). */
export const MODELO_SUGERIDO = {
  nome: 'alerta_passagem',
  categoria: 'MARKETING',
  idioma: 'pt_BR',
  corpo: 'Se liga, achei essas passagens aqui... ✈️\n\nPesquisa: {{1}}\n{{2}}\n{{3}}\nPara comprar: {{4}}\n\nO preço e a disponibilidade podem mudar até a compra.',
  exemplo: ['Férias de janeiro', 'Maceió → Buenos Aires · ida 12/01/2027, volta 19/01/2027 · 2 adultos · Aerolíneas Argentinas', 'R$ 1.450 por pessoa (total R$ 2.900) · antes R$ 2.150, economia de 32,56%', 'https://www.google.com/travel/flights'],
};

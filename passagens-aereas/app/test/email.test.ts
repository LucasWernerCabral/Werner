import { describe, expect, it } from 'vitest';
import { ABERTURA, enviarEmail, montarEmail } from '../../supabase/functions/_shared/email.ts';

const alerta = {
  tipo: 'alerta',
  conteudo: '*OPORTUNIDADE DE PASSAGEM AÉREA*\nPreço abaixo do limite\n\nPesquisa: Férias de maio\nCompra: https://www.google.com/travel/flights?x=1&y=<2>',
  campos: ['Férias de maio', 'Maceió → Buenos Aires · ida 12/05/2027, volta 19/05/2027 · 2 adultos · LATAM', 'R$ 1.450,00 por pessoa (total R$ 2.900,00)', 'https://www.google.com/travel/flights?x=1'],
};

describe('e-mail dos alertas', () => {
  it('monta assunto, texto e HTML com a abertura, o link e sem HTML injetado', () => {
    const e = montarEmail(alerta);
    expect(e.assunto).toBe('✈️ Maceió → Buenos Aires por R$ 1.450,00 por pessoa');
    expect(e.texto.startsWith(ABERTURA)).toBe(true);
    expect(e.html).toContain('<b>OPORTUNIDADE DE PASSAGEM AÉREA</b>');
    expect(e.html).toContain('href="https://www.google.com/travel/flights?x=1"');
    expect(e.html).toContain('Ver a passagem');
    expect(e.html).not.toContain('<2>');
  });

  it('teste e falha têm assuntos próprios', () => {
    expect(montarEmail({ tipo: 'teste', conteudo: 'Teste', campos: [] }).assunto).toContain('Teste');
    expect(montarEmail({ tipo: 'falha', conteudo: 'x', campos: ['Férias'] }).assunto).toContain('falha');
  });

  it('envia pelo programa do Google e lê a resposta', async () => {
    let corpo: Record<string, string> = {};
    const ok = (async (_u: string, init?: RequestInit) => { corpo = JSON.parse(String(init?.body)); return new Response('{"ok":true,"restante":97}'); }) as unknown as typeof fetch;
    const r = await enviarEmail('https://script.google.com/macros/s/x/exec', 'a@b.com', montarEmail(alerta), ok);
    expect(r).toEqual({ ok: true, restante: 97 });
    expect(corpo.para).toBe('a@b.com');
    expect(corpo.assunto).toContain('Buenos Aires');
    const recusa = (async () => new Response('{"ok":false,"erro":"destinatário não permitido"}')) as unknown as typeof fetch;
    expect((await enviarEmail('u', 'x@y.com', montarEmail(alerta), recusa)).erro).toBe('E-mail: destinatário não permitido');
    const pagina = (async () => new Response('<html>login</html>', { status: 200 })) as unknown as typeof fetch;
    expect((await enviarEmail('u', 'x@y.com', montarEmail(alerta), pagina)).erro).toContain('Qualquer pessoa');
  });
});

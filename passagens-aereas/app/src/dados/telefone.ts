// Números de WhatsApp no formato internacional (E.164): + código do país + número, só dígitos.

export interface ResultadoTelefone {
  ok: boolean;
  e164: string;
  erro?: string;
}

/** Junta código do país e número digitado (com ou sem espaços, traços e parênteses). */
export function normalizarTelefone(codigoPais: string, numero: string): ResultadoTelefone {
  const cc = codigoPais.replace(/\D/g, '');
  let n = numero.replace(/\D/g, '');
  // número já veio completo, com o código do país
  if (numero.trim().startsWith('+')) return validarE164('+' + n);
  if (!cc) return { ok: false, e164: '', erro: 'Informe o código do país.' };
  if (cc === '55') {
    n = n.replace(/^0+/, ''); // tira o 0 do DDD (ex.: 082)
    if (n.length !== 10 && n.length !== 11) return { ok: false, e164: '', erro: 'Use DDD + número, ex.: 82 99999-0000.' };
    if (n.length === 11 && n[2] !== '9') return { ok: false, e164: '', erro: 'Celular com 9 dígitos começa com 9.' };
    if (Number(n.slice(0, 2)) < 11) return { ok: false, e164: '', erro: 'DDD inválido.' };
  }
  return validarE164('+' + cc + n);
}

export function validarE164(tel: string): ResultadoTelefone {
  if (!/^\+[1-9][0-9]{7,14}$/.test(tel)) return { ok: false, e164: '', erro: 'Número inválido.' };
  return { ok: true, e164: tel };
}

/** +5582999990000 → +55 (82) 99999-0000; outros países: + código e o resto agrupado. */
export function formatarTelefone(tel: string): string {
  if (!tel) return '';
  const m = /^\+55(\d{2})(\d{4,5})(\d{4})$/.exec(tel);
  if (m) return `+55 (${m[1]}) ${m[2]}-${m[3]}`;
  return tel.replace(/^(\+\d{1,3})(\d+)$/, (_, c: string, r: string) => `${c} ${r.replace(/(\d{3,4})(?=\d)/g, '$1 ')}`);
}

/** Separa um número salvo em código do país + número local, para preencher o formulário. */
export function separarTelefone(tel: string): { codigo: string; numero: string } {
  const br = /^\+55(\d{2})(\d{4,5})(\d{4})$/.exec(tel);
  if (br) return { codigo: '55', numero: `${br[1]} ${br[2]}-${br[3]}` };
  return tel ? { codigo: '', numero: tel } : { codigo: '55', numero: '' };
}

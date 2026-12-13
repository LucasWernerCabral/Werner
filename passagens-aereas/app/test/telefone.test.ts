import { describe, expect, it } from 'vitest';
import { formatarTelefone, normalizarTelefone, separarTelefone } from '../src/dados/telefone';

describe('telefone', () => {
  it('monta o número brasileiro no formato internacional', () => {
    expect(normalizarTelefone('55', '(82) 99999-0000')).toEqual({ ok: true, e164: '+5582999990000' });
    expect(normalizarTelefone('+55', '082 99999 0000').e164).toBe('+5582999990000');
    expect(normalizarTelefone('55', '82 3333-4444').e164).toBe('+558233334444');
  });
  it('recusa números brasileiros fora do padrão', () => {
    expect(normalizarTelefone('55', '99999-0000').ok).toBe(false);
    expect(normalizarTelefone('55', '82 89999-0000').ok).toBe(false);
    expect(normalizarTelefone('55', '10 99999-0000').ok).toBe(false);
  });
  it('aceita outros países e número completo com +', () => {
    expect(normalizarTelefone('351', '912 345 678').e164).toBe('+351912345678');
    expect(normalizarTelefone('', '+54 9 11 2345-6789').e164).toBe('+5491123456789');
    expect(normalizarTelefone('', '912345678').ok).toBe(false);
  });
  it('formata e separa para o formulário', () => {
    expect(formatarTelefone('+5582999990000')).toBe('+55 (82) 99999-0000');
    expect(formatarTelefone('+558233334444')).toBe('+55 (82) 3333-4444');
    expect(separarTelefone('+5582999990000')).toEqual({ codigo: '55', numero: '82 99999-0000' });
    expect(separarTelefone('+351912345678')).toEqual({ codigo: '', numero: '+351912345678' });
    expect(normalizarTelefone('', separarTelefone('+351912345678').numero).e164).toBe('+351912345678');
  });
});

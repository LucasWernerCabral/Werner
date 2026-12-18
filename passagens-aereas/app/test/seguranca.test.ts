// Testes das proteções do servidor: validação de parâmetros, IDs e comparação de segredos.
import { describe, expect, it } from 'vitest';
import { iguaisTempoConstante, uuid, validarParametros } from '../../supabase/functions/_shared/seguranca';

describe('validarParametros', () => {
  it('aceita e normaliza uma pesquisa comum', () => {
    const p = validarParametros({ modalidade: 'tradicional', origens: ['mcz'], destinos: ['gru'], ida: '2027-01-10', volta: '2027-01-20', adultos: 2 });
    expect(p.origens).toEqual(['MCZ']);
    expect(p.destinos).toEqual(['GRU']);
    expect(p.adultos).toBe(2);
  });

  it('aceita a pesquisa exploratória com continentes', () => {
    const p = validarParametros({ modalidade: 'exploratoria', origens: ['MCZ'], destinos: [], adultos: 1, continentes: ['Europa'], escopo: 'ambos' });
    expect(p.continentes).toEqual(['Europa']);
  });

  it('ignora campos vazios que o formulário manda', () => {
    const p = validarParametros({ modalidade: 'tradicional', origens: ['MCZ', ''], destinos: [''], adultos: 1, origemVolta: '' });
    expect(p.origens).toEqual(['MCZ']);
    expect(p.destinos).toEqual([]);
  });

  it('recusa código de aeroporto com texto estranho', () => {
    expect(() => validarParametros({ origens: ["MCZ'; drop table x;--"], destinos: [], adultos: 1 })).toThrow(/Origens/);
    expect(() => validarParametros({ origens: ['<script>'], destinos: [], adultos: 1 })).toThrow();
  });

  it('recusa quantidades e listas fora do limite', () => {
    expect(() => validarParametros({ origens: ['MCZ'], destinos: [], adultos: 0 })).toThrow(/Adultos/);
    expect(() => validarParametros({ origens: ['MCZ'], destinos: [], adultos: 50 })).toThrow(/Adultos/);
    expect(() => validarParametros({ origens: Array(11).fill('MCZ'), destinos: [], adultos: 1 })).toThrow(/Origens/);
    expect(() => validarParametros({ origens: ['MCZ'], destinos: [], adultos: 1, orcamentoPorPessoa: -5 })).toThrow(/Orçamento/);
  });

  it('recusa modalidade, data e continente inválidos', () => {
    expect(() => validarParametros({ modalidade: 'hack', origens: ['MCZ'], destinos: [], adultos: 1 })).toThrow(/Modalidade/);
    expect(() => validarParametros({ origens: ['MCZ'], destinos: [], adultos: 1, ida: '10/01/2027' })).toThrow(/Ida/);
    expect(() => validarParametros({ origens: ['MCZ'], destinos: [], adultos: 1, continentes: ['Marte'] })).toThrow(/Continentes/);
    expect(() => validarParametros(null)).toThrow();
  });
});

describe('uuid e segredos', () => {
  it('só aceita UUID', () => {
    expect(uuid('11111111-1111-1111-1111-111111111111')).toBe('11111111-1111-1111-1111-111111111111');
    expect(uuid("1' or '1'='1")).toBeNull();
    expect(uuid(undefined)).toBeNull();
  });

  it('compara segredos', () => {
    expect(iguaisTempoConstante('abc123', 'abc123')).toBe(true);
    expect(iguaisTempoConstante('abc123', 'abc124')).toBe(false);
    expect(iguaisTempoConstante('abc', 'abc123')).toBe(false);
    expect(iguaisTempoConstante('', '')).toBe(true);
  });
});

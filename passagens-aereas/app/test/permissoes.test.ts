import { describe, expect, it } from 'vitest';
import { compartilhaProjeto, podeEditarProjeto, podeGerirProjeto, podeVerProjeto } from '../src/dados/permissoes';
import type { Membro, Perfil } from '../src/dados/tipos';

const pessoa = (id: string, papel: 'admin' | 'usuario' = 'usuario', ativo = true): Perfil => ({ id, nome: id, email: id + '@t.dev', papel, ativo, criado_em: '' });
const membros: Membro[] = [
  { projeto_id: 'p1', usuario_id: 'dono', papel: 'dono' },
  { projeto_id: 'p1', usuario_id: 'ed', papel: 'editor' },
  { projeto_id: 'p1', usuario_id: 'le', papel: 'leitor' },
  { projeto_id: 'p2', usuario_id: 'outro', papel: 'dono' },
];

describe('permissões', () => {
  it('seguem o papel no projeto', () => {
    expect([podeVerProjeto, podeEditarProjeto, podeGerirProjeto].map((f) => f(pessoa('dono'), membros, 'p1'))).toEqual([true, true, true]);
    expect([podeVerProjeto, podeEditarProjeto, podeGerirProjeto].map((f) => f(pessoa('ed'), membros, 'p1'))).toEqual([true, true, false]);
    expect([podeVerProjeto, podeEditarProjeto, podeGerirProjeto].map((f) => f(pessoa('le'), membros, 'p1'))).toEqual([true, false, false]);
    expect(podeVerProjeto(pessoa('outro'), membros, 'p1')).toBe(false);
  });
  it('administrador pode tudo; conta desativada, nada', () => {
    expect(podeGerirProjeto(pessoa('x', 'admin'), membros, 'p2')).toBe(true);
    expect(podeVerProjeto(pessoa('dono', 'usuario', false), membros, 'p1')).toBe(false);
    expect(podeGerirProjeto(pessoa('x', 'admin', false), membros, 'p1')).toBe(false);
  });
  it('quem divide projeto se enxerga', () => {
    expect(compartilhaProjeto(pessoa('le'), membros, 'dono')).toBe(true);
    expect(compartilhaProjeto(pessoa('le'), membros, 'outro')).toBe(false);
  });
});

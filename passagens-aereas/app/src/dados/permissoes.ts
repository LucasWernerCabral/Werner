// Regras de permissão, iguais às do banco (supabase/migrations/0002_regras_de_acesso.sql).
// O banco é quem garante; aqui elas servem para a tela mostrar só o que a pessoa pode fazer
// e para a demonstração se comportar como o sistema real.
import type { Membro, PapelProjeto, Perfil } from './tipos';

export function ehAdmin(u: Perfil | null | undefined): boolean {
  return !!u && u.ativo && u.papel === 'admin';
}

export function papelNoProjeto(u: Perfil | null | undefined, membros: Membro[], projetoId: string): PapelProjeto | null {
  if (!u || !u.ativo) return null;
  return membros.find((m) => m.projeto_id === projetoId && m.usuario_id === u.id)?.papel ?? null;
}

export function podeVerProjeto(u: Perfil | null | undefined, membros: Membro[], projetoId: string): boolean {
  return ehAdmin(u) || papelNoProjeto(u, membros, projetoId) !== null;
}

export function podeEditarProjeto(u: Perfil | null | undefined, membros: Membro[], projetoId: string): boolean {
  const p = papelNoProjeto(u, membros, projetoId);
  return ehAdmin(u) || p === 'dono' || p === 'editor';
}

export function podeGerirProjeto(u: Perfil | null | undefined, membros: Membro[], projetoId: string): boolean {
  return ehAdmin(u) || papelNoProjeto(u, membros, projetoId) === 'dono';
}

export function compartilhaProjeto(u: Perfil | null | undefined, membros: Membro[], outroId: string): boolean {
  if (!u || !u.ativo) return false;
  const meus = new Set(membros.filter((m) => m.usuario_id === u.id).map((m) => m.projeto_id));
  return membros.some((m) => m.usuario_id === outroId && meus.has(m.projeto_id));
}

export const NOME_PAPEL: Record<PapelProjeto | 'admin' | 'usuario', string> = {
  admin: 'Administrador',
  usuario: 'Usuário',
  dono: 'Dono',
  editor: 'Editor',
  leitor: 'Leitor',
};

export const DESCRICAO_PAPEL: Record<PapelProjeto, string> = {
  dono: 'Vê, edita e libera o acesso de outras pessoas ao projeto',
  editor: 'Vê e edita contatos, pesquisas e tarefas do projeto',
  leitor: 'Só vê o projeto',
};

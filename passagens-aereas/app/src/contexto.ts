import { createContext, useContext } from 'react';
import type { IdModulo } from './modulos';
import type { Perfil, ProjetoAcessivel, Repositorio } from './dados/tipos';

export interface Contexto {
  repo: Repositorio;
  eu: Perfil;
  projeto: ProjetoAcessivel;
  projetos: ProjetoAcessivel[];
  admin: boolean;
  /** dono ou editor do projeto (ou administrador) */
  podeEditar: boolean;
  /** dono do projeto (ou administrador): libera acesso de outras pessoas */
  podeGerir: boolean;
  /** muda sempre que algo é salvo, para as telas recarregarem */
  versao: number;
  atualizar(): void;
  avisar(msg: string): void;
  ir(id: IdModulo): void;
  trocarProjeto(id: string): void;
}

export const Ctx = createContext<Contexto | null>(null);

export function useApp(): Contexto {
  const c = useContext(Ctx);
  if (!c) throw new Error('Contexto do app ausente');
  return c;
}

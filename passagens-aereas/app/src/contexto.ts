import { createContext, useContext } from 'react';
import type { IdModulo } from './modulos';
import type { Oferta, ParametrosPesquisa, Tarefa } from './dados/motor';
import type { Perfil, Preferencias, Repositorio } from './dados/tipos';

/** O que uma tela entrega para outra (ex.: a pergunta em português abre a pesquisa já preenchida). */
export type Entrega =
  | { tipo: 'pesquisa'; parametros: ParametrosPesquisa; rodar: boolean }
  | { tipo: 'tarefa'; tarefa: Partial<Tarefa> }
  | { tipo: 'comparar'; ofertas: Oferta[] }
  | { tipo: 'historico'; chaveRota: string };

export interface Contexto {
  repo: Repositorio;
  eu: Perfil;
  prefs: Preferencias;
  /** muda sempre que algo é salvo, para as telas recarregarem */
  versao: number;
  atualizar(): void;
  avisar(msg: string): void;
  ir(id: IdModulo, entrega?: Entrega): void;
  /** entrega pendente para a tela atual (lida uma vez) */
  receber<T extends Entrega['tipo']>(tipo: T): Extract<Entrega, { tipo: T }> | null;
}

export const Ctx = createContext<Contexto | null>(null);

export function useApp(): Contexto {
  const c = useContext(Ctx);
  if (!c) throw new Error('Contexto do app ausente');
  return c;
}

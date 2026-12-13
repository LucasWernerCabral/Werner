// Escolhe onde ficam os dados: demonstração (navegador) ou Supabase.
import { armazenamentoNavegador, criarRepositorioDemo } from './demo';
import { criarRepositorioSupabase } from './supabase';
import type { Repositorio } from './tipos';

const env = import.meta.env;

export const PREVIA = (env.VITE_PREVIA as string | undefined) ?? '';

export function criarRepositorio(): Repositorio {
  const url = env.VITE_SUPABASE_URL as string | undefined;
  const chave = env.VITE_SUPABASE_ANON_KEY as string | undefined;
  if (env.VITE_MODO_DADOS === 'supabase' && url && chave) return criarRepositorioSupabase(url, chave);
  return criarRepositorioDemo(armazenamentoNavegador('passagens-aereas:demo:v2:' + (PREVIA || 'local')));
}

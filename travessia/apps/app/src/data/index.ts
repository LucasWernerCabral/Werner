import { createHttpRepository } from './http';
import { createLocalRepository } from './local';
import type { Repository } from './repository';

export type { Repository } from './repository';
export { DEMO_ACCOUNT } from './local';

const mode = process.env.EXPO_PUBLIC_DATA_MODE === 'api' ? 'api' : 'demo';

/** Instância única de dados do app; o modo vem de EXPO_PUBLIC_DATA_MODE (padrão: demonstração). */
export const repo: Repository =
  mode === 'api'
    ? createHttpRepository({
        apiUrl: process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:3333',
        supabaseUrl: process.env.EXPO_PUBLIC_SUPABASE_URL ?? '',
        supabaseAnonKey: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '',
      })
    : createLocalRepository();

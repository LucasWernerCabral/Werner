import { z } from 'zod';

const schema = z.object({
  PORT: z.coerce.number().int().default(3333),
  DATABASE_URL: z.string().min(1, 'Defina DATABASE_URL'),
  /** Segredo HS256 do projeto Supabase (projetos com chaves simétricas). */
  SUPABASE_JWT_SECRET: z.string().optional(),
  /** URL do projeto Supabase; usada para buscar o JWKS (chaves assimétricas) e a API admin. */
  SUPABASE_URL: z.string().url().optional(),
  /** Chave service_role — só no servidor; usada para excluir usuários no Auth. */
  SUPABASE_SERVICE_ROLE_KEY: z.string().optional(),
  CORS_ORIGINS: z.string().default('http://localhost:8081,http://localhost:19006'),
  /** Só em desenvolvimento: aceita o cabeçalho x-demo-user no lugar do token. */
  ALLOW_DEMO_AUTH: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
  RATE_LIMIT_PER_MIN: z.coerce.number().int().default(120),
  /** true só quando a API roda atrás de um proxy confiável (Render, Fly, Nginx...) que preenche X-Forwarded-For. */
  TRUST_PROXY: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
  NODE_ENV: z.string().optional(),
  /** Provedor de pagamento: "sandbox" libera a confirmação de teste pelo app; qualquer outro valor a bloqueia. */
  PAYMENT_PROVIDER: z.string().optional(),
  /** Segredo compartilhado com o provedor para assinar webhooks (HMAC-SHA256). Sem ele, o webhook fica desligado. */
  PAYMENT_WEBHOOK_SECRET: z.string().min(32, 'PAYMENT_WEBHOOK_SECRET precisa de 32+ caracteres').optional(),
  /** Chave da API da Anthropic para o assistente com IA. Sem ela, o assistente usa só o motor local. */
  ANTHROPIC_API_KEY: z.string().optional(),
  /** Modelo do assistente (padrão: claude-sonnet-5-5). */
  ASSISTANT_MODEL: z.string().optional(),
});

export type Env = z.infer<typeof schema>;

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const parsed = schema.safeParse(source);
  if (!parsed.success) {
    const msg = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`Configuração inválida — ${msg}`);
  }
  if (parsed.data.NODE_ENV === 'production' && parsed.data.ALLOW_DEMO_AUTH) {
    throw new Error('ALLOW_DEMO_AUTH=true é só para desenvolvimento: em produção qualquer um entraria sem senha.');
  }
  if (!parsed.data.SUPABASE_JWT_SECRET && !parsed.data.SUPABASE_URL && !parsed.data.ALLOW_DEMO_AUTH) {
    throw new Error('Defina SUPABASE_JWT_SECRET ou SUPABASE_URL para validar tokens.');
  }
  return parsed.data;
}

/** Schemas de validação usados nos formulários do app e na entrada da API. */
import { z } from 'zod';
import { DomainError } from './errors';
import { isValidCPF } from './financing';
import { EXCHANGE_TYPES, BUILDER_STEPS, type ExchangeType, type StepId } from './types';

const exchangeTypeIds = EXCHANGE_TYPES.map((t) => t.id) as unknown as [ExchangeType, ...ExchangeType[]];
const stepIds = BUILDER_STEPS.map((s) => s.id) as unknown as [StepId, ...StepId[]];

export const emailSchema = z.string().trim().toLowerCase().email('Informe um e-mail válido.');
export const passwordSchema = z
  .string()
  .min(8, 'A senha precisa de pelo menos 8 caracteres.')
  .regex(/[A-Za-z]/, 'Use pelo menos uma letra.')
  .regex(/\d/, 'Use pelo menos um número.');
export const nameSchema = z.string().trim().min(3, 'Informe seu nome completo.').max(120, 'Nome muito longo.');

export const signUpSchema = z
  .object({
    name: nameSchema,
    email: emailSchema,
    password: passwordSchema,
    confirmPassword: z.string(),
    countryOfOrigin: z.string().length(2, 'Escolha o país de origem.'),
    acceptTerms: z.literal(true, { errorMap: () => ({ message: 'É preciso aceitar os termos de uso.' }) }),
    acceptPrivacy: z.literal(true, { errorMap: () => ({ message: 'É preciso aceitar a política de privacidade.' }) }),
    marketing: z.boolean().default(false),
  })
  .refine((v) => v.password === v.confirmPassword, { path: ['confirmPassword'], message: 'As senhas não conferem.' });
export type SignUpInput = z.infer<typeof signUpSchema>;

export const signInSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, 'Informe a senha.'),
});
export type SignInInput = z.infer<typeof signInSchema>;

export const profileSchema = z.object({
  name: nameSchema,
  phone: z
    .string()
    .trim()
    .regex(/^\(?\d{2}\)?\s?9?\d{4}-?\d{4}$/, 'Use o formato (11) 91234-5678.')
    .optional()
    .or(z.literal('')),
  countryOfOrigin: z.string().length(2),
  homeAirport: z.string().length(3).optional(),
});
export type ProfileInput = z.infer<typeof profileSchema>;

export const onboardingSchema = z.object({
  interests: z.array(z.enum(exchangeTypeIds)).min(1, 'Escolha pelo menos um tipo de intercâmbio.'),
  preferredCityIds: z.array(z.string()).max(8),
  homeAirport: z.string().length(3, 'Escolha um aeroporto.'),
});
export type OnboardingInput = z.infer<typeof onboardingSchema>;

export const flightSearchSchema = z.object({
  origin: z.string().length(3, 'Escolha o aeroporto de origem.'),
  destination: z.string().length(3),
  departDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Data inválida.'),
  returnDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  passengers: z.number().int().min(1, 'Mínimo de 1 passageiro.').max(9, 'Máximo de 9 passageiros.'),
});

/** Alterações parciais nas escolhas do construtor. `null` limpa o campo. */
export const planPatchSchema = z
  .object({
    name: z.string().trim().min(1).max(80),
    countryCode: z.string().length(2).nullable(),
    cityId: z.string().nullable(),
    type: z.enum(exchangeTypeIds).nullable(),
    startMonth: z.string().regex(/^\d{4}-\d{2}$/).nullable(),
    weeks: z.number().int().min(1, 'Mínimo de 1 semana.').max(104, 'Máximo de 104 semanas.').nullable(),
    courseId: z.string().nullable(),
    startDateId: z.string().nullable(),
    accommodationId: z.string().nullable(),
    /** Id de uma oferta da busca; o preço é sempre recalculado no servidor. `null` remove a passagem. */
    flightId: z.string().min(1).max(64).nullable(),
    flightSearch: flightSearchSchema.nullable(),
    flightPayment: z.enum(['cash', 'miles', 'mixed']).nullable(),
    fx: z.object({ offerId: z.string(), foreignAmount: z.number().int().positive('Informe um valor.') }).nullable(),
    telecomOfferId: z.string().nullable(),
    addonIds: z.array(z.string()),
    skip: z.enum(stepIds),
    unskip: z.enum(stepIds),
  })
  .partial()
  .strict();
export type PlanPatch = z.infer<typeof planPatchSchema>;

export const financingSimulationSchema = z.object({
  downBRL: z.number().int().min(0, 'A entrada não pode ser negativa.'),
  installments: z.number().int().min(1).max(60),
});

export const financingSubmitSchema = financingSimulationSchema.extend({
  proposalId: z.string().min(1, 'Escolha uma proposta.'),
  declaredIncomeBRL: z.number().int().positive('Informe sua renda mensal.'),
  cpf: z.string().refine(isValidCPF, 'CPF inválido.'),
  consent: z.literal(true, { errorMap: () => ({ message: 'Autorize o envio dos dados à instituição.' }) }),
});
export type FinancingSubmitInput = z.infer<typeof financingSubmitSchema>;

export const loyaltyAccountSchema = z.object({
  programId: z.string().min(1),
  accountNumber: z
    .string()
    .transform((v) => v.replace(/\D/g, ''))
    .refine((v) => /^\d{8,12}$/.test(v), 'Informe o número da conta do programa (8 a 12 dígitos).'),
});

export const checkoutSchema = z.object({
  method: z.enum(['pix', 'card', 'financing']),
  loyalty: loyaltyAccountSchema
    .extend({
      consent: z.literal(true, { errorMap: () => ({ message: 'Autorize o débito das milhas na sua conta.' }) }),
    })
    .optional(),
  acceptTerms: z.literal(true, { errorMap: () => ({ message: 'É preciso aceitar os termos para contratar.' }) }),
  financingRequestId: z.string().optional(),
  expectedTotalBRL: z.number().int().optional(),
  /** Gerada pelo app a cada tentativa; repetir a mesma chave devolve o mesmo pedido em vez de criar outro. */
  idempotencyKey: z.string().regex(/^[A-Za-z0-9_-]{8,64}$/).optional(),
});
export type CheckoutInput = z.infer<typeof checkoutSchema>;

export const refundRequestSchema = z.object({
  itemIds: z.array(z.string().min(1).max(64)).min(1, 'Escolha ao menos um item.').max(20),
  reason: z.enum(['arrependimento', 'desistencia', 'mudanca_datas', 'visto_negado', 'problema_fornecedor', 'outro'], {
    errorMap: () => ({ message: 'Escolha o motivo.' }),
  }),
  note: z.string().trim().max(1000).optional(),
  requestReview: z.boolean().optional(),
});
export type RefundRequestBody = z.infer<typeof refundRequestSchema>;

export const ticketCreateSchema = z.object({
  category: z.enum(['pedido', 'estorno', 'pagamento', 'financiamento', 'milhas', 'conta', 'duvida', 'outro'], {
    errorMap: () => ({ message: 'Escolha o assunto.' }),
  }),
  subject: z.string().trim().min(4, 'Escreva um título curto.').max(120),
  body: z.string().trim().min(10, 'Conte um pouco mais (mínimo de 10 caracteres).').max(4000),
  orderId: z.string().max(64).optional(),
  channel: z.enum(['app', 'chat']).default('app'),
});
export type TicketCreateInput = z.input<typeof ticketCreateSchema>;

export const ticketReplySchema = z.object({ body: z.string().trim().min(1, 'Escreva a mensagem.').max(4000) });

export const searchFiltersSchema = z.object({
  text: z.string().max(80).optional(),
  countryCode: z.string().length(2).optional(),
  cityId: z.string().optional(),
  type: z.enum(exchangeTypeIds).optional(),
  weeks: z.coerce.number().int().min(1).max(104).optional(),
  maxWeeklyBRL: z.coerce.number().int().positive().optional(),
  withAccommodation: z.preprocess((v) => (v === 'true' || v === true ? true : v === 'false' || v === false ? false : v), z.boolean().optional()),
  sort: z.enum(['price', 'name']).optional(),
});

/** Converte erros do Zod em { campo: mensagem } para exibir nos formulários. */
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.join('.') || '_';
    if (!out[key]) out[key] = issue.message;
  }
  return out;
}

/** Valida e devolve os dados tipados, ou lança DomainError('VALIDATION') com a primeira mensagem. */
export function validate<S extends z.ZodTypeAny>(schema: S, value: unknown): z.output<S> {
  const result = schema.safeParse(value);
  if (!result.success) {
    const first = result.error.issues[0];
    throw new DomainError('VALIDATION', first?.message ?? 'Dados inválidos.', {
      field: first?.path.join('.'),
      fields: fieldErrors(result.error),
    });
  }
  return result.data;
}

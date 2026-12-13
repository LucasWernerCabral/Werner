export type DomainErrorCode =
  | 'NOT_FOUND'
  | 'FORBIDDEN'
  | 'VALIDATION'
  | 'CONFLICT'
  | 'NO_SEATS'
  | 'QUOTE_EXPIRED'
  | 'PRICE_CHANGED'
  | 'TERMS_REQUIRED'
  | 'FINANCING_NOT_APPROVED'
  | 'UNAUTHENTICATED';

const HTTP_STATUS: Record<DomainErrorCode, number> = {
  NOT_FOUND: 404,
  FORBIDDEN: 403,
  VALIDATION: 422,
  CONFLICT: 409,
  NO_SEATS: 409,
  QUOTE_EXPIRED: 409,
  PRICE_CHANGED: 409,
  TERMS_REQUIRED: 422,
  FINANCING_NOT_APPROVED: 409,
  UNAUTHENTICATED: 401,
};

/** Erro de regra de negócio com mensagem pronta para o usuário (pt-BR). */
export class DomainError extends Error {
  readonly code: DomainErrorCode;
  readonly status: number;
  readonly details?: Record<string, unknown>;

  constructor(code: DomainErrorCode, message: string, details?: Record<string, unknown>) {
    super(message);
    this.name = 'DomainError';
    this.code = code;
    this.status = HTTP_STATUS[code];
    this.details = details;
  }
}

export const isDomainError = (e: unknown): e is DomainError =>
  e instanceof DomainError || (typeof e === 'object' && e !== null && (e as { name?: string }).name === 'DomainError');

export function errorMessage(e: unknown): string {
  if (isDomainError(e)) return e.message;
  if (e instanceof Error && e.message) return e.message;
  return 'Algo deu errado. Tente novamente.';
}

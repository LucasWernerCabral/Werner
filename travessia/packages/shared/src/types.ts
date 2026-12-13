import type { CurrencyCode, Money } from './money';

// ───────────────────────── Catálogo ─────────────────────────

export const EXCHANGE_TYPES = [
  { id: 'idiomas', label: 'Idiomas' },
  { id: 'trabalho_estudo', label: 'Trabalho e estudo' },
  { id: 'high_school', label: 'High school' },
  { id: 'graduacao', label: 'Graduação' },
  { id: 'pos', label: 'Pós-graduação' },
  { id: 'ferias', label: 'Férias' },
] as const;
export type ExchangeType = (typeof EXCHANGE_TYPES)[number]['id'];

export const exchangeTypeLabel = (t: ExchangeType): string =>
  EXCHANGE_TYPES.find((x) => x.id === t)?.label ?? t;

export interface Country {
  code: string;
  name: string;
  currency: CurrencyCode;
  flag: string;
}

export type ArtKind = 'skyline' | 'hills' | 'coast' | 'harbour';

export interface ArtSpec {
  kind: ArtKind;
  sky: [string, string];
  sun: string;
  layers: [string, string, string];
}

export interface City {
  id: string;
  countryCode: string;
  name: string;
  timezone: string;
  airport: string;
  tagline: string;
  art: ArtSpec;
  /** Custo de vida semanal estimado (demonstrativo), usado para sugerir valor de câmbio. */
  weeklyLiving: Money;
  popular: boolean;
}

export type PartnerCategory =
  | 'school'
  | 'financial'
  | 'fx'
  | 'airline'
  | 'telecom'
  | 'insurance'
  | 'transfer'
  | 'visa';

export type PartnerStatus = 'pending' | 'approved' | 'blocked';

export interface Partner {
  id: string;
  name: string;
  legalName: string;
  taxId: string;
  category: PartnerCategory;
  status: PartnerStatus;
  country: string;
  /** Comissão contratual em pontos-base (1200 = 12%). */
  commissionBps: number;
}

export interface CancellationPolicy {
  id: string;
  title: string;
  summary: string;
  rules: { daysBefore: number; refundPercent: number }[];
}

export interface School {
  id: string;
  partnerId: string;
  cityId: string;
  name: string;
  monogram: string;
  color: string;
  description: string;
  address: string;
  founded: number;
  studentsPerClass: number;
  nationalities: number;
  included: string[];
  accreditations: string[];
  featured: boolean;
  policyId: string;
}

export interface PriceBand {
  fromWeeks: number;
  toWeeks: number;
  weekly: Money;
}

export interface StartDate {
  id: string;
  /** ISO yyyy-mm-dd */
  date: string;
  seats: number;
}

export type Schedule = 'manhã' | 'tarde' | 'integral' | 'noite';

export interface Course {
  id: string;
  schoolId: string;
  name: string;
  type: ExchangeType;
  language: 'Inglês' | 'Português';
  lessonsPerWeek: number;
  hoursPerWeek: number;
  minLevel: string;
  minWeeks: number;
  maxWeeks: number;
  schedule: Schedule;
  description: string;
  highlights: string[];
  workRights: boolean;
  prices: PriceBand[];
  startDates: StartDate[];
}

export type AccommodationType = 'homestay' | 'residence' | 'apartment';

export const ACCOMMODATION_LABEL: Record<AccommodationType, string> = {
  homestay: 'Casa de família',
  residence: 'Residência estudantil',
  apartment: 'Apartamento compartilhado',
};

export interface Accommodation {
  id: string;
  schoolId: string;
  type: AccommodationType;
  name: string;
  room: 'individual' | 'compartilhado';
  meals: string;
  weekly: Money;
  distanceMin: number;
  placementFee: Money;
}

export interface SchoolFee {
  id: string;
  schoolId: string;
  label: string;
  amount: Money;
  per: 'once' | 'week';
  mandatory: boolean;
}

export type OfferCategory = 'fx' | 'telecom' | 'insurance' | 'transfer' | 'visa';

export interface FxOfferDetails {
  product: 'cartao' | 'especie' | 'remessa';
  /** Acréscimo sobre a taxa de referência em pontos-base. */
  spreadBps: number;
  feeBRL: number;
  deliveryDays: number;
}

export interface TelecomOfferDetails {
  kind: 'esim' | 'chip';
  /** 0 = ilimitado */
  dataGB: number;
  days: number;
  calls: boolean;
  shippingDays: number;
}

export interface ServiceOffer {
  id: string;
  partnerId: string;
  category: OfferCategory;
  title: string;
  description: string;
  /** Códigos de país atendidos; '*' = todos. */
  countries: string[];
  /** Preço fixo (telefonia, transfer, visto) ou semanal (seguro). Câmbio não tem preço fixo. */
  price?: Money;
  per?: 'once' | 'week';
  fx?: FxOfferDetails;
  telecom?: TelecomOfferDetails;
  policyId: string;
  active: boolean;
}

export interface Lender {
  partnerId: string;
  name: string;
  /** Taxa mensal (decimal) por faixa de prazo. */
  rates: { maxInstallments: number; monthlyRate: number }[];
  minInstallments: number;
  maxInstallments: number;
  /** Tarifa de cadastro em centavos (incluída no CET). */
  tacBRL: number;
  minDownPct: number;
  maxAmountBRL: number;
  /** Comprometimento máximo da renda informada (regra fictícia da simulação). */
  maxIncomeCommitment: number;
}

export interface Airline {
  code: string;
  name: string;
  partnerId: string;
  /** Programa de fidelidade com resgate integrado ao app (por parceria). */
  programId?: string;
}

/**
 * Programa de fidelidade parceiro. O resgate usa SEMPRE as milhas do próprio cliente,
 * na conta dele, por integração contratada com o programa. A plataforma não compra nem vende milhas.
 */
export interface LoyaltyProgram {
  id: string;
  name: string;
  airlineCode: string;
  partnerId: string;
}

export type FlightPaymentMode = 'cash' | 'miles' | 'mixed';

export const FLIGHT_PAYMENT_LABEL: Record<FlightPaymentMode, string> = {
  cash: 'Em reais',
  miles: 'Com milhas',
  mixed: 'Milhas + reais',
};

/** Preço da passagem em milhas (total para todos os passageiros). */
export interface FlightMilesOffer {
  programId: string;
  programName: string;
  /** Resgate integral: milhas + taxas de embarque em reais. */
  fullMiles: number;
  taxesBRL: number;
  /** Milhas + dinheiro: parte em milhas, o restante (com as taxas) em reais. */
  mixedMiles: number;
  mixedCashBRL: number;
}

export interface Airport {
  code: string;
  city: string;
  country: string;
  name: string;
}

// ───────────────────────── Usuário ─────────────────────────

export type Role = 'student' | 'partner' | 'admin';

export interface Consent {
  kind: 'terms' | 'privacy' | 'marketing';
  version: string;
  granted: boolean;
  at: string;
}

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  role: Role;
  phone?: string;
  countryOfOrigin: string;
  homeAirport?: string;
  interests: ExchangeType[];
  preferredCityIds: string[];
  consents: Consent[];
  onboardingDone: boolean;
  createdAt: string;
}

// ───────────────────────── Planejamento ─────────────────────────

export const BUILDER_STEPS = [
  { id: 'destino', label: 'Destino', optional: false },
  { id: 'curso', label: 'Escola e curso', optional: false },
  { id: 'hospedagem', label: 'Hospedagem', optional: true },
  { id: 'passagens', label: 'Passagens', optional: true },
  { id: 'cambio', label: 'Câmbio', optional: true },
  { id: 'telefonia', label: 'Telefonia', optional: true },
  { id: 'extras', label: 'Extras', optional: true },
] as const;
export type StepId = (typeof BUILDER_STEPS)[number]['id'];

export interface FlightSearchParams {
  origin: string;
  destination: string;
  departDate: string;
  returnDate?: string;
  passengers: number;
}

export interface FlightSegment {
  from: string;
  to: string;
  departAt: string;
  arriveAt: string;
  flightNumber: string;
}

export interface FlightLeg {
  segments: FlightSegment[];
  durationMin: number;
  stops: number;
}

export type PaymentOption = 'pix' | 'card' | 'miles';

export interface FlightOffer {
  id: string;
  airlineCode: string;
  airlineName: string;
  partnerId: string;
  outbound: FlightLeg;
  inbound?: FlightLeg;
  passengers: number;
  baggageIncluded: boolean;
  fareClass: 'Econômica' | 'Econômica Plus';
  totalBRL: number;
  miles?: FlightMilesOffer;
  paymentOptions: PaymentOption[];
  quotedAt: string;
  expiresAt: string;
  isDemo: true;
}

export interface PlanSelections {
  countryCode?: string;
  cityId?: string;
  type?: ExchangeType;
  /** yyyy-mm */
  startMonth?: string;
  weeks?: number;
  courseId?: string;
  startDateId?: string;
  accommodationId?: string;
  flight?: FlightOffer;
  flightSearch?: FlightSearchParams;
  /** Como a passagem será paga; escolhido ao selecionar o voo. */
  flightPayment?: FlightPaymentMode;
  fx?: { offerId: string; foreignAmount: number; quotedAt: string };
  telecomOfferId?: string;
  addonIds: string[];
  skipped: StepId[];
}

export type PlanItemKind = 'course' | 'accommodation' | 'fee' | 'flight' | 'fx' | 'telecom' | 'addon';

export interface PlanItemMiles {
  programId: string;
  programName: string;
  amount: number;
  mode: 'miles' | 'mixed';
}

export interface PlanItem {
  id: string;
  kind: PlanItemKind;
  step: StepId;
  title: string;
  detail: string;
  partnerId: string;
  partnerName: string;
  /** Valor na moeda original do fornecedor. */
  original: Money;
  /** Reais por unidade usados na conversão (1 para BRL). */
  fxRate: number;
  /** Parte em reais (no resgate com milhas, só taxas ou o complemento em dinheiro). */
  totalBRL: number;
  miles?: PlanItemMiles;
  expiresAt?: string;
  policyId?: string;
}

export type PlanStatus = 'draft' | 'ready' | 'ordered' | 'archived';

export interface Plan {
  id: string;
  userId: string;
  name: string;
  status: PlanStatus;
  selections: PlanSelections;
  items: PlanItem[];
  totalBRL: number;
  pricedAt: string;
  createdAt: string;
  updatedAt: string;
  orderId?: string;
}

// ───────────────────────── Financiamento ─────────────────────────

export type FinancingStatus =
  | 'draft'
  | 'submitted'
  | 'in_analysis'
  | 'approved'
  | 'rejected'
  | 'cancelled'
  | 'expired';

export const FINANCING_STATUS_LABEL: Record<FinancingStatus, string> = {
  draft: 'Rascunho',
  submitted: 'Enviada',
  in_analysis: 'Em análise',
  approved: 'Aprovada',
  rejected: 'Recusada',
  cancelled: 'Cancelada',
  expired: 'Expirada',
};

export interface FinancingProposal {
  id: string;
  lenderId: string;
  lenderName: string;
  eligible: boolean;
  ineligibleReason?: string;
  installments: number;
  monthlyRate: number;
  installmentBRL: number;
  tacBRL: number;
  financedBRL: number;
  totalPaidBRL: number;
  cetMonthly: number;
  cetAnnual: number;
  isDemo: true;
}

export interface FinancingEvent {
  status: FinancingStatus;
  at: string;
  note: string;
}

export interface FinancingRequest {
  id: string;
  userId: string;
  planId: string;
  planName: string;
  totalBRL: number;
  downBRL: number;
  installments: number;
  declaredIncomeBRL: number;
  cpfMasked: string;
  proposals: FinancingProposal[];
  chosenProposalId?: string;
  status: FinancingStatus;
  events: FinancingEvent[];
  createdAt: string;
  submittedAt?: string;
  isDemo: true;
}

// ───────────────────────── Pedidos ─────────────────────────

export type PaymentMethod = 'pix' | 'card' | 'financing';

export const PAYMENT_METHOD_LABEL: Record<PaymentMethod, string> = {
  pix: 'PIX',
  card: 'Cartão de crédito',
  financing: 'Financiamento',
};

export type PaymentStatus = 'pending' | 'authorized' | 'failed' | 'partially_refunded' | 'refunded';

export interface PaymentSplit {
  recipientId: string;
  recipientName: string;
  role: 'supplier' | 'platform';
  amountBRL: number;
}

export interface Payment {
  id: string;
  provider: 'sandbox';
  method: PaymentMethod;
  status: PaymentStatus;
  /** Valor cobrado agora (no financiamento, só a entrada). */
  chargeBRL: number;
  financedBRL: number;
  /** Instituição que pagou a parte financiada (o estorno dessa parte volta para ela). */
  lenderId?: string;
  lenderName?: string;
  pixCode?: string;
  createdAt: string;
  authorizedAt?: string;
  splits: PaymentSplit[];
  isTest: true;
}

export type OrderStatus = 'pending_payment' | 'paid' | 'partially_refunded' | 'refunded' | 'cancelled';
export type SupplierStatus = 'pending' | 'confirmed' | 'cancelled';

/**
 * Custódia do valor de cada item no provedor de pagamento (subconta da plataforma).
 * held: retido até a regra de liberação · released: repassado ao fornecedor (e comissão à plataforma)
 * refunded: devolvido integralmente ao cliente.
 */
export type EscrowStatus = 'awaiting_payment' | 'held' | 'released' | 'refunded';

export interface OrderItemEscrow {
  status: EscrowStatus;
  /** Quando o repasse fica liberado (definido na confirmação do pagamento). */
  releaseAt?: string;
  /** Regra de liberação em linguagem simples. */
  rule: string;
  releasedAt?: string;
  /** Total já estornado deste item. */
  refundedBRL: number;
  /** Pedido de estorno em aberto ou concluído para este item. */
  refundId?: string;
}

export interface OrderItem {
  id: string;
  planItemId: string;
  kind: PlanItemKind;
  title: string;
  detail: string;
  partnerId: string;
  partnerName: string;
  totalBRL: number;
  commissionBps: number;
  commissionBRL: number;
  supplierBRL: number;
  supplierStatus: SupplierStatus;
  policyId?: string;
  /** Data de referência do serviço (início do curso, embarque, entrega do câmbio). */
  serviceDate?: string;
  escrow: OrderItemEscrow;
  miles?: OrderItemMiles;
}

export interface OrderItemMiles extends PlanItemMiles {
  accountMasked: string;
  /** reserved: aguardando a emissão; debited: milhas debitadas pelo programa. */
  status: 'reserved' | 'debited' | 'refunded';
}

export type RefundReason = 'arrependimento' | 'desistencia' | 'mudanca_datas' | 'visto_negado' | 'problema_fornecedor' | 'outro';

export const REFUND_REASON_LABEL: Record<RefundReason, string> = {
  arrependimento: 'Desisti da compra (até 7 dias)',
  desistencia: 'Não vou mais viajar',
  mudanca_datas: 'Mudança de datas',
  visto_negado: 'Visto negado',
  problema_fornecedor: 'Problema com o fornecedor',
  outro: 'Outro motivo',
};

/** requested: em análise pelo SAC · approved: aprovado, em processamento no provedor · paid: estornado · rejected: recusado. */
export type RefundStatus = 'requested' | 'approved' | 'paid' | 'rejected';

export const REFUND_STATUS_LABEL: Record<RefundStatus, string> = {
  requested: 'Em análise',
  approved: 'Em processamento',
  paid: 'Estornado',
  rejected: 'Recusado',
};

export interface RefundLine {
  orderItemId: string;
  title: string;
  partnerName: string;
  totalBRL: number;
  percent: number;
  refundBRL: number;
  /** Regra aplicada, em linguagem simples. */
  rule: string;
  milesBack?: number;
}

export interface Refund {
  id: string;
  orderId: string;
  status: RefundStatus;
  reason: RefundReason;
  note?: string;
  lines: RefundLine[];
  amountBRL: number;
  /** Parte que volta ao meio de pagamento do cliente (PIX ou cartão). */
  toCustomerBRL: number;
  /** Parte financiada que volta à instituição e abate o saldo devedor. */
  toLenderBRL: number;
  method: PaymentMethod;
  milesReturned: number;
  requestedAt: string;
  approvedAt?: string;
  completedAt?: string;
  /** Protocolo do SAC quando o pedido vai para análise. */
  ticketProtocol?: string;
  isTest: true;
}

/** Lançamento contábil imutável: dinheiro que sai de uma conta e entra em outra. */
export type LedgerKind = 'charge' | 'release' | 'refund' | 'reversal';

export interface LedgerEntry {
  id: string;
  /** Lançamentos de uma mesma operação compartilham o txId. */
  txId: string;
  orderId: string;
  orderItemId?: string;
  kind: LedgerKind;
  /** Contas: customer, lender:<id>, custody, supplier:<id>, platform. */
  from: string;
  to: string;
  amountBRL: number;
  at: string;
}

export interface Order {
  id: string;
  code: string;
  userId: string;
  planId: string;
  planName: string;
  status: OrderStatus;
  items: OrderItem[];
  totalBRL: number;
  payment: Payment;
  financingRequestId?: string;
  termsVersion: string;
  acceptedAt: string;
  createdAt: string;
  /** Chave enviada pelo app para evitar pedido duplicado em toques repetidos ou reenvio. */
  idempotencyKey?: string;
  refunds: Refund[];
  ledger: LedgerEntry[];
  cancelledAt?: string;
  isTest: true;
}

export interface Favorite {
  userId: string;
  kind: 'school' | 'course' | 'city';
  refId: string;
  at: string;
}

export interface SearchEntry {
  id: string;
  userId: string;
  label: string;
  filters: SearchFilters;
  at: string;
}

export interface SearchFilters {
  text?: string;
  countryCode?: string;
  cityId?: string;
  type?: ExchangeType;
  weeks?: number;
  maxWeeklyBRL?: number;
  withAccommodation?: boolean;
  sort?: 'price' | 'name';
}

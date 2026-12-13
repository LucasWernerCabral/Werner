/**
 * Simulação DEMONSTRATIVA de financiamento.
 * Nenhuma consulta de crédito é feita; propostas e decisões são fictícias e geradas por regras simples.
 * A aprovação real é sempre da instituição financeira (adaptador `CreditProvider`).
 */
import { DomainError } from './errors';
import { hashString } from './random';
import type { FinancingEvent, FinancingProposal, FinancingRequest, Lender } from './types';

export const INSTALLMENT_OPTIONS = [6, 12, 18, 24, 36, 48, 60] as const;

/**
 * Limites da plataforma para exibir propostas de crédito (valem para todos os parceiros e sistemas).
 * - CET de no máximo 36% ao ano, com tarifas: exigência da App Store (diretriz 3.2.2(ix)) e boa prática de proteção ao consumidor.
 * - Nada de quitação total em 60 dias ou menos (App Store 3.2.2(ix) e política de empréstimos pessoais do Google Play):
 *   o prazo mínimo exibido é de 3 parcelas mensais.
 * Em produção, a conferência usa o CET oficial informado pela instituição (com IOF).
 */
export const FINANCING_POLICY = { maxCetAnnual: 0.36, minInstallments: 3 } as const;

/** Atrasos da resposta fictícia, em segundos (para acompanhar o status na demonstração). */
export const DEMO_DECISION_DELAY = { analysisAfterSec: 15, decisionAfterSec: 45 } as const;

/** Parcela pela Tabela Price, em centavos. */
export function pmt(principal: number, monthlyRate: number, n: number): number {
  if (n <= 0) throw new Error('Número de parcelas inválido');
  if (monthlyRate === 0) return Math.ceil(principal / n);
  const factor = monthlyRate / (1 - Math.pow(1 + monthlyRate, -n));
  return Math.round(principal * factor);
}

/**
 * Taxa mensal que iguala o valor recebido ao fluxo de parcelas (TIR por bisseção).
 * É a base do Custo Efetivo Total demonstrativo (sem IOF).
 */
export function effectiveMonthlyRate(received: number, installment: number, n: number): number {
  if (installment * n <= received) return 0;
  let low = 0;
  let high = 1;
  for (let i = 0; i < 200; i++) {
    const mid = (low + high) / 2;
    let pv = 0;
    for (let k = 1; k <= n; k++) pv += installment / Math.pow(1 + mid, k);
    if (pv > received) low = mid;
    else high = mid;
  }
  return (low + high) / 2;
}

export const annualize = (monthly: number) => Math.pow(1 + monthly, 12) - 1;

export function lenderRate(lender: Lender, installments: number): number | undefined {
  return [...lender.rates].sort((a, b) => a.maxInstallments - b.maxInstallments).find((r) => installments <= r.maxInstallments)
    ?.monthlyRate;
}

export interface SimulationInput {
  totalBRL: number;
  downBRL: number;
  installments: number;
}

export function validateSimulation({ totalBRL, downBRL, installments }: SimulationInput): void {
  if (totalBRL <= 0) throw new DomainError('VALIDATION', 'O pacote ainda não tem valor para financiar.');
  if (downBRL < 0) throw new DomainError('VALIDATION', 'A entrada não pode ser negativa.');
  if (downBRL >= totalBRL) throw new DomainError('VALIDATION', 'A entrada precisa ser menor que o valor total.');
  if (!Number.isInteger(installments) || installments < 1 || installments > 60) {
    throw new DomainError('VALIDATION', 'Escolha de 1 a 60 parcelas.');
  }
}

export function simulateFinancing(input: SimulationInput, lenders: Lender[]): FinancingProposal[] {
  validateSimulation(input);
  const financedBRL = input.totalBRL - input.downBRL;
  const downPct = input.downBRL / input.totalBRL;
  const proposals = lenders.map((lender): FinancingProposal => {
    const base = {
      id: `prop_${hashString(`${lender.partnerId}|${input.totalBRL}|${input.downBRL}|${input.installments}`).toString(36)}`,
      lenderId: lender.partnerId,
      lenderName: lender.name,
      installments: input.installments,
      tacBRL: lender.tacBRL,
      financedBRL,
      isDemo: true as const,
    };
    const rate = lenderRate(lender, input.installments);
    const reasons: string[] = [];
    if (input.installments < lender.minInstallments || input.installments > lender.maxInstallments || rate === undefined) {
      reasons.push(`Prazo de ${lender.minInstallments} a ${lender.maxInstallments} parcelas`);
    }
    if (downPct + 1e-9 < lender.minDownPct) reasons.push(`Entrada mínima de ${Math.round(lender.minDownPct * 100)}%`);
    if (financedBRL > lender.maxAmountBRL) reasons.push('Valor acima do limite da instituição');

    const monthlyRate = rate ?? 0;
    const principal = financedBRL + lender.tacBRL;
    const installmentBRL = pmt(principal, monthlyRate, input.installments);
    const totalPaidBRL = installmentBRL * input.installments;
    const cetMonthly = effectiveMonthlyRate(financedBRL, installmentBRL, input.installments);
    const cetAnnual = annualize(cetMonthly);
    if (input.installments < FINANCING_POLICY.minInstallments) reasons.push(`Prazo mínimo de ${FINANCING_POLICY.minInstallments} parcelas`);
    if (reasons.length === 0 && cetAnnual > FINANCING_POLICY.maxCetAnnual + 1e-9) {
      reasons.push(`CET acima de ${Math.round(FINANCING_POLICY.maxCetAnnual * 100)}% ao ano, limite da Travessia`);
    }
    return {
      ...base,
      eligible: reasons.length === 0,
      ineligibleReason: reasons.length ? reasons.join(' · ') : undefined,
      monthlyRate,
      installmentBRL,
      totalPaidBRL,
      cetMonthly,
      cetAnnual,
    };
  });
  return proposals.sort((a, b) =>
    a.eligible === b.eligible ? a.totalPaidBRL - b.totalPaidBRL : a.eligible ? -1 : 1,
  );
}

/** Valida CPF pelos dígitos verificadores. */
export function isValidCPF(input: string): boolean {
  const cpf = input.replace(/\D/g, '');
  if (cpf.length !== 11 || /^(\d)\1{10}$/.test(cpf)) return false;
  const digit = (len: number) => {
    let total = 0;
    for (let i = 0; i < len; i++) total += Number(cpf[i]) * (len + 1 - i);
    const rest = (total * 10) % 11;
    return rest === 10 ? 0 : rest;
  };
  return digit(9) === Number(cpf[9]) && digit(10) === Number(cpf[10]);
}

/** Guarda só o necessário: ***.456.789-** */
export function maskCPF(input: string): string {
  const cpf = input.replace(/\D/g, '');
  return `***.${cpf.slice(3, 6)}.${cpf.slice(6, 9)}-**`;
}

/**
 * Avança o status da solicitação demonstrativa conforme o tempo passa:
 * enviada → em análise → aprovada/recusada pela regra fictícia de comprometimento de renda.
 */
export function resolveDemoFinancing(request: FinancingRequest, lenders: Lender[], now: Date): FinancingRequest {
  if (!request.submittedAt || !['submitted', 'in_analysis'].includes(request.status)) return request;
  const elapsed = (now.getTime() - new Date(request.submittedAt).getTime()) / 1000;
  const events: FinancingEvent[] = [...request.events];
  let status = request.status;
  const at = (sec: number) => new Date(new Date(request.submittedAt as string).getTime() + sec * 1000).toISOString();

  if (status === 'submitted' && elapsed >= DEMO_DECISION_DELAY.analysisAfterSec) {
    status = 'in_analysis';
    events.push({ status, at: at(DEMO_DECISION_DELAY.analysisAfterSec), note: 'A instituição recebeu a solicitação e iniciou a análise (simulação).' });
  }
  if (status === 'in_analysis' && elapsed >= DEMO_DECISION_DELAY.decisionAfterSec) {
    const proposal = request.proposals.find((p) => p.id === request.chosenProposalId);
    const lender = lenders.find((l) => l.partnerId === proposal?.lenderId);
    const limit = lender ? Math.round(request.declaredIncomeBRL * lender.maxIncomeCommitment) : 0;
    const approved = Boolean(proposal && lender && proposal.installmentBRL <= limit);
    status = approved ? 'approved' : 'rejected';
    events.push({
      status,
      at: at(DEMO_DECISION_DELAY.decisionAfterSec),
      note: approved
        ? 'Resposta fictícia: aprovada pela regra de demonstração. Em produção, a decisão é da instituição financeira.'
        : `Resposta fictícia: recusada porque a parcela passa de ${Math.round((lender?.maxIncomeCommitment ?? 0) * 100)}% da renda informada.`,
    });
  }
  return status === request.status ? request : { ...request, status, events };
}

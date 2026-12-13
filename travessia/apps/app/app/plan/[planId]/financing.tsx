import { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import {
  INSTALLMENT_OPTIONS,
  fieldErrors,
  financingSubmitSchema,
  formatMoney,
  formatPercent,
  parseMoneyInput,
  type FinancingProposal,
  FINANCING_POLICY,
} from '@travessia/shared';
import {
  Badge,
  Button,
  Card,
  Checkbox,
  Chip,
  DemoBadge,
  Divider,
  ErrorState,
  Field,
  LoadingState,
  Notice,
  RadioCard,
  Row,
  Screen,
  ScreenHeader,
  Section,
  SkeletonList,
  Text,
} from '../../../src/components';
import { repo } from '../../../src/data';
import { useAction, useAsync } from '../../../src/lib/hooks';
import { useRequireAuth } from '../../../src/lib/session';
import { colors, space } from '../../../src/theme';

function maskCpf(text: string) {
  const d = text.replace(/\D/g, '').slice(0, 11);
  return d
    .replace(/^(\d{3})(\d)/, '$1.$2')
    .replace(/^(\d{3})\.(\d{3})(\d)/, '$1.$2.$3')
    .replace(/\.(\d{3})(\d{1,2})$/, '.$1-$2');
}

const reais = (cents: number) => (cents / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default function FinancingScreen() {
  const { planId } = useLocalSearchParams<{ planId: string }>();
  const user = useRequireAuth();
  const plan = useAsync(() => repo.plans.get(planId), [planId], { enabled: !!user });
  const total = plan.data?.plan.totalBRL ?? 0;

  const [downText, setDownText] = useState('');
  const [installments, setInstallments] = useState<number>(24);
  const [proposals, setProposals] = useState<FinancingProposal[] | null>(null);
  const [chosen, setChosen] = useState<string | null>(null);
  const [income, setIncome] = useState('');
  const [cpf, setCpf] = useState('');
  const [consent, setConsent] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (total && !downText) setDownText(reais(Math.round(total * 0.2)));
  }, [total]); // eslint-disable-line react-hooks/exhaustive-deps

  const downBRL = parseMoneyInput(downText) ?? 0;
  const financed = Math.max(0, total - downBRL);

  // Mudou entrada ou prazo: propostas anteriores deixam de valer.
  useEffect(() => {
    setProposals(null);
    setChosen(null);
  }, [downBRL, installments]);

  const simulate = useAction(async () => {
    const list = await repo.financing.simulate(planId, { downBRL, installments });
    setProposals(list);
    setChosen(list.find((p) => p.eligible)?.id ?? null);
  });

  const submit = useAction(async () => {
    const input = {
      downBRL,
      installments,
      proposalId: chosen ?? '',
      declaredIncomeBRL: parseMoneyInput(income) ?? 0,
      cpf,
      consent,
    };
    const parsed = financingSubmitSchema.safeParse(input);
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      return;
    }
    setErrors({});
    const request = await repo.financing.submit(planId, parsed.data);
    router.replace(`/financing/${request.id}`);
  });

  const best = useMemo(() => proposals?.find((p) => p.eligible), [proposals]);

  if (plan.loading && !plan.data) return <LoadingState />;
  if (plan.error || !plan.data) return <ErrorState message={plan.error ?? 'Planejamento não encontrado.'} onRetry={plan.reload} />;
  const chosenProposal = proposals?.find((p) => p.id === chosen);

  return (
    <Screen
      header={<ScreenHeader title="Financiamento" subtitle={plan.data.plan.name} back={`/plan/${planId}/summary`} />}
      footer={
        chosenProposal ? (
          <Button label="Enviar solicitação (simulação)" icon="bank" loading={submit.loading} onPress={() => void submit.run()} />
        ) : (
          <Button label="Ver propostas" icon="search" loading={simulate.loading} disabled={downBRL >= total || total === 0} onPress={() => void simulate.run()} />
        )
      }
    >
      <Notice tone="warning" icon="info" title="Simulação fictícia">
        Nenhuma consulta de crédito é feita. Taxas e respostas são demonstrativas; na versão real, a análise e a aprovação são sempre da instituição financeira.
      </Notice>

      <Card style={{ gap: space.sm }}>
        <Row label="Valor do pacote" value={formatMoney(total)} />
        <Row label="Entrada" value={formatMoney(Math.min(downBRL, total))} />
        <Divider spacing={4} />
        <Row label="Valor a financiar" value={formatMoney(financed)} strong />
      </Card>

      <Section title="Entrada">
        <Field
          value={downText}
          onChangeText={(t) => setDownText(t.replace(/[^\d.,]/g, ''))}
          prefix="R$"
          keyboardType="decimal-pad"
          error={downBRL >= total ? 'A entrada precisa ser menor que o valor do pacote.' : undefined}
        />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
          {[0, 0.1, 0.2, 0.3, 0.5].map((pct) => {
            const value = Math.round(total * pct);
            return <Chip key={pct} size="sm" label={pct === 0 ? 'Sem entrada' : `${pct * 100}%`} selected={downBRL === value} onPress={() => setDownText(reais(value))} />;
          })}
        </View>
      </Section>

      <Section title="Parcelas">
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
          {INSTALLMENT_OPTIONS.map((n) => (
            <Chip key={n} label={`${n}x`} selected={installments === n} onPress={() => setInstallments(n)} />
          ))}
        </View>
      </Section>

      {simulate.error ? <Notice tone="danger" icon="alert">{simulate.error}</Notice> : null}
      {simulate.loading && !proposals ? <SkeletonList count={3} height={130} /> : null}

      {proposals ? (
        <Section title="Propostas das instituições" subtitle="Ordenadas pelo menor valor total pago." action={<DemoBadge label="Fictícias" />}>
          <View style={{ gap: space.sm }}>
            <Text variant="caption" color={colors.textMuted}>
              {`Condições exibidas na Travessia: de ${FINANCING_POLICY.minInstallments} a 60 parcelas mensais e CET máximo de ${Math.round(FINANCING_POLICY.maxCetAnnual * 100)}% ao ano, já com tarifas. O vencimento da 1ª parcela é definido pela instituição no contrato.`}
            </Text>
            {proposals.map((p) => (
              <RadioCard
                key={p.id}
                selected={p.id === chosen}
                disabled={!p.eligible}
                onPress={() => setChosen(p.id)}
                title={p.lenderName}
                description={p.eligible ? `${p.installments}x de ${formatMoney(p.installmentBRL)}` : p.ineligibleReason}
                right={p.eligible && best?.id === p.id ? <Badge label="Menor custo" tone="success" /> : !p.eligible ? <Badge label="Indisponível" /> : null}
              >
                {p.eligible ? (
                  <View style={{ marginTop: space.sm, gap: 2 }}>
                    <Row label="Juros" value={`${formatPercent(p.monthlyRate)} a.m.`} />
                    <Row label="CET (sem IOF)" value={`${formatPercent(p.cetMonthly)} a.m. · ${formatPercent(p.cetAnnual, 1)} a.a.`} />
                    <Row label="Tarifa de cadastro" value={p.tacBRL ? formatMoney(p.tacBRL) : 'Isenta'} />
                    <Row label="Total pago" value={formatMoney(p.totalPaidBRL)} />
                  </View>
                ) : null}
              </RadioCard>
            ))}
          </View>
        </Section>
      ) : null}

      {chosenProposal ? (
        <Section title="Dados para a análise" subtitle="Só o necessário para a instituição avaliar o pedido.">
          <Card style={{ gap: space.md }}>
            <Field
              label="Renda mensal"
              value={income}
              onChangeText={(t) => setIncome(t.replace(/[^\d.,]/g, ''))}
              prefix="R$"
              keyboardType="decimal-pad"
              error={errors.declaredIncomeBRL}
              hint="Na simulação, a resposta considera a parcela em relação à renda informada."
            />
            <Field label="CPF" value={cpf} onChangeText={(t) => setCpf(maskCpf(t))} keyboardType="number-pad" placeholder="000.000.000-00" error={errors.cpf} hint="Guardamos só uma versão mascarada." />
            <Checkbox
              checked={consent}
              onChange={setConsent}
              label={`Autorizo o envio destes dados para ${chosenProposal.lenderName} avaliar o crédito`}
              description="Nesta demonstração nada é enviado: a resposta é gerada pelo próprio app."
              error={errors.consent}
            />
            {errors.proposalId ? <Text variant="caption" color={colors.danger}>{errors.proposalId}</Text> : null}
            {submit.error ? <Notice tone="danger" icon="alert">{submit.error}</Notice> : null}
          </Card>
        </Section>
      ) : null}
    </Screen>
  );
}

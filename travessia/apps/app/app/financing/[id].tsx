import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { FINANCING_STATUS_LABEL, formatDateTime, formatMoney, formatPercent, type FinancingStatus } from '@travessia/shared';
import {
  Button,
  Card,
  ConfirmDialog,
  DemoBadge,
  Divider,
  ErrorState,
  Icon,
  LoadingState,
  Notice,
  Row,
  Screen,
  ScreenHeader,
  Section,
  Text,
  useToast,
} from '../../src/components';
import { repo } from '../../src/data';
import { FinancingStatusBadge } from '../../src/features/cards';
import { useAction, useAsync, useInterval } from '../../src/lib/hooks';
import { useRequireAuth } from '../../src/lib/session';
import { colors, space } from '../../src/theme';

const FLOW: FinancingStatus[] = ['submitted', 'in_analysis', 'approved'];

export default function FinancingStatusScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const user = useRequireAuth();
  const toast = useToast();
  const request = useAsync(() => repo.financing.get(id), [id], { enabled: !!user });
  const [confirmCancel, setConfirmCancel] = useState(false);
  const pending = request.data?.status === 'submitted' || request.data?.status === 'in_analysis';

  useInterval(() => {
    repo.financing.get(id).then((r) => request.setData(r)).catch(() => undefined);
  }, 4000, pending);

  const cancel = useAction(async () => {
    request.setData(await repo.financing.cancel(id));
    setConfirmCancel(false);
    toast('Solicitação cancelada', 'success');
  });

  if (request.loading && !request.data) return <LoadingState />;
  if (request.error || !request.data) return <ErrorState message={request.error ?? 'Solicitação não encontrada.'} onRetry={request.reload} />;

  const r = request.data;
  const p = r.proposals.find((x) => x.id === r.chosenProposalId);
  const reached = (s: FinancingStatus) => r.events.some((e) => e.status === s);

  return (
    <Screen
      header={<ScreenHeader title="Solicitação de crédito" subtitle={r.planName} back="/trip" />}
      footer={
        r.status === 'approved' ? (
          <Button label="Contratar com este financiamento" iconRight="arrowRight" onPress={() => router.push(`/plan/${r.planId}/checkout?financing=${r.id}`)} />
        ) : r.status === 'rejected' || r.status === 'cancelled' ? (
          <Button label="Simular outra proposta" variant="secondary" onPress={() => router.push(`/plan/${r.planId}/financing`)} />
        ) : undefined
      }
    >
      <Card style={{ gap: space.md }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
          <View style={styles.bankIcon}>
            <Icon name="bank" color={colors.primary} />
          </View>
          <View style={{ flex: 1 }}>
            <Text variant="h3">{p?.lenderName ?? 'Instituição'}</Text>
            <Text variant="caption" color={colors.textMuted}>
              Enviada em {formatDateTime(r.createdAt)}
            </Text>
          </View>
          <FinancingStatusBadge status={r.status} />
        </View>
        <Divider />
        <Row label="Valor do pacote" value={formatMoney(r.totalBRL)} />
        <Row label="Entrada" value={formatMoney(r.downBRL)} />
        {p ? (
          <>
            <Row label="Parcelas" value={`${p.installments}x de ${formatMoney(p.installmentBRL)}`} strong />
            <Row label="Juros / CET (sem IOF)" value={`${formatPercent(p.monthlyRate)} a.m. / ${formatPercent(p.cetAnnual, 1)} a.a.`} />
            <Row label="Total pago" value={formatMoney(p.totalPaidBRL)} />
          </>
        ) : null}
        <Row label="CPF" value={r.cpfMasked} muted />
        <DemoBadge label="Simulação fictícia" />
      </Card>

      {pending ? (
        <Notice tone="primary" icon="clock" title="Aguardando a instituição">
          Esta tela atualiza sozinha. Na demonstração, a resposta chega em menos de um minuto.
        </Notice>
      ) : null}
      {r.status === 'approved' ? (
        <Notice tone="success" icon="checkCircle" title="Crédito aprovado (simulação)">
          Você pode contratar o pacote usando este financiamento; a entrada é paga no checkout.
        </Notice>
      ) : null}
      {r.status === 'rejected' ? (
        <Notice tone="danger" icon="alert" title="Crédito não aprovado (simulação)">
          {r.events.at(-1)?.note ?? 'Tente outra instituição, outro prazo ou uma entrada maior.'}
        </Notice>
      ) : null}

      <Section title="Andamento">
        <View style={{ gap: 0 }}>
          {[...FLOW, ...(r.status === 'rejected' || r.status === 'cancelled' ? [r.status] : [])]
            .filter((s, i, list) => !(s === 'approved' && list.includes('rejected')) && !(s === 'approved' && list.includes('cancelled')))
            .map((s, i, list) => {
              const event = r.events.find((e) => e.status === s);
              const done = reached(s);
              const isLast = i === list.length - 1;
              const color = s === 'rejected' || s === 'cancelled' ? colors.danger : done ? colors.accent : colors.borderStrong;
              return (
                <View key={s} style={styles.step}>
                  <View style={{ alignItems: 'center' }}>
                    <View style={[styles.dot, { borderColor: color, backgroundColor: done ? color : colors.white }]}>
                      {done ? <Icon name={s === 'rejected' || s === 'cancelled' ? 'x' : 'check'} size={12} color={colors.white} strokeWidth={3} /> : null}
                    </View>
                    {!isLast ? <View style={[styles.line, { backgroundColor: done ? colors.accent : colors.border }]} /> : null}
                  </View>
                  <View style={{ flex: 1, paddingBottom: space.lg, gap: 2 }}>
                    <Text variant="bodyStrong" color={done ? colors.text : colors.textSubtle}>
                      {FINANCING_STATUS_LABEL[s]}
                    </Text>
                    {event ? (
                      <>
                        <Text variant="caption" color={colors.textSubtle}>
                          {formatDateTime(event.at)}
                        </Text>
                        <Text variant="small" color={colors.textMuted}>
                          {event.note}
                        </Text>
                      </>
                    ) : null}
                  </View>
                </View>
              );
            })}
        </View>
      </Section>

      {['submitted', 'in_analysis', 'approved'].includes(r.status) ? (
        <Button label="Cancelar solicitação" variant="ghost" icon="x" onPress={() => setConfirmCancel(true)} />
      ) : null}
      <ConfirmDialog
        visible={confirmCancel}
        title="Cancelar solicitação?"
        message="A instituição deixa de analisar o pedido. Você pode simular de novo quando quiser."
        confirmLabel="Cancelar pedido"
        danger
        loading={cancel.loading}
        onCancel={() => setConfirmCancel(false)}
        onConfirm={() => void cancel.run()}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  bankIcon: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
  step: { flexDirection: 'row', gap: space.md },
  dot: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  line: { width: 2, flex: 1, minHeight: 24 },
});

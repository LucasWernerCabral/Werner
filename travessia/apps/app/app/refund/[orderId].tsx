import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import {
  PAYMENT_METHOD_LABEL,
  REFUND_REASON_LABEL,
  formatMoney,
  type RefundQuoteLine,
  type RefundReason,
} from '@travessia/shared';
import {
  Badge,
  Button,
  Card,
  Checkbox,
  Chip,
  Divider,
  ErrorState,
  Field,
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
import { confirmIdentity } from '../../src/lib/confirm-identity';
import { useAction, useAsync } from '../../src/lib/hooks';
import { useRequireAuth } from '../../src/lib/session';
import { colors, space } from '../../src/theme';

const REASONS = Object.keys(REFUND_REASON_LABEL) as RefundReason[];

function percentTone(l: RefundQuoteLine) {
  if (!l.refundable) return 'neutral' as const;
  if (l.percent === 100) return 'success' as const;
  if (l.percent === 0) return 'danger' as const;
  return 'warning' as const;
}

export default function RefundScreen() {
  const { orderId } = useLocalSearchParams<{ orderId: string }>();
  const user = useRequireAuth();
  const toast = useToast();
  const data = useAsync(async () => {
    const [order, quote] = await Promise.all([repo.orders.get(orderId), repo.orders.refundQuote(orderId)]);
    return { order, quote };
  }, [orderId], { enabled: !!user });
  const [selected, setSelected] = useState<string[]>([]);
  const [reason, setReason] = useState<RefundReason | null>(null);
  const [note, setNote] = useState('');
  const [review, setReview] = useState(false);
  const [errors, setErrors] = useState<{ reason?: string; items?: string; note?: string }>({});

  const chosen = useMemo(() => (data.data?.quote ?? []).filter((l) => selected.includes(l.orderItemId)), [data.data, selected]);
  const auto = chosen.filter((l) => l.refundBRL > 0);
  const zero = chosen.filter((l) => l.refundBRL === 0);
  const total = auto.reduce((a, l) => a + l.refundBRL, 0);
  const miles = auto.reduce((a, l) => a + (l.milesBack ?? 0), 0);

  const submit = useAction(async () => {
    const next: typeof errors = {};
    if (!chosen.length) next.items = 'Escolha ao menos um item.';
    if (!reason) next.reason = 'Escolha o motivo.';
    if (zero.length && review && note.trim().length < 10) next.note = 'Conte o que aconteceu (mínimo de 10 caracteres) para o SAC analisar.';
    setErrors(next);
    if (Object.keys(next).length) return;
    const ok = await confirmIdentity('Confirme para pedir o estorno');
    if (!ok) return;
    const result = await repo.orders.requestRefund(orderId, {
      itemIds: chosen.filter((l) => l.refundBRL > 0 || review).map((l) => l.orderItemId),
      reason: reason as RefundReason,
      note: note.trim() || undefined,
      requestReview: zero.length > 0 && review,
    });
    const approved = result.refunds.find((r) => r.status === 'approved');
    const analysis = result.refunds.find((r) => r.status === 'requested');
    toast(
      approved && analysis
        ? `Estorno de ${formatMoney(approved.amountBRL)} aprovado e análise aberta (${analysis.ticketProtocol})`
        : approved
          ? `Estorno de ${formatMoney(approved.amountBRL)} aprovado`
          : `Análise aberta no SAC (${analysis?.ticketProtocol ?? ''})`,
      'success',
    );
    router.replace(`/order/${orderId}`);
  });

  if (data.loading && !data.data) return <LoadingState />;
  if (data.error || !data.data) return <ErrorState message={data.error ?? 'Pedido não encontrado.'} onRetry={data.reload} />;
  const { order, quote } = data.data;
  const pay = order.payment;
  const lenderShare = pay.financedBRL > 0 ? pay.financedBRL / order.totalBRL : 0;
  const toLender = Math.round(total * lenderShare);

  return (
    <Screen
      header={<ScreenHeader title="Cancelar e pedir estorno" subtitle={`Pedido ${order.code}`} back={`/order/${orderId}`} />}
      footer={
        <>
          <View style={{ flexDirection: 'row', alignItems: 'flex-end' }}>
            <View style={{ flex: 1 }}>
              <Text variant="caption" color={colors.textMuted}>
                Volta para você
              </Text>
              <Text variant="h2">{formatMoney(total)}</Text>
            </View>
            {zero.length && review ? (
              <Text variant="caption" color={colors.warning} align="right">
                + {zero.length} {zero.length === 1 ? 'item' : 'itens'} em análise
              </Text>
            ) : null}
          </View>
          <Button
            label={total === 0 && zero.length ? 'Enviar para análise' : 'Confirmar estorno'}
            icon="undo"
            loading={submit.loading}
            disabled={!chosen.length || (total === 0 && !review)}
            onPress={() => void submit.run()}
          />
        </>
      }
    >
      <Notice tone="primary" icon="shield">
        O valor volta sempre pelo mesmo meio de pagamento ({PAYMENT_METHOD_LABEL[pay.method]}). A Travessia nunca pede dados bancários para estorno.
      </Notice>

      <Section title="O que cancelar" subtitle="O valor de cada item segue a regra mostrada abaixo dele.">
        <View style={{ gap: space.sm }}>
          {quote.map((l) => {
            const on = selected.includes(l.orderItemId);
            return (
              <Card key={l.orderItemId} style={{ gap: space.xs, opacity: l.refundable ? 1 : 0.6 }}>
                {l.refundable ? (
                  <Checkbox
                    checked={on}
                    onChange={(v) => setSelected((cur) => (v ? [...cur, l.orderItemId] : cur.filter((x) => x !== l.orderItemId)))}
                    label={l.title}
                    description={l.partnerName}
                  />
                ) : (
                  <>
                    <Text variant="bodyStrong">{l.title}</Text>
                    <Text variant="caption" color={colors.textMuted}>
                      {l.blockedReason}
                    </Text>
                  </>
                )}
                {l.refundable ? (
                  <View style={{ gap: 4, paddingLeft: 34 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, flexWrap: 'wrap' }}>
                      <Badge label={`${l.percent}% · ${formatMoney(l.refundBRL)}`} tone={percentTone(l)} />
                      {l.milesBack ? <Badge label={`+ ${l.milesBack.toLocaleString('pt-BR')} milhas`} tone="primary" /> : null}
                    </View>
                    <Text variant="caption" color={colors.textSubtle}>
                      {l.rule}
                    </Text>
                  </View>
                ) : null}
              </Card>
            );
          })}
          {errors.items ? (
            <Text variant="caption" color={colors.danger}>
              {errors.items}
            </Text>
          ) : null}
        </View>
      </Section>

      <Section title="Motivo">
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
          {REASONS.map((r) => (
            <Chip key={r} label={REFUND_REASON_LABEL[r]} selected={reason === r} onPress={() => setReason(r)} />
          ))}
        </View>
        {errors.reason ? (
          <Text variant="caption" color={colors.danger}>
            {errors.reason}
          </Text>
        ) : null}
      </Section>

      {zero.length ? (
        <Notice tone="warning" icon="alert" title={`${zero.map((l) => l.title).join(', ')}: sem reembolso pela regra`}>
          Se houve algo fora do comum (visto negado, problema com o fornecedor), peça uma análise. O SAC responde em até 5 dias e o valor continua em custódia enquanto isso.
        </Notice>
      ) : null}
      {zero.length ? <Checkbox checked={review} onChange={setReview} label="Pedir análise do SAC para esses itens" /> : null}

      <Field
        label={zero.length && review ? 'Conte o que aconteceu' : 'Observação (opcional)'}
        value={note}
        onChangeText={setNote}
        multiline
        maxLength={1000}
        error={errors.note}
        placeholder="Ex.: o consulado negou o visto em 3 de dezembro."
      />

      {total > 0 ? (
        <Card style={{ gap: space.sm }}>
          <Text variant="bodyStrong">Para onde vai o dinheiro</Text>
          <Row label={pay.method === 'financing' ? 'Para você (meio da entrada)' : `Para você (${PAYMENT_METHOD_LABEL[pay.method]})`} value={formatMoney(total - toLender)} />
          {toLender ? <Row label={`Para ${pay.lenderName ?? 'a instituição'} (abate o financiamento)`} value={formatMoney(toLender)} /> : null}
          {miles ? <Row label="Milhas devolvidas" value={`${miles.toLocaleString('pt-BR')} milhas`} /> : null}
          <Divider spacing={space.xs} />
          <Text variant="caption" color={colors.textMuted}>
            PIX volta em até 1 dia útil; no cartão, o crédito aparece em até 2 faturas, conforme o banco. Ambiente de teste: nenhum valor é movimentado.
          </Text>
        </Card>
      ) : null}
    </Screen>
  );
}

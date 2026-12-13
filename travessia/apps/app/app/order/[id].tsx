import { useCallback, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import { PAYMENT_METHOD_LABEL, formatDateTime, formatMoney } from '@travessia/shared';
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  Divider,
  ErrorState,
  Icon,
  LoadingState,
  Notice,
  Row,
  Screen,
  ScreenHeader,
  Section,
  Sheet,
  Text,
  useToast,
} from '../../src/components';
import { repo } from '../../src/data';
import { OrderStatusBadge } from '../../src/features/cards';
import { EscrowBadge, MoneySummaryCard, RefundCard } from '../../src/features/orders/OrderMoney';
import { useAction, useAsync } from '../../src/lib/hooks';
import { useRequireAuth } from '../../src/lib/session';
import { colors, radius, space } from '../../src/theme';

export default function OrderScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const user = useRequireAuth();
  const toast = useToast();
  const order = useAsync(() => repo.orders.get(id), [id], { enabled: !!user });
  const [provider, setProvider] = useState(false);
  const [showSplit, setShowSplit] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  // Ao voltar do estorno ou do SAC, recarrega (repasses e estornos mudam com o tempo).
  const loaded = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (loaded.current) void order.reload();
      loaded.current = true;
    }, []), // eslint-disable-line react-hooks/exhaustive-deps
  );

  const confirm = useAction(async () => {
    order.setData(await repo.orders.confirmTestPayment(id));
    setProvider(false);
    toast('Pagamento de teste autorizado', 'success');
  });

  const cancel = useAction(async () => {
    order.setData(await repo.orders.cancel(id));
    setConfirmCancel(false);
    toast('Pedido cancelado. O planejamento voltou para edição.', 'success');
  });

  if (order.loading && !order.data) return <LoadingState />;
  if (order.error || !order.data) return <ErrorState message={order.error ?? 'Pedido não encontrado.'} onRetry={order.reload} />;

  const o = order.data;
  const pay = o.payment;
  const paid = o.status === 'paid' || o.status === 'partially_refunded' || o.status === 'refunded';
  const pending = o.status === 'pending_payment';
  const canRefund = paid && o.items.some((i) => i.escrow.status !== 'refunded' && !i.escrow.refundId && i.escrow.refundedBRL === 0);
  const hero =
    o.status === 'refunded'
      ? { icon: 'undo' as const, tone: colors.textMuted, bg: colors.surfaceAlt, title: 'Pedido estornado', text: 'Todos os itens foram cancelados e o valor voltou pelo mesmo meio de pagamento.' }
      : o.status === 'cancelled'
        ? { icon: 'x' as const, tone: colors.textMuted, bg: colors.surfaceAlt, title: 'Pedido cancelado', text: 'Nada foi cobrado. O planejamento voltou para edição.' }
        : paid
          ? { icon: 'checkCircle' as const, tone: colors.success, bg: colors.successSoft, title: 'Contratação confirmada', text: 'Pagamento autorizado no ambiente de teste. O valor fica em custódia e cada fornecedor recebe na data combinada.' }
          : { icon: 'clock' as const, tone: colors.warning, bg: colors.warningSoft, title: 'Falta concluir o pagamento', text: 'O pedido foi registrado. Conclua o pagamento de teste abaixo para confirmar.' };

  return (
    <Screen header={<ScreenHeader title={`Pedido ${o.code}`} subtitle={o.planName} back="/trip" />}>
      <View style={styles.hero}>
        <View style={[styles.heroIcon, { backgroundColor: hero.bg }]}>
          <Icon name={hero.icon} size={30} color={hero.tone} />
        </View>
        <Text variant="h2" align="center">
          {hero.title}
        </Text>
        <Text variant="body" color={colors.textMuted} align="center">
          {hero.text}
        </Text>
        <OrderStatusBadge status={o.status} />
      </View>

      <Notice tone="warning" icon="info">
        Ambiente de teste: nenhum valor foi ou será cobrado.
      </Notice>

      <Section title="Pagamento">
        <Card style={{ gap: space.md }}>
          <Row label="Forma" value={PAYMENT_METHOD_LABEL[pay.method]} />
          <Row label={pay.method === 'financing' ? 'Entrada' : 'Valor'} value={formatMoney(pay.chargeBRL)} strong />
          {pay.financedBRL ? <Row label="Pago pela instituição financeira" value={formatMoney(pay.financedBRL)} /> : null}
          <Row label="Provedor" value="Sandbox (teste)" muted />
          {pay.authorizedAt ? <Row label="Autorizado em" value={formatDateTime(pay.authorizedAt)} muted /> : null}

          {pending && pay.pixCode ? (
            <View style={{ gap: space.sm }}>
              <Divider />
              <Text variant="smallStrong">Código PIX de teste</Text>
              <View style={styles.code}>
                <Text variant="caption" selectable numberOfLines={3}>
                  {pay.pixCode}
                </Text>
              </View>
              <Button
                label="Copiar código"
                variant="outline"
                icon="copy"
                size="sm"
                onPress={async () => {
                  await Clipboard.setStringAsync(pay.pixCode ?? '');
                  toast('Código copiado');
                }}
              />
              <Text variant="caption" color={colors.textSubtle}>
                Código fictício, não pode ser pago em banco. Em produção, o provedor avisa a confirmação por webhook.
              </Text>
              <Button label="Simular confirmação do provedor" icon="checkCircle" loading={confirm.loading} onPress={() => void confirm.run()} />
            </View>
          ) : null}
          {pending && pay.method === 'card' ? (
            <Button label="Abrir ambiente do provedor (teste)" icon="external" onPress={() => setProvider(true)} />
          ) : null}
          {confirm.error ? <Text variant="caption" color={colors.danger}>{confirm.error}</Text> : null}
          {pending ? <Button label="Cancelar pedido" variant="ghost" icon="x" size="sm" onPress={() => setConfirmCancel(true)} style={{ alignSelf: 'flex-start' }} /> : null}
        </Card>
      </Section>

      {paid ? <MoneySummaryCard order={o} /> : null}

      {o.items
        .filter((i) => i.miles)
        .map((i) =>
          i.miles ? (
            <Section key={i.id} title="Milhas">
              <Card style={{ gap: space.sm }}>
                <Row label="Programa" value={i.miles.programName} />
                <Row label="Conta" value={i.miles.accountMasked} />
                <Row label="Milhas" value={`${i.miles.amount.toLocaleString('pt-BR')} milhas`} strong />
                <Row
                  label="Situação"
                  value={
                    <Badge
                      label={i.miles.status === 'debited' ? 'Debitadas (teste)' : i.miles.status === 'refunded' ? 'Devolvidas' : 'Reservadas para a emissão'}
                      tone={i.miles.status === 'debited' ? 'success' : 'warning'}
                    />
                  }
                />
                <Text variant="caption" color={colors.textMuted}>
                  Em produção, o programa confirma o débito e o localizador da passagem é enviado por e-mail.
                </Text>
              </Card>
            </Section>
          ) : null,
        )}

      <Section title="Serviços e fornecedores">
        <Card padded={false}>
          {o.items.map((item, i) => (
            <View key={item.id}>
              {i > 0 ? <Divider /> : null}
              <View style={styles.item}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text variant="smallStrong">{item.title}</Text>
                  <Text variant="caption" color={colors.textMuted}>
                    {item.partnerName}
                  </Text>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 2 }}>
                    {o.status === 'cancelled' ? (
                      <Badge label="Cancelado" />
                    ) : (
                      <>
                        <Badge
                          label={item.supplierStatus === 'confirmed' ? 'Confirmado pelo fornecedor' : item.supplierStatus === 'cancelled' ? 'Cancelado no fornecedor' : paid ? 'Aguardando confirmação do fornecedor' : 'Aguardando pagamento'}
                          tone={item.supplierStatus === 'confirmed' ? 'success' : 'neutral'}
                        />
                        {paid ? <EscrowBadge item={item} order={o} /> : null}
                      </>
                    )}
                  </View>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text variant="smallStrong">{formatMoney(item.totalBRL)}</Text>
                  {item.miles ? (
                    <Text variant="caption" color={colors.primary}>
                      + {item.miles.amount.toLocaleString('pt-BR')} milhas
                    </Text>
                  ) : null}
                </View>
              </View>
            </View>
          ))}
          <Divider />
          <View style={styles.item}>
            <Text variant="bodyStrong" style={{ flex: 1 }}>
              Total
            </Text>
            <Text variant="bodyStrong">{formatMoney(o.totalBRL)}</Text>
          </View>
        </Card>
      </Section>

      {o.refunds.length ? (
        <Section title="Estornos">
          <View style={{ gap: space.sm }}>
            {[...o.refunds].reverse().map((r) => (
              <RefundCard key={r.id} refund={r} lenderName={pay.lenderName} />
            ))}
          </View>
        </Section>
      ) : null}

      {canRefund || paid ? (
        <View style={{ gap: space.sm }}>
          {canRefund ? <Button label="Cancelar itens e pedir estorno" variant="outline" icon="undo" onPress={() => router.push(`/refund/${o.id}`)} /> : null}
          <Button label="Preciso de ajuda com este pedido" variant="ghost" icon="headset" onPress={() => router.push(`/support/new?orderId=${o.id}&category=pedido`)} />
        </View>
      ) : null}

      <Card style={{ gap: space.sm }}>
        <Pressable accessibilityRole="button" onPress={() => setShowSplit((v) => !v)} style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
          <Icon name="wallet" size={18} color={colors.primary} />
          <Text variant="bodyStrong" style={{ flex: 1 }}>
            Divisão do pagamento (split)
          </Text>
          <Icon name={showSplit ? 'chevronUp' : 'chevronDown'} size={18} color={colors.textSubtle} />
        </Pressable>
        {showSplit ? (
          <View style={{ gap: space.xs }}>
            <Text variant="caption" color={colors.textMuted}>
              Como o provedor distribui o valor: cada fornecedor recebe a sua parte e a plataforma retém a comissão contratual. Visível aqui só no ambiente de teste.
            </Text>
            {pay.splits.map((s) => (
              <Row key={s.recipientId} label={`${s.recipientName}${s.role === 'platform' ? '' : ' (fornecedor)'}`} value={formatMoney(s.amountBRL)} />
            ))}
          </View>
        ) : null}
      </Card>

      <Text variant="caption" color={colors.textSubtle} align="center">
        Pedido criado em {formatDateTime(o.createdAt)} · termos {o.termsVersion}
      </Text>
      <Button label="Ir para Meu Intercâmbio" variant="secondary" onPress={() => router.replace('/trip')} />

      <ConfirmDialog
        visible={confirmCancel}
        title="Cancelar pedido?"
        message="Nada foi cobrado ainda. A vaga na turma é liberada e o planejamento volta para edição."
        confirmLabel="Cancelar pedido"
        danger
        loading={cancel.loading}
        onConfirm={() => void cancel.run()}
        onCancel={() => setConfirmCancel(false)}
      />

      <Sheet
        visible={provider}
        onClose={() => setProvider(false)}
        title="Provedor de pagamento"
        subtitle="Ambiente de teste"
        footer={<Button label="Autorizar pagamento de teste" icon="lock" loading={confirm.loading} onPress={() => void confirm.run()} />}
      >
        <Notice tone="primary" icon="lock">
          Na versão real, esta etapa é a página segura do provedor, onde você digita os dados do cartão. Eles nunca passam pela Travessia.
        </Notice>
        <Row label="Valor" value={formatMoney(pay.chargeBRL)} strong />
        <Row label="Pedido" value={o.code} />
      </Sheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: { alignItems: 'center', gap: space.sm, paddingTop: space.md },
  heroIcon: { width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center' },
  code: { backgroundColor: colors.surface, borderRadius: radius.md, padding: space.md },
  item: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md, padding: space.lg },
});

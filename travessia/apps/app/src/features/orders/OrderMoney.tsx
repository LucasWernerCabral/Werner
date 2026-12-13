import { View } from 'react-native';
import {
  PAYMENT_METHOD_LABEL,
  REFUND_REASON_LABEL,
  REFUND_STATUS_LABEL,
  formatDate,
  formatDateTime,
  formatMoney,
  orderMoneySummary,
  type Order,
  type OrderItem,
  type Refund,
} from '@travessia/shared';
import { Badge, Card, Divider, Icon, Row, Text } from '../../components';
import { colors, space } from '../../theme';

/** Situação do dinheiro de um item: em custódia, repassado ou estornado. */
export function EscrowBadge({ item, order }: { item: OrderItem; order: Order }) {
  const e = item.escrow;
  const review = e.refundId ? order.refunds.find((r) => r.id === e.refundId && r.status === 'requested') : undefined;
  if (review) return <Badge label="Estorno em análise no SAC" tone="warning" icon="clock" />;
  if (e.status === 'refunded') return <Badge label="Estornado" tone="neutral" icon="undo" />;
  if (e.status === 'released' && e.refundedBRL > 0) return <Badge label={`Estorno parcial de ${formatMoney(e.refundedBRL)}`} tone="primary" icon="undo" />;
  if (e.status === 'released') return <Badge label="Repassado ao fornecedor" tone="success" icon="check" />;
  if (e.status === 'held') return <Badge label={e.releaseAt ? `Em custódia até ${formatDate(e.releaseAt)}` : 'Em custódia'} tone="primary" icon="lock" />;
  return <Badge label="Aguardando pagamento" tone="neutral" />;
}

/** Onde está o dinheiro do pedido agora. */
export function MoneySummaryCard({ order }: { order: Order }) {
  const m = orderMoneySummary(order);
  return (
    <Card style={{ gap: space.sm }}>
      <View style={{ flexDirection: 'row', gap: space.sm, alignItems: 'center' }}>
        <Icon name="shield" size={20} color={colors.accentStrong} />
        <Text variant="bodyStrong" style={{ flex: 1 }}>
          Pagamento protegido
        </Text>
      </View>
      <Text variant="small" color={colors.textMuted}>
        O valor fica em custódia no provedor de pagamento e só vai para cada fornecedor quando o serviço dele está garantido. Se precisar cancelar, o estorno sai daqui.
      </Text>
      <Divider spacing={space.xs} />
      <Row label="Em custódia" value={formatMoney(m.custodyBRL)} strong />
      <Row label="Repassado aos fornecedores" value={formatMoney(m.releasedBRL)} />
      <Row label="Estornado" value={formatMoney(m.refundedBRL)} />
    </Card>
  );
}

export function RefundCard({ refund, lenderName }: { refund: Refund; lenderName?: string }) {
  const tone = refund.status === 'paid' ? 'success' : refund.status === 'rejected' ? 'danger' : refund.status === 'requested' ? 'warning' : 'primary';
  return (
    <Card style={{ gap: space.sm }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
        <Text variant="bodyStrong" style={{ flex: 1 }}>
          {refund.status === 'requested' ? 'Pedido de análise' : `Estorno de ${formatMoney(refund.amountBRL)}`}
        </Text>
        <Badge label={REFUND_STATUS_LABEL[refund.status]} tone={tone} />
      </View>
      <Text variant="caption" color={colors.textMuted}>
        {REFUND_REASON_LABEL[refund.reason]} · pedido em {formatDateTime(refund.requestedAt)}
        {refund.completedAt ? ` · concluído em ${formatDateTime(refund.completedAt)}` : ''}
      </Text>
      {refund.lines.map((l) => (
        <View key={l.orderItemId} style={{ gap: 2 }}>
          <Row label={l.title} value={refund.status === 'requested' ? 'em análise' : `${formatMoney(l.refundBRL)} (${l.percent}%)`} />
          {l.rule ? (
            <Text variant="caption" color={colors.textSubtle}>
              {l.rule}
            </Text>
          ) : null}
        </View>
      ))}
      {refund.status !== 'requested' ? (
        <>
          <Divider spacing={space.xs} />
          {refund.toCustomerBRL ? (
            <Row label={`Volta para você (${refund.method === 'financing' ? 'meio da entrada' : PAYMENT_METHOD_LABEL[refund.method]})`} value={formatMoney(refund.toCustomerBRL)} />
          ) : null}
          {refund.toLenderBRL ? <Row label={`Volta para ${lenderName ?? 'a instituição'} (abate o financiamento)`} value={formatMoney(refund.toLenderBRL)} /> : null}
          {refund.milesReturned ? <Row label="Milhas devolvidas à sua conta" value={`${refund.milesReturned.toLocaleString('pt-BR')} milhas`} /> : null}
        </>
      ) : (
        <Text variant="caption" color={colors.textMuted}>
          {refund.ticketProtocol ? `Protocolo ${refund.ticketProtocol}. ` : ''}O SAC responde em até 5 dias. Enquanto isso, o valor desses itens continua em custódia.
        </Text>
      )}
    </Card>
  );
}

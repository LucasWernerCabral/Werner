import { View } from 'react-native';
import { BUILDER_STEPS, formatDateTime, formatMoney, type StepId } from '@travessia/shared';
import { Button, DemoBadge, Divider, Notice, Price, Sheet, Text } from '../../components';
import type { PlanView } from '../../data/repository';
import { colors, space } from '../../theme';

/** Itens do pacote agrupados por fornecedor, com valor original e em reais. */
export function ItemsSheet({ visible, onClose, view, onEdit }: { visible: boolean; onClose: () => void; view: PlanView; onEdit?: (s: StepId) => void }) {
  const groups = new Map<string, typeof view.plan.items>();
  for (const item of view.plan.items) groups.set(item.partnerName, [...(groups.get(item.partnerName) ?? []), item]);
  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title="Itens do pacote"
      subtitle={`Atualizado em ${formatDateTime(view.plan.pricedAt)}`}
      footer={
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Text variant="bodyStrong" style={{ flex: 1 }}>
            Total
          </Text>
          <Text variant="h3">{formatMoney(view.plan.totalBRL)}</Text>
        </View>
      }
    >
      {view.issues.map((i) => (
        <Notice key={`${i.step}-${i.code}`} tone="warning" icon="alert">
          {i.message}
        </Notice>
      ))}
      {view.plan.items.length === 0 ? (
        <Text variant="small" color={colors.textMuted}>
          Nada escolhido ainda. Comece pelo destino e pelo curso.
        </Text>
      ) : null}
      {[...groups.entries()].map(([partner, items]) => (
        <View key={partner} style={{ gap: space.sm, paddingVertical: space.sm }}>
          <Text variant="overline" color={colors.textMuted}>
            {partner}
          </Text>
          {items.map((item) => (
            <View key={item.id} style={{ flexDirection: 'row', gap: space.md }}>
              <View style={{ flex: 1, gap: 2 }}>
                <Text variant="smallStrong">{item.title}</Text>
                <Text variant="caption" color={colors.textMuted}>
                  {item.detail}
                </Text>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <Price brl={item.totalBRL} original={item.original} variant="smallStrong" />
                {item.miles ? (
                  <Text variant="caption" color={colors.primary}>
                    + {item.miles.amount.toLocaleString('pt-BR')} milhas
                  </Text>
                ) : null}
              </View>
            </View>
          ))}
          {onEdit && items[0] ? (
            <Button
              label={`Alterar ${BUILDER_STEPS.find((s) => s.id === items[0]?.step)?.label.toLowerCase() ?? ''}`}
              variant="ghost"
              size="sm"
              onPress={() => onEdit(items[0]?.step ?? 'destino')}
              style={{ alignSelf: 'flex-start' }}
            />
          ) : null}
          <Divider />
        </View>
      ))}
      <DemoBadge />
    </Sheet>
  );
}

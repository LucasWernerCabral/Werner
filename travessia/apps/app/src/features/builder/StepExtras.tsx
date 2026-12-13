import { View } from 'react-native';
import { formatMoney, type ServiceOffer } from '@travessia/shared';
import { Card, Checkbox, DemoBadge, Icon, SkeletonList, Text, type IconName } from '../../components';
import { repo } from '../../data';
import { useAsync } from '../../lib/hooks';
import { useCatalog } from '../../lib/session';
import { colors, space } from '../../theme';
import type { StepProps } from './types';

const GROUPS: { category: ServiceOffer['category']; title: string; icon: IconName; single?: boolean }[] = [
  { category: 'insurance', title: 'Seguro-viagem', icon: 'shield', single: true },
  { category: 'transfer', title: 'Transfer na chegada', icon: 'car' },
  { category: 'visa', title: 'Visto e documentação', icon: 'passport' },
];

export function StepExtras({ view, update }: StepProps) {
  const catalog = useCatalog();
  const sel = view.plan.selections;
  const city = catalog.city(sel.cityId);
  const weeks = Math.max(sel.weeks ?? 1, 1);
  const addons = useAsync(() => repo.catalog.addons(city?.countryCode), [city?.countryCode]);

  const toggle = (offer: ServiceOffer, single?: boolean) => {
    const on = sel.addonIds.includes(offer.id);
    let next = on ? sel.addonIds.filter((id) => id !== offer.id) : [...sel.addonIds, offer.id];
    if (!on && single) {
      const sameCategory = new Set((addons.data ?? []).filter((o) => o.category === offer.category && o.id !== offer.id).map((o) => o.id));
      next = next.filter((id) => !sameCategory.has(id));
    }
    void update({ addonIds: next });
  };

  if (addons.loading && !addons.data) return <SkeletonList count={3} height={110} />;

  return (
    <View style={{ gap: space.xl }}>
      {GROUPS.map((g) => {
        const list = (addons.data ?? []).filter((o) => o.category === g.category);
        if (!list.length) return null;
        return (
          <View key={g.category} style={{ gap: space.sm }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
              <Icon name={g.icon} size={20} color={colors.primary} />
              <Text variant="h3">{g.title}</Text>
            </View>
            {list.map((o) => {
              const qty = o.per === 'week' ? weeks : 1;
              const total = (o.price?.amount ?? 0) * qty;
              const on = sel.addonIds.includes(o.id);
              return (
                <Card key={o.id} selected={on} onPress={() => toggle(o, g.single)} accessibilityLabel={o.title}>
                  <View style={{ flexDirection: 'row', gap: space.md, alignItems: 'flex-start' }}>
                    <View style={{ flex: 1 }}>
                      <Checkbox
                        checked={on}
                        onChange={() => toggle(o, g.single)}
                        label={<Text variant="bodyStrong">{o.title}</Text>}
                        description={`${o.partnerName} · ${o.description}`}
                      />
                    </View>
                    <View style={{ alignItems: 'flex-end' }}>
                      <Text variant="bodyStrong">{formatMoney(total)}</Text>
                      {o.per === 'week' ? (
                        <Text variant="caption" color={colors.textSubtle}>
                          {formatMoney(o.price?.amount ?? 0)} × {qty} sem.
                        </Text>
                      ) : null}
                    </View>
                  </View>
                </Card>
              );
            })}
          </View>
        );
      })}
      <DemoBadge label="Serviços e preços fictícios" />
    </View>
  );
}

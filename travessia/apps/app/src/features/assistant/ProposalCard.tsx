import { StyleSheet, View } from 'react-native';
import { formatMoney, formatMoneyShort, type ProposalPart, type TripProposal } from '@travessia/shared';
import { Button, Card, DemoBadge, DestinationArt, Divider, Icon, type IconName, Text } from '../../components';
import { colors, space } from '../../theme';

const PART_ICON: Record<ProposalPart['kind'], IconName> = {
  course: 'graduation',
  accommodation: 'bed',
  flight: 'plane',
  fx: 'wallet',
  telecom: 'wifi',
};

export function ProposalCard({
  p,
  onBuild,
  building,
  onAlternative,
}: {
  p: TripProposal;
  onBuild: () => void;
  building?: boolean;
  onAlternative: (cityName: string) => void;
}) {
  return (
    <Card padded={false} style={{ overflow: 'hidden' }}>
      <DestinationArt art={p.city.art} seed={p.city.id} height={72} radius={0} />
      <View style={styles.body}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
          <Text variant="h3" style={{ flex: 1 }}>
            {p.country.flag} {p.city.name}, {p.country.name}
          </Text>
          <DemoBadge label="Preços fictícios" />
        </View>
        {p.parts.map((part) => (
          <View key={part.kind} style={styles.part}>
            <Icon name={PART_ICON[part.kind]} size={18} color={colors.primary} />
            <View style={{ flex: 1, gap: 1 }}>
              <Text variant="smallStrong">{part.label}</Text>
              <Text variant="caption" color={colors.textMuted}>
                {part.detail}
              </Text>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <Text variant="smallStrong">{formatMoney(part.amountBRL)}</Text>
              {part.miles ? (
                <Text variant="caption" color={colors.primary}>
                  + {part.miles.toLocaleString('pt-BR')} milhas
                </Text>
              ) : null}
            </View>
          </View>
        ))}
        <Divider />
        <View style={{ flexDirection: 'row', alignItems: 'flex-end' }}>
          <Text variant="bodyStrong" style={{ flex: 1 }}>
            Total do pacote
          </Text>
          <View style={{ alignItems: 'flex-end' }}>
            <Text variant="price">{formatMoney(p.totalBRL)}</Text>
            {p.totalMiles ? (
              <Text variant="smallStrong" color={colors.primary}>
                + {p.totalMiles.toLocaleString('pt-BR')} milhas
              </Text>
            ) : null}
          </View>
        </View>
        {p.reasons.map((r) => (
          <View key={r} style={styles.reason}>
            <Icon name="check" size={16} color={colors.success} />
            <Text variant="caption" color={colors.textMuted} style={{ flex: 1 }}>
              {r}
            </Text>
          </View>
        ))}
        {p.warnings.map((w) => (
          <View key={w} style={styles.reason}>
            <Icon name="alert" size={16} color={colors.warning} />
            <Text variant="caption" color={colors.warning} style={{ flex: 1 }}>
              {w}
            </Text>
          </View>
        ))}
        {p.alternatives.length ? (
          <View style={{ gap: space.xs }}>
            <Text variant="caption" color={colors.textSubtle}>
              Outras opções
            </Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
              {p.alternatives.map((a) => (
                <Button key={a.cityId} label={`${a.flag} ${a.cityName} · ${formatMoneyShort(a.totalBRL)}`} size="sm" variant="secondary" onPress={() => onAlternative(a.cityName)} />
              ))}
            </View>
          </View>
        ) : null}
        <Button label="Montar este intercâmbio" icon="arrowRight" loading={building} onPress={onBuild} />
        <Text variant="caption" color={colors.textSubtle} align="center">
          Você revisa tudo no construtor antes de pagar. Os preços são recalculados na hora.
        </Text>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  body: { padding: space.lg, gap: space.md },
  part: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm },
  reason: { flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
});

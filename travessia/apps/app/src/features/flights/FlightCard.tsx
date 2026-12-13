import { StyleSheet, View } from 'react-native';
import {
  daysBetween,
  formatDuration,
  formatMoney,
  formatTime,
  formatWeekdayDate,
  type FlightLeg,
  type FlightOffer,
} from '@travessia/shared';
import { Badge, Button, Card, Icon, Text } from '../../components';
import { colors, fonts, radius, space } from '../../theme';

const AIRLINE_COLOR: Record<string, string> = { ATL: '#1F5FBF', AVS: '#0E8A6B', BOR: '#4B5BB8', AUS: '#C2410C' };

export function AirlineMark({ code, size = 32 }: { code: string; size?: number }) {
  return (
    <View style={[styles.mark, { width: size, height: size, borderRadius: size / 2, backgroundColor: AIRLINE_COLOR[code] ?? colors.primary }]}>
      <Text style={{ color: colors.white, fontFamily: fonts.extrabold, fontSize: size * 0.34, lineHeight: size * 0.42 }}>{code.slice(0, 2)}</Text>
    </View>
  );
}

function LegLine({ leg, label }: { leg: FlightLeg; label: string }) {
  const first = leg.segments[0];
  const last = leg.segments.at(-1);
  if (!first || !last) return null;
  const plusDays = daysBetween(first.departAt.slice(0, 10), last.arriveAt.slice(0, 10));
  const via = leg.segments.slice(0, -1).map((s) => s.to);
  return (
    <View style={{ gap: 4 }}>
      <Text variant="caption" color={colors.textSubtle}>
        {label} · {formatWeekdayDate(first.departAt)}
      </Text>
      <View style={styles.leg}>
        <View style={{ minWidth: 54 }}>
          <Text variant="h3">{formatTime(first.departAt)}</Text>
          <Text variant="caption" color={colors.textMuted}>
            {first.from}
          </Text>
        </View>
        <View style={styles.legMid}>
          <Text variant="caption" color={colors.textMuted}>
            {formatDuration(leg.durationMin)}
          </Text>
          <View style={styles.track}>
            {via.map((v) => (
              <View key={v} style={styles.stop} />
            ))}
          </View>
          <Text variant="caption" color={leg.stops === 0 ? colors.success : colors.priceHigh} numberOfLines={1}>
            {leg.stops === 0 ? 'Direto' : `${leg.stops} ${leg.stops === 1 ? 'escala' : 'escalas'} · ${via.join(', ')}`}
          </Text>
        </View>
        <View style={{ minWidth: 54, alignItems: 'flex-end' }}>
          <Text variant="h3">
            {formatTime(last.arriveAt)}
            {plusDays > 0 ? <Text variant="caption" color={colors.priceHigh}>{` +${plusDays}`}</Text> : null}
          </Text>
          <Text variant="caption" color={colors.textMuted}>
            {last.to}
          </Text>
        </View>
      </View>
    </View>
  );
}

export type FlightHighlight = 'best' | 'cheapest' | 'fastest';
const HIGHLIGHT: Record<FlightHighlight, { label: string; tone: 'primary' | 'success' | 'accent' }> = {
  best: { label: 'Melhor opção', tone: 'primary' },
  cheapest: { label: 'Mais barato', tone: 'success' },
  fastest: { label: 'Mais rápido', tone: 'accent' },
};

interface Props {
  offer: FlightOffer;
  highlights?: FlightHighlight[];
  selected?: boolean;
  actionLabel?: string;
  onSelect?: () => void;
  busy?: boolean;
}

/** Cartão de voo no estilo dos metabuscadores: horários, duração, escalas, preço total e milhas. */
export function FlightCard({ offer, highlights = [], selected, actionLabel = 'Selecionar', onSelect, busy }: Props) {
  return (
    <Card selected={selected} padded={false} accessibilityLabel={`${offer.airlineName}, ${formatMoney(offer.totalBRL)}`}>
      <View style={styles.body}>
        <View style={styles.head}>
          <AirlineMark code={offer.airlineCode} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text variant="bodyStrong" numberOfLines={1}>
              {offer.airlineName}
            </Text>
            <Text variant="caption" color={colors.textMuted}>
              {offer.fareClass} · {offer.baggageIncluded ? 'mala de 23 kg incluída' : 'só bagagem de mão'}
            </Text>
          </View>
        </View>
        {highlights.length ? (
          <View style={styles.badges}>
            {highlights.map((h) => (
              <Badge key={h} label={HIGHLIGHT[h].label} tone={HIGHLIGHT[h].tone} />
            ))}
          </View>
        ) : null}
        <LegLine leg={offer.outbound} label="Ida" />
        {offer.inbound ? <LegLine leg={offer.inbound} label="Volta" /> : null}
      </View>
      <View style={styles.foot}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text variant="price">{formatMoney(offer.totalBRL)}</Text>
          <Text variant="caption" color={colors.textMuted}>
            total {offer.inbound ? 'ida e volta' : 'só ida'} · {offer.passengers} {offer.passengers === 1 ? 'passageiro' : 'passageiros'}
          </Text>
          {offer.miles ? (
            <View style={styles.milesLine}>
              <Icon name="sparkle" size={14} color={colors.primary} />
              <Text variant="smallStrong" color={colors.primary} numberOfLines={2} style={{ flex: 1 }}>
                ou {offer.miles.fullMiles.toLocaleString('pt-BR')} milhas + {formatMoney(offer.miles.taxesBRL)}
              </Text>
            </View>
          ) : null}
        </View>
        {onSelect ? (
          <Button
            label={selected ? 'Escolhido' : actionLabel}
            icon={selected ? 'check' : undefined}
            variant={selected ? 'secondary' : 'primary'}
            size="sm"
            loading={busy}
            disabled={selected}
            onPress={onSelect}
          />
        ) : null}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  mark: { alignItems: 'center', justifyContent: 'center' },
  body: { padding: space.lg, gap: space.md },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  leg: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  legMid: { flex: 1, alignItems: 'center', gap: 2, minWidth: 0 },
  track: { height: 2, alignSelf: 'stretch', backgroundColor: colors.borderStrong, flexDirection: 'row', justifyContent: 'space-evenly', alignItems: 'center' },
  stop: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.white, borderWidth: 2, borderColor: colors.priceHigh },
  foot: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: space.md,
    padding: space.lg,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.surface,
    borderBottomLeftRadius: radius.lg,
    borderBottomRightRadius: radius.lg,
  },
  milesLine: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4 },
});

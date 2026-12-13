import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import {
  ACCOMMODATION_LABEL,
  FINANCING_STATUS_LABEL,
  exchangeTypeLabel,
  formatMoneyShort,
  type City,
  type Country,
  type FinancingStatus,
  type OrderStatus,
  type PlanStatus,
  type SchoolSearchResult,
} from '@travessia/shared';
import { Badge, Card, DestinationArt, Icon, ProgressBar, SchoolLogo, Text } from '../components';
import { colors, radius, space } from '../theme';
import { useCatalog } from '../lib/session';
import type { PlanView } from '../data/repository';

export function DestinationCard({
  city,
  country,
  fromWeeklyBRL,
  schoolCount,
  width = 220,
  onPress,
}: {
  city: City;
  country: Country;
  fromWeeklyBRL: number;
  schoolCount: number;
  width?: number;
  onPress: () => void;
}) {
  return (
    <Card padded={false} onPress={onPress} style={{ width }} accessibilityLabel={`${city.name}, ${country.name}`}>
      <DestinationArt art={city.art} seed={city.id} height={118} radius={0} />
      <View style={{ padding: space.md, gap: 2 }}>
        <Text variant="bodyStrong">
          {country.flag} {city.name}
        </Text>
        <Text variant="caption" color={colors.textMuted} numberOfLines={1}>
          {city.tagline}
        </Text>
        <Text variant="smallStrong" color={colors.primary} style={{ marginTop: 6 }}>
          a partir de {formatMoneyShort(fromWeeklyBRL)}/sem.
        </Text>
        <Text variant="caption" color={colors.textSubtle}>
          {schoolCount} {schoolCount === 1 ? 'escola' : 'escolas'}
        </Text>
      </View>
    </Card>
  );
}

export function SchoolCard({
  result,
  onPress,
  right,
  footer,
}: {
  result: SchoolSearchResult;
  onPress?: () => void;
  right?: ReactNode;
  footer?: ReactNode;
}) {
  const catalog = useCatalog();
  const { school, city, country } = result;
  const types = [...new Set(result.courses.map((c) => exchangeTypeLabel(c.type)))];
  const accTypes = [...new Set(catalog.accommodationsOf(school.id).map((a) => ACCOMMODATION_LABEL[a.type]))];
  return (
    <Card onPress={onPress ?? (() => router.push(`/school/${school.id}`))} accessibilityLabel={school.name}>
      <View style={styles.row}>
        <SchoolLogo monogram={school.monogram} color={school.color} />
        <View style={{ flex: 1, gap: 2, minWidth: 0 }}>
          <Text variant="bodyStrong" numberOfLines={2}>
            {school.name}
          </Text>
          <View style={styles.inline}>
            <Icon name="mapPin" size={14} color={colors.textSubtle} />
            <Text variant="small" color={colors.textMuted} numberOfLines={1}>
              {city.name}, {country.name}
            </Text>
          </View>
        </View>
        {right}
      </View>
      <View style={[styles.inline, { flexWrap: 'wrap', marginTop: space.md, gap: 6 }]}>
        {types.slice(0, 3).map((t) => (
          <Badge key={t} label={t} tone="primary" />
        ))}
        {accTypes.length ? <Badge label={accTypes.length > 1 ? `${accTypes.length} hospedagens` : (accTypes[0] as string)} tone="accent" icon="bed" /> : null}
      </View>
      <View style={[styles.inline, styles.priceRow]}>
        <Text variant="small" color={colors.textMuted} style={{ flex: 1 }}>
          {result.courses.length} {result.courses.length === 1 ? 'curso' : 'cursos'} · até {school.studentsPerClass} alunos por turma
        </Text>
        <View style={{ alignItems: 'flex-end' }}>
          <Text variant="caption" color={colors.textSubtle}>
            a partir de
          </Text>
          <Text variant="bodyStrong" color={colors.text}>
            {formatMoneyShort(result.fromWeeklyBRL)}
            <Text variant="small" color={colors.textMuted}>
              /sem.
            </Text>
          </Text>
        </View>
      </View>
      {footer}
    </Card>
  );
}

const PLAN_STATUS: Record<PlanStatus, { label: string; tone: 'neutral' | 'primary' | 'success' | 'warning' }> = {
  draft: { label: 'Em montagem', tone: 'neutral' },
  ready: { label: 'Pronto para contratar', tone: 'primary' },
  ordered: { label: 'Contratado (teste)', tone: 'success' },
  archived: { label: 'Arquivado', tone: 'neutral' },
};

export function PlanStatusBadge({ status }: { status: PlanStatus }) {
  const s = PLAN_STATUS[status];
  return <Badge label={s.label} tone={s.tone} />;
}

export function FinancingStatusBadge({ status }: { status: FinancingStatus }) {
  const tone =
    status === 'approved' ? 'success' : status === 'rejected' ? 'danger' : status === 'cancelled' || status === 'expired' ? 'neutral' : 'warning';
  return <Badge label={FINANCING_STATUS_LABEL[status]} tone={tone} />;
}

export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  if (status === 'paid') return <Badge label="Pago (teste)" tone="success" icon="check" />;
  if (status === 'cancelled') return <Badge label="Cancelado" tone="neutral" />;
  if (status === 'refunded') return <Badge label="Estornado" tone="neutral" icon="undo" />;
  if (status === 'partially_refunded') return <Badge label="Estorno parcial" tone="primary" icon="undo" />;
  return <Badge label="Aguardando pagamento" tone="warning" icon="clock" />;
}

export function PlanCard({ view, compact }: { view: PlanView; compact?: boolean }) {
  const catalog = useCatalog();
  const { plan, progress, issues } = view;
  const city = catalog.city(plan.selections.cityId);
  const country = catalog.country(city?.countryCode);
  const target =
    plan.status === 'ordered' && plan.orderId
      ? `/order/${plan.orderId}`
      : plan.status === 'ready'
        ? `/plan/${plan.id}/summary`
        : `/builder/${plan.id}`;
  return (
    <Card padded={false} onPress={() => router.push(target)} style={compact ? { width: 260 } : undefined} accessibilityLabel={plan.name}>
      {city ? (
        <DestinationArt art={city.art} seed={city.id} height={compact ? 72 : 88} radius={0} />
      ) : (
        <View style={[styles.noCity, { height: compact ? 72 : 88 }]}>
          <Icon name="globe" size={28} color={colors.primary} />
        </View>
      )}
      <View style={{ padding: space.md, gap: space.sm }}>
        <View style={styles.inline}>
          <Text variant="bodyStrong" numberOfLines={1} style={{ flex: 1 }}>
            {plan.name}
          </Text>
          {country ? <Text>{country.flag}</Text> : null}
        </View>
        <PlanStatusBadge status={plan.status} />
        {plan.status !== 'ordered' ? (
          <View style={{ gap: 4 }}>
            <ProgressBar value={progress} />
            <Text variant="caption" color={colors.textMuted}>
              {Math.round(progress * 100)}% das etapas · {plan.items.length} {plan.items.length === 1 ? 'item' : 'itens'}
            </Text>
          </View>
        ) : null}
        <View style={styles.inline}>
          <Text variant="small" color={colors.textMuted} style={{ flex: 1 }}>
            Total
          </Text>
          <Text variant="bodyStrong">{formatMoneyShort(plan.totalBRL)}</Text>
        </View>
        {issues.length ? (
          <View style={styles.inline}>
            <Icon name="alert" size={14} color={colors.warning} />
            <Text variant="caption" color={colors.warning} numberOfLines={1} style={{ flex: 1 }}>
              {issues[0]?.message}
            </Text>
          </View>
        ) : null}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  inline: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  priceRow: { marginTop: space.md, paddingTop: space.md, borderTopWidth: 1, borderTopColor: colors.border },
  noCity: { backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center', borderRadius: radius.xs },
});

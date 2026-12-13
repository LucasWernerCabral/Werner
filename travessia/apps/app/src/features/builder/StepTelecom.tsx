import { useState } from 'react';
import { View } from 'react-native';
import { formatMoney } from '@travessia/shared';
import { Badge, Button, DemoBadge, RadioCard, Segmented, SkeletonList, Text } from '../../components';
import { repo } from '../../data';
import { useAsync } from '../../lib/hooks';
import { useCatalog } from '../../lib/session';
import { colors, space } from '../../theme';
import type { StepProps } from './types';

type Kind = 'all' | 'esim' | 'chip';

export function StepTelecom({ view, update }: StepProps) {
  const catalog = useCatalog();
  const sel = view.plan.selections;
  const city = catalog.city(sel.cityId);
  const [kind, setKind] = useState<Kind>('all');
  const offers = useAsync(() => repo.catalog.offers('telecom', city?.countryCode), [city?.countryCode]);
  const list = (offers.data ?? []).filter((o) => kind === 'all' || o.telecom?.kind === kind);

  return (
    <View style={{ gap: space.md }}>
      <Text variant="body" color={colors.textMuted}>
        Planos compatíveis com {city?.name ?? 'o destino'}. O eSIM é ativado pelo QR code antes do embarque; o chip físico chega pelo correio.
      </Text>
      <Segmented<Kind>
        value={kind}
        onChange={setKind}
        options={[
          { value: 'all', label: 'Todos' },
          { value: 'esim', label: 'eSIM' },
          { value: 'chip', label: 'Chip físico' },
        ]}
      />
      {offers.loading && !offers.data ? (
        <SkeletonList count={3} height={84} />
      ) : (
        list.map((o) => {
          const t = o.telecom;
          return (
            <RadioCard
              key={o.id}
              selected={sel.telecomOfferId === o.id}
              onPress={() => void update({ telecomOfferId: o.id })}
              title={o.title}
              description={`${o.partnerName} · ${o.description}`}
              right={<Text variant="bodyStrong">{o.price ? formatMoney(o.price.amount) : '—'}</Text>}
            >
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4 }}>
                <Badge label={t?.kind === 'chip' ? 'Chip físico' : 'eSIM'} tone="primary" icon={t?.kind === 'chip' ? 'phone' : 'wifi'} />
                <Badge label={t?.dataGB ? `${t.dataGB} GB` : 'Dados ilimitados'} />
                <Badge label={`${t?.days ?? 0} dias`} />
                {t?.calls ? <Badge label="Ligações locais" tone="accent" /> : null}
                {t?.shippingDays ? <Badge label={`Entrega em ${t.shippingDays} dias`} tone="warning" /> : null}
              </View>
            </RadioCard>
          );
        })
      )}
      {sel.telecomOfferId ? (
        <Button label="Remover plano do pacote" variant="ghost" icon="trash" onPress={() => void update({ telecomOfferId: null })} style={{ alignSelf: 'flex-start' }} />
      ) : null}
      <DemoBadge label="Planos e preços fictícios" />
    </View>
  );
}

import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { formatMoney, type ServiceOffer } from '@travessia/shared';
import {
  Badge,
  Button,
  Card,
  Chip,
  DemoBadge,
  ErrorState,
  FieldGroup,
  OptionSheet,
  Screen,
  SearchField,
  Sheet,
  SearchSummary,
  Segmented,
  SkeletonList,
  SortTabs,
  Text,
  goBack,
  useToast,
} from '../../src/components';
import { repo } from '../../src/data';
import { AddToPlanSheet } from '../../src/features/plans/AddToPlanSheet';
import { useAsync } from '../../src/lib/hooks';
import { loginHref, useCatalog, useSession } from '../../src/lib/session';
import { useLightStatusBar } from '../../src/lib/statusbar';
import { colors, space } from '../../src/theme';

type Kind = 'all' | 'esim' | 'chip';
type Sort = 'price' | 'data';

export default function TelecomCompareScreen() {
  useLightStatusBar();
  const params = useLocalSearchParams<{ country?: string; days?: string; kind?: string }>();
  const catalog = useCatalog();
  const { user } = useSession();
  const toast = useToast();
  const country = catalog.country(params.country) ?? catalog.destinationCountries()[0];
  const days = Math.max(1, Number(params.days) || 30);
  const [kind, setKind] = useState<Kind>((params.kind as Kind) || 'all');
  const [sort, setSort] = useState<Sort>('price');
  const [chosen, setChosen] = useState<(ServiceOffer & { partnerName: string }) | null>(null);
  const [edit, setEdit] = useState(false);
  const [pickCountry, setPickCountry] = useState(false);
  const [draftCountry, setDraftCountry] = useState(params.country ?? 'IE');
  const [draftDays, setDraftDays] = useState(Math.max(1, Number(params.days) || 30));

  const offers = useAsync(() => repo.catalog.offers('telecom', country?.code), [country?.code]);
  const filtered = useMemo(() => (offers.data ?? []).filter((o) => kind === 'all' || o.telecom?.kind === kind), [offers.data, kind]);
  const list = useMemo(() => {
    const gb = (o: ServiceOffer) => (o.telecom?.dataGB === 0 ? 9999 : o.telecom?.dataGB ?? 0);
    const covers = (o: ServiceOffer) => ((o.telecom?.days ?? 0) >= days ? 0 : 1);
    return [...filtered].sort((a, b) =>
      sort === 'price' ? covers(a) - covers(b) || (a.price?.amount ?? 0) - (b.price?.amount ?? 0) : gb(b) - gb(a) || (a.price?.amount ?? 0) - (b.price?.amount ?? 0),
    );
  }, [filtered, sort, days]);

  if (!country) return <ErrorState message="Destino não encontrado." />;
  const cheapest = [...filtered].filter((o) => (o.telecom?.days ?? 0) >= days).sort((a, b) => (a.price?.amount ?? 0) - (b.price?.amount ?? 0))[0];
  const mostData = [...filtered].sort((a, b) => (b.telecom?.dataGB === 0 ? 9999 : b.telecom?.dataGB ?? 0) - (a.telecom?.dataGB === 0 ? 9999 : a.telecom?.dataGB ?? 0))[0];

  return (
    <Screen
      headerBackground={colors.navy}
      header={<SearchSummary title={`Chip e eSIM · ${country.flag} ${country.name}`} subtitle={`Internet para ${days} dias`} onBack={() => goBack('/')} onEdit={() => setEdit(true)} />}
      contentStyle={{ gap: space.lg }}
    >
      <Segmented<Kind>
        value={kind}
        onChange={setKind}
        options={[
          { value: 'all', label: 'Todos' },
          { value: 'esim', label: 'eSIM' },
          { value: 'chip', label: 'Chip físico' },
        ]}
      />
      <SortTabs<Sort>
        value={sort}
        onChange={setSort}
        options={[
          { key: 'price', label: `Menor preço (${days} dias)`, value: cheapest?.price ? formatMoney(cheapest.price.amount) : '—' },
          { key: 'data', label: 'Mais internet', value: mostData?.telecom ? (mostData.telecom.dataGB ? `${mostData.telecom.dataGB} GB` : 'Ilimitado') : '—' },
        ]}
      />
      {offers.loading && !offers.data ? (
        <SkeletonList count={4} height={120} />
      ) : (
        <View style={{ gap: space.md }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
            <Text variant="small" color={colors.textMuted} style={{ flex: 1 }}>
              {list.length} planos compatíveis com {country.name}
            </Text>
            <DemoBadge label="Planos fictícios" />
          </View>
          {list.map((o) => {
            const t = o.telecom;
            const covers = (t?.days ?? 0) >= days;
            return (
              <Card key={o.id} style={{ gap: space.sm }}>
                <View style={{ flexDirection: 'row', gap: space.sm }}>
                  <View style={{ flex: 1 }}>
                    <Text variant="bodyStrong">{o.title}</Text>
                    <Text variant="small" color={colors.textMuted}>
                      {o.partnerName} · {o.description}
                    </Text>
                  </View>
                  <Text variant="bodyStrong">{o.price ? formatMoney(o.price.amount) : '—'}</Text>
                </View>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                  <Badge label={t?.kind === 'chip' ? 'Chip físico' : 'eSIM'} tone="primary" icon={t?.kind === 'chip' ? 'phone' : 'wifi'} />
                  <Badge label={t?.dataGB ? `${t.dataGB} GB` : 'Ilimitado'} />
                  <Badge label={covers ? `Cobre seus ${days} dias` : `Cobre ${t?.days ?? 0} dias`} tone={covers ? 'success' : 'warning'} />
                  {t?.calls ? <Badge label="Ligações locais" tone="accent" /> : null}
                </View>
                <Button
                  label="Adicionar ao intercâmbio"
                  icon="plus"
                  size="sm"
                  variant="secondary"
                  style={{ alignSelf: 'flex-start' }}
                  onPress={() => (user ? setChosen(o) : router.push(loginHref(`/search/telecom?country=${country.code}&days=${days}`)))}
                />
              </Card>
            );
          })}
        </View>
      )}
      <Sheet
        visible={edit}
        onClose={() => setEdit(false)}
        title="Editar busca"
        footer={
          <Button
            label="Ver planos"
            onPress={() => {
              setEdit(false);
              router.setParams({ country: draftCountry, days: String(draftDays) });
            }}
          />
        }
      >
        <FieldGroup>
          <SearchField icon="globe" label="País de destino" value={`${catalog.country(draftCountry)?.flag ?? ''} ${catalog.country(draftCountry)?.name ?? ''}`} onPress={() => setPickCountry(true)} />
        </FieldGroup>
        <Text variant="smallStrong" color={colors.textMuted}>
          Internet por quanto tempo?
        </Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
          {[15, 30, 60, 90].map((d) => (
            <Chip key={d} label={`${d} dias`} selected={draftDays === d} onPress={() => setDraftDays(d)} />
          ))}
        </View>
      </Sheet>
      <OptionSheet
        visible={pickCountry}
        onClose={() => setPickCountry(false)}
        title="País de destino"
        value={draftCountry}
        options={catalog.destinationCountries().map((c) => ({ value: c.code, label: c.name, leading: c.flag }))}
        onChange={setDraftCountry}
      />
      <AddToPlanSheet
        visible={!!chosen}
        onClose={() => setChosen(null)}
        title="Adicionar plano ao intercâmbio"
        subtitle={chosen ? `${chosen.title} · ${chosen.partnerName}` : undefined}
        countryCode={country.code}
        patch={{ telecomOfferId: chosen?.id ?? null }}
        onDone={(view) => {
          setChosen(null);
          toast('Plano adicionado', 'success');
          router.push(`/builder/${view.plan.id}?step=${view.plan.selections.cityId ? 'telefonia' : 'destino'}`);
        }}
      />
    </Screen>
  );
}

import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { formatMoney, parseMoneyInput, type FxQuote } from '@travessia/shared';
import {
  Badge,
  Button,
  Card,
  DemoBadge,
  ErrorState,
  Field,
  FieldGroup,
  OptionSheet,
  Row,
  Screen,
  SearchField,
  SearchSummary,
  Sheet,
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

const PRODUCT: Record<string, string> = { cartao: 'Cartão pré-pago', especie: 'Moeda em espécie', remessa: 'Remessa internacional' };
type Sort = 'total' | 'delivery';

export default function FxCompareScreen() {
  useLightStatusBar();
  const params = useLocalSearchParams<{ country?: string; amount?: string }>();
  const catalog = useCatalog();
  const { user } = useSession();
  const toast = useToast();
  const country = catalog.country(params.country) ?? catalog.destinationCountries()[0];
  const amount = Math.max(1, Number(params.amount) || 1000) * 100;
  const [sort, setSort] = useState<Sort>('total');
  const [edit, setEdit] = useState(false);
  const [pickCountry, setPickCountry] = useState(false);
  const [draftCountry, setDraftCountry] = useState(country?.code ?? 'IE');
  const [draftAmount, setDraftAmount] = useState(String(amount / 100));
  const [chosen, setChosen] = useState<FxQuote | null>(null);

  const quotes = useAsync(() => (country ? repo.catalog.fxQuotes(country.code, amount) : Promise.resolve([])), [country?.code, amount]);
  const list = useMemo(() => {
    const copy = [...(quotes.data ?? [])];
    return sort === 'total'
      ? copy.sort((a, b) => a.totalBRL - b.totalBRL)
      : copy.sort((a, b) => (a.offer.fx?.deliveryDays ?? 9) - (b.offer.fx?.deliveryDays ?? 9) || a.totalBRL - b.totalBRL);
  }, [quotes.data, sort]);
  const cheapest = [...(quotes.data ?? [])].sort((a, b) => a.totalBRL - b.totalBRL)[0];
  const fastest = [...(quotes.data ?? [])].sort((a, b) => (a.offer.fx?.deliveryDays ?? 9) - (b.offer.fx?.deliveryDays ?? 9))[0];

  if (!country) return <ErrorState message="Destino não encontrado." />;

  return (
    <Screen
      headerBackground={colors.navy}
      header={
        <SearchSummary
          title={`Câmbio · ${country.name} (${country.currency})`}
          subtitle={`${formatMoney(amount, country.currency)} · comparação pelo custo total`}
          onBack={() => goBack('/')}
          onEdit={() => setEdit(true)}
        />
      }
      contentStyle={{ gap: space.lg }}
    >
      <SortTabs<Sort>
        value={sort}
        onChange={setSort}
        options={[
          { key: 'total', label: 'Menor custo total', value: cheapest ? formatMoney(cheapest.totalBRL) : '—' },
          { key: 'delivery', label: 'Entrega mais rápida', value: fastest ? `${fastest.offer.fx?.deliveryDays ?? 1} ${fastest.offer.fx?.deliveryDays === 1 ? 'dia útil' : 'dias úteis'}` : '—' },
        ]}
      />
      {quotes.loading && !quotes.data ? (
        <SkeletonList count={4} height={150} />
      ) : quotes.error ? (
        <ErrorState message={quotes.error} onRetry={quotes.reload} />
      ) : (
        <View style={{ gap: space.md }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
            <Text variant="small" color={colors.textMuted} style={{ flex: 1 }}>
              {list.length} ofertas · valor em reais já com tarifas
            </Text>
            <DemoBadge label="Taxas fictícias" />
          </View>
          {list.map((qt) => (
            <Card key={qt.offer.id} style={{ gap: space.sm }}>
              <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: space.sm }}>
                <View style={{ flex: 1 }}>
                  <Text variant="bodyStrong">{qt.partnerName}</Text>
                  <Text variant="small" color={colors.textMuted}>
                    {PRODUCT[qt.offer.fx?.product ?? 'cartao']}
                  </Text>
                </View>
                {cheapest?.offer.id === qt.offer.id ? <Badge label="Menor custo" tone="success" /> : null}
              </View>
              <Row label={`Taxa por ${country.currency}`} value={`R$ ${qt.rate.toFixed(4).replace('.', ',')}`} />
              <Row label="Tarifa" value={qt.feeBRL ? formatMoney(qt.feeBRL) : 'Sem tarifa'} />
              <Row label="Entrega" value={`${qt.offer.fx?.deliveryDays ?? 1} ${qt.offer.fx?.deliveryDays === 1 ? 'dia útil' : 'dias úteis'}`} />
              <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: space.md, marginTop: space.xs }}>
                <View style={{ flex: 1 }}>
                  <Text variant="caption" color={colors.textMuted}>
                    Você paga
                  </Text>
                  <Text variant="price">{formatMoney(qt.totalBRL)}</Text>
                </View>
                <Button label="Adicionar" icon="plus" size="sm" onPress={() => (user ? setChosen(qt) : router.push(loginHref(`/search/fx?country=${country.code}&amount=${amount / 100}`)))} />
              </View>
            </Card>
          ))}
          <Text variant="caption" color={colors.textSubtle}>
            Câmbio feito só por instituição autorizada pelo Banco Central. Na contratação real, a casa de câmbio informa o VET com os tributos.
          </Text>
        </View>
      )}

      <Sheet visible={edit} onClose={() => setEdit(false)} title="Editar câmbio" footer={
        <Button
          label="Comparar"
          onPress={() => {
            const value = parseMoneyInput(draftAmount);
            setEdit(false);
            router.setParams({ country: draftCountry, amount: String(Math.max(1, Math.round((value ?? 100000) / 100))) });
          }}
        />
      }>
        <FieldGroup>
          <SearchField icon="globe" label="Destino" value={`${catalog.country(draftCountry)?.flag ?? ''} ${catalog.country(draftCountry)?.name ?? ''} (${catalog.country(draftCountry)?.currency ?? ''})`} onPress={() => setPickCountry(true)} />
        </FieldGroup>
        <Field label="Quanto você quer levar" value={draftAmount} onChangeText={(t) => setDraftAmount(t.replace(/[^\d.,]/g, ''))} keyboardType="decimal-pad" prefix={catalog.country(draftCountry)?.currency} />
      </Sheet>
      <OptionSheet
        visible={pickCountry}
        onClose={() => setPickCountry(false)}
        title="Destino"
        value={draftCountry}
        options={catalog.destinationCountries().map((c) => ({ value: c.code, label: c.name, description: c.currency, leading: c.flag }))}
        onChange={setDraftCountry}
      />
      <AddToPlanSheet
        visible={!!chosen}
        onClose={() => setChosen(null)}
        title="Adicionar câmbio ao intercâmbio"
        subtitle={chosen ? `${chosen.partnerName} · ${formatMoney(amount, country.currency)}` : undefined}
        countryCode={country.code}
        cityId={undefined}
        patch={{ fx: chosen ? { offerId: chosen.offer.id, foreignAmount: amount } : null }}
        onDone={(view) => {
          setChosen(null);
          toast('Câmbio adicionado', 'success');
          router.push(`/builder/${view.plan.id}?step=${view.plan.selections.cityId ? 'cambio' : 'destino'}`);
        }}
      />
    </Screen>
  );
}

import { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { formatMoney, parseMoneyInput, suggestedFxAmount, type FxQuote } from '@travessia/shared';
import { Badge, Button, Card, Chip, DemoBadge, Field, Notice, RadioCard, SkeletonList, Text } from '../../components';
import { repo } from '../../data';
import { useAsync, useDebounced } from '../../lib/hooks';
import { useCatalog } from '../../lib/session';
import { colors, space } from '../../theme';
import type { StepProps } from './types';

const PRODUCT: Record<string, string> = { cartao: 'Cartão pré-pago', especie: 'Moeda em espécie', remessa: 'Remessa internacional' };

export function StepFx({ view, update }: StepProps) {
  const catalog = useCatalog();
  const sel = view.plan.selections;
  const city = catalog.city(sel.cityId);
  const country = catalog.country(city?.countryCode);
  const suggestion = city ? suggestedFxAmount(catalog, city.id, sel.weeks ?? 4) : undefined;
  const initial = sel.fx?.foreignAmount ?? suggestion?.amount ?? 100000;
  const [text, setText] = useState(String(Math.round(initial / 100)));
  const amount = parseMoneyInput(text);
  const debounced = useDebounced(amount, 400);
  const [choosing, setChoosing] = useState<string | null>(null);

  const quotes = useAsync<FxQuote[]>(
    () => (country && debounced && debounced > 0 ? repo.catalog.fxQuotes(country.code, debounced) : Promise.resolve([])),
    [country?.code, debounced],
  );

  useEffect(() => {
    if (sel.fx) setText(String(Math.round(sel.fx.foreignAmount / 100)));
  }, [sel.fx?.foreignAmount]); // eslint-disable-line react-hooks/exhaustive-deps

  const quick = useMemo(() => {
    const base = suggestion?.amount ?? 100000;
    return [...new Set([base, base * 2, 50000, 100000, 200000])].sort((a, b) => a - b).slice(0, 5);
  }, [suggestion?.amount]);

  if (!city || !country) return <Notice tone="primary">Escolha o destino para comparar o câmbio.</Notice>;

  const best = quotes.data?.[0];
  const currentQuote = sel.fx && quotes.data?.find((q) => q.offer.id === sel.fx?.offerId);

  return (
    <View style={{ gap: space.xl }}>
      <Card style={{ gap: space.md }}>
        <Field
          label={`Quanto você quer levar em ${country.currency}?`}
          value={text}
          onChangeText={(t) => setText(t.replace(/[^\d.,]/g, ''))}
          keyboardType="decimal-pad"
          prefix={country.currency}
          hint={suggestion ? `Sugestão: ${formatMoney(suggestion.amount, suggestion.currency)}, cerca de 4 semanas de custo de vida em ${city.name}.` : undefined}
          error={amount === null && text ? 'Valor inválido.' : undefined}
        />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
          {quick.map((q) => (
            <Chip key={q} label={formatMoney(q, country.currency).replace(/,00$/, '')} size="sm" selected={amount === q} onPress={() => setText(String(q / 100))} />
          ))}
        </View>
      </Card>

      <View style={{ gap: space.md }}>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Text variant="h3" style={{ flex: 1 }}>
            Ofertas comparadas pelo custo total
          </Text>
          <DemoBadge label="Taxas fictícias" />
        </View>
        {quotes.loading && !quotes.data?.length ? (
          <SkeletonList count={3} height={90} />
        ) : quotes.error ? (
          <Notice tone="danger" icon="alert">
            {quotes.error}
          </Notice>
        ) : (
          (quotes.data ?? []).map((q) => {
            const selected = sel.fx?.offerId === q.offer.id && sel.fx.foreignAmount === amount;
            return (
              <RadioCard
                key={q.offer.id}
                selected={selected}
                disabled={!amount || choosing !== null}
                onPress={async () => {
                  if (!amount) return;
                  setChoosing(q.offer.id);
                  await update({ fx: { offerId: q.offer.id, foreignAmount: amount } });
                  setChoosing(null);
                }}
                title={`${q.partnerName} · ${PRODUCT[q.offer.fx?.product ?? 'cartao']}`}
                description={`Taxa R$ ${q.rate.toFixed(4).replace('.', ',')} por ${country.currency}${q.feeBRL ? ` + tarifa ${formatMoney(q.feeBRL)}` : ' · sem tarifa'} · entrega em ${q.offer.fx?.deliveryDays ?? 1} ${q.offer.fx?.deliveryDays === 1 ? 'dia útil' : 'dias úteis'}`}
                right={
                  <View style={{ alignItems: 'flex-end', gap: 4 }}>
                    <Text variant="bodyStrong">{formatMoney(q.totalBRL)}</Text>
                    {best?.offer.id === q.offer.id ? <Badge label="Menor custo" tone="success" /> : null}
                  </View>
                }
              />
            );
          })
        )}
        {sel.fx && !currentQuote ? (
          <Notice tone="primary" icon="info">
            Você já escolheu câmbio de {formatMoney(sel.fx.foreignAmount, country.currency)}. Escolha uma oferta acima para trocar.
          </Notice>
        ) : null}
        {sel.fx ? <Button label="Remover câmbio do pacote" variant="ghost" icon="trash" onPress={() => void update({ fx: null })} style={{ alignSelf: 'flex-start' }} /> : null}
        <Text variant="caption" color={colors.textSubtle}>
          Câmbio executado só por instituição autorizada pelo Banco Central. Na contratação real, a casa de câmbio informa o VET com os tributos aplicáveis.
        </Text>
      </View>
    </View>
  );
}

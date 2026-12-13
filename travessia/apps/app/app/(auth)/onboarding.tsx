import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { EXCHANGE_TYPES, fieldErrors, onboardingSchema, type ExchangeType } from '@travessia/shared';
import { Button, Chip, DestinationArt, Notice, Screen, Select, Text } from '../../src/components';
import { repo } from '../../src/data';
import { useAction } from '../../src/lib/hooks';
import { useCatalog, useRequireAuth, useSession } from '../../src/lib/session';
import { colors, space } from '../../src/theme';

export default function OnboardingScreen() {
  const { next } = useLocalSearchParams<{ next?: string }>();
  const user = useRequireAuth();
  const { setUser } = useSession();
  const catalog = useCatalog();
  const [interests, setInterests] = useState<ExchangeType[]>(user?.interests ?? []);
  const [cities, setCities] = useState<string[]>(user?.preferredCityIds ?? []);
  const [airport, setAirport] = useState(user?.homeAirport ?? 'GRU');
  const [errors, setErrors] = useState<Record<string, string>>({});

  const airports = useMemo(
    () => catalog.data.airports.filter((a) => a.country === 'BR').map((a) => ({ value: a.code, label: `${a.city} (${a.code})`, description: a.name })),
    [catalog],
  );

  const finish = useAction(async () => {
    const parsed = onboardingSchema.safeParse({ interests, preferredCityIds: cities, homeAirport: airport });
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      return;
    }
    setUser(await repo.auth.completeOnboarding(parsed.data));
    router.replace(next && next.startsWith('/') ? next : '/');
  });

  const firstName = user?.name.split(' ')[0] ?? '';

  return (
    <Screen footer={<Button label="Concluir" size="lg" loading={finish.loading} onPress={() => void finish.run()} />}>
      <View style={{ gap: space.sm }}>
        <Text variant="overline" color={colors.accentStrong}>
          Bem-vindo{firstName ? `, ${firstName}` : ''}
        </Text>
        <Text variant="h1">Conte um pouco do seu plano</Text>
        <Text variant="body" color={colors.textMuted}>
          Usamos estas escolhas só para ordenar sugestões. Dá para mudar depois no perfil.
        </Text>
      </View>

      <View style={{ gap: space.md }}>
        <Text variant="h3">Que tipo de intercâmbio você procura?</Text>
        <View style={styles.wrap}>
          {EXCHANGE_TYPES.map((t) => (
            <Chip
              key={t.id}
              label={t.label}
              selected={interests.includes(t.id)}
              onPress={() => setInterests((l) => (l.includes(t.id) ? l.filter((x) => x !== t.id) : [...l, t.id]))}
            />
          ))}
        </View>
        {errors.interests ? <Text variant="caption" color={colors.danger}>{errors.interests}</Text> : null}
      </View>

      <View style={{ gap: space.md }}>
        <Text variant="h3">Destinos que te interessam</Text>
        <View style={styles.grid}>
          {catalog.destinationCities().map((c) => {
            const on = cities.includes(c.id);
            return (
              <View key={c.id} style={[styles.cityCell, on && styles.cityOn]}>
                <Chip
                  label={`${catalog.country(c.countryCode)?.flag ?? ''} ${c.name}`}
                  selected={on}
                  onPress={() => setCities((l) => (on ? l.filter((x) => x !== c.id) : [...l, c.id]))}
                />
                <View style={{ marginTop: 6 }}>
                  <DestinationArt art={c.art} seed={c.id} height={56} radius={10} />
                </View>
              </View>
            );
          })}
        </View>
      </View>

      <Select label="De qual aeroporto você sai?" value={airport} options={airports} onChange={setAirport} icon="plane" searchable error={errors.homeAirport} />
      {finish.error ? <Notice tone="danger" icon="alert">{finish.error}</Notice> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  cityCell: { width: '47%', padding: 6, borderRadius: 16 },
  cityOn: { backgroundColor: colors.primarySoft },
});

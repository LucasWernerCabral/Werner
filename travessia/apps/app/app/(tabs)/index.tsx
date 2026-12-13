import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { cheapestDestinations, formatMoneyShort, parseMoneyInput, searchSchools } from '@travessia/shared';
import {
  Button,
  Card,
  Chip,
  DestinationArt,
  Field,
  FieldGroup,
  Icon,
  Logo,
  Notice,
  OptionSheet,
  Screen,
  SearchField,
  Section,
  Text,
  type IconName,
} from '../../src/components';
import { repo } from '../../src/data';
import { PlanCard, SchoolCard } from '../../src/features/cards';
import { CourseSearchForm, courseHref, readCourseQuery } from '../../src/features/courses/CourseSearchForm';
import { FlightSearchForm } from '../../src/features/flights/FlightSearchForm';
import { defaultFlightDates, flightHref } from '../../src/features/flights/query';
import { useAction, useAsync } from '../../src/lib/hooks';
import { loginHref, useCatalog, useSession } from '../../src/lib/session';
import { useLightStatusBar } from '../../src/lib/statusbar';
import { colors, fonts, radius, shadow, space } from '../../src/theme';

type Product = 'exchange' | 'flights' | 'fx' | 'telecom';

const PRODUCTS: { id: Product; label: string; icon: IconName }[] = [
  { id: 'exchange', label: 'Intercâmbio', icon: 'graduation' },
  { id: 'flights', label: 'Passagens', icon: 'plane' },
  { id: 'fx', label: 'Câmbio', icon: 'wallet' },
  { id: 'telecom', label: 'Chip e eSIM', icon: 'phone' },
];

export default function HomeScreen() {
  useLightStatusBar();
  const { user } = useSession();
  const catalog = useCatalog();
  const [product, setProduct] = useState<Product>('exchange');
  const plans = useAsync(() => (user ? repo.plans.list() : Promise.resolve([])), [user?.id]);

  // Câmbio e chip
  const countries = catalog.destinationCountries();
  const [country, setCountry] = useState(countries[0]?.code ?? 'IE');
  const [pickCountry, setPickCountry] = useState(false);
  const [amount, setAmount] = useState('1000');
  const [days, setDays] = useState(30);

  const destinations = useMemo(() => cheapestDestinations(catalog, { weeks: 12 }), [catalog]);
  const featured = useMemo(() => searchSchools(catalog, {}).filter((r) => r.school.featured).slice(0, 3), [catalog]);
  const firstPreferred = catalog.city(user?.preferredCityIds[0]);
  const flightDefaults = defaultFlightDates();

  const stepByStep = useAction(async () => {
    if (!user) {
      router.push(loginHref('/builder/new'));
      return;
    }
    const view = await repo.plans.create({});
    router.push(`/builder/${view.plan.id}?step=destino`);
  });

  const selectedCountry = catalog.country(country);

  return (
    <Screen inTabs padded={false} headerBackground={colors.navy} contentStyle={{ gap: space.xxl }}>
      <View style={styles.band}>
        <View style={styles.top}>
          <Logo inverse />
          {user ? (
            <Pressable accessibilityRole="button" accessibilityLabel="Abrir perfil" onPress={() => router.push('/profile')} style={styles.avatar}>
              <Text variant="smallStrong" color={colors.navy}>
                {user.name
                  .split(' ')
                  .map((p) => p[0])
                  .slice(0, 2)
                  .join('')}
              </Text>
            </Pressable>
          ) : (
            <Pressable accessibilityRole="button" onPress={() => router.push('/login')} style={styles.signIn}>
              <Text variant="smallStrong" color={colors.onNavy}>
                Entrar
              </Text>
            </Pressable>
          )}
        </View>
        <View style={{ gap: space.sm }}>
          <Text variant="display" color={colors.onNavy}>
            Seu intercâmbio completo, em um só lugar.
          </Text>
          <Text variant="body" color={colors.onNavyMuted}>
            Compare escola, passagem, câmbio e chip, financie e contrate tudo de uma vez.
          </Text>
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabs} accessibilityRole="tablist">
          {PRODUCTS.map((p) => {
            const on = p.id === product;
            return (
              <Pressable
                key={p.id}
                accessibilityRole="tab"
                accessibilityState={{ selected: on }}
                onPress={() => setProduct(p.id)}
                style={[styles.tab, on && styles.tabOn]}
              >
                <Icon name={p.icon} size={18} color={on ? colors.navy : colors.onNavy} strokeWidth={2} />
                <Text style={{ fontFamily: fonts.semibold, fontSize: 14, lineHeight: 18, color: on ? colors.navy : colors.onNavy }}>{p.label}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      <View style={[styles.searchCard, shadow.raised]}>
        {product === 'exchange' ? (
          <>
            <CourseSearchForm initial={readCourseQuery({})} onSubmit={(q) => router.push(courseHref(q))} />
            <Button label="Prefiro montar passo a passo" variant="ghost" loading={stepByStep.loading} onPress={() => void stepByStep.run()} />
          </>
        ) : product === 'flights' ? (
          <FlightSearchForm
            initial={{
              origin: user?.homeAirport ?? 'GRU',
              destination: firstPreferred?.airport ?? 'DUB',
              depart: flightDefaults.depart,
              ret: flightDefaults.ret,
              pax: 1,
            }}
            onSubmit={(q) => router.push(flightHref(q))}
          />
        ) : (
          <View style={{ gap: space.md }}>
            <FieldGroup>
              <SearchField
                icon="globe"
                label={product === 'fx' ? 'Moeda do destino' : 'País de destino'}
                value={`${selectedCountry?.flag ?? ''} ${selectedCountry?.name ?? ''}${product === 'fx' ? ` (${selectedCountry?.currency ?? ''})` : ''}`}
                onPress={() => setPickCountry(true)}
              />
            </FieldGroup>
            {product === 'fx' ? (
              <Field label="Quanto você quer levar" value={amount} onChangeText={(t) => setAmount(t.replace(/[^\d.,]/g, ''))} keyboardType="decimal-pad" prefix={selectedCountry?.currency} />
            ) : (
              <View style={{ gap: space.sm }}>
                <Text variant="smallStrong" color={colors.textMuted}>
                  Internet por quanto tempo?
                </Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
                  {[15, 30, 60, 90].map((d) => (
                    <Chip key={d} label={`${d} dias`} selected={days === d} onPress={() => setDays(d)} />
                  ))}
                </View>
              </View>
            )}
            <Button
              label={product === 'fx' ? 'Comparar câmbio' : 'Ver planos'}
              icon="search"
              size="lg"
              onPress={() =>
                router.push(
                  product === 'fx'
                    ? `/search/fx?country=${country}&amount=${Math.max(1, Math.round((parseMoneyInput(amount) ?? 100000) / 100))}`
                    : `/search/telecom?country=${country}&days=${days}`,
                )
              }
            />
            <OptionSheet
              visible={pickCountry}
              onClose={() => setPickCountry(false)}
              title="Destino"
              value={country}
              options={countries.map((c) => ({ value: c.code, label: c.name, description: c.currency, leading: c.flag }))}
              onChange={setCountry}
            />
          </View>
        )}
      </View>

      <View style={styles.padded}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Abrir o assistente de viagem"
          onPress={() => router.push('/assistant')}
          style={({ pressed }) => [styles.assistant, pressed && { opacity: 0.9 }]}
        >
          <View style={styles.assistantIcon}>
            <Icon name="sparkle" size={22} color={colors.white} />
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <Text variant="bodyStrong">Monte com o assistente de IA</Text>
            <Text variant="caption" color={colors.textMuted}>
              "Qualquer lugar, 12 semanas, o mais barato" — e ele monta o pacote inteiro.
            </Text>
          </View>
          <Icon name="chevronRight" size={20} color={colors.primary} />
        </Pressable>
      </View>

      {user && plans.data && plans.data.length > 0 ? (
        <View style={styles.padded}>
          <Section title="Seus intercâmbios" subtitle="Continue de onde parou" action={<Button label="Ver todos" variant="ghost" size="sm" onPress={() => router.push('/trip')} />}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.hList}>
              {plans.data.slice(0, 5).map((v) => (
                <PlanCard key={v.plan.id} view={v} compact />
              ))}
            </ScrollView>
          </Section>
        </View>
      ) : null}

      <View style={styles.padded}>
        <Section title="Destinos mais buscados" subtitle="Menor preço de curso para 12 semanas, com taxas">
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.hList}>
            {destinations.map((d) => (
              <Card
                key={d.city.id}
                padded={false}
                onPress={() => router.push(courseHref({ city: d.city.id, month: readCourseQuery({}).month, weeks: 12 }))}
                style={{ width: 210 }}
                accessibilityLabel={`${d.city.name}, 12 semanas desde ${formatMoneyShort(d.fromBRL)}`}
              >
                <DestinationArt art={d.city.art} seed={d.city.id} height={112} radius={0} />
                <View style={{ padding: space.md, gap: 2 }}>
                  <Text variant="bodyStrong">
                    {d.country.flag} {d.city.name}
                  </Text>
                  <Text variant="caption" color={colors.textMuted} numberOfLines={1}>
                    {d.city.tagline}
                  </Text>
                  <Text variant="caption" color={colors.textSubtle} style={{ marginTop: 6 }}>
                    12 semanas desde
                  </Text>
                  <Text variant="bodyStrong" color={colors.primary}>
                    {formatMoneyShort(d.fromBRL)}
                  </Text>
                </View>
              </Card>
            ))}
          </ScrollView>
        </Section>
      </View>

      <View style={styles.padded}>
        <Section title="Escolas em destaque" action={<Button label="Explorar" variant="ghost" size="sm" onPress={() => router.push('/explore')} />}>
          <View style={{ gap: space.md }}>
            {featured.map((r) => (
              <SchoolCard key={r.school.id} result={r} />
            ))}
          </View>
        </Section>
      </View>

      <View style={styles.padded}>
        <Card style={{ backgroundColor: colors.surface, borderColor: colors.surface, gap: space.md }}>
          {(
            [
              ['shield', 'Sem anúncios', 'Você só vê ofertas dos parceiros ligados ao seu planejamento.'],
              ['sparkle', 'Passagem com suas milhas', 'Nas companhias integradas, pague com milhas ou milhas + reais da sua própria conta.'],
              ['lock', 'Pagamento dividido entre fornecedores', 'Cada empresa recebe a sua parte; a Travessia recebe só a comissão contratual.'],
            ] as [IconName, string, string][]
          ).map(([icon, title, body]) => (
            <View key={title} style={{ flexDirection: 'row', gap: space.md }}>
              <View style={styles.trustIcon}>
                <Icon name={icon} size={18} color={colors.accentStrong} />
              </View>
              <View style={{ flex: 1 }}>
                <Text variant="bodyStrong">{title}</Text>
                <Text variant="small" color={colors.textMuted}>
                  {body}
                </Text>
              </View>
            </View>
          ))}
          <Notice tone="warning" icon="info">
            Versão de demonstração: escolas, preços, voos, milhas, câmbio e propostas de crédito são fictícios e não são cotações reais.
          </Notice>
        </Card>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  band: { backgroundColor: colors.navy, paddingHorizontal: space.xl, paddingTop: space.lg, paddingBottom: 64, gap: space.xl },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  avatar: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center' },
  signIn: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: radius.pill, borderWidth: 1, borderColor: 'rgba(255,255,255,0.4)' },
  tabs: { gap: space.sm, paddingRight: space.xl },
  tab: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    height: 42,
    borderRadius: radius.pill,
    backgroundColor: colors.navyRaised,
  },
  tabOn: { backgroundColor: colors.white },
  searchCard: {
    marginHorizontal: space.lg,
    marginTop: -64 - space.xxl + space.lg,
    padding: space.lg,
    borderRadius: radius.xl,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.border,
    gap: space.sm,
  },
  padded: { paddingHorizontal: space.xl },
  hList: { gap: space.md, paddingRight: space.xl },
  assistant: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.lg,
    borderRadius: radius.lg,
    backgroundColor: colors.primarySoft,
    borderWidth: 1,
    borderColor: '#D6E0FD',
  },
  assistantIcon: { width: 42, height: 42, borderRadius: 21, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  trustIcon: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' },
});

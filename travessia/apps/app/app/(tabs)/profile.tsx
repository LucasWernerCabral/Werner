import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import {
  EXCHANGE_TYPES,
  exchangeTypeLabel,
  fieldErrors,
  formatDateTime,
  profileSchema,
  type ExchangeType,
  type SearchFilters,
} from '@travessia/shared';
import {
  Badge,
  Button,
  Card,
  Checkbox,
  Chip,
  ConfirmDialog,
  DemoBadge,
  Divider,
  Field,
  Icon,
  LargeTitle,
  Logo,
  Screen,
  Section,
  Select,
  Sheet,
  Text,
  useToast,
} from '../../src/components';
import { repo } from '../../src/data';
import { useAction, useAsync } from '../../src/lib/hooks';
import { useCatalog, useSession } from '../../src/lib/session';
import { colors, space } from '../../src/theme';

function exploreHref(f: SearchFilters) {
  const p = new URLSearchParams();
  if (f.cityId) p.set('city', f.cityId);
  if (f.type) p.set('type', f.type);
  if (f.weeks) p.set('weeks', String(f.weeks));
  if (f.text) p.set('q', f.text);
  const s = p.toString();
  return `/explore${s ? `?${s}` : ''}`;
}

export default function ProfileScreen() {
  const { user, setUser, signOut } = useSession();
  const catalog = useCatalog();
  const toast = useToast();

  const [name, setName] = useState(user?.name ?? '');
  const [phone, setPhone] = useState(user?.phone ?? '');
  const [country, setCountry] = useState(user?.countryOfOrigin ?? 'BR');
  const [airport, setAirport] = useState(user?.homeAirport ?? 'GRU');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [interests, setInterests] = useState<ExchangeType[]>(user?.interests ?? []);
  const [cities, setCities] = useState<string[]>(user?.preferredCityIds ?? []);
  const [exported, setExported] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    setName(user?.name ?? '');
    setPhone(user?.phone ?? '');
    setCountry(user?.countryOfOrigin ?? 'BR');
    setAirport(user?.homeAirport ?? 'GRU');
    setInterests(user?.interests ?? []);
    setCities(user?.preferredCityIds ?? []);
  }, [user]);

  const searches = useAsync(() => (user ? repo.searches.list() : Promise.resolve([])), [user?.id]);

  const saveProfile = useAction(async () => {
    const input = { name, phone, countryOfOrigin: country, homeAirport: airport };
    const parsed = profileSchema.safeParse(input);
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      return;
    }
    setErrors({});
    setUser(await repo.auth.updateProfile(parsed.data));
    toast('Dados salvos', 'success');
  });

  const savePrefs = useAction(async () => {
    setUser(await repo.auth.completeOnboarding({ interests, preferredCityIds: cities, homeAirport: airport }));
    toast('Preferências salvas', 'success');
  });

  const marketing = useAction(async (granted: boolean) => {
    setUser(await repo.auth.setMarketingConsent(granted));
    toast(granted ? 'Você vai receber novidades por e-mail' : 'Comunicações desativadas', 'success');
  });

  const doExport = useAction(async () => setExported(await repo.auth.exportData()));
  const doDelete = useAction(async () => {
    await repo.auth.deleteAccount();
    setConfirmDelete(false);
    setUser(null);
    toast('Conta excluída', 'success');
    router.replace('/');
  });

  const countryOptions = useMemo(
    () => catalog.data.countries.map((c) => ({ value: c.code, label: c.name, leading: c.flag })),
    [catalog],
  );
  const airportOptions = useMemo(
    () =>
      catalog.data.airports
        .filter((a) => a.country === 'BR')
        .map((a) => ({ value: a.code, label: `${a.city} (${a.code})`, description: a.name })),
    [catalog],
  );

  if (!user) {
    return (
      <Screen inTabs>
        <LargeTitle title="Perfil" />
        <Card style={{ gap: space.md }}>
          <Logo size={30} />
          <Text variant="body" color={colors.textMuted}>
            Crie sua conta para salvar planejamentos, favoritos e acompanhar contratações.
          </Text>
          <Button label="Entrar" onPress={() => router.push('/login?next=%2Fprofile')} />
          <Button label="Criar conta" variant="outline" onPress={() => router.push('/signup')} />
        </Card>
        <Button label="Política de privacidade e termos" variant="ghost" icon="file" onPress={() => router.push('/privacy')} />
      </Screen>
    );
  }

  const latest = (kind: 'terms' | 'privacy' | 'marketing') => [...user.consents].reverse().find((c) => c.kind === kind);
  const marketingOn = latest('marketing')?.granted ?? false;
  const initials = user.name
    .split(' ')
    .map((p) => p[0])
    .slice(0, 2)
    .join('');

  return (
    <Screen inTabs>
      <LargeTitle title="Perfil" />
      <View style={styles.identity}>
        <View style={styles.avatar}>
          <Text variant="h2" color={colors.primary}>
            {initials}
          </Text>
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="h3">{user.name}</Text>
          <Text variant="small" color={colors.textMuted}>
            {user.email}
          </Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4 }}>
            <Badge label="Estudante" tone="primary" />
            {repo.mode === 'demo' ? <DemoBadge label="Dados salvos neste aparelho" /> : null}
          </View>
        </View>
      </View>

      <View style={{ flexDirection: 'row', gap: space.sm }}>
        <Button label="Favoritos" variant="secondary" icon="heart" size="sm" onPress={() => router.push('/favorites')} style={{ flex: 1 }} />
        <Button label="Meus chamados" variant="secondary" icon="headset" size="sm" onPress={() => router.push('/help')} style={{ flex: 1 }} />
      </View>

      <Section title="Dados pessoais">
        <Card style={{ gap: space.md }}>
          <Field label="Nome completo" value={name} onChangeText={setName} error={errors.name} autoCapitalize="words" />
          <Field label="Celular (opcional)" value={phone} onChangeText={setPhone} error={errors.phone} keyboardType="phone-pad" placeholder="(11) 91234-5678" />
          <Select label="País de origem" value={country} options={countryOptions} onChange={setCountry} searchable />
          <Select label="Aeroporto de partida" value={airport} options={airportOptions} onChange={setAirport} icon="plane" searchable />
          <Button label="Salvar dados" loading={saveProfile.loading} onPress={() => void saveProfile.run()} />
          {saveProfile.error ? <Text variant="caption" color={colors.danger}>{saveProfile.error}</Text> : null}
        </Card>
      </Section>

      <Section title="Preferências" subtitle="Usamos só para ordenar sugestões; nada é compartilhado com parceiros.">
        <Card style={{ gap: space.md }}>
          <Text variant="smallStrong" color={colors.textMuted}>
            Tipos de intercâmbio
          </Text>
          <View style={styles.wrap}>
            {EXCHANGE_TYPES.map((t) => (
              <Chip
                key={t.id}
                label={t.label}
                size="sm"
                selected={interests.includes(t.id)}
                onPress={() => setInterests((l) => (l.includes(t.id) ? l.filter((x) => x !== t.id) : [...l, t.id]))}
              />
            ))}
          </View>
          <Text variant="smallStrong" color={colors.textMuted}>
            Destinos de interesse
          </Text>
          <View style={styles.wrap}>
            {catalog.destinationCities().map((c) => (
              <Chip
                key={c.id}
                label={c.name}
                size="sm"
                selected={cities.includes(c.id)}
                onPress={() => setCities((l) => (l.includes(c.id) ? l.filter((x) => x !== c.id) : [...l, c.id]))}
              />
            ))}
          </View>
          <Button label="Salvar preferências" variant="secondary" loading={savePrefs.loading} disabled={!interests.length} onPress={() => void savePrefs.run()} />
          {!interests.length ? (
            <Text variant="caption" color={colors.textSubtle}>
              Escolha pelo menos um tipo de intercâmbio.
            </Text>
          ) : null}
        </Card>
      </Section>

      <Section title="Pesquisas recentes">
        {searches.data?.length ? (
          <Card padded={false}>
            {searches.data.map((s, i) => (
              <View key={s.id}>
                {i > 0 ? <Divider /> : null}
                <Pressable onPress={() => router.push(exploreHref(s.filters))} style={({ pressed }) => [styles.listRow, pressed && { backgroundColor: colors.surface }]} accessibilityRole="button">
                  <Icon name="clock" size={18} color={colors.textSubtle} />
                  <View style={{ flex: 1 }}>
                    <Text variant="bodyStrong" numberOfLines={1}>
                      {s.label}
                    </Text>
                    <Text variant="caption" color={colors.textSubtle}>
                      {formatDateTime(s.at)}
                      {s.filters.type ? ` · ${exchangeTypeLabel(s.filters.type)}` : ''}
                    </Text>
                  </View>
                  <Icon name="chevronRight" size={18} color={colors.textSubtle} />
                </Pressable>
              </View>
            ))}
          </Card>
        ) : (
          <Text variant="small" color={colors.textMuted}>
            Suas buscas em Explorar aparecem aqui.
          </Text>
        )}
      </Section>

      <Section title="Privacidade e dados" subtitle="Direitos garantidos pela LGPD">
        <Card style={{ gap: space.md }}>
          {(['terms', 'privacy'] as const).map((k) => {
            const c = latest(k);
            return (
              <View key={k} style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
                <Icon name="checkCircle" size={18} color={colors.success} />
                <Text variant="small" style={{ flex: 1 }}>
                  {k === 'terms' ? 'Termos de uso' : 'Política de privacidade'} aceitos
                </Text>
                <Text variant="caption" color={colors.textSubtle}>
                  {c ? `v${c.version} · ${formatDateTime(c.at)}` : '—'}
                </Text>
              </View>
            );
          })}
          <Divider />
          <Checkbox
            checked={marketingOn}
            onChange={(v) => void marketing.run(v)}
            label="Receber novidades e ofertas por e-mail"
            description="Opcional. Você pode mudar quando quiser."
          />
          <Divider />
          {repo.assistant.processing === 'cloud-ai' ? (
            <Button
              label="Retirar consentimento do assistente de IA"
              variant="ghost"
              icon="sparkle"
              onPress={() => {
                AsyncStorage.removeItem('travessia:ai-consent:v1').catch(() => undefined);
                toast('Consentimento retirado. O assistente vai pedir de novo antes de usar a IA.', 'success');
              }}
            />
          ) : null}
          <Button label="Ler política de privacidade e termos" variant="ghost" icon="file" onPress={() => router.push('/privacy')} />
          <Button label="Exportar meus dados" variant="outline" icon="copy" loading={doExport.loading} onPress={() => void doExport.run()} />
          <Button label="Excluir minha conta" variant="danger" icon="trash" onPress={() => setConfirmDelete(true)} />
        </Card>
      </Section>

      <Button label="Sair da conta" variant="outline" icon="logout" onPress={() => void signOut()} />

      <Sheet visible={!!exported} onClose={() => setExported(null)} title="Seus dados" subtitle="Cópia em JSON de tudo o que está guardado sobre você.">
        <View style={styles.code}>
          <Text variant="caption" selectable style={{ fontFamily: undefined }}>
            {exported}
          </Text>
        </View>
      </Sheet>
      <ConfirmDialog
        visible={confirmDelete}
        title="Excluir conta?"
        message="Seus planejamentos, favoritos, pesquisas e solicitações serão apagados. Pedidos contratados ficam guardados de forma anônima pelo prazo legal."
        confirmLabel="Excluir"
        danger
        loading={doDelete.loading}
        onCancel={() => setConfirmDelete(false)}
        onConfirm={() => void doDelete.run()}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  identity: { flexDirection: 'row', alignItems: 'center', gap: space.lg },
  avatar: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  listRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg },
  code: { backgroundColor: colors.surface, borderRadius: 12, padding: space.md },
});

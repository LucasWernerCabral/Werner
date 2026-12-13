import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { fieldErrors, signUpSchema } from '@travessia/shared';
import { Button, Card, Checkbox, Field, Notice, Screen, ScreenHeader, Select, Text } from '../../src/components';
import { repo } from '../../src/data';
import { useAction } from '../../src/lib/hooks';
import { useCatalog, useSession } from '../../src/lib/session';
import { colors, space } from '../../src/theme';
import { continueAfterAuth } from '../../src/lib/navigation';

export default function SignUpScreen() {
  const { next } = useLocalSearchParams<{ next?: string }>();
  const { setUser } = useSession();
  const catalog = useCatalog();
  const [form, setForm] = useState({
    name: '',
    email: '',
    password: '',
    confirmPassword: '',
    countryOfOrigin: 'BR',
    acceptTerms: false,
    acceptPrivacy: false,
    marketing: false,
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) => setForm((f) => ({ ...f, [key]: value }));

  const countries = useMemo(() => catalog.data.countries.map((c) => ({ value: c.code, label: c.name, leading: c.flag })), [catalog]);

  const submit = useAction(async () => {
    const parsed = signUpSchema.safeParse(form);
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      return;
    }
    setErrors({});
    const user = await repo.auth.signUp(parsed.data);
    setUser(user);
    continueAfterAuth(user, next);
  });

  return (
    <Screen header={<ScreenHeader title="Criar conta" back="/login" />}>
      <Text variant="body" color={colors.textMuted}>
        Conta de estudante. Empresas parceiras são cadastradas pela equipe da Travessia após análise de documentos.
      </Text>
      <Card style={{ gap: space.lg }}>
        <Field label="Nome completo" value={form.name} onChangeText={(v) => set('name', v)} autoCapitalize="words" autoComplete="name" error={errors.name} />
        <Field label="E-mail" value={form.email} onChangeText={(v) => set('email', v)} keyboardType="email-address" autoCapitalize="none" autoComplete="email" error={errors.email} />
        <Field
          label="Senha"
          value={form.password}
          onChangeText={(v) => set('password', v)}
          secure
          autoCapitalize="none"
          autoComplete="new-password"
          hint="Mínimo de 8 caracteres, com letras e números."
          error={errors.password}
        />
        <Field label="Confirmar senha" value={form.confirmPassword} onChangeText={(v) => set('confirmPassword', v)} secure autoCapitalize="none" error={errors.confirmPassword} />
        <Select label="País de origem" value={form.countryOfOrigin} options={countries} onChange={(v) => set('countryOfOrigin', v)} searchable />
      </Card>

      <Card style={{ gap: space.md }}>
        <Checkbox
          checked={form.acceptTerms}
          onChange={(v) => set('acceptTerms', v)}
          label="Li e aceito os termos de uso"
          error={errors.acceptTerms}
        />
        <Checkbox
          checked={form.acceptPrivacy}
          onChange={(v) => set('acceptPrivacy', v)}
          label="Li e aceito a política de privacidade"
          description="Explica quais dados usamos, por quê e como exercer seus direitos pela LGPD."
          error={errors.acceptPrivacy}
        />
        <Checkbox
          checked={form.marketing}
          onChange={(v) => set('marketing', v)}
          label="Quero receber novidades por e-mail (opcional)"
        />
        <Button label="Ler termos e política" variant="ghost" icon="file" onPress={() => router.push('/privacy')} />
      </Card>

      {submit.error ? <Notice tone="danger" icon="alert">{submit.error}</Notice> : null}
      <View style={{ gap: space.sm }}>
        <Button label="Criar conta" size="lg" loading={submit.loading} onPress={() => void submit.run()} />
      </View>
    </Screen>
  );
}

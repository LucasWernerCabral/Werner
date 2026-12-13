import { useState } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { fieldErrors, signInSchema } from '@travessia/shared';
import { Button, Card, Divider, Field, Logo, Notice, Screen, ScreenHeader, Text } from '../../src/components';
import { DEMO_ACCOUNT, repo } from '../../src/data';
import { useAction } from '../../src/lib/hooks';
import { continueAfterAuth } from '../../src/lib/navigation';
import { useSession } from '../../src/lib/session';
import { colors, space } from '../../src/theme';

export default function LoginScreen() {
  const { next } = useLocalSearchParams<{ next?: string }>();
  const { setUser } = useSession();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});

  const signIn = useAction(async () => {
    const parsed = signInSchema.safeParse({ email, password });
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      return;
    }
    setErrors({});
    const user = await repo.auth.signIn(parsed.data);
    setUser(user);
    continueAfterAuth(user, next);
  });

  const demo = useAction(async () => {
    if (!repo.auth.signInDemo) return;
    const user = await repo.auth.signInDemo();
    setUser(user);
    continueAfterAuth(user, next);
  });

  return (
    <Screen header={<ScreenHeader back="/" transparent />}>
      <View style={{ gap: space.md, marginTop: space.sm }}>
        <Logo />
        <Text variant="h1">Entrar</Text>
        <Text variant="body" color={colors.textMuted}>
          Acesse seus planejamentos, favoritos e contratações.
        </Text>
      </View>

      <Card style={{ gap: space.lg }}>
        <Field
          label="E-mail"
          value={email}
          onChangeText={setEmail}
          keyboardType="email-address"
          autoCapitalize="none"
          autoComplete="email"
          icon="user"
          error={errors.email}
        />
        <Field
          label="Senha"
          value={password}
          onChangeText={setPassword}
          secure
          autoCapitalize="none"
          autoComplete="password"
          icon="lock"
          error={errors.password}
          onSubmitEditing={() => void signIn.run()}
        />
        {signIn.error ? <Notice tone="danger" icon="alert">{signIn.error}</Notice> : null}
        <Button label="Entrar" size="lg" loading={signIn.loading} onPress={() => void signIn.run()} />
        <Text variant="caption" color={colors.textSubtle} align="center">
          Login com Google e Apple fica disponível quando o provedor social for configurado.
        </Text>
      </Card>

      {repo.mode === 'demo' ? (
        <Card style={{ gap: space.md, backgroundColor: colors.accentSoft, borderColor: colors.accentSoft }}>
          <Text variant="bodyStrong">Quer só conhecer o app?</Text>
          <Text variant="small" color={colors.textMuted}>
            Use a conta demonstrativa ({DEMO_ACCOUNT.email}). Tudo fica salvo apenas neste aparelho.
          </Text>
          <Button label="Entrar com a conta demonstrativa" variant="accent" icon="sparkle" loading={demo.loading} onPress={() => void demo.run()} />
        </Card>
      ) : null}

      <Divider />
      <View style={{ alignItems: 'center', gap: space.sm }}>
        <Text variant="small" color={colors.textMuted}>
          Ainda não tem conta?
        </Text>
        <Button label="Criar conta" variant="outline" onPress={() => router.replace(next ? `/signup?next=${encodeURIComponent(next)}` : '/signup')} />
      </View>
    </Screen>
  );
}

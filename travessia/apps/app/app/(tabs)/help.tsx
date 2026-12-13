import { useCallback } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { TICKET_STATUS_LABEL, formatDate, formatDateTime, type SupportTicket } from '@travessia/shared';
import { Badge, Button, Card, Icon, LargeTitle, Screen, Section, SkeletonList, Text } from '../../src/components';
import { repo } from '../../src/data';
import { SuggestionChips } from '../../src/features/support/Chat';
import { useAsync } from '../../src/lib/hooks';
import { loginHref, useSession } from '../../src/lib/session';
import { colors, radius, space } from '../../src/theme';

const QUICK = ['Como peço estorno?', 'Como funciona o pagamento?', 'Posso pagar com milhas?', 'Recebi uma cobrança suspeita'];

function TicketRow({ t }: { t: SupportTicket }) {
  const tone = t.status === 'resolved' ? 'success' : t.status === 'closed' ? 'neutral' : t.status === 'in_progress' ? 'primary' : 'warning';
  return (
    <Pressable accessibilityRole="button" onPress={() => router.push(`/support/ticket/${t.id}`)} style={({ pressed }) => [styles.ticket, pressed && { backgroundColor: colors.surface }]}>
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="smallStrong" numberOfLines={1}>
          {t.subject}
        </Text>
        <Text variant="caption" color={colors.textMuted}>
          Protocolo {t.protocol} · atualizado {formatDateTime(t.updatedAt)}
        </Text>
        {t.status === 'open' ? (
          <Text variant="caption" color={colors.textSubtle}>
            Resposta até {formatDate(t.dueAt)}
          </Text>
        ) : null}
      </View>
      <Badge label={TICKET_STATUS_LABEL[t.status]} tone={tone} />
    </Pressable>
  );
}

export default function HelpScreen() {
  const { user } = useSession();
  const tickets = useAsync(() => repo.support.list(), [user?.id], { enabled: !!user });
  useFocusEffect(
    useCallback(() => {
      if (user) void tickets.reload();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [user?.id]),
  );

  return (
    <Screen inTabs>
      <LargeTitle title="Ajuda" subtitle="Atendimento, assistente de viagem e seus chamados" />

      <Card onPress={() => router.push('/assistant')} style={styles.assistant} accessibilityLabel="Abrir o assistente de viagem">
        <View style={styles.assistantIcon}>
          <Icon name="sparkle" size={24} color={colors.white} />
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="bodyStrong" color={colors.white}>
            Assistente de viagem
          </Text>
          <Text variant="small" color={colors.onNavyMuted}>
            Diga destino, tempo e estratégia. Ele monta o pacote com curso, voo, câmbio e chip pelo melhor preço.
          </Text>
        </View>
        <Icon name="chevronRight" size={20} color={colors.white} />
      </Card>

      <Section title="Atendimento" subtitle="Respostas na hora; se precisar, chamamos uma pessoa.">
        <Card style={{ gap: space.md }}>
          <Pressable accessibilityRole="button" onPress={() => router.push('/support/chat')} style={styles.ask}>
            <Icon name="message" size={20} color={colors.textSubtle} />
            <Text variant="body" color={colors.textSubtle} style={{ flex: 1 }}>
              Escreva sua dúvida…
            </Text>
            <Icon name="send" size={18} color={colors.primary} />
          </Pressable>
          <SuggestionChips items={QUICK} onPick={(q) => router.push(`/support/chat?q=${encodeURIComponent(q)}`)} />
          <Button
            label="Falar com uma pessoa"
            variant="outline"
            icon="headset"
            onPress={() => router.push(user ? '/support/new' : loginHref('/support/new'))}
          />
        </Card>
      </Section>

      <Section title="Meus chamados">
        {!user ? (
          <Card style={{ gap: space.sm }}>
            <Text variant="small" color={colors.textMuted}>
              Entre na sua conta para abrir e acompanhar chamados.
            </Text>
            <Button label="Entrar" size="sm" onPress={() => router.push(loginHref('/help'))} style={{ alignSelf: 'flex-start' }} />
          </Card>
        ) : tickets.loading && !tickets.data ? (
          <SkeletonList count={2} height={64} />
        ) : tickets.data?.length ? (
          <Card padded={false}>
            {tickets.data.map((t, i) => (
              <View key={t.id} style={i > 0 ? { borderTopWidth: 1, borderTopColor: colors.border } : undefined}>
                <TicketRow t={t} />
              </View>
            ))}
          </Card>
        ) : (
          <Text variant="small" color={colors.textMuted}>
            Nenhum chamado aberto. Cada chamado recebe um protocolo e é respondido em até 5 dias.
          </Text>
        )}
      </Section>

      <Card style={{ gap: space.sm, backgroundColor: colors.surface, borderColor: colors.surface }}>
        <View style={{ flexDirection: 'row', gap: space.sm, alignItems: 'center' }}>
          <Icon name="shield" size={20} color={colors.accentStrong} />
          <Text variant="bodyStrong">Segurança</Text>
        </View>
        <Text variant="small" color={colors.textMuted}>
          Pagamentos acontecem só no checkout do app. A Travessia nunca pede senha, código de verificação ou PIX por WhatsApp, e-mail ou link. Estornos voltam sempre pelo mesmo meio de pagamento.
        </Text>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  assistant: { backgroundColor: colors.navy, borderColor: colors.navy, flexDirection: 'row', alignItems: 'center', gap: space.md },
  assistantIcon: { width: 48, height: 48, borderRadius: 24, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  ask: { flexDirection: 'row', alignItems: 'center', gap: space.sm, borderWidth: 1, borderColor: colors.border, borderRadius: radius.pill, paddingHorizontal: 16, minHeight: 48 },
  ticket: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg },
});

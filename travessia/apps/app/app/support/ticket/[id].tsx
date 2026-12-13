import { useEffect, useRef } from 'react';
import { ScrollView, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { TICKET_CATEGORY_LABEL, TICKET_STATUS_LABEL, formatDate, formatDateTime } from '@travessia/shared';
import { Badge, Button, ErrorState, LoadingState, Screen, ScreenHeader, Text, useToast } from '../../../src/components';
import { repo } from '../../../src/data';
import { ChatBubble, Composer } from '../../../src/features/support/Chat';
import { useAction, useAsync } from '../../../src/lib/hooks';
import { useRequireAuth } from '../../../src/lib/session';
import { colors, space } from '../../../src/theme';

export default function TicketScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const user = useRequireAuth();
  const toast = useToast();
  const ticket = useAsync(() => repo.support.get(id), [id], { enabled: !!user });
  const scroll = useRef<ScrollView>(null);

  const reply = useAction(async (body: string) => {
    ticket.setData(await repo.support.reply(id, { body }));
  });
  const close = useAction(async () => {
    ticket.setData(await repo.support.close(id));
    toast('Chamado encerrado', 'success');
  });

  useEffect(() => {
    const t = setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 50);
    return () => clearTimeout(t);
  }, [ticket.data?.messages.length]);

  if (ticket.loading && !ticket.data) return <LoadingState />;
  if (ticket.error || !ticket.data) return <ErrorState message={ticket.error ?? 'Chamado não encontrado.'} onRetry={ticket.reload} />;
  const t = ticket.data;
  const closed = t.status === 'closed';

  return (
    <Screen
      scroll={false}
      padded={false}
      header={<ScreenHeader title={t.subject} subtitle={`Protocolo ${t.protocol}`} back="/help" />}
      footer={closed ? <Text variant="small" color={colors.textMuted} align="center">Chamado encerrado. Abra um novo se precisar.</Text> : <Composer placeholder="Escreva uma mensagem" onSend={(b) => void reply.run(b)} busy={reply.loading} />}
    >
      <ScrollView ref={scroll} style={{ flex: 1 }} contentContainerStyle={{ padding: space.xl, gap: space.md }}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
          <Badge label={TICKET_STATUS_LABEL[t.status]} tone={t.status === 'open' ? 'warning' : t.status === 'resolved' ? 'success' : 'neutral'} />
          <Badge label={TICKET_CATEGORY_LABEL[t.category]} tone="primary" />
          {t.status === 'open' ? (
            <Text variant="caption" color={colors.textMuted}>
              Resposta até {formatDate(t.dueAt)}
            </Text>
          ) : null}
        </View>
        {t.orderId ? <Button label="Ver pedido relacionado" variant="ghost" size="sm" icon="file" onPress={() => router.push(`/order/${t.orderId}`)} style={{ alignSelf: 'flex-start' }} /> : null}
        {t.messages.map((m) => (
          <ChatBubble key={m.id} mine={m.author === 'user'} author={m.authorName} time={formatDateTime(m.at)}>
            {m.body}
          </ChatBubble>
        ))}
        {reply.error ? (
          <Text variant="caption" color={colors.danger}>
            {reply.error}
          </Text>
        ) : null}
        {!closed ? <Button label="Encerrar chamado" variant="ghost" size="sm" icon="check" loading={close.loading} onPress={() => void close.run()} style={{ alignSelf: 'center' }} /> : null}
      </ScrollView>
    </Screen>
  );
}

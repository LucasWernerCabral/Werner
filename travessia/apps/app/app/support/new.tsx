import { useState } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { TICKET_CATEGORY_LABEL, fieldErrors, ticketCreateSchema, type TicketCategory } from '@travessia/shared';
import { Button, Card, Chip, Field, Notice, Screen, ScreenHeader, Section, Text, useToast } from '../../src/components';
import { repo } from '../../src/data';
import { useAction, useAsync } from '../../src/lib/hooks';
import { useRequireAuth } from '../../src/lib/session';
import { colors, space } from '../../src/theme';

const CATEGORIES = Object.keys(TICKET_CATEGORY_LABEL) as TicketCategory[];

export default function NewTicketScreen() {
  const params = useLocalSearchParams<{ orderId?: string; category?: string; body?: string; channel?: string }>();
  const user = useRequireAuth();
  const toast = useToast();
  const orders = useAsync(() => repo.orders.list(), [], { enabled: !!user });
  const [category, setCategory] = useState<TicketCategory | null>((params.category as TicketCategory) || null);
  const [orderId, setOrderId] = useState<string | undefined>(params.orderId);
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState(params.body ?? '');
  const [errors, setErrors] = useState<Record<string, string>>({});

  const submit = useAction(async () => {
    const input = { category, subject, body, orderId, channel: params.channel === 'chat' ? 'chat' : 'app' };
    const parsed = ticketCreateSchema.safeParse(input);
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      return;
    }
    setErrors({});
    const ticket = await repo.support.create(parsed.data);
    toast(`Chamado aberto · protocolo ${ticket.protocol}`, 'success');
    router.replace(`/support/ticket/${ticket.id}`);
  });

  return (
    <Screen
      header={<ScreenHeader title="Falar com uma pessoa" subtitle="Abrir chamado no SAC" back="/help" />}
      footer={<Button label="Abrir chamado" icon="send" loading={submit.loading} onPress={() => void submit.run()} />}
    >
      <Notice tone="primary" icon="clock">
        Você recebe um protocolo na hora. Uma pessoa da equipe responde em até 5 dias, aqui no app e por e-mail.
      </Notice>

      <Section title="Assunto">
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
          {CATEGORIES.map((c) => (
            <Chip key={c} label={TICKET_CATEGORY_LABEL[c]} selected={category === c} onPress={() => setCategory(c)} />
          ))}
        </View>
        {errors.category ? (
          <Text variant="caption" color={colors.danger}>
            {errors.category}
          </Text>
        ) : null}
      </Section>

      {orders.data?.length ? (
        <Section title="Pedido relacionado" subtitle="Opcional">
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
            <Chip label="Nenhum" selected={!orderId} onPress={() => setOrderId(undefined)} />
            {orders.data.map((o) => (
              <Chip key={o.id} label={`${o.code} · ${o.planName}`} selected={orderId === o.id} onPress={() => setOrderId(o.id)} />
            ))}
          </View>
        </Section>
      ) : null}

      <Card style={{ gap: space.md }}>
        <Field label="Título" value={subject} onChangeText={setSubject} maxLength={120} error={errors.subject} placeholder="Ex.: Quero mudar a data do curso" />
        <Field label="Conte o que aconteceu" value={body} onChangeText={setBody} multiline maxLength={4000} error={errors.body} placeholder="Quanto mais detalhes, mais rápida a solução." />
        <Text variant="caption" color={colors.textSubtle}>
          Não escreva senhas nem dados de cartão. Para estorno, use "Cancelar itens e pedir estorno" no pedido: o valor é calculado na hora.
        </Text>
      </Card>
    </Screen>
  );
}

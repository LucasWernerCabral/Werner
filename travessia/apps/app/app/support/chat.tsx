import { useEffect, useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { BOT_NAME, BOT_WELCOME, HANDOFF, botReply, type BotReply } from '@travessia/shared';
import { Button, Screen, ScreenHeader, Text } from '../../src/components';
import { ChatBubble, Composer, SuggestionChips, TypingBubble } from '../../src/features/support/Chat';
import { loginHref, useSession } from '../../src/lib/session';
import { colors, space } from '../../src/theme';

type Message = { id: number; mine: boolean; text: string; reply?: BotReply };

export default function SupportChatScreen() {
  const { q } = useLocalSearchParams<{ q?: string }>();
  const { user } = useSession();
  const [messages, setMessages] = useState<Message[]>([{ id: 0, mine: false, text: BOT_WELCOME.text, reply: BOT_WELCOME }]);
  const [typing, setTyping] = useState(false);
  const scroll = useRef<ScrollView>(null);
  const seq = useRef(1);
  const lastQuestion = useRef('');

  const send = (text: string) => {
    lastQuestion.current = text;
    setMessages((m) => [...m, { id: seq.current++, mine: true, text }]);
    setTyping(true);
    setTimeout(() => {
      const reply = botReply(text);
      setMessages((m) => [...m, { id: seq.current++, mine: false, text: reply.text, reply }]);
      setTyping(false);
    }, 450);
  };

  useEffect(() => {
    if (q) send(q);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const t = setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 50);
    return () => clearTimeout(t);
  }, [messages.length, typing]);

  const openAction = (href: string) => {
    if (href === HANDOFF) {
      const target = `/support/new?channel=chat&body=${encodeURIComponent(lastQuestion.current)}`;
      router.push(user ? target : loginHref(target));
    } else {
      router.push(href);
    }
  };

  const last = [...messages].reverse().find((m) => !m.mine)?.reply;

  return (
    <Screen
      scroll={false}
      padded={false}
      header={<ScreenHeader title="Atendimento" subtitle={`${BOT_NAME} · respostas automáticas`} back="/help" />}
      footer={<Composer placeholder="Escreva sua dúvida" onSend={send} busy={typing} />}
    >
      <ScrollView ref={scroll} style={{ flex: 1 }} contentContainerStyle={{ padding: space.xl, gap: space.md }} keyboardShouldPersistTaps="handled">
        <Text variant="caption" color={colors.textSubtle} align="center">
          Atendimento automático. Não escreva senhas, dados de cartão ou CPF aqui.
        </Text>
        {messages.map((m) => (
          <View key={m.id} style={{ gap: space.sm }}>
            <ChatBubble mine={m.mine} author={m.mine ? undefined : BOT_NAME}>
              {m.text}
            </ChatBubble>
            {!m.mine && m.reply?.actions.length ? (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
                {m.reply.actions.map((a) => (
                  <Button key={a.label} label={a.label} size="sm" variant={a.href === HANDOFF ? 'primary' : 'secondary'} icon={a.href === HANDOFF ? 'headset' : 'arrowRight'} onPress={() => openAction(a.href)} />
                ))}
              </View>
            ) : null}
          </View>
        ))}
        {typing ? <TypingBubble /> : null}
        {!typing && last ? <SuggestionChips items={last.suggestions} onPick={send} /> : null}
      </ScrollView>
    </Screen>
  );
}

import { useEffect, useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { router, useLocalSearchParams } from 'expo-router';
import {
  TRIP_STRATEGIES,
  isDomainError,
  proposalPatches,
  type TripProposal,
  type TripRequest,
  type TripStrategy,
} from '@travessia/shared';
import { Badge, Button, Chip, Notice, Screen, ScreenHeader, Sheet, Text, useToast } from '../src/components';
import { repo } from '../src/data';
import { ProposalCard } from '../src/features/assistant/ProposalCard';
import { ChatBubble, Composer, SuggestionChips, TypingBubble } from '../src/features/support/Chat';
import { loginHref, useSession } from '../src/lib/session';
import { colors, space } from '../src/theme';

const CONSENT_KEY = 'travessia:ai-consent:v1';
const STRATEGY_PHRASE: Record<TripStrategy, string> = {
  cheapest: 'O mais barato',
  balanced: 'Equilíbrio entre preço e qualidade',
  miles: 'Usar minhas milhas',
  fastest: 'Menos tempo de voo',
  flexible: 'Datas flexíveis',
};
const WELCOME =
  'Oi! Eu monto o seu intercâmbio completo — curso, passagem, câmbio e chip — pela estratégia que você preferir. Diga destino (ou "qualquer lugar"), quanto tempo, quando quer começar e o que pesa mais pra você.';

type Message = { id: number; mine: boolean; text: string; proposal?: TripProposal; suggestions?: string[] };

export default function AssistantScreen() {
  const { q } = useLocalSearchParams<{ q?: string }>();
  const { user } = useSession();
  const toast = useToast();
  const [messages, setMessages] = useState<Message[]>([
    { id: 0, mine: false, text: WELCOME, suggestions: ['Qualquer lugar, 12 semanas, o mais barato', 'Dublin em março usando 200 mil milhas', 'Canadá com trabalho, datas flexíveis'] },
  ]);
  const [request, setRequest] = useState<TripRequest | undefined>();
  const [busy, setBusy] = useState(false);
  const [building, setBuilding] = useState<number | null>(null);
  const [consent, setConsent] = useState<boolean | null>(repo.assistant.processing === 'device' ? true : null);
  const [pending, setPending] = useState<string | null>(null);
  const scroll = useRef<ScrollView>(null);
  const seq = useRef(1);

  useEffect(() => {
    if (repo.assistant.processing === 'device') return;
    AsyncStorage.getItem(CONSENT_KEY)
      .then((v) => setConsent(v === 'yes'))
      .catch(() => setConsent(false));
  }, []);

  useEffect(() => {
    const t = setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 60);
    return () => clearTimeout(t);
  }, [messages.length, busy]);

  const ask = async (text: string) => {
    if (consent === false || consent === null) {
      setPending(text);
      return;
    }
    const history = messages.slice(-8).map((m) => ({ role: m.mine ? ('user' as const) : ('assistant' as const), text: m.text }));
    setMessages((m) => [...m, { id: seq.current++, mine: true, text }]);
    setBusy(true);
    try {
      const reply = await repo.assistant.chat({ message: text, request, history });
      setRequest(reply.request);
      setMessages((m) => [...m, { id: seq.current++, mine: false, text: reply.text, proposal: reply.proposal, suggestions: reply.suggestions }]);
    } catch (e) {
      setMessages((m) => [...m, { id: seq.current++, mine: false, text: isDomainError(e) ? e.message : 'Não consegui responder agora. Tente de novo em instantes.' }]);
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (q && consent) void ask(q);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [consent]);

  const build = async (id: number, p: TripProposal) => {
    if (!user) {
      router.push(loginHref('/assistant'));
      return;
    }
    setBuilding(id);
    try {
      const { create, updates } = proposalPatches(p);
      let view = await repo.plans.create({ ...create, name: `Intercâmbio em ${p.city.name}` });
      for (const patch of updates) view = await repo.plans.update(view.plan.id, patch);
      toast('Pacote montado. Revise e contrate.', 'success');
      router.push(`/plan/${view.plan.id}/summary`);
    } catch (e) {
      toast(isDomainError(e) ? e.message : 'Não consegui montar o pacote.', 'danger');
    } finally {
      setBuilding(null);
    }
  };

  const last = [...messages].reverse().find((m) => !m.mine);

  return (
    <Screen
      scroll={false}
      padded={false}
      header={<ScreenHeader title="Assistente de viagem" subtitle="Monta o pacote pela sua estratégia" right={<Badge label="IA" tone="primary" icon="sparkle" />} />}
      footer={<Composer placeholder='Ex.: "Malta em janeiro, até R$ 30 mil"' onSend={(t) => void ask(t)} busy={busy} />}
    >
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ gap: space.sm, paddingHorizontal: space.xl, paddingVertical: space.md }}>
        {TRIP_STRATEGIES.map((s) => (
          <Chip key={s.id} label={s.label} size="sm" selected={request?.strategy === s.id} onPress={() => void ask(STRATEGY_PHRASE[s.id])} />
        ))}
      </ScrollView>
      <ScrollView ref={scroll} style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: space.xl, paddingBottom: space.xl, gap: space.md }} keyboardShouldPersistTaps="handled">
        <Text variant="caption" color={colors.textSubtle} align="center">
          {repo.assistant.processing === 'device'
            ? 'Nesta demonstração, o assistente roda no seu aparelho: nada do que você escreve sai dele.'
            : 'Suas mensagens são processadas por IA (Claude, da Anthropic) só para montar a sugestão. Não escreva CPF, cartão ou senhas.'}
        </Text>
        {messages.map((m) => (
          <View key={m.id} style={{ gap: space.sm }}>
            <ChatBubble mine={m.mine} author={m.mine ? undefined : 'Assistente'}>
              {m.text}
            </ChatBubble>
            {m.proposal ? (
              <ProposalCard p={m.proposal} building={building === m.id} onBuild={() => void build(m.id, m.proposal as TripProposal)} onAlternative={(city) => void ask(city)} />
            ) : null}
          </View>
        ))}
        {busy ? <TypingBubble /> : null}
        {!busy && last?.suggestions ? <SuggestionChips items={last.suggestions} onPick={(t) => void ask(t)} /> : null}
      </ScrollView>

      <Sheet
        visible={pending !== null}
        onClose={() => setPending(null)}
        title="Usar o assistente com IA"
        footer={
          <Button
            label="Concordo e continuar"
            onPress={() => {
              const text = pending;
              AsyncStorage.setItem(CONSENT_KEY, 'yes').catch(() => undefined);
              setConsent(true);
              setPending(null);
              if (text) setTimeout(() => void ask(text), 0);
            }}
          />
        }
      >
        <Notice tone="primary" icon="sparkle">
          Para montar a sugestão, o que você escreve aqui é enviado à Anthropic, empresa que fornece a IA (Claude). Não enviamos seu nome, e-mail, CPF ou dados de pagamento. Pelos termos comerciais da Anthropic, mensagens enviadas pela API não são usadas para treinar modelos.
        </Notice>
        <Text variant="small" color={colors.textMuted}>
          Os preços vêm sempre do catálogo da Travessia, nunca da IA. Você pode usar o app normalmente sem o assistente e retirar este consentimento em Perfil.
        </Text>
      </Sheet>
    </Screen>
  );
}

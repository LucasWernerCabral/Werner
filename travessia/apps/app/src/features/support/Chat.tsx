import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { Icon, Text } from '../../components';
import { colors, fonts, radius, space } from '../../theme';

export function ChatBubble({ mine, author, children, time }: { mine: boolean; author?: string; children: ReactNode; time?: string }) {
  return (
    <View style={[styles.row, mine ? styles.rowMine : null]}>
      <View style={[styles.bubble, mine ? styles.mine : styles.theirs]}>
        {author && !mine ? (
          <Text variant="caption" color={colors.primary} style={{ marginBottom: 2 }}>
            {author}
          </Text>
        ) : null}
        {typeof children === 'string' ? (
          <Text variant="body" color={mine ? colors.white : colors.text}>
            {children}
          </Text>
        ) : (
          children
        )}
        {time ? (
          <Text variant="caption" color={mine ? 'rgba(255,255,255,0.75)' : colors.textSubtle} style={{ marginTop: 4, alignSelf: 'flex-end' }}>
            {time}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

export function SuggestionChips({ items, onPick }: { items: string[]; onPick: (text: string) => void }) {
  if (!items.length) return null;
  return (
    <View style={styles.chips}>
      {items.map((s) => (
        <Pressable key={s} accessibilityRole="button" onPress={() => onPick(s)} style={styles.chip}>
          <Text variant="smallStrong" color={colors.primary}>
            {s}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

/** Campo de mensagem com botão de enviar (fica no rodapé da tela). */
export function Composer({ placeholder, onSend, busy, maxLength = 1000 }: { placeholder: string; onSend: (text: string) => void; busy?: boolean; maxLength?: number }) {
  const [text, setText] = useState('');
  const send = () => {
    const t = text.trim();
    if (!t || busy) return;
    onSend(t);
    setText('');
  };
  return (
    <View style={styles.composer}>
      <TextInput
        accessibilityLabel={placeholder}
        value={text}
        onChangeText={setText}
        placeholder={placeholder}
        placeholderTextColor={colors.textSubtle}
        onSubmitEditing={send}
        returnKeyType="send"
        maxLength={maxLength}
        style={styles.input}
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Enviar"
        onPress={send}
        disabled={!text.trim() || busy}
        style={[styles.send, (!text.trim() || busy) && { opacity: 0.4 }]}
      >
        <Icon name="send" size={20} color={colors.white} />
      </Pressable>
    </View>
  );
}

export function TypingBubble() {
  return (
    <ChatBubble mine={false}>
      <Text variant="body" color={colors.textSubtle}>
        Digitando…
      </Text>
    </ChatBubble>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'flex-start' },
  rowMine: { justifyContent: 'flex-end' },
  bubble: { maxWidth: '86%', paddingHorizontal: 14, paddingVertical: 10, borderRadius: 18 },
  mine: { backgroundColor: colors.primary, borderBottomRightRadius: 6 },
  theirs: { backgroundColor: colors.surface, borderBottomLeftRadius: 6, borderWidth: 1, borderColor: colors.border },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  chip: { borderWidth: 1, borderColor: colors.primary, borderRadius: radius.pill, paddingHorizontal: 12, paddingVertical: 7, backgroundColor: colors.white },
  composer: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  input: {
    flex: 1,
    minHeight: 46,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.pill,
    paddingHorizontal: 16,
    fontFamily: fonts.medium,
    fontSize: 15,
    color: colors.text,
    backgroundColor: colors.white,
  },
  send: { width: 46, height: 46, borderRadius: 23, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
});

import { View } from 'react-native';
import { formatMoney, formatMoneyShort, type Money } from '@travessia/shared';
import { colors, type TypeVariant } from '../theme';
import { Text } from './Text';

/** Valor em reais com a moeda original logo abaixo, quando diferente. */
export function Price({
  brl,
  original,
  variant = 'bodyStrong',
  align = 'right',
  short,
  suffix,
}: {
  brl: number;
  original?: Money;
  variant?: TypeVariant;
  align?: 'left' | 'right';
  short?: boolean;
  suffix?: string;
}) {
  const fmt = short ? formatMoneyShort : formatMoney;
  return (
    <View style={{ alignItems: align === 'right' ? 'flex-end' : 'flex-start' }}>
      <Text variant={variant} align={align}>
        {fmt(brl)}
        {suffix ? <Text variant="small" color={colors.textMuted}>{suffix}</Text> : null}
      </Text>
      {original && original.currency !== 'BRL' ? (
        <Text variant="caption" color={colors.textSubtle} align={align}>
          {fmt(original.amount, original.currency)}
          {suffix ?? ''}
        </Text>
      ) : null}
    </View>
  );
}

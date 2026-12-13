/**
 * Calendário de datas com preço por dia (estilo "mês inteiro" dos metabuscadores).
 * Modo intervalo: primeiro toque marca a ida, o segundo a volta.
 */
import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import {
  WEEKDAY_INITIALS,
  addMonths,
  formatMoneyCompact,
  formatMonth,
  formatWeekdayDate,
  monthDays,
  priceBands,
  todayISO,
  weekdayIndex,
  type CalendarDay,
} from '@travessia/shared';
import { colors, fonts, space } from '../theme';
import { Button, IconButton } from './Button';
import { Sheet } from './Sheet';
import { Text } from './Text';

export type PriceLoader = (dates: string[], vary: 'depart' | 'return', depart?: string) => Promise<CalendarDay[]>;

interface Props {
  visible: boolean;
  onClose: () => void;
  title: string;
  mode: 'single' | 'range';
  start?: string;
  end?: string;
  minDate?: string;
  /** Carrega o menor preço de cada dia do mês visível (opcional). */
  priceLoader?: PriceLoader;
  onConfirm: (start: string, end?: string) => void;
}

const BAND_COLOR = { low: colors.priceLow, mid: colors.priceMid, high: colors.priceHigh } as const;

export function CalendarSheet({ visible, onClose, title, mode, start, end, minDate, priceLoader, onConfirm }: Props) {
  const min = minDate ?? todayISO();
  const [a, setA] = useState<string | undefined>(start);
  const [b, setB] = useState<string | undefined>(end);
  const [month, setMonth] = useState((start ?? min).slice(0, 7));
  const [prices, setPrices] = useState<Map<string, number | null>>(new Map());
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setA(start);
    setB(end);
    setMonth((start ?? min).slice(0, 7));
  }, [visible]); // eslint-disable-line react-hooks/exhaustive-deps

  // Escolhendo a volta: preços variam pela data de volta; senão, pela data de ida.
  const choosingReturn = mode === 'range' && !!a && !b;
  const days = useMemo(() => monthDays(month), [month]);

  useEffect(() => {
    if (!visible || !priceLoader) return;
    let alive = true;
    setLoading(true);
    const dates = days.filter((d) => d >= min && (!choosingReturn || (a && d > a)));
    priceLoader(dates, choosingReturn ? 'return' : 'depart', a)
      .then((list) => {
        if (alive) setPrices(new Map(list.map((x) => [x.date, x.minBRL])));
      })
      .catch(() => alive && setPrices(new Map()))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [visible, days, choosingReturn, a, priceLoader, min]);

  const bands = useMemo(
    () => priceBands([...prices.entries()].map(([date, minBRL]) => ({ date, minBRL }))),
    [prices],
  );

  const pick = (d: string) => {
    if (d < min) return;
    if (mode === 'single') {
      setA(d);
      return;
    }
    if (!a || b || d <= a) {
      setA(d);
      setB(undefined);
    } else {
      setB(d);
    }
  };

  const lead = weekdayIndex(days[0] ?? `${month}-01`);
  const cells: (string | null)[] = [...Array.from({ length: lead }, () => null), ...days];
  while (cells.length % 7) cells.push(null);
  const weeks = Array.from({ length: cells.length / 7 }, (_, i) => cells.slice(i * 7, i * 7 + 7));
  const canConfirm = mode === 'single' ? !!a : !!a && !!b;

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={title}
      subtitle={
        mode === 'range'
          ? `${a ? `Ida ${formatWeekdayDate(a)}` : 'Escolha a ida'}${a ? (b ? ` · Volta ${formatWeekdayDate(b)}` : ' · agora a volta') : ''}`
          : a
            ? formatWeekdayDate(a)
            : 'Escolha a data'
      }
      footer={
        <View style={{ gap: space.sm }}>
          {priceLoader ? (
            <View style={styles.legend}>
              {(['low', 'mid', 'high'] as const).map((k) => (
                <View key={k} style={styles.legendItem}>
                  <View style={[styles.legendDot, { backgroundColor: BAND_COLOR[k] }]} />
                  <Text variant="caption" color={colors.textMuted}>
                    {k === 'low' ? 'Mais barato' : k === 'mid' ? 'Médio' : 'Mais caro'}
                  </Text>
                </View>
              ))}
              <Text variant="caption" color={colors.textSubtle} style={{ flex: 1 }} align="right">
                {loading ? 'Calculando…' : choosingReturn ? 'Preço pela data de volta' : 'Menor preço por ida'}
              </Text>
            </View>
          ) : null}
          <Button label="Confirmar datas" disabled={!canConfirm} onPress={() => a && onConfirm(a, mode === 'range' ? b : undefined)} />
        </View>
      }
    >
      <View style={styles.monthBar}>
        <IconButton icon="chevronLeft" label="Mês anterior" size={36} disabled={month <= min.slice(0, 7)} onPress={() => setMonth(addMonths(month, -1))} />
        <Text variant="h3" style={{ flex: 1 }} align="center">
          {formatMonth(month).replace(/^./, (c) => c.toUpperCase())}
        </Text>
        <IconButton icon="chevronRight" label="Próximo mês" size={36} onPress={() => setMonth(addMonths(month, 1))} />
      </View>
      <View style={styles.week}>
        {WEEKDAY_INITIALS.map((w, i) => (
          <Text key={i} variant="caption" color={colors.textSubtle} align="center" style={styles.cellW}>
            {w}
          </Text>
        ))}
      </View>
      {weeks.map((week, wi) => (
        <View key={wi} style={styles.week}>
          {week.map((d, i) => {
            if (!d) return <View key={`e${i}`} style={styles.cellW} />;
            const disabled = d < min || (choosingReturn && !!a && d <= a);
            const isA = d === a;
            const isB = d === b;
            const inRange = !!a && !!b && d > a && d < b;
            const price = prices.get(d);
            const band = bands.get(d);
            return (
              <Pressable
                key={d}
                accessibilityRole="button"
                accessibilityState={{ disabled, selected: isA || isB }}
                accessibilityLabel={`${formatWeekdayDate(d)}${price ? `, desde ${formatMoneyCompact(price)}` : ''}`}
                disabled={disabled}
                onPress={() => pick(d)}
                style={[styles.cellW, styles.cell, inRange && styles.inRange]}
              >
                <View style={[styles.dayCircle, (isA || isB) && styles.daySelected]}>
                  <Text
                    style={{
                      fontFamily: isA || isB ? fonts.bold : fonts.medium,
                      fontSize: 14,
                      lineHeight: 18,
                      color: isA || isB ? colors.white : disabled ? colors.borderStrong : colors.text,
                    }}
                  >
                    {Number(d.slice(8))}
                  </Text>
                </View>
                <Text
                  style={{
                    fontFamily: fonts.semibold,
                    fontSize: 9.5,
                    lineHeight: 12,
                    color: band ? BAND_COLOR[band] : colors.textSubtle,
                  }}
                  numberOfLines={1}
                >
                  {!disabled && price ? formatMoneyCompact(price).replace('R$ ', '') : ' '}
                </Text>
              </Pressable>
            );
          })}
        </View>
      ))}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  monthBar: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginBottom: space.xs },
  week: { flexDirection: 'row' },
  cellW: { width: '14.2857%' },
  cell: { alignItems: 'center', paddingVertical: 3, gap: 1 },
  inRange: { backgroundColor: colors.primarySoft },
  dayCircle: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  daySelected: { backgroundColor: colors.primary },
  legend: { flexDirection: 'row', alignItems: 'center', gap: space.md, flexWrap: 'wrap' },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  legendDot: { width: 8, height: 8, borderRadius: 4 },
});


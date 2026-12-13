import { useCallback, useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import {
  BUILDER_STEPS,
  errorMessage,
  formatMoney,
  planMiles,
  stepStates,
  type ExchangeType,
  type PlanPatch,
  type StepId,
} from '@travessia/shared';
import {
  Button,
  ErrorState,
  Icon,
  LoadingState,
  ProgressBar,
  Screen,
  ScreenHeader,
  Text,
  useToast,
} from '../../src/components';
import { repo } from '../../src/data';
import type { PlanView } from '../../src/data/repository';
import { ItemsSheet } from '../../src/features/builder/ItemsSheet';
import { StepAccommodation } from '../../src/features/builder/StepAccommodation';
import { StepCourse } from '../../src/features/builder/StepCourse';
import { StepDestination } from '../../src/features/builder/StepDestination';
import { StepExtras } from '../../src/features/builder/StepExtras';
import { StepFlights } from '../../src/features/builder/StepFlights';
import { StepFx } from '../../src/features/builder/StepFx';
import { StepTelecom } from '../../src/features/builder/StepTelecom';
import type { StepProps } from '../../src/features/builder/types';
import { useRequireAuth } from '../../src/lib/session';
import { colors, radius, space } from '../../src/theme';

const STEP_COMPONENT: Record<StepId, (p: StepProps) => ReactElement> = {
  destino: StepDestination,
  curso: StepCourse,
  hospedagem: StepAccommodation,
  passagens: StepFlights,
  cambio: StepFx,
  telefonia: StepTelecom,
  extras: StepExtras,
};

const isStep = (s: string | undefined): s is StepId => BUILDER_STEPS.some((b) => b.id === s);

export default function BuilderScreen() {
  const params = useLocalSearchParams<{ planId: string; step?: string; city?: string; type?: string; month?: string; weeks?: string }>();
  const user = useRequireAuth();
  const toast = useToast();
  const [view, setView] = useState<PlanView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [step, setStep] = useState<StepId>(isStep(params.step) ? params.step : 'destino');
  const [itemsOpen, setItemsOpen] = useState(false);
  const loaded = useRef(false);

  // Ao voltar de outra tela (ex.: busca de voos), recarrega o planejamento.
  useFocusEffect(
    useCallback(() => {
      if (!loaded.current || params.planId === 'new') return;
      repo.plans.get(params.planId).then(setView).catch(() => undefined);
    }, [params.planId]),
  );

  // Carrega o planejamento (ou cria um novo a partir dos filtros da tela inicial).
  useEffect(() => {
    if (!user) return;
    let alive = true;
    (async () => {
      try {
        if (params.planId === 'new') {
          const created = await repo.plans.create({
            cityId: params.city || null,
            type: (params.type as ExchangeType) || null,
            startMonth: params.month || null,
            weeks: params.weeks ? Number(params.weeks) : null,
          });
          if (!alive) return;
          router.replace(`/builder/${created.plan.id}?step=${params.city ? 'curso' : 'destino'}`);
          return;
        }
        const fetched = await repo.plans.get(params.planId);
        if (!alive) return;
        loaded.current = true;
        if (fetched.plan.status === 'ordered' && fetched.plan.orderId) {
          router.replace(`/order/${fetched.plan.orderId}`);
          return;
        }
        setView(fetched);
      } catch (e) {
        if (alive) setError(errorMessage(e));
      }
    })();
    return () => {
      alive = false;
    };
  }, [params.planId, user?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (isStep(params.step) && params.step !== step) setStep(params.step);
  }, [params.step]); // eslint-disable-line react-hooks/exhaustive-deps

  const goTo = useCallback((next: StepId) => {
    setStep(next);
    router.setParams({ step: next });
  }, []);

  const update = useCallback(
    async (patch: PlanPatch): Promise<PlanView | undefined> => {
      if (!view) return undefined;
      setSaving(true);
      try {
        const next = await repo.plans.update(view.plan.id, patch);
        setView(next);
        return next;
      } catch (e) {
        toast(errorMessage(e), 'danger');
        return undefined;
      } finally {
        setSaving(false);
      }
    },
    [view, toast],
  );

  const states = useMemo(() => (view ? stepStates(view.plan.selections) : null), [view]);

  if (error) return <ErrorState message={error} onRetry={() => router.replace('/trip')} />;
  if (!view || !states) return <LoadingState label="Abrindo seu planejamento…" />;

  const index = BUILDER_STEPS.findIndex((s) => s.id === step);
  const meta = BUILDER_STEPS[index] ?? BUILDER_STEPS[0];
  const state = states[step];
  const isLast = index === BUILDER_STEPS.length - 1;
  const StepView = STEP_COMPONENT[step];

  const next = async () => {
    if (state === 'pending' && meta.optional) {
      const skipped = await update({ skip: step });
      if (!skipped) return;
    }
    if (isLast) {
      const missing = (['destino', 'curso'] as const).find((s) => states[s] !== 'done');
      if (missing) {
        toast('Conclua destino e curso para ver o resumo.', 'danger');
        goTo(missing);
        return;
      }
      router.push(`/plan/${view.plan.id}/summary`);
      return;
    }
    goTo(BUILDER_STEPS[index + 1]?.id ?? 'extras');
  };

  const primaryLabel = isLast
    ? state === 'pending'
      ? 'Pular e ver resumo'
      : 'Ver resumo'
    : state === 'pending'
      ? meta.optional
        ? 'Pular etapa'
        : 'Continuar'
      : 'Continuar';

  return (
    <Screen
      header={
        <View style={{ backgroundColor: colors.white }}>
          <ScreenHeader
            title={view.plan.name}
            subtitle={saving ? 'Salvando…' : 'Salvo automaticamente'}
            back="/trip"
            right={
              <Button label="Resumo" size="sm" variant="secondary" onPress={() => router.push(`/plan/${view.plan.id}/summary`)} />
            }
          />
          <View style={styles.progressWrap}>
            <ProgressBar value={view.progress} />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.pills}>
              {BUILDER_STEPS.map((s, i) => {
                const st = states[s.id];
                const active = s.id === step;
                return (
                  <Pressable
                    key={s.id}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: active }}
                    accessibilityLabel={`Etapa ${i + 1}: ${s.label}${st === 'done' ? ', concluída' : st === 'skipped' ? ', pulada' : ''}`}
                    onPress={() => goTo(s.id)}
                    style={[styles.pill, active && styles.pillActive]}
                  >
                    <View style={[styles.dot, st === 'done' && styles.dotDone, st === 'skipped' && styles.dotSkipped, active && styles.dotActive]}>
                      {st === 'done' ? (
                        <Icon name="check" size={12} color={colors.white} strokeWidth={3} />
                      ) : (
                        <Text variant="caption" color={active ? colors.white : colors.textMuted}>
                          {i + 1}
                        </Text>
                      )}
                    </View>
                    <Text variant="smallStrong" color={active ? colors.primary : st === 'skipped' ? colors.textSubtle : colors.text}>
                      {s.label}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        </View>
      }
      footer={
        <View style={styles.footer}>
          <Pressable accessibilityRole="button" accessibilityLabel="Ver itens do pacote" onPress={() => setItemsOpen(true)} style={{ flex: 1 }}>
            <Text variant="caption" color={colors.textMuted}>
              {view.plan.items.length} {view.plan.items.length === 1 ? 'item' : 'itens'} · detalhes
            </Text>
            <Text variant="h3">{formatMoney(view.plan.totalBRL)}</Text>
            {planMiles(view.plan.items).map((m) => (
              <Text key={m.programId} variant="caption" color={colors.primary}>
                + {m.amount.toLocaleString('pt-BR')} milhas
              </Text>
            ))}
          </Pressable>
          {index > 0 ? (
            <Button label="Voltar" variant="outline" onPress={() => goTo(BUILDER_STEPS[index - 1]?.id ?? 'destino')} />
          ) : null}
          <Button
            label={primaryLabel}
            variant={state === 'pending' && meta.optional ? 'secondary' : 'primary'}
            iconRight={state === 'pending' && meta.optional ? undefined : 'arrowRight'}
            disabled={state === 'pending' && !meta.optional}
            loading={saving}
            onPress={() => void next()}
          />
        </View>
      }
    >
      <View style={{ gap: 4 }}>
        <Text variant="overline" color={colors.accentStrong}>
          Etapa {index + 1} de {BUILDER_STEPS.length}
          {meta.optional ? ' · opcional' : ''}
        </Text>
        <Text variant="h2">{meta.label}</Text>
      </View>
      <StepView view={view} update={update} saving={saving} goTo={goTo} />
      <ItemsSheet visible={itemsOpen} onClose={() => setItemsOpen(false)} view={view} onEdit={(s) => {
        setItemsOpen(false);
        goTo(s);
      }} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  progressWrap: { gap: space.sm, paddingTop: space.sm, paddingBottom: space.sm, borderBottomWidth: 1, borderBottomColor: colors.border, paddingHorizontal: space.lg },
  pills: { gap: space.sm, paddingRight: space.lg },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 6, paddingHorizontal: 10, borderRadius: radius.pill, backgroundColor: colors.surface },
  pillActive: { backgroundColor: colors.primarySoft },
  dot: { width: 20, height: 20, borderRadius: 10, backgroundColor: colors.surfaceAlt, alignItems: 'center', justifyContent: 'center' },
  dotDone: { backgroundColor: colors.accent },
  dotSkipped: { backgroundColor: colors.border },
  dotActive: { backgroundColor: colors.primary },
  footer: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
});

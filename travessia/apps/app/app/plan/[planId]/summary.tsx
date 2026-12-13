import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import {
  BUILDER_STEPS,
  formatDate,
  formatDateTime,
  formatMoney,
  planMiles,
  stepStates,
  type PlanItem,
} from '@travessia/shared';
import {
  Button,
  Card,
  ConfirmDialog,
  DemoBadge,
  DestinationArt,
  Divider,
  ErrorState,
  Field,
  IconButton,
  LoadingState,
  Notice,
  Price,
  Row,
  Screen,
  ScreenHeader,
  Sheet,
  Text,
  useToast,
} from '../../../src/components';
import { repo } from '../../../src/data';
import { PlanStatusBadge } from '../../../src/features/cards';
import { useAction, useAsync } from '../../../src/lib/hooks';
import { useCatalog, useRequireAuth } from '../../../src/lib/session';
import { colors, space } from '../../../src/theme';

export default function SummaryScreen() {
  const { planId } = useLocalSearchParams<{ planId: string }>();
  const user = useRequireAuth();
  const catalog = useCatalog();
  const toast = useToast();
  const data = useAsync(() => repo.plans.get(planId), [planId], { enabled: !!user });
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  useFocusEffect(
    useCallback(() => {
      if (user) void data.reload();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [user?.id, planId]),
  );

  const requote = useAction(async () => {
    data.setData(await repo.plans.requote(planId));
    toast('Cotações atualizadas', 'success');
  });
  const rename = useAction(async () => {
    data.setData(await repo.plans.update(planId, { name }));
    setRenaming(false);
  });
  const remove = useAction(async () => {
    await repo.plans.remove(planId);
    setConfirmDelete(false);
    toast('Planejamento excluído', 'success');
    router.replace('/trip');
  });

  if (data.loading && !data.data) return <LoadingState />;
  if (data.error || !data.data) return <ErrorState message={data.error ?? 'Planejamento não encontrado.'} onRetry={data.reload} />;

  const { plan, issues } = data.data;
  const states = stepStates(plan.selections);
  const city = catalog.city(plan.selections.cityId);
  const country = catalog.country(city?.countryCode);
  const course = catalog.course(plan.selections.courseId);
  const start = course?.startDates.find((d) => d.id === plan.selections.startDateId);
  const ordered = plan.status === 'ordered';
  const requiredMissing = states.destino !== 'done' || states.curso !== 'done';
  const expired = issues.some((i) => i.code === 'QUOTE_EXPIRED');

  const groups = new Map<string, PlanItem[]>();
  for (const item of plan.items) groups.set(item.partnerId, [...(groups.get(item.partnerId) ?? []), item]);

  return (
    <Screen
      header={<ScreenHeader title="Resumo do pacote" subtitle={`Valores de ${formatDateTime(plan.pricedAt)}`} back={`/builder/${plan.id}`} />}
      footer={
        ordered ? (
          <Button label="Ver contratação" onPress={() => router.push(`/order/${plan.orderId}`)} />
        ) : (
          <View style={{ gap: space.sm }}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Text variant="bodyStrong" style={{ flex: 1 }}>
                Total do pacote
              </Text>
              <View style={{ alignItems: 'flex-end' }}>
                <Text variant="h2">{formatMoney(plan.totalBRL)}</Text>
                {planMiles(plan.items).map((m) => (
                  <Text key={m.programId} variant="caption" color={colors.primary}>
                    + {m.amount.toLocaleString('pt-BR')} milhas {m.programName}
                  </Text>
                ))}
              </View>
            </View>
            <View style={{ flexDirection: 'row', gap: space.sm }}>
              <Button
                label="Financiar"
                icon="bank"
                variant="secondary"
                style={{ flex: 1 }}
                disabled={requiredMissing || issues.length > 0}
                onPress={() => router.push(`/plan/${plan.id}/financing`)}
              />
              <Button
                label="Contratar"
                iconRight="arrowRight"
                style={{ flex: 1 }}
                disabled={requiredMissing || issues.length > 0}
                onPress={() => router.push(`/plan/${plan.id}/checkout`)}
              />
            </View>
          </View>
        )
      }
    >
      <Card padded={false}>
        {city ? <DestinationArt art={city.art} seed={city.id} height={96} radius={0} /> : null}
        <View style={{ padding: space.lg, gap: space.sm }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
            <Text variant="h2" style={{ flex: 1 }}>
              {plan.name}
            </Text>
            {!ordered ? (
              <IconButton
                icon="edit"
                label="Renomear"
                onPress={() => {
                  setName(plan.name);
                  setRenaming(true);
                }}
              />
            ) : null}
          </View>
          <PlanStatusBadge status={plan.status} />
          <Text variant="small" color={colors.textMuted}>
            {city && country ? `${country.flag} ${city.name}, ${country.name}` : 'Destino a definir'}
            {start ? ` · início em ${formatDate(start.date)}` : ''}
            {plan.selections.weeks ? ` · ${plan.selections.weeks} semanas` : ''}
          </Text>
        </View>
      </Card>

      {requiredMissing ? (
        <Notice
          tone="primary"
          icon="info"
          title="Faltam etapas obrigatórias"
          action={<Button label="Continuar montando" size="sm" variant="secondary" onPress={() => router.push(`/builder/${plan.id}?step=${states.destino !== 'done' ? 'destino' : 'curso'}`)} style={{ alignSelf: 'flex-start' }} />}
        >
          Destino e curso são necessários para financiar ou contratar.
        </Notice>
      ) : null}

      {issues.map((i) => (
        <Notice
          key={`${i.step}-${i.code}`}
          tone="warning"
          icon="alert"
          action={
            i.code === 'QUOTE_EXPIRED' ? null : (
              <Button label="Revisar" size="sm" variant="secondary" onPress={() => router.push(`/builder/${plan.id}?step=${i.step}`)} style={{ alignSelf: 'flex-start' }} />
            )
          }
        >
          {i.message}
        </Notice>
      ))}
      {expired ? <Button label="Atualizar cotações" icon="refresh" variant="outline" loading={requote.loading} onPress={() => void requote.run()} /> : null}

      {plan.items.length === 0 ? (
        <Text variant="body" color={colors.textMuted}>
          Nenhum item no pacote ainda.
        </Text>
      ) : null}

      {[...groups.entries()].map(([partnerId, items]) => {
        const subtotal = items.reduce((s, i) => s + i.totalBRL, 0);
        const step = items[0]?.step ?? 'destino';
        return (
          <Card key={partnerId} style={{ gap: space.md }}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <View style={{ flex: 1 }}>
                <Text variant="overline" color={colors.textMuted}>
                  Fornecedor
                </Text>
                <Text variant="bodyStrong">{items[0]?.partnerName}</Text>
              </View>
              {!ordered ? (
                <Button label="Alterar" variant="ghost" size="sm" onPress={() => router.push(`/builder/${plan.id}?step=${step}`)} />
              ) : null}
            </View>
            {items.map((item) => (
              <View key={item.id} style={{ flexDirection: 'row', gap: space.md }}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text variant="smallStrong">{item.title}</Text>
                  <Text variant="caption" color={colors.textMuted}>
                    {item.detail}
                  </Text>
                  {item.expiresAt ? (
                    <Text variant="caption" color={item.expiresAt < new Date().toISOString() ? colors.danger : colors.textSubtle}>
                      Cotação válida até {formatDateTime(item.expiresAt)}
                    </Text>
                  ) : null}
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Price brl={item.totalBRL} original={item.original} variant="smallStrong" />
                  {item.miles ? (
                    <Text variant="caption" color={colors.primary}>
                      + {item.miles.amount.toLocaleString('pt-BR')} milhas
                    </Text>
                  ) : null}
                </View>
              </View>
            ))}
            <Divider />
            <Row label="Subtotal do fornecedor" value={formatMoney(subtotal)} />
          </Card>
        );
      })}

      {plan.items.length ? (
        <Card style={{ gap: space.sm, backgroundColor: colors.surface, borderColor: colors.surface }}>
          {BUILDER_STEPS.filter((s) => states[s.id] === 'skipped').length ? (
            <Text variant="small" color={colors.textMuted}>
              Etapas puladas: {BUILDER_STEPS.filter((s) => states[s.id] === 'skipped').map((s) => s.label.toLowerCase()).join(', ')}.
            </Text>
          ) : null}
          <Text variant="small" color={colors.textMuted}>
            Itens em moeda estrangeira foram convertidos para reais pela taxa registrada em cada item. O valor final é recalculado na contratação.
          </Text>
          <DemoBadge />
        </Card>
      ) : null}

      {!ordered ? <Button label="Excluir planejamento" variant="ghost" icon="trash" onPress={() => setConfirmDelete(true)} /> : null}

      <Sheet
        visible={renaming}
        onClose={() => setRenaming(false)}
        title="Nome do planejamento"
        footer={<Button label="Salvar" loading={rename.loading} disabled={!name.trim()} onPress={() => void rename.run()} />}
      >
        <Field value={name} onChangeText={setName} maxLength={80} placeholder="Ex.: Dublin no inverno" />
        {rename.error ? <Text variant="caption" color={colors.danger}>{rename.error}</Text> : null}
      </Sheet>
      <ConfirmDialog
        visible={confirmDelete}
        title="Excluir planejamento?"
        message="As escolhas deste pacote serão apagadas. Esta ação não pode ser desfeita."
        confirmLabel="Excluir"
        danger
        loading={remove.loading}
        onCancel={() => setConfirmDelete(false)}
        onConfirm={() => void remove.run()}
      />
    </Screen>
  );
}

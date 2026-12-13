import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { formatDateTime, formatMoney, formatMoneyShort } from '@travessia/shared';
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  Icon,
  LargeTitle,
  Screen,
  Segmented,
  SkeletonList,
  Text,
} from '../../src/components';
import { repo } from '../../src/data';
import { FinancingStatusBadge, OrderStatusBadge, PlanCard } from '../../src/features/cards';
import { useAction, useAsync } from '../../src/lib/hooks';
import { loginHref, useSession } from '../../src/lib/session';
import { colors, space } from '../../src/theme';

type Tab = 'plans' | 'financing' | 'orders';

export default function TripScreen() {
  const { user } = useSession();
  const [tab, setTab] = useState<Tab>('plans');
  const enabled = !!user;
  const plans = useAsync(() => repo.plans.list(), [user?.id], { enabled });
  const financing = useAsync(() => repo.financing.list(), [user?.id], { enabled });
  const orders = useAsync(() => repo.orders.list(), [user?.id], { enabled });

  useFocusEffect(
    useCallback(() => {
      if (!enabled) return;
      void plans.reload();
      void financing.reload();
      void orders.reload();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [enabled]),
  );

  const create = useAction(async () => {
    const view = await repo.plans.create({});
    router.push(`/builder/${view.plan.id}?step=destino`);
  });

  if (!user) {
    return (
      <Screen inTabs>
        <LargeTitle title="Meu Intercâmbio" />
        <EmptyState
          icon="suitcase"
          title="Entre para acompanhar seu intercâmbio"
          message="Planejamentos, solicitações de financiamento e contratações ficam todos aqui."
          actionLabel="Entrar ou criar conta"
          onAction={() => router.push(loginHref('/trip'))}
        />
      </Screen>
    );
  }

  const current = tab === 'plans' ? plans : tab === 'financing' ? financing : orders;

  return (
    <Screen inTabs>
      <LargeTitle
        title="Meu Intercâmbio"
        subtitle="Tudo o que você montou, solicitou e contratou"
        right={<Button label="Novo" icon="plus" size="sm" variant="secondary" loading={create.loading} onPress={() => void create.run()} />}
      />
      <Segmented<Tab>
        value={tab}
        onChange={setTab}
        options={[
          { value: 'plans', label: 'Planos', count: plans.data?.length },
          { value: 'financing', label: 'Crédito', count: financing.data?.length },
          { value: 'orders', label: 'Pedidos', count: orders.data?.length },
        ]}
      />

      {current.loading && !current.data ? (
        <SkeletonList count={3} height={150} />
      ) : current.error ? (
        <ErrorState message={current.error} onRetry={current.reload} />
      ) : tab === 'plans' ? (
        plans.data?.length ? (
          <View style={{ gap: space.md }}>
            {plans.data.map((v) => (
              <PlanCard key={v.plan.id} view={v} />
            ))}
          </View>
        ) : (
          <EmptyState
            icon="globe"
            title="Nenhum planejamento ainda"
            message="Monte seu primeiro pacote escolhendo destino, escola e os serviços que quiser."
            actionLabel="Montar meu intercâmbio"
            onAction={() => void create.run()}
          />
        )
      ) : tab === 'financing' ? (
        financing.data?.length ? (
          <View style={{ gap: space.md }}>
            {financing.data.map((f) => {
              const chosen = f.proposals.find((p) => p.id === f.chosenProposalId);
              return (
                <Card key={f.id} onPress={() => router.push(`/financing/${f.id}`)} accessibilityLabel={`Financiamento ${f.planName}`}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
                    <Icon name="bank" color={colors.primary} />
                    <View style={{ flex: 1 }}>
                      <Text variant="bodyStrong" numberOfLines={1}>
                        {chosen?.lenderName ?? 'Financiamento'}
                      </Text>
                      <Text variant="small" color={colors.textMuted} numberOfLines={1}>
                        {f.planName}
                      </Text>
                    </View>
                    <FinancingStatusBadge status={f.status} />
                  </View>
                  <Text variant="small" color={colors.textMuted} style={{ marginTop: space.md }}>
                    {f.installments}× {chosen ? formatMoney(chosen.installmentBRL) : ''} · entrada {formatMoneyShort(f.downBRL)} · {formatDateTime(f.createdAt)}
                  </Text>
                </Card>
              );
            })}
          </View>
        ) : (
          <EmptyState icon="bank" title="Nenhuma solicitação de crédito" message="Simule o financiamento a partir do resumo de um planejamento." />
        )
      ) : orders.data?.length ? (
        <View style={{ gap: space.md }}>
          {orders.data.map((o) => (
            <Card key={o.id} onPress={() => router.push(`/order/${o.id}`)} accessibilityLabel={`Pedido ${o.code}`}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
                <Icon name="file" color={colors.primary} />
                <View style={{ flex: 1 }}>
                  <Text variant="bodyStrong">{o.code}</Text>
                  <Text variant="small" color={colors.textMuted} numberOfLines={1}>
                    {o.planName} · {o.items.length} {o.items.length === 1 ? 'item' : 'itens'}
                  </Text>
                </View>
                <OrderStatusBadge status={o.status} />
              </View>
              <View style={{ flexDirection: 'row', marginTop: space.md }}>
                <Text variant="small" color={colors.textMuted} style={{ flex: 1 }}>
                  {formatDateTime(o.createdAt)}
                </Text>
                <Text variant="bodyStrong">{formatMoney(o.totalBRL)}</Text>
              </View>
            </Card>
          ))}
        </View>
      ) : (
        <EmptyState icon="file" title="Nenhuma contratação" message="Quando você confirmar um pacote, o pedido aparece aqui com o status de cada fornecedor." />
      )}
      {create.error ? (
        <Text variant="caption" color={colors.danger}>
          {create.error}
        </Text>
      ) : null}
    </Screen>
  );
}

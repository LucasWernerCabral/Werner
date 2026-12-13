import { useEffect, useState, type ReactNode } from 'react';
import { View } from 'react-native';
import { errorMessage, formatMoney, type PlanPatch } from '@travessia/shared';
import { Button, Card, Sheet, SkeletonList, Text } from '../../components';
import { repo } from '../../data';
import type { PlanView } from '../../data/repository';
import { useCatalog } from '../../lib/session';
import { colors, space } from '../../theme';
import { PlanStatusBadge } from '../cards';

interface Props {
  visible: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  /** Cidade de destino do item (passagem); muda o destino do planejamento escolhido. */
  cityId?: string;
  /** País exigido pelo item (câmbio na moeda do destino). Planejamentos de outro país ficam indisponíveis. */
  countryCode?: string;
  patch: PlanPatch;
  /** Conteúdo acima da lista (ex.: escolha de pagamento em milhas). */
  children?: ReactNode;
  onDone: (view: PlanView) => void;
}

/** Adiciona um item (passagem, câmbio, chip) a um planejamento aberto ou cria um novo. */
export function AddToPlanSheet({ visible, onClose, title, subtitle, cityId, countryCode, patch, children, onDone }: Props) {
  const catalog = useCatalog();
  const [plans, setPlans] = useState<PlanView[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) return;
    setError(null);
    setPlans(null);
    repo.plans
      .list()
      .then((list) => setPlans(list.filter((v) => v.plan.status === 'draft' || v.plan.status === 'ready')))
      .catch((e) => setError(errorMessage(e)));
  }, [visible]);

  const run = async (planId: string | null) => {
    setBusy(planId ?? 'new');
    setError(null);
    try {
      const full: PlanPatch = { ...(cityId ? { cityId } : {}), ...(countryCode && !cityId ? { countryCode } : {}), ...patch };
      const view = planId ? await repo.plans.update(planId, full) : await repo.plans.create(full);
      onDone(view);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(null);
    }
  };

  const city = catalog.city(cityId);

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={title}
      subtitle={subtitle}
      footer={
        <Button
          label={city ? `Criar intercâmbio em ${city.name}` : 'Criar novo intercâmbio'}
          icon="plus"
          loading={busy === 'new'}
          disabled={!!busy && busy !== 'new'}
          onPress={() => void run(null)}
        />
      }
    >
      {children ? <View style={{ gap: space.sm, marginBottom: space.md }}>{children}</View> : null}
      <Text variant="smallStrong" color={colors.textMuted}>
        Adicionar a um planejamento aberto
      </Text>
      {!plans ? (
        <SkeletonList count={2} height={72} />
      ) : plans.length === 0 ? (
        <Text variant="small" color={colors.textMuted}>
          Você ainda não tem planejamentos abertos.
        </Text>
      ) : (
        plans.map((v) => {
          const planCity = catalog.city(v.plan.selections.cityId);
          const planCountry = v.plan.selections.countryCode ?? planCity?.countryCode;
          const otherCountry = !!countryCode && !!planCountry && planCountry !== countryCode;
          const changesCity = !!cityId && !!v.plan.selections.cityId && v.plan.selections.cityId !== cityId;
          return (
            <Card key={v.plan.id} onPress={otherCountry ? undefined : () => void run(v.plan.id)} style={{ gap: 6, opacity: otherCountry ? 0.55 : 1 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
                <Text variant="bodyStrong" style={{ flex: 1 }} numberOfLines={1}>
                  {v.plan.name}
                </Text>
                <PlanStatusBadge status={v.plan.status} />
              </View>
              {otherCountry ? (
                <Text variant="caption" color={colors.textMuted}>
                  Destino em outro país.
                </Text>
              ) : changesCity ? (
                <Text variant="caption" color={colors.warning}>
                  Muda o destino para {city?.name}: curso, passagem e câmbio já escolhidos saem do pacote.
                </Text>
              ) : (
                <Text variant="caption" color={colors.textMuted}>
                  {v.plan.items.length} {v.plan.items.length === 1 ? 'item' : 'itens'} · {formatMoney(v.plan.totalBRL)}
                </Text>
              )}
              {busy === v.plan.id ? <Text variant="caption" color={colors.primary}>Adicionando…</Text> : null}
            </Card>
          );
        })
      )}
      {error ? (
        <Text variant="caption" color={colors.danger}>
          {error}
        </Text>
      ) : null}
    </Sheet>
  );
}

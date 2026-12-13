import { View } from 'react-native';
import { ACCOMMODATION_LABEL, multiply } from '@travessia/shared';
import { Button, Notice, Price, RadioCard, Text } from '../../components';
import { useCatalog } from '../../lib/session';
import { colors, space } from '../../theme';
import type { StepProps } from './types';

export function StepAccommodation({ view, update, goTo }: StepProps) {
  const catalog = useCatalog();
  const sel = view.plan.selections;
  const course = catalog.course(sel.courseId);
  const weeks = sel.weeks ?? 0;

  if (!course) {
    return (
      <Notice tone="primary" icon="info" title="Escolha o curso primeiro" action={<Button label="Ir para curso" size="sm" variant="secondary" onPress={() => goTo('curso')} style={{ alignSelf: 'flex-start' }} />}>
        As opções de hospedagem são da escola escolhida.
      </Notice>
    );
  }

  const options = catalog.accommodationsOf(course.schoolId);
  const skipped = sel.skipped.includes('hospedagem');

  return (
    <View style={{ gap: space.md }}>
      <Text variant="body" color={colors.textMuted}>
        Valores para {weeks} semanas, já com a taxa de colocação da escola.
      </Text>
      {options.length === 0 ? (
        <Notice tone="warning" icon="info">
          Esta escola não oferece hospedagem. Você pode seguir sem ela.
        </Notice>
      ) : null}
      {options.map((a) => {
        const total = multiply(a.weekly, weeks);
        return (
          <RadioCard
            key={a.id}
            selected={a.id === sel.accommodationId}
            onPress={() => void update({ accommodationId: a.id })}
            title={a.name}
            description={`${ACCOMMODATION_LABEL[a.type]} · quarto ${a.room} · ${a.meals} · ${a.distanceMin} min da escola`}
            right={<Price brl={catalog.toBRL(total) + catalog.toBRL(a.placementFee)} original={{ ...total, amount: total.amount + a.placementFee.amount }} variant="smallStrong" short />}
          />
        );
      })}
      <RadioCard
        selected={skipped && !sel.accommodationId}
        onPress={() => void update({ skip: 'hospedagem' })}
        title="Vou resolver depois"
        description="Sem hospedagem no pacote. Dá para voltar a esta etapa antes de contratar."
      />
    </View>
  );
}

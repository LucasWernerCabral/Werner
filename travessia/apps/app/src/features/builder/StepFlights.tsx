import { View } from 'react-native';
import { router } from 'expo-router';
import { addDays, suggestedFlightDates, todayISO, type FlightPaymentMode } from '@travessia/shared';
import { Button, Notice, Text } from '../../components';
import { useCatalog, useSession } from '../../lib/session';
import { colors, space } from '../../theme';
import { FlightCard } from '../flights/FlightCard';
import { FlightSearchForm } from '../flights/FlightSearchForm';
import { PaymentChooser } from '../flights/PaymentChooser';
import { defaultFlightDates, flightHref, type FlightQuery } from '../flights/query';
import type { StepProps } from './types';

export function StepFlights({ view, update, saving }: StepProps) {
  const catalog = useCatalog();
  const { user } = useSession();
  const sel = view.plan.selections;
  const city = catalog.city(sel.cityId);
  const course = catalog.course(sel.courseId);
  const start = course?.startDates.find((d) => d.id === sel.startDateId);
  const fallback = defaultFlightDates();
  const suggested = start ? suggestedFlightDates(start.date, sel.weeks ?? 4) : { departDate: fallback.depart, returnDate: fallback.ret };

  if (!city) return <Notice tone="primary">Escolha o destino para pesquisar passagens.</Notice>;

  const prev = sel.flightSearch;
  const tomorrow = addDays(todayISO(), 1);
  const depart = [prev?.departDate ?? suggested.departDate, tomorrow].sort().at(-1) as string;
  const wantedReturn = prev ? prev.returnDate : suggested.returnDate;
  const initial: FlightQuery = {
    origin: prev?.origin ?? user?.homeAirport ?? 'GRU',
    destination: city.airport,
    depart,
    ret: wantedReturn && wantedReturn > depart ? wantedReturn : wantedReturn ? addDays(depart, 7) : undefined,
    pax: prev?.passengers ?? 1,
    planId: view.plan.id,
  };
  const search = (q: FlightQuery) => router.push(flightHref({ ...q, destination: city.airport, planId: view.plan.id }));
  const mode: FlightPaymentMode = sel.flightPayment ?? 'cash';
  const expired = view.issues.some((i) => i.step === 'passagens');

  if (sel.flight) {
    return (
      <View style={{ gap: space.xl }}>
        <View style={{ gap: space.sm }}>
          <Text variant="smallStrong" color={colors.textMuted}>
            Passagem escolhida
          </Text>
          <FlightCard offer={sel.flight} selected />
          {expired ? (
            <Notice tone="warning" icon="clock">
              A cotação expirou. Busque de novo ou atualize as cotações no resumo.
            </Notice>
          ) : null}
        </View>
        <View style={{ gap: space.sm }}>
          <Text variant="h3">Como pagar a passagem</Text>
          <PaymentChooser offer={sel.flight} value={mode} disabled={saving} onChange={(flightPayment) => void update({ flightPayment })} />
        </View>
        <View style={{ flexDirection: 'row', gap: space.sm }}>
          <Button label="Trocar voo" icon="search" variant="outline" style={{ flex: 1 }} onPress={() => search(initial)} />
          <Button label="Remover" icon="trash" variant="ghost" onPress={() => void update({ flightId: null })} />
        </View>
      </View>
    );
  }

  return (
    <View style={{ gap: space.lg }}>
      <Text variant="body" color={colors.textMuted}>
        Datas sugeridas: chegar 2 dias antes do início das aulas e voltar ao fim do curso. Compare preços por dia no calendário.
      </Text>
      <FlightSearchForm initial={initial} lockDestination allowAnywhere={false} onSubmit={search} />
    </View>
  );
}

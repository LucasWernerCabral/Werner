import { View } from 'react-native';
import { formatMoney, type FlightOffer, type FlightPaymentMode } from '@travessia/shared';
import { Badge, Notice, RadioCard, Text } from '../../components';
import { colors, space } from '../../theme';

/**
 * Escolha de como pagar a passagem no momento da compra: em reais, com milhas ou milhas + reais.
 * As milhas são da conta do próprio cliente no programa da companhia.
 */
export function PaymentChooser({ offer, value, onChange, disabled }: { offer: FlightOffer; value: FlightPaymentMode; onChange: (m: FlightPaymentMode) => void; disabled?: boolean }) {
  const m = offer.miles;
  return (
    <View style={{ gap: space.sm }}>
      <RadioCard
        selected={value === 'cash' || !m}
        disabled={disabled}
        onPress={() => onChange('cash')}
        title="Pagar em reais"
        description="PIX, cartão ou financiamento, junto com o resto do pacote."
        right={<Text variant="bodyStrong">{formatMoney(offer.totalBRL)}</Text>}
      />
      {m ? (
        <>
          <RadioCard
            selected={value === 'miles'}
            disabled={disabled}
            onPress={() => onChange('miles')}
            title={`Com milhas ${m.programName}`}
            description={`${m.fullMiles.toLocaleString('pt-BR')} milhas + ${formatMoney(m.taxesBRL)} de taxas de embarque em reais.`}
            right={<Badge label="Milhas" tone="primary" icon="sparkle" />}
          />
          <RadioCard
            selected={value === 'mixed'}
            disabled={disabled}
            onPress={() => onChange('mixed')}
            title="Milhas + reais"
            description={`${m.mixedMiles.toLocaleString('pt-BR')} milhas + ${formatMoney(m.mixedCashBRL)} em reais (inclui as taxas).`}
          />
          <Text variant="caption" color={colors.textMuted}>
            As milhas saem da sua conta {m.programName}. No checkout você informa a conta e autoriza o débito. Tabela de milhas fictícia.
          </Text>
        </>
      ) : (
        <Notice tone="neutral" icon="info">
          {`${offer.airlineName} ainda não tem resgate com milhas integrado ao app. Para usar milhas, escolha um voo com o selo de milhas.`}
        </Notice>
      )}
    </View>
  );
}

import { View } from 'react-native';
import { TERMS_VERSION } from '@travessia/shared';
import { Card, Notice, Screen, ScreenHeader, Section, Text } from '../src/components';
import { colors, space } from '../src/theme';

const PRIVACY: [string, string][] = [
  ['Quais dados usamos', 'Nome, e-mail, país de origem e preferências para montar seu intercâmbio. CPF e renda só quando você pede financiamento; dados do cartão ficam com o provedor de pagamento.'],
  ['Para quê', 'Montar e precificar o pacote, enviar a contratação a cada fornecedor e, se você pedir, encaminhar a solicitação de crédito à instituição escolhida.'],
  ['Com quem compartilhamos', 'Só com os fornecedores dos serviços que você contrata, no limite do necessário para prestar o serviço. Não vendemos dados nem exibimos anúncios.'],
  ['Escolas no exterior', 'Dados enviados a escolas fora do Brasil seguem as regras de transferência internacional da LGPD e cláusulas nos contratos com os parceiros.'],
  ['Seus direitos', 'Em Perfil → Privacidade você exporta seus dados, revoga comunicações e exclui a conta. Pedidos contratados ficam guardados de forma anônima pelo prazo legal.'],
  ['Segurança', 'Acesso por perfil com regras no banco de dados, registro de operações administrativas e documentos em armazenamento privado.'],
];

const TERMS: [string, string][] = [
  ['Intermediação', 'A Travessia reúne ofertas de parceiros aprovados. Cada serviço é prestado pelo fornecedor indicado no resumo, com as condições dele.'],
  ['Preços', 'Valores em moeda estrangeira são convertidos pela taxa registrada no item e recalculados na contratação. Cotações de passagem e câmbio têm validade.'],
  ['Pagamento', 'O provedor de pagamento divide o valor entre os fornecedores e retém a comissão da plataforma. A Travessia não guarda dados de cartão.'],
  ['Financiamento', 'A Travessia não concede crédito. A análise, a aprovação, as taxas e o contrato são da instituição financeira escolhida.'],
  ['Cancelamento', 'Cada item segue a política do seu fornecedor, exibida antes da contratação.'],
];

export default function PrivacyScreen() {
  return (
    <Screen header={<ScreenHeader title="Privacidade e termos" subtitle={`Versão ${TERMS_VERSION}`} />}>
      <Notice tone="warning" icon="info">
        Texto-base da versão de demonstração. Os documentos finais devem ser revisados por um advogado antes do lançamento.
      </Notice>
      <Section title="Política de privacidade">
        <View style={{ gap: space.sm }}>
          {PRIVACY.map(([title, body]) => (
            <Card key={title} style={{ gap: 4 }}>
              <Text variant="bodyStrong">{title}</Text>
              <Text variant="small" color={colors.textMuted}>
                {body}
              </Text>
            </Card>
          ))}
        </View>
      </Section>
      <Section title="Termos de uso e contratação">
        <View style={{ gap: space.sm }}>
          {TERMS.map(([title, body]) => (
            <Card key={title} style={{ gap: 4 }}>
              <Text variant="bodyStrong">{title}</Text>
              <Text variant="small" color={colors.textMuted}>
                {body}
              </Text>
            </Card>
          ))}
        </View>
      </Section>
    </Screen>
  );
}

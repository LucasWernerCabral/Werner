import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import {
  DomainError,
  TERMS_VERSION,
  formatMoney,
  isDomainError,
  newId,
  type PaymentMethod,
  type PlanItem,
} from '@travessia/shared';
import {
  Button,
  Card,
  Checkbox,
  Divider,
  Field,
  ErrorState,
  Icon,
  LoadingState,
  Notice,
  RadioCard,
  Row,
  Screen,
  ScreenHeader,
  Section,
  Text,
  useToast,
} from '../../../src/components';
import { repo } from '../../../src/data';
import { confirmIdentity } from '../../../src/lib/confirm-identity';
import { useAction, useAsync } from '../../../src/lib/hooks';
import { useCatalog, useRequireAuth } from '../../../src/lib/session';
import { colors, space } from '../../../src/theme';

export default function CheckoutScreen() {
  const { planId, financing } = useLocalSearchParams<{ planId: string; financing?: string }>();
  const user = useRequireAuth();
  const catalog = useCatalog();
  const toast = useToast();
  const data = useAsync(() => repo.checkout.prepare(planId), [planId], { enabled: !!user });
  const [method, setMethod] = useState<PaymentMethod>(financing ? 'financing' : 'pix');
  const [financingId, setFinancingId] = useState<string | undefined>(financing);
  const [terms, setTerms] = useState(false);
  const [termsError, setTermsError] = useState<string>();
  const [account, setAccount] = useState('');
  const [accountError, setAccountError] = useState<string>();
  const [balance, setBalance] = useState<{ balance: number; accountMasked: string } | null>(null);
  const [milesConsent, setMilesConsent] = useState(false);
  const milesItem = data.data?.plan.items.find((i) => i.miles);
  // Mesma chave em toques repetidos ou reenvio após queda de rede: o servidor devolve o mesmo pedido.
  const idempotencyKey = useRef(newId('chk'));

  const checkBalance = useAction(async () => {
    if (!milesItem?.miles) return;
    const digits = account.replace(/\D/g, '');
    if (!/^\d{8,12}$/.test(digits)) {
      setAccountError('Informe o número da conta (8 a 12 dígitos).');
      return;
    }
    setAccountError(undefined);
    setBalance(await repo.loyalty.balance(milesItem.miles.programId, digits));
  });

  const switchMode = useAction(async (flightPayment: 'mixed' | 'cash') => {
    await repo.plans.update(planId, { flightPayment });
    setBalance(null);
    await data.reload();
    toast(flightPayment === 'mixed' ? 'Passagem agora em milhas + reais' : 'Passagem agora em reais', 'success');
  });

  useEffect(() => {
    const approved = data.data?.approvedFinancing ?? [];
    if (method === 'financing' && !financingId && approved[0]) setFinancingId(approved[0].id);
  }, [data.data, method, financingId]);

  useEffect(() => {
    const plan = data.data?.plan;
    if (plan?.status === 'ordered' && plan.orderId) router.replace(`/order/${plan.orderId}`);
  }, [data.data]);

  const place = useAction(async () => {
    if (!terms) {
      setTermsError('É preciso aceitar os termos para contratar.');
      return;
    }
    setTermsError(undefined);
    try {
      if (milesItem?.miles && !milesConsent) {
        throw new Error('Autorize o débito das milhas para emitir a passagem.');
      }
      if (!(await confirmIdentity('Confirme para contratar o pacote'))) return;
      const order = await repo.checkout.place(planId, {
        method,
        acceptTerms: true,
        loyalty: milesItem?.miles ? { programId: milesItem.miles.programId, accountNumber: account, consent: true } : undefined,
        financingRequestId: method === 'financing' ? financingId : undefined,
        expectedTotalBRL: data.data?.plan.totalBRL,
        idempotencyKey: idempotencyKey.current,
      });
      toast('Contratação registrada no ambiente de teste', 'success');
      router.replace(`/order/${order.id}`);
    } catch (e) {
      if (isDomainError(e) && (e as DomainError).code === 'PRICE_CHANGED') {
        idempotencyKey.current = newId('chk');
        await data.reload();
      }
      throw e;
    }
  });

  if (data.loading && !data.data) return <LoadingState />;
  if (data.error || !data.data) return <ErrorState message={data.error ?? 'Planejamento não encontrado.'} onRetry={data.reload} />;

  const { plan, blocking, approvedFinancing } = data.data;
  if (plan.status === 'ordered') return <LoadingState />;

  const groups = new Map<string, PlanItem[]>();
  for (const item of plan.items) groups.set(item.partnerName, [...(groups.get(item.partnerName) ?? []), item]);
  const policies = [...new Set(plan.items.map((i) => i.policyId).filter(Boolean))].map((id) => catalog.policy(id)).filter(Boolean);
  const chosenFinancing = approvedFinancing.find((f) => f.id === financingId);
  const chargeNow = method === 'financing' && chosenFinancing ? chosenFinancing.downBRL : plan.totalBRL;

  return (
    <Screen
      header={<ScreenHeader title="Checkout" subtitle={plan.name} back={`/plan/${plan.id}/summary`} />}
      footer={
        <View style={{ gap: space.sm }}>
          <View style={{ flexDirection: 'row', alignItems: 'flex-end' }}>
            <View style={{ flex: 1 }}>
              <Text variant="caption" color={colors.textMuted}>
                {method === 'financing' ? 'Entrada agora (teste)' : 'Total (teste)'}
              </Text>
              <Text variant="h2">{formatMoney(chargeNow)}</Text>
            </View>
            {method === 'financing' && chosenFinancing ? (
              <Text variant="caption" color={colors.textMuted} align="right">
                + {formatMoney(plan.totalBRL - chosenFinancing.downBRL)} financiados
              </Text>
            ) : milesItem?.miles ? (
              <Text variant="smallStrong" color={colors.primary} align="right">
                + {milesItem.miles.amount.toLocaleString('pt-BR')} milhas
              </Text>
            ) : null}
          </View>
          <Button
            label="Confirmar contratação (teste)"
            icon="lock"
            size="lg"
            loading={place.loading}
            disabled={blocking.length > 0 || (method === 'financing' && !chosenFinancing)}
            onPress={() => void place.run()}
          />
        </View>
      }
    >
      <Notice tone="warning" icon="info" title="Ambiente de teste">
        Nenhum valor será cobrado. O pagamento passa por um provedor simulado até a integração com um provedor real.
      </Notice>

      <Notice tone="primary" icon="shield" title="Um pagamento, tudo protegido">
        Você paga o pacote inteiro aqui. O valor fica em custódia no provedor de pagamento e cada fornecedor só recebe quando o serviço dele está garantido. Se precisar cancelar, o estorno volta pelo mesmo meio de pagamento.
      </Notice>

      {blocking.map((b) => (
        <Notice key={b} tone="danger" icon="alert" action={<Button label="Revisar pacote" size="sm" variant="secondary" onPress={() => router.replace(`/plan/${plan.id}/summary`)} style={{ alignSelf: 'flex-start' }} />}>
          {b}
        </Notice>
      ))}

      <Section title="Serviços contratados" subtitle="Cada fornecedor recebe diretamente a sua parte.">
        <View style={{ gap: space.md }}>
          {[...groups.entries()].map(([partner, items]) => (
            <Card key={partner} style={{ gap: space.sm }}>
              <Text variant="overline" color={colors.textMuted}>
                {partner}
              </Text>
              {items.map((item) => (
                <Row
                  key={item.id}
                  label={item.title}
                  value={
                    <View style={{ alignItems: 'flex-end' }}>
                      <Text variant="smallStrong">{formatMoney(item.totalBRL)}</Text>
                      {item.miles ? (
                        <Text variant="caption" color={colors.primary}>
                          + {item.miles.amount.toLocaleString('pt-BR')} milhas
                        </Text>
                      ) : null}
                    </View>
                  }
                />
              ))}
            </Card>
          ))}
          <Card style={{ backgroundColor: colors.surface, borderColor: colors.surface }}>
            <Row label="Total geral em reais" value={formatMoney(plan.totalBRL)} strong />
            {milesItem?.miles ? <Row label={`Milhas ${milesItem.miles.programName}`} value={`${milesItem.miles.amount.toLocaleString('pt-BR')} milhas`} /> : null}
          </Card>
        </View>
      </Section>

      {milesItem?.miles ? (
        <Section title={`Pagamento com milhas ${milesItem.miles.programName}`} subtitle="As milhas saem da sua conta no programa, só com a sua autorização.">
          <Card style={{ gap: space.md }}>
            <Field
              label={`Número da conta ${milesItem.miles.programName}`}
              value={account}
              onChangeText={(t) => {
                setAccount(t.replace(/[^\d ]/g, '').slice(0, 16));
                setBalance(null);
              }}
              keyboardType="number-pad"
              placeholder="Ex.: 1234 5678 90"
              icon="sparkle"
              error={accountError}
              hint="Na demonstração, contas terminadas em 0 têm saldo suficiente."
            />
            <Button label="Verificar saldo" variant="outline" icon="refresh" loading={checkBalance.loading} onPress={() => void checkBalance.run()} />
            {balance ? (
              balance.balance >= milesItem.miles.amount ? (
                <Notice tone="success" icon="checkCircle" title={`Saldo: ${balance.balance.toLocaleString('pt-BR')} milhas (simulação)`}>
                  {`Conta ${balance.accountMasked}. Sobram ${(balance.balance - milesItem.miles.amount).toLocaleString('pt-BR')} milhas depois da emissão.`}
                </Notice>
              ) : (
                <Notice
                  tone="warning"
                  icon="alert"
                  title={`Saldo insuficiente: ${balance.balance.toLocaleString('pt-BR')} milhas`}
                  action={
                    milesItem.miles.mode === 'miles' ? (
                      <Button label="Usar milhas + reais" size="sm" variant="secondary" loading={switchMode.loading} onPress={() => void switchMode.run('mixed')} style={{ alignSelf: 'flex-start' }} />
                    ) : (
                      <Button label="Pagar a passagem em reais" size="sm" variant="secondary" loading={switchMode.loading} onPress={() => void switchMode.run('cash')} style={{ alignSelf: 'flex-start' }} />
                    )
                  }
                >
                  {`A passagem usa ${milesItem.miles.amount.toLocaleString('pt-BR')} milhas.`}
                </Notice>
              )
            ) : null}
            <Checkbox
              checked={milesConsent}
              onChange={setMilesConsent}
              label={`Autorizo debitar ${milesItem.miles.amount.toLocaleString('pt-BR')} milhas da minha conta ${milesItem.miles.programName} para emitir esta passagem.`}
              description="Se a emissão for cancelada, as milhas voltam para a conta conforme as regras do programa."
            />
          </Card>
        </Section>
      ) : null}

      <Section title="Forma de pagamento">
        <View style={{ gap: space.sm }}>
          <RadioCard
            selected={method === 'pix'}
            onPress={() => setMethod('pix')}
            title="PIX"
            description="O código é gerado ao confirmar. Na demonstração, é um código de teste que não pode ser pago."
            right={<Icon name="pix" color={colors.accent} />}
          />
          <RadioCard
            selected={method === 'card'}
            onPress={() => setMethod('card')}
            title="Cartão de crédito"
            description="Você conclui no ambiente do provedor de pagamento. A Travessia não recebe nem guarda os dados do cartão."
            right={<Icon name="card" color={colors.primary} />}
          />
          {approvedFinancing.length ? (
            approvedFinancing.map((f) => {
              const p = f.proposals.find((x) => x.id === f.chosenProposalId);
              return (
                <RadioCard
                  key={f.id}
                  selected={method === 'financing' && financingId === f.id}
                  onPress={() => {
                    setMethod('financing');
                    setFinancingId(f.id);
                  }}
                  title={`Financiamento · ${p?.lenderName ?? ''}`}
                  description={`Entrada de ${formatMoney(f.downBRL)} agora + ${p?.installments ?? f.installments}x de ${p ? formatMoney(p.installmentBRL) : '—'} com a instituição (aprovado na simulação).`}
                  right={<Icon name="bank" color={colors.primary} />}
                />
              );
            })
          ) : (
            <Card style={{ gap: space.sm, backgroundColor: colors.surface, borderColor: colors.surface }}>
              <Text variant="small" color={colors.textMuted}>
                Nenhum financiamento aprovado para este valor de pacote.
              </Text>
              <Button label="Simular financiamento" variant="ghost" size="sm" icon="bank" onPress={() => router.push(`/plan/${plan.id}/financing`)} style={{ alignSelf: 'flex-start' }} />
            </Card>
          )}
          <Text variant="caption" color={colors.textSubtle}>
            {milesItem?.miles
              ? `Esta forma de pagamento vale para a parte em reais. As ${milesItem.miles.amount.toLocaleString('pt-BR')} milhas saem da sua conta ${milesItem.miles.programName}.`
              : 'Quer usar milhas? Escolha "Com milhas" na etapa Passagens. A opção aparece nos voos de companhias com programa de fidelidade parceiro.'}
          </Text>
        </View>
      </Section>

      <Section title="Cancelamento e reembolso">
        <View style={{ gap: space.sm }}>
          {policies.map((p) =>
            p ? (
              <Card key={p.id} style={{ gap: 4 }}>
                <Text variant="smallStrong">{p.title}</Text>
                <Text variant="small" color={colors.textMuted}>
                  {p.summary}
                </Text>
              </Card>
            ) : null,
          )}
        </View>
      </Section>

      <Card style={{ gap: space.md }}>
        <Checkbox
          checked={terms}
          onChange={(v) => {
            setTerms(v);
            if (v) setTermsError(undefined);
          }}
          label="Li e aceito os termos de contratação, as políticas de cancelamento de cada fornecedor e a política de privacidade."
          description={`Versão dos termos: ${TERMS_VERSION}. A Travessia atua como intermediadora; cada serviço é prestado pelo fornecedor indicado.`}
          error={termsError}
        />
        <Divider />
        <Button label="Ler termos e política de privacidade" variant="ghost" icon="file" onPress={() => router.push('/privacy')} style={{ alignSelf: 'flex-start' }} />
      </Card>

      {place.error ? (
        <Notice tone="danger" icon="alert">
          {place.error}
        </Notice>
      ) : null}
    </Screen>
  );
}

# Travessia (nome provisório)

Marketplace de intercâmbio: o estudante pesquisa, monta o pacote (escola, hospedagem, passagem, câmbio, chip e extras), simula o financiamento e contrata tudo num fluxo só. A receita vem só de comissões; não há anúncios.

> **Versão de demonstração.** Escolas, empresas, preços, câmbio, voos e propostas de crédito são fictícios. Nenhum pagamento é cobrado e nenhuma consulta de crédito é feita.

## Onde ver

- **Prévia no painel:** https://lucaswernercabral.github.io/Werner/travessia/ — abre no celular e pode ser instalada na tela de início (Safari → Compartilhar → Adicionar à Tela de Início; Chrome → Instalar app). Os dados de teste ficam só no aparelho de cada pessoa.
- **Versão no Claude**, onde as alterações são feitas: https://claude.ai/artifact/65UKLjXAYn3KvtU7QTTLWc
- **Documentos:** [Arquitetura e plano do MVP](https://claude.ai/artifact/MNUqNRE7dj71T66FXXGrRe) e [Testes no celular e publicação nas lojas](https://claude.ai/artifact/NUsbnu9MZ9ydvYX6MLj1pH). Os links do Claude abrem só para quem estiver na conta.

Neste repositório o projeto fica na pasta `travessia/`. Rode os comandos abaixo de dentro dela. O CI em `.github/workflows/ci.yml` só roda se a pasta virar um repositório próprio; aqui ele fica guardado como referência.

## O que já funciona (fases 0 a 3 do plano)

- Cadastro, login (conta demonstrativa incluída), onboarding, perfil, preferências, histórico de pesquisas, consentimentos, exportação e exclusão de dados.
- Início no padrão dos metabuscadores (Decolar, Skyscanner): abas Intercâmbio, Passagens, Câmbio e Chip/eSIM, cada uma com seu formulário; destinos mais buscados e escolas em destaque.
- Resultados com barra de busca editável, abas de ordenação com o valor de cada uma (Melhor, Mais barato, Mais rápido), filtros rápidos e "Qualquer lugar/destino" com ranking de preços.
- Passagens: calendário com preço por dia (barato, médio, caro), faixa de datas flexíveis (±3 dias), filtros por escalas, bagagem, companhia, horário e "Pagar com milhas".
- Explorar com filtros, ordenação e comparação de até 3 escolas; páginas de escola e curso com datas, vagas, hospedagem e taxas.
- Construtor em 7 etapas com barra de progresso e total atualizado a cada escolha: destino, curso, hospedagem, passagens (busca e filtros), câmbio (comparação pelo custo total), telefonia/eSIM e extras.
- Resumo por fornecedor com moeda original e valor em reais, validade das cotações e atualização.
- Financiamento demonstrativo: entrada, parcelas, propostas com juros, CET e total pago, envio e acompanhamento do status.
- Passagens com milhas do próprio cliente: em reais, só milhas (taxas em reais) ou milhas + reais; no checkout, conta do programa, conferência de saldo e autorização do débito; o pedido mostra as milhas reservadas e depois debitadas. Resgate simulado; sem comissão sobre milhas.
- Checkout único em ambiente de teste com PIX, cartão (página do provedor simulada) e financiamento aprovado; split entre fornecedores e comissão da plataforma.
- Pagamento protegido: o valor fica em custódia por item e é repassado a cada fornecedor na data da regra (passagem na emissão, câmbio na liquidação, escola 30 dias antes do início e nunca antes de 7 dias da compra, demais serviços após 7 dias). O pedido mostra o que está em custódia, repassado e estornado.
- Estorno pelo próprio pedido, item por item, com o valor e a regra na hora: arrependimento de 7 dias (CDC, art. 49), 24 horas da passagem (Resolução ANAC 400) e políticas de cada fornecedor. Volta pelo meio de pagamento original; a parte financiada volta à instituição; milhas voltam à conta. Casos fora da regra vão para análise do SAC com protocolo.
- Aba Ajuda: chatbot de atendimento, chamados com protocolo e prazo de 5 dias (Decreto 7.962/2013), dicas contra golpe.
- Assistente de viagem: monta curso + passagem + câmbio + chip pela estratégia (menor preço, equilíbrio, milhas, menos tempo de voo, datas flexíveis), explica a escolha e vira um planejamento com um toque. Na demonstração roda no aparelho; na API usa Claude com consentimento explícito, e os preços vêm sempre do catálogo.

Painel do parceiro (fase 4) e painel administrativo (fase 5) são as próximas etapas.

## Estrutura

```text
apps/app        App Expo SDK 57 (Android, iOS e web) — Expo Router, TypeScript, eas.json, ícones e material das lojas (store/)
apps/api        API Node.js + TypeScript (node:http, sem framework) + PostgreSQL
packages/shared Regras de negócio, tipos, schemas Zod e seed demonstrativo (usado pelo app e pela API)
packages/db     Migrations SQL (esquema, funções, RLS), seed gerado e testes de políticas
preview         Gera a prévia web publicada (um HTML) e a versão instalável (PWA) a partir do mesmo código do app
infra           docker-compose do Postgres local
```

O app tem dois modos, escolhidos por `EXPO_PUBLIC_DATA_MODE`:

- `demo` (padrão): tudo roda no aparelho, com as mesmas regras do pacote `shared` e dados salvos localmente.
- `api`: login no Supabase Auth e dados pela API.

## Como rodar

Requisitos: Node 22, pnpm 9+, Docker (para o Postgres local) e um emulador ou um build de desenvolvimento no celular. O Expo Go das lojas não roda o SDK 57; use `pnpm --filter @travessia/app build:dev` (EAS) e depois `pnpm app`.

```bash
pnpm install
cd apps/app && npx expo install --check  # confere as versões nativas do SDK 57 (use --fix se apontar diferença)
cd ../..

# App em modo demonstração
pnpm app            # abre o Expo (pressione w para web, a para Android, i para iOS)
```

API com banco local:

```bash
cp .env.example .env
pnpm db:up
export DATABASE_URL=postgresql://postgres:postgres@localhost:54322/travessia
LOCAL_SHIM=1 pnpm db:migrate     # LOCAL_SHIM cria auth.users e os papéis do Supabase fora da nuvem
pnpm db:seed
ALLOW_DEMO_AUTH=true pnpm api    # aceita o cabeçalho x-demo-user (uuid) no lugar do token, só em desenvolvimento
```

Com Supabase: aplique as migrations `0001` a `0005` (sem a `0000`), rode o seed, configure `SUPABASE_URL` e `SUPABASE_JWT_SECRET` (ou deixe só `SUPABASE_URL` se o projeto usa chaves assimétricas) e use `EXPO_PUBLIC_DATA_MODE=api` no app. O usuário de conexão da API precisa poder assumir os papéis `authenticated` e `service_role` (no Supabase, o `postgres` já pode).

## Testes

```bash
pnpm --filter @travessia/shared test                       # preço, milhas, busca, financiamento, custódia, estorno, SAC, assistente, fluxo completo
pnpm --filter @travessia/db test                           # migrations + seed + políticas de RLS (sobe um Postgres temporário)
TEST_DATABASE_URL=postgresql://postgres:postgres@localhost:54322/postgres pnpm --filter @travessia/api test
```

O teste da API cria um banco temporário, aplica tudo, sobe o servidor e percorre o fluxo principal por HTTP: cadastro, planejamento, isolamento entre usuários, passagem com milhas (inclusive tentativa de alterar o preço pelo cliente), financiamento, checkout idempotente, custódia e estorno com razão conferido no banco, webhook assinado (sem assinatura, assinatura velha, valor errado e reenvio), SAC, assistente e exclusão de conta. O cliente da IA tem testes próprios com a API simulada.

## Prévia web

```bash
pnpm preview:build   # gera preview/dist/index.html (abre direto no navegador)
pnpm preview:pwa     # gera preview/dist/pwa (versão instalável, funciona sem internet) e travessia-pwa.zip
```

A prévia usa o mesmo código de `apps/app`, trocando os módulos nativos por equivalentes web mínimos em `preview/shims`. Serve para demonstrar o fluxo; o app real roda pelo Expo. Para amigos instalarem no celular, hospede a pasta `preview/dist/pwa` com HTTPS (por exemplo, Netlify Drop com conta) e peça que usem "Adicionar à Tela de Início".

## Celular: testes e lojas

Tudo em `apps/app` (detalhes no guia "Travessia — testes no celular e publicação nas lojas"):

```bash
npm install -g eas-cli && eas login && eas init   # uma vez: cria o projeto na Expo
pnpm build:android:preview   # APK para instalar em qualquer Android pelo link do EAS
pnpm build:ios:preview       # iPhone ad hoc (exige conta Apple paga e aparelhos cadastrados)
pnpm build:production        # AAB (Play) e IPA (App Store/TestFlight)
pnpm submit:android          # envia à faixa de teste interno da Play (o primeiro envio é manual)
pnpm submit:ios              # envia ao App Store Connect / TestFlight
```

Perfis em `eas.json`: `development` (build de desenvolvimento), `preview` (instalação interna, APK no Android), `preview-api` (idem, ligado à API) e `production` (lojas, versão incrementada no EAS). Variáveis da API por ambiente ficam nas variáveis de ambiente do EAS. Hoje os builds usam `EXPO_PUBLIC_DATA_MODE=demo`; mude para `api` quando o backend real estiver no ar.

Material das lojas em `apps/app/store`: ícone 512 e imagem de destaque 1024×500 da Play, capturas de iPhone 6,9" (1290×2796) e Android (1080×2160). As duas lojas exigem conta de empresa (CNPJ e D-U-N-S) para este app.

## Segurança e privacidade

- RLS em todas as tabelas; a API grava pedidos, pagamentos, vagas e auditoria com papel de serviço e o resto sob o papel do usuário.
- Dinheiro de clientes nunca fica na conta da Travessia: custódia e split em subcontas de um provedor autorizado pelo Banco Central. O banco registra cada movimento num razão imutável (`ledger_entries`, só inserção) e `reconcileOrder` confere entradas, custódia, repasses e estornos.
- Webhooks do provedor com assinatura HMAC-SHA256, janela anti-replay de 5 minutos e idempotência por id do evento; o valor pago precisa bater com o pedido.
- Checkout idempotente (a mesma chave devolve o mesmo pedido) e confirmação com Face ID / digital antes de pagar ou pedir estorno.
- Estorno só para o meio de pagamento original; a Travessia nunca pede dados bancários.
- Auditoria só aceita inserção (gatilho bloqueia alteração e exclusão).
- Dados de cartão nunca passam pela plataforma; CPF e conta de milhas são guardados mascarados.
- No celular, a sessão fica no Keychain (iOS) e no Keystore (Android) via expo-secure-store, sem backup em nuvem.
- Propostas de crédito com CET acima de 36% ao ano ou quitação em até 60 dias não são exibidas (`FINANCING_POLICY`), conforme as regras da App Store e da Play.
- O app não pede permissões; contatos, localização e arquivos estão bloqueados no `app.json`.
- Exclusão de conta apaga os dados pessoais e mantém pedidos anonimizados.

## Antes de integrar parceiros reais

Valide com advogado: atuação em crédito (correspondente ou encaminhamento), câmbio só por instituição autorizada, venda de passagens (agência ou afiliado), split sem custódia de recursos, responsabilidade perante o consumidor e transferência internacional de dados. O documento de arquitetura detalha cada ponto.

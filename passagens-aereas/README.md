# Passagens Aéreas Inteligente

Central de pesquisa, comparação e monitoramento de passagens aéreas nacionais e internacionais, só para Lucas e Amanda, com um acesso único. Pesquisa com ou sem destino definido, rankings dos destinos mais baratos, calendário de preços, mapa, comparador, tarefas automáticas, histórico de preços, pesquisa escrita em português e alertas pelo WhatsApp.

> **Situação:** as 7 fases estão construídas. A plataforma está no ar com o banco e o agendador no Supabase. Falta ligar as chaves das fontes de preço e do WhatsApp (passo a passo abaixo) para validar com dados reais (Fase 7).

## Onde ver

- **App de verdade (login):** https://lucaswernercabral.github.io/Werner/passagens-aereas/app/ — entra com o e-mail autorizado; os dados ficam no Supabase e os dois veem e alteram tudo.
- **Demonstração:** https://lucaswernercabral.github.io/Werner/passagens-aereas/demo/ — todas as telas com preços simulados; os dados ficam no aparelho e os números de WhatsApp aparecem ocultos (o site é público).
- **Demonstração no Claude**, com os números completos: https://claude.ai/artifact/YRmHSsLtuv5vvR6dEdfk7m
- **Página do projeto:** https://lucaswernercabral.github.io/Werner/passagens-aereas/ · **Texto completo:** [PROJETO.md](PROJETO.md)
- **Projeto no Claude:** https://claude.ai/project/01a27092-7bd3-72b0-afea-c45a793257ae

## Decisões

| Assunto | Escolha | Por quê |
|---|---|---|
| Acesso | Um acesso único para Lucas e Amanda | A plataforma não é para outras pessoas. O banco só libera os e-mails da lista `emails_autorizados` |
| Preços por período | Travelpayouts (Aviasales), grátis | Preços vistos por outros viajantes nos últimos dias, sem gastar o limite do Google. Usada no calendário e como complemento do explorador |
| Preço de agora | Google Flights pela SerpApi, grátis até 250 consultas/mês | Preço em tempo real para rota e datas exatas, com a faixa típica de preço do Google |
| Explorador | Google Explore pela mesma chave da SerpApi | Uma consulta traz ~90 destinos no mundo ou ~80 no Brasil saindo de Maceió, com as datas sugeridas pelo Google. A Travelpayouts quase não tem preços saindo de Maceió (2 destinos em janeiro de 2027, no teste de 14/12/2026) e fica como complemento |
| Aeroportos | Sempre todos os aeroportos da cidade (São Paulo = GRU, CGH e VCP; Londres = LHR, LGW, STN, LTN, LCY e SEN etc.) | Pedido do Lucas em 14/12/2026, depois de a busca só por Guarulhos perder os voos mais baratos para Congonhas |
| WhatsApp | API oficial da Meta (Cloud API) com o número de teste | Grátis para até 5 números cadastrados; com modelo aprovado, o alerta chega mesmo sem conversa aberta |
| IA | Sem custo: interpretador de frases por regras | Entende origem, destino, região, mês, duração, passageiros, orçamento e pedido de monitoramento |
| Telas | Início com 3 botões grandes (Achar destino barato, Pesquisar uma viagem, Vigiar um preço) e 4 abas: Início, Buscar, Vigiando e Mais | Pedido do Lucas em 14/12/2026: o menu com 15 itens era difícil de usar no celular, no iPad e no PC. As telas completas continuam em **Mais** |
| Destino com datas flexíveis | Datas sugeridas pelo Google Explore para o destino + conferência no Google Flights; sem pista, confere 3 datas espalhadas pelo mês | A Travelpayouts quase não tem preços saindo de Maceió |
| Servidor | Supabase (PostgreSQL, Auth, Edge Functions e pg_cron), plano grátis | As tarefas rodam a cada 15 minutos no servidor, com o app fechado |

A Amadeus fechou o portal Self-Service em 17/07/2026 (só contrato Enterprise). Duffel cobra por pesquisa excedente. As demais fontes do item 3 ficam cadastradas em **Integrações** para quando houver acesso autorizado por API.

## O que cada fase entrega

| Fase | O que funciona |
|---|---|
| 1 – Estrutura | App para celular e computador, 14 módulos, login, acesso único, banco com regras de acesso (RLS) e registro de atividades |
| 2 – Motor de pesquisa | Ida e volta, só ida, datas flexíveis, vários aeroportos de saída, vários destinos, volta por outra cidade (comparada com ida e volta normal), resultados de fontes diferentes juntados por voo, filtros e ordenações (preço, tempo, escalas, custo-benefício) |
| 3 – Explorador | Só origem e período: todos os destinos encontrados, separados em Brasil e exterior, com rankings por continente, país, estado, voo direto, tempo, custo-benefício e orçamento; mapa do Brasil e do mundo; calendário com o preço de cada dia, feriados e comparação entre meses; aeroportos alternativos (REC, AJU, SSA) com custo da estrada; combinação de companhias em bilhetes separados, com os riscos |
| 4 – Automações | Tarefas com todos os campos do item 10.1, frequência de 1 h a mensal ou dias e horários, executar agora, pausar, duplicar, histórico de execuções, alertas por preço, queda em % ou R$, menor preço, promoção, novo destino, voo direto e aeroporto alternativo, sem repetir alerta igual |
| 5 – WhatsApp | Contatos com consentimento e horário permitido, destinatários por tarefa, alerta na hora e/ou resumo diário, novas tentativas, limite de mensagens por mês, situação de entrega (webhook) e mensagem de teste |
| 6 – IA e indicadores | Pergunta em português que vira pesquisa ou monitoramento, histórico com menor/maior/média/variações, tendência, classificação da oportunidade (excelente a acima da média), dashboard e relatórios em planilha (Excel), PDF e resumo para o WhatsApp |
| 7 – Validação | 27 testes do app e do motor, testes das regras do banco e checagem de tipos das funções do servidor. Falta conferir com preços reais quando as chaves forem ligadas |

## Para ligar (uma vez)

O Supabase já está criado e configurado (projeto `passagens-aereas`, região São Paulo, com o agendador a cada 15 minutos). Os contatos já estão no banco; o da Amanda está com o consentimento pendente até ela aceitar (marque em **Contatos do WhatsApp**).

**As chaves não vão para o app nem para o GitHub:** ficam em Supabase → Edge Functions → *Secrets*.

1. **Endereço do app.** Supabase → Authentication → URL Configuration: em *Site URL* coloque `https://lucaswernercabral.github.io/Werner/passagens-aereas/app/` e repita em *Redirect URLs*. Assim os links de confirmação e de nova senha voltam para o app.
2. **E-mail autorizado.** O e-mail de login é incluído na tabela `emails_autorizados`. Depois, abra o app, toque em **Criar conta** com esse e-mail, confirme pelo link e entre. Os dois podem usar o mesmo login.
3. **Travelpayouts.** Crie a conta grátis em travelpayouts.com e entre no programa Aviasales. Em Ferramentas → API, copie o token e crie o secret `TRAVELPAYOUTS_TOKEN`. Opcional: `TRAVELPAYOUTS_MARKER` (código de parceiro nos links).
4. **SerpApi (Google Flights).** Crie a conta grátis em serpapi.com, copie a *API key* e crie o secret `SERPAPI_KEY`.
5. **WhatsApp (Meta).**
   1. Em developers.facebook.com, crie um app do tipo *Empresa* e adicione o produto **WhatsApp**.
   2. Em WhatsApp → Configuração da API, inclua os dois números como destinatários do número de teste (cada um confirma com o código que chega no WhatsApp).
   3. No Gerenciador de Negócios, crie um *usuário do sistema* e gere um token permanente com a permissão `whatsapp_business_messaging`. Crie os secrets `WHATSAPP_TOKEN` e `WHATSAPP_PHONE_NUMBER_ID` (o “ID do número de telefone”).
   4. Para receber alertas mesmo sem conversa aberta nas últimas 24 h, crie o modelo abaixo, espere a aprovação e crie o secret `WHATSAPP_MODELO` = `alerta_passagem`. Sem modelo, a plataforma manda texto normal, que só chega se houve conversa com o número nas últimas 24 h. **Feito:** modelo aprovado e secret criado em 15/12/2026.
   5. Situação de entrega (opcional): em WhatsApp → Configuração, use o webhook `https://jmxsmiapgukodwqlczts.supabase.co/functions/v1/whatsapp-webhook`, invente um texto para o token de verificação e crie o secret `WHATSAPP_VERIFY_TOKEN` com ele. Assine o campo `messages`.
6. Em **Contatos do WhatsApp**, toque no ícone do WhatsApp de cada contato para mandar a mensagem de teste.

Modelo `alerta_passagem` (idioma *Português (BR)*; enviado como *Utilidade*, a Meta classificou como *Marketing* e aprovou em 15/12/2026):

```text
Se liga, achei essas passagens aqui... ✈️

Pesquisa: {{1}}
{{2}}
{{3}}
Para comprar: {{4}}

O preço e a disponibilidade podem mudar até a compra.
```

Exemplos para a Meta: `Férias de janeiro` · `Maceió → Buenos Aires · ida 12/01/2027, volta 19/01/2027 · 2 adultos · Aerolíneas Argentinas` · `R$ 1.450 por pessoa (total R$ 2.900) · antes R$ 2.150, economia de 32,56%` · `https://www.google.com/travel/flights`

## Custos

Tudo em plano gratuito: Supabase (projetos grátis podem ser pausados depois de uma semana sem uso; se acontecer, é só reativar no painel), Travelpayouts, SerpApi (250 consultas/mês) e o número de teste da Meta. Os limites do mês (consultas em tempo real e mensagens) ficam em **Configurações**; ao chegar no limite de tempo real, as pesquisas usam os preços das últimas 48 h. **Integrações e custos** mostra o consumo de cada serviço.

## O que conferir na validação (Fase 7)

- Se o preço da SerpApi vem como total de todos os passageiros (a plataforma divide pelo número de adultos).
- A cobertura da Travelpayouts saindo de Maceió: rotas pouco pesquisadas podem não ter preço nas últimas 48 h.
- Os links de compra e se o preço confere no site do vendedor.
- A chegada das mensagens nos dois números e o resumo diário.

## Como funciona por dentro

```text
app/                      App web (React + TypeScript + Vite)
  src/telas/              Início, Buscar, Vigiando e Mais, e as telas completas (pesquisa, explorador, calendário, mapa, comparador etc.)
  src/dados/              Modo demonstração (navegador) e modo Supabase
supabase/
  functions/_shared/      Motor de pesquisa, fontes, alertas, análise, frases, WhatsApp (usado no app e no servidor)
  functions/api/          Pesquisar, executar tarefa, enviar teste, status e o agendador
  functions/whatsapp-webhook/  Situação de entrega das mensagens
  migrations/             0001 estrutura, 0002 pesquisas e tarefas, 0003 regras de acesso, 0005 agendador (pg_cron), 0006 permissões das funções, 0007 tipo de preço do Google Explore
  seed.sql                Fontes e configurações iniciais
  test/                   Testes das regras de acesso num Postgres temporário
```

A cada 15 minutos o `pg_cron` chama a função `api` com uma chave interna; ela roda as tarefas vencidas, grava ofertas, histórico e alertas, e envia as mensagens pendentes respeitando consentimento, horário e limite do mês.

## Rodar no computador

Requisitos: Node 22.

```bash
cd passagens-aereas/app
npm install
npm run dev              # http://localhost:5173 (demonstração)
npm test                 # testes do app e do motor
npm run previa           # dist-previa/index.html: demonstração pública (um arquivo só)
npm run app              # dist-app/index.html: app ligado ao Supabase (um arquivo só)
```

Testes do banco (PostgreSQL 15+, não rode como root): `sh passagens-aereas/supabase/test/rodar.sh`

## Contatos do WhatsApp

| Nome | WhatsApp |
|---|---|
| Lucas Werner | +55 (82) 9 ••••-7997 |
| Amanda Fontan | +55 (82) 9 ••••-7975 |

Os números completos não ficam aqui porque o repositório é público: estão no banco do Supabase, no projeto do Claude e na demonstração do Claude.

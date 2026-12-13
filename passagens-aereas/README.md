# Passagens Aéreas Inteligente

Central inteligente de pesquisa, comparação e monitoramento de passagens aéreas nacionais e internacionais. Pesquisa com ou sem destino definido, rankings dos destinos mais baratos, calendário de preços, tarefas automáticas de monitoramento, histórico de preços, IA e alertas pelo WhatsApp.

> **Situação:** Fase 1 (estrutura inicial) pronta. A próxima é a Fase 2, o motor de pesquisa.

## Onde ver

- **Plataforma no painel:** https://lucaswernercabral.github.io/Werner/passagens-aereas/app/. É uma demonstração: os dados ficam no aparelho de cada pessoa e os números de WhatsApp aparecem ocultos, porque o site é público.
- **Plataforma no Claude**, com os números completos: https://claude.ai/artifact/YRmHSsLtuv5vvR6dEdfk7m. Só abre para quem está na conta.
- **Página do projeto:** https://lucaswernercabral.github.io/Werner/passagens-aereas/
- **Texto completo do projeto:** [PROJETO.md](PROJETO.md)
- **Projeto no Claude**, com as conversas e as decisões: https://claude.ai/project/01a27092-7bd3-72b0-afea-c45a793257ae

## O que a Fase 1 entrega

| Item do projeto | O que funciona |
|---|---|
| Interface (16, 17) | App web para celular, tablet e computador, com os 15 módulos no menu. Os módulos das próximas fases mostram o que vão ter e em que fase entram |
| Banco de dados (24) | PostgreSQL/Supabase com perfis, projetos, permissões, convites, contatos do WhatsApp, fontes, preferências e registro de atividades |
| Usuários (21) | Criação de conta, perfis Administrador e Usuário, convites por e-mail, desativação de contas |
| Login e permissões (21) | Login individual (Supabase Auth). Permissão por projeto: dono, editor ou leitor. As regras de acesso ficam no banco (RLS): cada pessoa só recebe o que foi liberado para ela |
| Dashboard inicial (16) | Andamento das 7 fases, pessoas com acesso, contatos, fontes, origem padrão, últimas atividades e os indicadores que chegam nas próximas fases |
| Contatos do WhatsApp (13.1) | Cadastro com código do país, ativo ou pausado, horário permitido para envio e registro de consentimento |
| Fontes e integrações (3, 22) | As 42 fontes do item 3 e do item 24.1. A lista é dinâmica: incluir, excluir, habilitar e desabilitar |
| Painel central (26) | Estrutura com vários projetos, cada um com seus contatos e permissões |
| Configurações | Nome, aeroporto de origem, aeroportos próximos, moeda, registro de atividades e cópia de segurança (na demonstração) |

## Contatos do WhatsApp

| Nome | WhatsApp |
|---|---|
| Lucas Werner | +55 (82) 9 ••••-7997 |
| Amanda Fontan | +55 (82) 9 ••••-7975 |

Os números completos não ficam aqui porque o repositório é público. Eles estão no projeto do Claude e na versão da plataforma no Claude. No Supabase, são cadastrados pela tela **Contatos do WhatsApp**. Os dois ainda estão com o consentimento pendente (item 13.1).

## Estrutura

```text
app/                 App web (React + TypeScript + Vite)
  src/dados/         Tipos, regras de permissão, modo demonstração e modo Supabase
  src/telas/         Entrar, Dashboard, Contatos, Usuários, Integrações, Configurações e módulos em construção
  src/modulos.ts     Os 15 módulos e as 7 fases
  test/              Testes (telefone, permissões e demonstração)
supabase/
  migrations/        0000 (só para Postgres local), 0001 estrutura, 0002 regras de acesso
  seed.sql           Projeto e lista de fontes
  test/              Testes das regras de acesso num Postgres temporário
```

O app tem dois modos, escolhidos por `VITE_MODO_DADOS`:

- `demo` (padrão): tudo fica no navegador, com as mesmas regras do banco. É o que roda no painel e no Claude.
- `supabase`: login e dados no Supabase.

## Rodar no computador

Requisitos: Node 22.

```bash
cd passagens-aereas/app
npm install
npm run dev              # abre em http://localhost:5173 (modo demonstração)
npm test                 # testes do app
npm run previa           # gera dist-previa/index.html (um arquivo só, para o painel)
```

Testes do banco (precisa do PostgreSQL 15+ instalado; não rode como root):

```bash
sh passagens-aereas/supabase/test/rodar.sh
```

## Ligar no Supabase (login de verdade)

1. Em **supabase.com**, crie um projeto (região South America – São Paulo).
2. No **SQL Editor**, rode, nesta ordem, `supabase/migrations/0001_estrutura.sql`, `0002_regras_de_acesso.sql` e `seed.sql`. A `0000` é só para testes locais.
3. Em **Authentication → URL Configuration**, coloque o endereço onde o app vai ficar em *Site URL* e em *Redirect URLs*.
4. Em **Project Settings → API**, copie a *Project URL* e a chave *anon* (ou *publishable*). Crie `app/.env.local`:
   ```
   VITE_MODO_DADOS=supabase
   VITE_SUPABASE_URL=https://xxxx.supabase.co
   VITE_SUPABASE_ANON_KEY=...
   ```
   Essa chave pode ficar no app: quem protege os dados são as regras do banco.
5. `npm run build` e publique a pasta `app/dist` (Vercel, GitHub Pages ou outro servidor).
6. Abra o app e crie a sua conta. **A primeira conta vira administradora** e dona de todos os projetos. Crie a sua logo depois de publicar.
7. Cadastre os contatos do WhatsApp com os números completos e, em **Usuários**, convide as outras pessoas pelo e-mail. Quando elas criarem a conta com esse e-mail, o acesso entra sozinho.

## Pontos a confirmar antes da Fase 2

- **Fornecedor de dados de voos.** O portal Self-Service da Amadeus foi encerrado em 17/07/2026; hoje o acesso à Amadeus é por contrato Enterprise. Duffel e outros provedores precisam ser avaliados por cobertura, preço por consulta e regras de uso antes de escolher.
- **WhatsApp Business.** Alertas enviados pela plataforma precisam usar modelos de mensagem aprovados pela Meta e são cobrados por mensagem; os dois números precisam aceitar o recebimento.
- **Login do painel.** O painel do GitHub usa Firebase para o login, e esta plataforma usa Supabase. Juntar os dois logins é um passo das próximas fases (item 26).

## Etapas

| Fase | Conteúdo | Situação |
|---|---|---|
| 1 – Estrutura inicial | Interface, banco de dados, usuários, login e permissões, dashboard inicial | Pronta |
| 2 – Motor de pesquisa | Fornecedores de dados aéreos, pesquisa tradicional, datas flexíveis, vários aeroportos | Próxima |
| 3 – Explorador de destinos | Pesquisa sem destino, rankings nacional e internacional, calendário e mapa | A iniciar |
| 4 – Automações | Tarefas agendadas, histórico de execuções, critérios de alerta | A iniciar |
| 5 – WhatsApp | API oficial, contatos, destinatários, alertas e relatórios | A iniciar |
| 6 – IA e indicadores | Pesquisa por linguagem natural, tendências, oportunidades, relatórios | A iniciar |
| 7 – Validação e expansão | Testes, validação de preços e custos, novas fontes | A iniciar |

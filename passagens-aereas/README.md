# Passagens Aéreas Inteligente

Central inteligente de pesquisa, comparação e monitoramento de passagens aéreas nacionais e internacionais. Pesquisa com ou sem destino definido, rankings dos destinos mais baratos, calendário de preços, tarefas automáticas de monitoramento, histórico de preços, IA e alertas pelo WhatsApp.

> **Situação:** projeto definido (especificação completa). O desenvolvimento ainda não começou; o código da plataforma entra nesta pasta quando a Fase 1 for iniciada.

## Onde ver

- **No painel:** https://lucaswernercabral.github.io/Werner/passagens-aereas/ (cartão **Passagens Aéreas Inteligente**, na categoria Viagens).
- **Texto completo do projeto:** [PROJETO.md](PROJETO.md).
- **Projeto no Claude**, onde ficam as conversas e as decisões: https://claude.ai/project/01a27092-7bd3-72b0-afea-c45a793257ae (abre só para quem está na conta).

## Módulos previstos

Dashboard geral, pesquisa de passagens, explorador de destinos, mapa de oportunidades, calendário de preços, comparador de passagens, gerenciador de tarefas, central de alertas, contatos do WhatsApp, histórico de preços, relatórios, inteligência artificial, gerenciamento de usuários, integrações e configurações.

## Contatos do WhatsApp

| Nome | WhatsApp |
|---|---|
| Lucas Werner | +55 (82) 9 ••••-7997 |
| Amanda Fontan | +55 (82) 9 ••••-7975 |

Os números completos não ficam aqui porque o repositório é público. Eles estão no projeto do Claude e serão cadastrados na própria plataforma, com o registro de consentimento previsto no item 13.1.

## Etapas

| Fase | Conteúdo | Situação |
|---|---|---|
| 1 – Estrutura inicial | Interface, banco de dados, usuários, login e permissões, dashboard inicial | A iniciar |
| 2 – Motor de pesquisa | Fornecedores de dados aéreos, pesquisa tradicional, datas flexíveis, vários aeroportos | A iniciar |
| 3 – Explorador de destinos | Pesquisa sem destino, rankings nacional e internacional, calendário e mapa | A iniciar |
| 4 – Automações | Tarefas agendadas, histórico de execuções, critérios de alerta | A iniciar |
| 5 – WhatsApp | API oficial, contatos, destinatários, alertas e relatórios | A iniciar |
| 6 – IA e indicadores | Pesquisa por linguagem natural, tendências, oportunidades, relatórios | A iniciar |
| 7 – Validação e expansão | Testes, validação de preços e custos, novas fontes | A iniciar |

## Pontos a confirmar antes da Fase 2

- **Fornecedor de dados de voos.** O portal Self-Service da Amadeus foi encerrado em 17/07/2026; hoje o acesso à Amadeus é por contrato Enterprise. Duffel e outros provedores precisam ser avaliados por cobertura, preço por consulta e regras de uso antes de escolher.
- **WhatsApp Business.** Alertas enviados pela plataforma precisam usar modelos de mensagem aprovados pela Meta e são cobrados por mensagem; os dois números precisam aceitar o recebimento.

## Arquivos

| Arquivo | Para que serve |
|---|---|
| `README.md` | Esta apresentação |
| `PROJETO.md` | O texto completo do projeto, com os 29 itens e o anexo de contatos |

# Implantação do Werner Invest — roteiro para fazermos juntos

Implementação: Claude · Ordem definida pelo ChatGPT (validação da v0.16.0) · Decisão e execução das contas: Lucas.

Este é o roteiro da fase de **implantação, validação e homologação**. Nenhuma funcionalidade nova entra até ele
terminar. Cada etapa só começa quando a anterior cumpriu a condição de conclusão. Os workflows do GitHub são ligados
**um por vez**, só depois de validados. Nenhuma etapa executa ordens ou movimenta dinheiro.

**Quem faz o quê:** o Lucas cria as contas, aceita os termos, define senhas e cola segredos (nunca no chat nem em
arquivo); Claude e ChatGPT preparam e conferem tudo o que é código, SQL e documentação.

## 0. Antes de começar (já feito na v0.16.0)
| Item | Situação |
|---|---|
| Testes | 280 do app/banco + 37 da coleta + 48 do backtesting passando (`npm test`, `python3 -m unittest discover -s coleta/tests`, `python3 -m unittest discover -s backtesting/tests`) |
| Migrações | 0001 → 0020 aplicadas em sequência num Postgres vazio a cada execução dos testes do banco (PGlite). Numeração única: a 0020 contém o backtesting e os complementos da v0.15.0 no mesmo arquivo |
| Dependências | `npm audit`: 0 vulnerabilidades. Versões fixas no `package-lock.json`. Python só com biblioteca padrão |
| Credenciais e dados pessoais | Varredura sem chaves, tokens, senhas, CPF ou dados de carteira. `.gitignore` bloqueia `.env*`, planilhas, CSV e notas de corretagem |
| Reprodutibilidade | Node 22 + `npm ci`; Python 3.12; `npm run build` gera `dist/` |
| Versão | `package.json` 0.16.0; tag `v0.16.0` criada no primeiro commit (etapa 01) |

## Etapas
| # | Etapa | Quem | Como | Condição de conclusão |
|---|---|---|---|---|
| 01 | Repositório GitHub | Lucas cria; Claude prepara | Criar `werner-invest` **público** (D-006) com GitHub Pages. Subir o conteúdo do zip v0.16.0 (sem `node_modules`/`dist`). Proteger a branch `main` (pull request obrigatório, testes obrigatórios). Criar a tag `v0.16.0`: `git tag -a v0.16.0 -m "Werner Invest v0.16.0" && git push origin v0.16.0` | Código versionado, `main` protegida, CI verde |
| 02 | Integrar ChatGPT e Claude | Lucas | Conectar o GitHub ao Claude (claude.ai/connect-github) e, se quiser, ao ChatGPT. `docs/` é a memória compartilhada (DECISOES, PENDENCIAS, CHANGELOG, HANDOFF) | As duas IAs leem o repositório |
| 03 | Projeto Supabase | Lucas | supabase.com → New project (região São Paulo, plano gratuito). Senha do banco só no gerenciador de senhas | Projeto criado |
| 04 | Migrações | Lucas executa; Claude acompanha | SQL Editor: rodar `0001` a `0020` **em ordem**, um arquivo por vez, conferindo "Success". Antes, baixar um backup (vazio) para ter o ponto de partida | Banco criado sem erros; 14 estratégias em `backtest_estrategias` |
| 05 | Autenticação | Lucas | Authentication → Providers: só e-mail; desligar cadastro aberto depois de criar o próprio usuário; URL do site = endereço do GitHub Pages | Só o Lucas entra |
| 06 | RLS e permissões | Claude prepara o roteiro; Lucas roda | Conferir que todas as tabelas têm RLS (`select relname from pg_class where relkind='r' and relnamespace='public'::regnamespace and not relrowsecurity` deve voltar vazio); criar um segundo usuário de teste e confirmar que ele não vê nada do primeiro; apagar o usuário de teste | Isolamento comprovado |
| 07 | GitHub Pages | Lucas | Settings → Pages → GitHub Actions. Variáveis `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` (chave pública) em Settings → Secrets and variables → Actions → Variables | App acessível e login funcionando |
| 08 | GitHub Secrets | Lucas | Definir a senha do papel `coletor_mercado` no Supabase (`alter role coletor_mercado login password '...'` digitado pelo Lucas no SQL Editor) e guardar a conexão em Secrets como `WERNER_COLETOR_DB_URL`. **Nunca** a `service_role`. a variável `COLETA_ATIVA` continua sem valor `true` | Credenciais só nos Secrets |
| 09 | Fontes e licenças | Claude + ChatGPT conferem; Lucas aprova | Para cada fonte (BCB SGS, IBGE SIDRA, B3 COTAHIST, CVM dados abertos e demais): termos de uso, licença, limites de acesso. Marcar como aprovada em `fontes_dados` | Cada fonte aprovada individualmente |
| 10 | Coleta em simulação | Claude acompanha | Rodar o workflow de coleta manualmente em modo de conferência (sem gravar), comparando os formatos reais com os adaptadores | Formatos reais conferidos e ajustados |
| 11 | Carga histórica | Lucas dispara | Ligar a coleta só para a carga histórica (cotações brutas, proventos com datas de anúncio, eventos, listagens/deslistagens com valor de saída, CDI, IPCA com data de divulgação, Ibovespa TR, IFIX) | Dados gravados e reconciliados |
| 12 | Qualidade e cobertura | Claude | Relatório de lacunas por fonte, ticker e período; cobertura de proventos; calendário de pregões | Informação suficiente para análise |
| 13 | Radar e Scores | Claude; ChatGPT revisa | Rodar Radar e Scores sobre dados reais e conferir uma amostra à mão | Resultados conferidos |
| 14 | Backtesting v0.16.1 | Claude; ChatGPT revisa | Gerar os sinais históricos point-in-time e rodar as 14 estratégias (9 + 5 completas), janelas 1/3/5/10 anos, calibração × validação, sensibilidade | Relatórios históricos produzidos |
| 15 | Revisar metodologia | ChatGPT + Claude; Lucas decide | Avaliar pelos critérios abaixo; corrigir só com fundamento nos resultados | Correções aprovadas |
| 16 | Homologação | Lucas | Usar o app por um período combinado com dados reais, conferindo carteira, IR auxiliar, alertas e aporte | Aprovação para uso operacional |

## Critérios para aprovar o backtesting real (ChatGPT, v0.16.0)
Obrigatórios: ausência de vieses, integridade dos cálculos, respeito aos limites de risco. Muito alta: preservação
patrimonial, controle de drawdown, estabilidade. Alta: consistência dos dividendos, diversificação, custos,
rentabilidade real líquida. Secundária: superar o Ibovespa. Não é obrigatório bater o CDI em todos os períodos, mas
renda variável sistematicamente pior e com mais risco exige reavaliar a metodologia.

## Backup e recuperação
- **Banco:** o plano gratuito do Supabase não garante backup recuperável pelo usuário. Antes de cada migração ou
  mudança, baixar um dump (Database → Backups, ou `pg_dump` com a conexão do Lucas) e guardar fora do GitHub. A
  carteira também pode ser exportada pelo próprio app (cópia de segurança criptografada AES-GCM, Configurações).
- **Recuperar o banco:** projeto novo → migrações 0001–0020 → restaurar o dump (ou importar a cópia criptografada do app).
- **Reverter uma implantação do app:** GitHub → Actions → rodar de novo o deploy de um commit anterior, ou
  `git revert` do commit problemático e novo deploy. O banco não é afetado por reverter o app.
- **Reverter uma migração:** não há "down" automático; cada migração nova que precisar desfazer algo será uma
  migração corretiva numerada, testada antes em banco vazio.

## Regras que valem em todas as etapas
- Dados financeiros pessoais nunca no GitHub. Segredos só nos Secrets/Supabase, digitados pelo Lucas.
- Workflows ligados um a um, depois de validados. Automação do backtesting desligada até a homologação.
- Investimentos automáticos não autorizados: o Werner Invest é ferramenta de análise e apoio à decisão.

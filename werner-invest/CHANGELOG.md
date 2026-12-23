# Changelog

Formato: [Keep a Changelog](https://keepachangelog.com/pt-BR/). Versões seguem SemVer.
Toda entrada indica **quem** fez (Lucas, Claude ou ChatGPT).

## [0.22.0] — 2026-12-23 — Implementação: Claude · Pedido: Lucas · Validação ChatGPT: pendente
### Adicionado
- **Análise da IA** (Google Gemini, plano grátis, escolhido pelo Lucas) na busca por perfil e no detalhe de cada ação: a IA pesquisa notícias e resultados, dá veredito (favorável, atenção ou evitar), motivo, risco e fontes, e aponta a melhor das ações aprovadas. Texto sempre identificado como IA, separado das regras calculadas.
- Função no servidor `supabase/functions/parecer-ia`: exige login, lê os indicadores no banco e guarda a chave só no segredo `GEMINI_API_KEY`. Vão ao Google apenas o perfil e dados públicos. Se a pesquisa falhar, usa um modelo reserva sem notícias e avisa na tela.

## [0.21.0] — 2026-12-23 — Implementação: Claude · Pedido: Lucas · Validação ChatGPT: pendente
### Adicionado
- **Buscar ações para o meu perfil** (aba Mercado): escolha conservador, moderado ou agressivo e a plataforma traz até 5 ações que passam em todas as regras do perfil, uma por setor, com nota, motivo e a mais aderente em destaque. O perfil cadastrado vem marcado; os outros mostram aviso de risco. Sem aprovadas, a orientação é não comprar.
- **Escolher este mês**: anota a ação escolhida; nos meses seguintes a empresa perde 20 pontos e o setor perde 10, para diversificar. O que já está na Carteira também conta.
- **Combina com o meu perfil?** no detalhe de cada ação: cada regra com o valor atual e se passa ou não.
- Migração 0030: view `mercado_retornos` (variação de 6 e 12 meses) e tabela `escolhas_mes` (RLS do titular).
### Limitações conhecidas
- São regras calculadas, não texto de IA. Lucro, dívida e notícias não entram. Setores classificados no código, só para diversificar. Ações com oscilação acima de 150% ao ano ficam fora por provável erro da fonte.

## [0.20.0] — 2026-12-18 — Implementação: Claude · Pedido: Lucas · Validação ChatGPT: pendente
### Adicionado
- Módulo **Day Trade** (`/day-trade`), no estilo do Aporte Inteligente: cenário da bolsa no momento, ações em "hora de comprar", "em operação" e "hora de vender", sinais do dia com preço, alvo, stop e situação do e-mail, as 30 ações mais líquidas com o motivo de cada uma, resultado bruto dos sinais encerrados e as regras dt-v1 explicadas. Aviso fixo de alto risco e de IR do day trade (20%).
- Migração 0028: esquema `daytrade` no próprio banco. De hora em hora no pregão (10h40 a 16h40 de Brasília, dias úteis) busca candles de 15 minutos no Yahoo Finance, calcula médias móveis 9/21, IFR 14, ATR 14, VWAP e volume relativo ao horário e grava análises e sinais (`daytrade_execucoes`, `daytrade_analises`, `daytrade_sinais`, `daytrade_candles`, só leitura para o app). A análise das 16h40 encerra as operações abertas.
- Alerta por e-mail a cada sinal novo, com a primeira linha "Hora de comprar a ação XXXX" ou "Hora de vender a ação XXXX", enviado pelo Gmail do titular por um programa do Google Apps Script (sem custo). E-mail de destino e endereço do programa ficam só no banco. Botões para ligar/desligar e para e-mail de teste. Sinal com mais de 75 minutos não é enviado.
### Limitações conhecidas
- Cotações do Yahoo com cerca de 15 minutos de atraso e análise só de hora em hora: o preço pode passar do alvo ou do stop entre duas análises. Regras sem backtest com dados reais ainda. Não é recomendação; nenhuma ordem é enviada.

## [0.19.3] — 2026-12-18 — Implementação: Claude · Pedido: Lucas
### Adicionado
- Mercado e Painel: data e hora da última atualização das cotações ao lado do título ("Atualizado em dd/mm/aaaa às hh:mm", horário de Brasília), com aviso de "pregão em andamento" quando os preços do dia ainda são parciais. Recarrega sozinho a cada 5 minutos.
- Migração 0027: coleta de hora em hora no pregão (10h30 às 17h30, seg–sex) além do fechamento das 19h30. Cotações do dia antes das 18h30 ficam como parciais ('incompleto') e são substituídas pelo fechamento; view `mercado_ultima_atualizacao`. Horário de término da coleta agora é o real (clock_timestamp). Validar com o ChatGPT.
### Corrigido
- Coleta automática era cortada pelo limite de 2 minutos do banco (com proventos ela leva ~3,5 min), por isso o 18/12 não entrou. Jobs agora rodam com limite de 20 minutos.

## [0.19.2] — 2026-12-17 — Implementação: Claude · Relato: Lucas
### Corrigido
- Aposentadoria: a data de nascimento era gravada a cada dígito do ano (o banco recusava e a página toda virava erro). Agora só grava data completa entre 1930 e 2015; erros ao salvar aparecem no próprio quadro, sem apagar a tela. Valores numéricos limitados às faixas aceitas pelo banco.

## [0.19.1] — 2026-12-17 — Implementação: Claude · Relato: Lucas
### Corrigido
- Importar o PDF do CNIS dava "destroy is not a function" (API do pdf.js 6): leitura corrigida; erro de arquivo agora aparece só no quadro de importação.
- Leitura do CNIS: remunerações de cooperativa/agrupamento de contratantes (valor no fim da linha) e recolhimentos de MEI (IREC-MEI) ou plano simplificado (IREC-LC123), que passam a contar pelo salário mínimo e só para a aposentadoria por idade. Conferido com um extrato real.

## [0.19.0] — 2026-12-17 — Implementação: Claude · Pedido: Lucas · Validação ChatGPT: pendente
### Adicionado
- Módulo **Aposentadoria** (`/aposentadoria`): importa o extrato CNIS do Meu INSS (PDF lido no próprio aparelho, ou texto colado) ou períodos lançados à mão; calcula tempo, média corrigida pelo INPC desde 07/1994 com descarte das contribuições baixas (EC 103, art. 26 § 6º) e as 6 regras (pontos, idade progressiva, pedágios de 50% e 100%, idade de transição e permanente) com valores de 2026 (mínimo R$ 1.621,00, teto R$ 8.475,55, tabela progressiva do empregado). Compara formas de contribuir (plano atual, só o mínimo, plano simplificado, teto, parar agora e o valor exato para a renda desejada), aponta a mais vantajosa e lista o "pulo do gato" (descarte, meses abaixo do mínimo, buracos no extrato, tempos especiais, esperar × antecipar, PGBL).
- Previdência privada: cadastro de planos (PGBL, VGBL, fundo de pensão; tabela de IR; saldo; contribuição; taxa) e cálculo do complemento da renda desejada (capital necessário e quanto guardar por mês, em reais de hoje).
- Migração 0026: tabelas `aposentadoria_perfil`, `aposentadoria_contribuicoes` e `previdencia_planos` (RLS só do titular) e coleta mensal do INPC (BCB SGS 188, desde 07/1994).
- Dependência `pdfjs-dist` (carregada só ao importar um PDF).
### Limitações conhecidas
- Tempo contado em meses; tempo especial, rural, militar e de regime próprio não entram sozinhos; pedágio de 50% sem fator previdenciário; salário mínimo e teto futuros constantes em reais de hoje. Não substitui o Meu INSS nem um advogado previdenciário.

## [0.18.0] — 2026-12-17 — Implementação: Claude · Pedido: Lucas · Validação ChatGPT: pendente
### Adicionado
- **Aporte do dia** (topo do Aporte Inteligente): você informa quanto vai investir hoje e a plataforma monta a compra: divide o valor entre renda fixa, ações, FIIs e ETF para aproximar a carteira das metas (80/10/5/5, sem vender nada) e escolhe os ativos por regras públicas (liquidez, proventos em todos os últimos 5 anos ou 11 de 12 meses nos FIIs, dividend yield de 12 meses dentro de uma faixa, volatilidade e maior queda limitadas, 3 anos de histórico). Quantidades inteiras (mercado fracionário), taxa B3 incluída, sobra para o Tesouro Selic com o motivo, reserva de emergência primeiro, preferência por diversificar. Mostra o "porquê" de cada ativo e como a carteira fica depois. Consultivo: nada é executado.
- Migração 0025: proventos pagos pelo Yahoo (5 anos, atualizados na coleta diária; status "incompleto", sem separar dividendo de JCP) e visão materializada `mercado_indicadores_aporte` (DY 12m, anos/meses com proventos, volatilidade 1 ano, maior queda 3 anos, liquidez 3 meses), recalculada após cada coleta. Dias sem negócio (preço repetido) ficam fora da volatilidade.
- Migração 0024 e Carteira: **excluir carteira** quando ela está vazia (sem operações, eventos, transferências, proventos ou importações); o banco recusa a exclusão de carteira com histórico.
### Mudado
- A simulação pelo Werner Score (v0.14) fica recolhida como "Simulação avançada" até a coleta da CVM ser ligada.

## [0.17.1] — 2026-12-17 — Implementação: Claude · Decisões: Lucas · Validação ChatGPT: pendente
### Implantação (etapas 3 a 7 e 10–11 do roteiro, antecipadas a pedido do Lucas)
- Supabase criado (projeto `werner-invest`, São Paulo, plano grátis) com as migrações 0001–0023 aplicadas, conferidas por hash a partir do GitHub.
- App com login publicado no Hub (`werner-invest/app/`), usando a chave publicável do Supabase (pública por desenho; o RLS protege os dados). Cadastro público desligado no app; a conta do titular é criada no painel do Supabase.
### Adicionado
- Migração 0021: endurecimento do Security Advisor (caminho de busca fixo; funções de gatilho fora da API).
- Migração 0022: views `mercado_variacao_dia` (maiores altas/baixas) e `mercado_busca_ativos` (busca por ticker ou empresa), com `security_invoker`.
- Migração 0023: coleta diária **no próprio banco** (http + pg_cron), sem servidor nem senha fora do Supabase: Yahoo Finance (fonte gratuita, não oficial, aprovada pelo Lucas para uso pessoal) para 131 ativos + Ibovespa, e Selic meta do Banco Central (SGS 432). Dias úteis às 19h30 e revisão aos sábados. Carga inicial de 5 anos (≈160 mil cotações). Registro em `atualizacoes_mercado`; nada é apagado.
- Mercado estilo Home Broker: busca por ativo ou empresa, abas Acompanhando / Maiores altas / Maiores baixas (só com mais de R$ 5 mi negociados no dia), estrela para acompanhar, avatar por ticker (sem logotipos de terceiros).
- Tema claro, escuro ou automático (botão na barra superior; preferência guardada no aparelho).
### Limitações conhecidas
- IFIX: o Yahoo só fornece o valor do dia; o histórico vai se formando a partir de 17/12/2026.
- Fechamento do Yahoo já ajustado por desdobramentos; volume financeiro estimado (quantidade × fechamento).
- Indicadores fundamentalistas e Werner Score dependem da coleta da CVM (ainda não ligada).

## [0.17.0] — 2026-12-17 — Implementação: Claude · Pedido: Lucas · Validação ChatGPT: pendente
Aberto a pedido do Lucas ("plataforma mais moderna, com indicadores das ações e gráficos como o app Bolsa do iPhone"), por cima do congelamento da D-083; só leitura e consultivo.
### Adicionado
- Módulo **Mercado** (`/mercado` e `/mercado/<ticker>`): cartões do Ibovespa, IFIX e Selic com minilinha; lista de acompanhamento com busca para adicionar ticker, filtros (ações, FIIs, ETFs), minilinha e variação do dia (toque alterna % e R$); detalhe com preço, gráfico de evolução interativo (1S, 1M, 3M, 6M, no ano, 1A, 5A; cruz e dica ao passar o mouse ou o dedo; setas do teclado), comparação com o Ibovespa em base 100, dados do pregão, máxima e mínima de 52 semanas, variação 12 meses, volatilidade, maior queda, volume médio e indicadores fundamentalistas (DY, P/L, P/VP, ROE, dív. líq./EBITDA, margem FCL, beta) e Werner Score.
- Dados reais só das tabelas do Supabase (`mercado_indices`, `mercado_cotacoes`, `mercado_ativos`, `mercado_scores`, `mercado_macroeconomia`) preenchidas pela coleta; nenhuma cotação fica pública no GitHub. Sem banco: aviso, sem números.
- Demonstração: cotações fictícias determinísticas, com empresas e tickers inventados (ENDM3, BNDM4…) e selo "fictício" em cada número de índice.
- Painel: cartão "Mercado" com o Ibovespa em 6 meses e os primeiros ativos acompanhados.
- Lista de acompanhamento guardada só no aparelho (`localStorage`, apenas tickers). Sem lista, mostra as maiores notas do Werner Score.
### Alterado
- Visual mais moderno em todo o app: cantos maiores, sombras suaves, fundo com brilho discreto, menu lateral em degradê, barra superior translúcida.
- Celular: "Mercado" na barra inferior; menu lateral marca o módulo também nas sub-rotas.
### Corrigido
- Seletores largos na Compatibilidade passavam da tela no celular.
### Testes
- 294 testes (vitest), incluindo recorte de períodos, estatísticas, base 100, demonstração determinística e gráficos.

## [0.16.0] — 2026-12-17 — Implementação: Claude · Especificação: ChatGPT (validação da v0.15.0) · Decisão final: Lucas
### Adicionado — Motor de backtesting (só construção e testes; execução com dados reais = v0.16.1)
- Pacote Python `backtesting/werner_backtest` (biblioteca padrão, motor `bt-v1`), determinístico com hash SHA-256 de motor + estratégia + parâmetros + base + sinais.
- Vieses tratados: sinais point-in-time (data de referência × publicação; revisões e demonstrações atrasadas só valem depois de publicadas; `LookAheadError`), universo negociável por período (deslistadas/incorporadas/insolventes com valor de saída; valor desconhecido = validação crítica), eventos (desdobramento, grupamento com leilão de frações, bonificação) na data-ex com preços brutos, proventos com direito na data-com e crédito só no pagamento (uma vez por provento), execução no pregão seguinte (abertura ou fechamento), liquidez (participação máxima no volume do dia; volume desconhecido não executa), custos (taxa B3 + custo por ordem) e tributação do período (JCP 15%/17,5%, dividendos 10% acima de R$ 50 mil/mês por CNPJ a partir de 2026, renda fixa regressiva por lote, venda com isenção de R$ 20 mil). Dado ausente nunca vira zero.
- 9 estratégias versionadas: 100% CDI, Ibovespa retorno total, fixa 80/10/5/5 (instrumentos por índice; índice ausente = não calculado), Werner, Dividend, Stability, Safety, Dividendos + Estabilidade e Aporte Inteligente. Sem vendas para rebalancear; máximo 2 ativos por aporte.
- Premissas configuráveis: capital inicial R$ 0, aporte R$ 500/mês nominal ou corrigido pelo IPCA já publicado (até o mês m−2), reinvestimento ligado/desligado, n-ésimo pregão do mês, metas 80/10/5/5, limites e mínimos oficiais.
- Métricas: patrimônio nominal e real, aportado × resultado dos investimentos, TWR, XIRR, anualizado, volatilidade, drawdown e recuperação, dividendos (total e média de todos os meses), Sharpe e Sortino (contra o CDI), HHI e concentração máxima, compras/vendas/turnover, custos e impostos, desvio das metas, comparação com CDI/IPCA/Ibovespa TR, violações de limites. Indicador sem histórico (252 pregões; volatilidade 60) ou com validação crítica fica sem valor, com motivo.
- Análise: janelas de 1/3/5/10 anos (indisponível sem histórico), calibração × validação, grade de sensibilidade (aporte 250/1.000, mínimos ±5, custos elevados, reinvestimento, limites ±5, dia do aporte, IPCA) que nunca altera os parâmetros oficiais, comparativo sem ranking por retorno, relatórios JSON e Markdown.
- Paridade Python × TypeScript: 4 casos-ouro em `backtesting/tests/paridade/` conferidos pelos dois motores (`src/lib/paridade.test.ts`).
- Migração `0020_backtesting.sql`: `backtest_estrategias`, `backtest_execucoes`, `backtest_operacoes`, `backtest_patrimonio`, `backtest_metricas`, `backtest_comparativos`, `backtest_validacoes` (separadas das operações reais, leitura para autenticados, escrita só pelo coletor, resultados imutáveis, dados sintéticos recusados, métrica nula exige motivo).
- CI: job `backtesting` (Python 3.12, só dados sintéticos).
### Ajustado pela validação da v0.15.0
- Reservas por classe idempotentes (índice único por simulação, classe e tipo; o app ignora o repetido).
- Consentimento para IA externa com fornecedor, finalidade, versão do termo, data e revogação (o banco recusa ligar sem todos e com revogação).
### Ajustado pela validação da v0.16.0 (ChatGPT)
- **D-079:** estratégia isolada × completa (5 versões `*_completa` com todos os filtros do perfil e do Aporte Inteligente); desempate documentado (score do critério → Werner → código); IFIX/Ibovespa TR identificados como aproximações teóricas.
- **D-080:** liquidez pela média do volume dos 20 pregões ANTERIORES (o volume do dia da execução não é usado); frações pelo valor efetivo do leilão na data de crédito (fechamento só como estimativa identificada); patrimônio bruto × líquido de resgate da renda fixa; IPCA pela data efetiva de divulgação (m−2 só como contingência); compensação de prejuízo em vendas tributáveis; conferência de que todas as estratégias recebem os mesmos aportes.
- **D-081:** abrangência por dado: CDI/IPCA/índice/preço/valor de saída ausentes suspendem só as métricas patrimoniais (execução "parcialmente calculada", proventos e custos preservados); look-ahead, provento duplicado e divergência na reconstrução da carteira invalidam a execução inteira.
- Backtest supõe a confirmação da "carteira em formação" pelo titular (D-082), sem flexibilizar scores, impedimentos ou reserva.
- Paridade Python × TypeScript ampliada para 9 casos-ouro (limites, arredondamentos, reservas, dados ausentes, dois ativos do mesmo emissor).
- `docs/IMPLANTACAO.md`: roteiro de 16 etapas com o Lucas, backup e reversão. `npm audit` sem vulnerabilidades; varredura sem credenciais ou dados pessoais.
- **D-082 aprovada:** formação presumida só no backtest, com cada uso registrado (`usos_flexibilizacao_formacao`), prioridade a emissores novos na estratégia completa e sensibilidade do limite de formação (R$ 5 mil e R$ 20 mil).
### Corrigido — achado do backtesting (D-084, aprovada pelo ChatGPT)
- Aporte Inteligente: a parte do aporte que fica em renda fixa (RF e reservas de FII/ETF/BDR) passa a contar no "depois" da avaliação; antes, a classe de ações parecia passar da meta em toda compra e uma carteira começando do zero quase nunca comprava ações.
- Compatibilidade: a ressalva "classe passaria da meta" respeita a faixa de tolerância da classe (meta + 5 pontos), como o bloqueio já fazia.
- Mesmo ajuste no app (TypeScript) e no backtesting (Python); paridade conferida em 10 casos-ouro (o caso 9 mudou: com ações já muito acima da meta, agora não compra).
### Publicação no Hub Werner (17/12, pedido do Lucas)
- Código em `LucasWernerCabral/Werner`, pasta `werner-invest/`; demonstração pública em `lucaswernercabral.github.io/Werner/werner-invest/demo/` (build com `VITE_DEMO_PUBLICA=true`, sem Supabase, só dados fictícios no aparelho, aviso fixo na tela) e cartão "Werner Invest" em Investimentos no painel do Hub.
- Telas conferidas sem estourar a largura em PC (1440), iPad retrato (820) e paisagem (1180) e celular (390), nos 14 módulos.
### Testes
- 280 testes do app/banco (10 de paridade, tolerância exatamente no limite e acima dele, 4 da migração 0020), 37 da coleta e 48 do backtesting (sintéticos).

## [0.15.0] — 2026-12-17 — Implementação: Claude · Especificação/revisão conceitual: ChatGPT (validação da v0.14.0) · Decisão final: Lucas
### Adicionado — Assistente em modo local
- Tela **Assistente** (`/assistente`): "Assistente em modo local — IA generativa não conectada". Perguntas frequentes (carteira, dividendos dos últimos 12 meses, reserva, ativos que atendem aos critérios, motivo de incompatibilidade, última simulação, alertas, Score de um ativo, comparação de dois ativos), respostas com a natureza de cada linha (fato, estimativa, simulação, interpretação, aviso), fontes e datas; "não sei" quando falta dado. Conversa não gravada.
- `src/lib/assistente.ts`: ferramentas somente leitura com parâmetros validados (`consultar_carteira`, `consultar_perfil`, `consultar_scores`, `consultar_radar`, `consultar_compatibilidade`, `consultar_aporte`, `consultar_proventos`, `consultar_alertas`, `consultar_relatorios`, `comparar_ativos`) usando as mesmas funções do app; pedidos de compra, venda, resgate, transferência ou mudança de configuração são recusados.
- `perfis.assistente_parametros` (0019): IA externa desligada; o banco recusa ligá-la sem consentimento registrado.
### Ajustado pela validação da v0.14.0
- Ressalvas por falta de dado: grupo econômico ou setor desconhecido → só análise manual; CNPJ não identificado → não selecionado; a confirmação expressa vale só para carteira em formação.
- Reservas por classe em controle próprio (`aporte_reservas_classes`, movimentos reserva/utilização/liberação/ajuste, RLS, validação transacional, imutável; visão `aporte_reservas_saldos`): só nascem com confirmação do titular; a utilização só quando a simulação é marcada como realizada; reservas de FII/ETF nunca vão para ações; nunca somadas de novo ao patrimônio. A última simulação deixou de ser fonte de saldo.
- Histórico: simulação salva, descartada ou realizada (marcação única do titular; conteúdo imutável).
- Dois ativos (D-070): além do HHI ≥ 10%, não piorar a alocação nem a volatilidade frente a um ativo; comparação com o mesmo orçamento (valor investido e custos de cada alternativa).
- Custos: corretagem e outros custos por ordem (`custo_fixo_por_ordem`) somados à taxa B3 estimada.
- Reinvestimento: só proventos efetivamente recebidos e disponíveis, informados à parte do saldo de renda fixa.
- Calendário estimado de pregões sinalizado como provisório.
### Testes
- 263 testes do app/banco e 37 da coleta.

## [0.14.0] — 2026-12-17 — Implementação: Claude · Metodologia/revisão conceitual: ChatGPT (validação da v0.13.0) · Decisão final: Lucas
### Adicionado — Aporte Inteligente (simulação experimental)
- Tela **Aporte Inteligente** (`/aporte-inteligente`): valor disponível e "Recalcular aporte" (não muda o aporte padrão do perfil), situação da reserva, resultado principal com justificativa, ativos, quantidades, cotações, custos estimados e saldo, distribuição atual × projetada × "tudo em renda fixa", concentração (HHI), ativos considerados com motivo de exclusão ou "só análise manual", confirmação expressa para ressalvas de carteira em formação/cobertura, histórico das simulações com versão da metodologia e parâmetros.
- `src/lib/aporteInteligente.ts` (`aporte-v1`): validação financeira (aporte indisponível, dados incompletos ou divergentes → não comprar; reserva abaixo da meta → priorizar reserva sem renda variável; cotações desatualizadas → renda variável suspensa), rebalanceamento 80/10/5/5 sobre o patrimônio acumulado, FIIs/ETFs/BDRs sem seleção automática (valor acumulado em renda fixa), ordem de seleção em 10 critérios, 1 ativo preferencial e 2 só com redução de pelo menos 10% do HHI, quantidade reduzida para caber nos limites, sobra acumulada em renda fixa para a classe, cinco resultados (não comprar é válido). Nunca executa nem sugere venda.
- Migração `0018_aporte_inteligente.sql`: `perfis.parametros_aporte`, chaves novas em `parametros_compatibilidade`, tabela `aporte_simulacoes` (RLS do titular, itens coerentes com o resultado, sempre experimental, imutável).
- Configurações: parâmetros da compatibilidade e do Aporte Inteligente editáveis.
### Ajustado pela validação da v0.13.0
- Cotação desatualizada contada em pregões da B3 (datas da base pública; sem elas, calendário com feriados nacionais, 24/12 e 31/12), não dias úteis bancários.
- Grupo econômico, setor ou CNPJ não identificados → "cobertura insuficiente" (sem presumir independência).
- Aporte que não compra uma unidade → inviabilidade operacional (não é ressalva de risco).
- Correlação negativa destacada como potencial diversificação.
- Volatilidade: limite de 10% como aumento relativo (configurável).
- Recursos da renda fixa: aviso de liquidez, resgate, IR e custos. Taxa B3 0,030% como estimativa configurável.
- Carteira em formação: rótulo "Carteira em formação — flexibilização temporária de concentração"; sem flexibilizar scores, impedimentos nem reserva; não usada para agravar concentração já excessiva havendo alternativa.
- Ressalvas com tipo (formação, cobertura, correlação, liquidez, reserva, alocação, volatilidade) para a elegibilidade do aporte.
### Testes
- 249 testes do app/banco e 37 da coleta.

## [0.13.0] — 2026-12-17 — Implementação: Claude · Metodologia/revisão conceitual: ChatGPT (validação da v0.12.0) · Decisão final: Lucas
### Adicionado — Compatibilidade com a carteira
- Tela **Compatibilidade** (`/compatibilidade`): abas Compatíveis, Com ressalvas, Incompatíveis, Em monitoramento e Simular aporte; aporte do perfil (R$ 500) ou outro valor; dinheiro novo × recursos já na renda fixa (sem duplicar patrimônio).
- `src/lib/compatibilidade.ts` (no navegador, com o login do titular; a coleta pública nunca vê a carteira): compra hipotética (unidades inteiras, taxa B3, sobra), peso antes/depois do ativo, do emissor (ON, PN e units somados por CNPJ), do setor e do grupo econômico sobre a renda variável, classes sobre o patrimônio sem a reserva, distância da alocação 80/10/5/5, concentração (HHI), volatilidade da renda variável (renda fixa nunca com volatilidade zero) e correlação histórica (252 pregões, complemento 756, mínimo 126 coincidentes; alta ≥ 0,70 = ressalva).
- Classificação Compatível / Com ressalvas / Incompatível / Não avaliado; mínimos de qualidade (Werner 80, Safety 80, Stability 70, Dividend 70); provisórios só em análise preliminar; impedimentos = incompatível; reserva abaixo da meta = restrição; carteira sem cotação atualizada = análise provisória; carteira vazia sem correlação inventada. Nunca sugere venda.
- Migração `0017_compatibilidade.sql`: `perfis.parametros_compatibilidade` (limites 15/20/30/25, mínimos, correlação, base mínima de concentração), `mercado_emissores.grupo_economico`, `mercado_prazos_regulatorios` (prorrogações e dispensas), função `serie_precos` (séries por código em uma linha), parâmetros `score-v2.1`.
### Ajustado pela validação da v0.12.0
- Dividend Score: saúde financeira também é essencial.
- Atualização dos fundamentos respeita prorrogações e dispensas do calendário regulatório.
- "Definitivo" rotulado como completo dentro da metodologia, ainda não validado empiricamente (sem backtesting).
### Testes
- 231 testes do app/banco e 37 da coleta.

## [0.12.0] — 2026-12-17 — Implementação: Claude · Metodologia/revisão conceitual: ChatGPT (validação da v0.11.0) · Decisão final: Lucas
### Adicionado — Sub-scores
- Migração `0016_subscores.sql`: `mercado_subscores` (Dividend, Stability, Safety por data e versão, com situação, cobertura, máximo possível, classificação matemática e efetiva, elegibilidade ao ranking), parâmetros `score-v2` vigentes (`score-v1` preservada no histórico), classificação matemática + efetiva e `elegivel_ranking` em `mercado_scores`, tesouraria por espécie na composição do capital.
- Sub-scores com os mesmos indicadores e faixas e pesos próprios: Dividend (dividendos 50, lucros 20, caixa 15, saúde financeira 15), Stability (vol 1a 30, vol 3a 20, queda máxima 30, beta 10, setor 10; exige liquidez ≥ R$ 5 mi/dia e negociação em ≥ 95% dos pregões), Safety (saúde financeira 40, lucros 25, caixa 20, governança 10, setor 5).
- Tela do Score: seletor de ranking (Werner, Dividend, Stability, Safety) com finalidade de cada um; classificação matemática ao lado da efetiva; detalhe por componente do sub-score.
### Ajustado pela validação da v0.11.0
- Impedimentos como teto e fora dos rankings: PL negativo → Atenção; recuperação judicial, insolvência ou liquidação → Incompatível; negociação suspensa → Inelegível; divergência → Em conferência.
- Definitivo também exige 70% de cobertura dentro de cada critério essencial e o último ITR/DFP esperado publicado (ITR 45 dias; DFP 3 meses).
- Valor de mercado por classe (ON e PN em circulação × cotação de cada classe); sem isso, "estimado".
- FCL = FCO − CAPEX (aquisição de imobilizado e intangível), não o fluxo de investimentos inteiro; ROIC rotulado como estimativa; crescimento do PL rotulado como provisório.
- DY: nota máxima de 4% a 12% e menor acima de 12% (DY alto não ganha mais).
- Setor com menos de 5 empresas: aviso de baixa representatividade (mínimo de 3 mantido).
### Testes
- 219 testes do app/banco e 36 da coleta.

## [0.11.0] — 2026-12-17 — Implementação: Claude · Metodologia/revisão conceitual: ChatGPT (validação da v0.10.0) · Decisão final: Lucas
### Adicionado — Werner Score automatizado (Fase 04)
- Migração `0015_werner_score.sql`: `score_parametros` (`score-v1` vigente: pesos originais 25/20/15/15/10/5/5/5, faixas fixas por indicador, composição por categoria), `score_execucoes`, colunas novas em `mercado_scores` (situação, pontuação máxima possível, classificação, categoria, impedimentos, motivos, fontes) com restrições (definitivo coerente, impedimento sem Alta/Excelente, não calculado sem pontuação), visão `score_ultimo`; `mercado_cobertura_proventos`, `mercado_composicao_capital`, `mercado_indicadores_regulatorios`; categoria contábil, segmento de governança e free float do emissor; fontes `bcb_ifdata`, `susep`, `b3_governanca` (em avaliação).
- `coleta/werner_coleta/score.py` e `score_banco.py` (rotina `score`, logo após o Radar): 8 critérios, indicadores próprios para bancos (Basileia, inadimplência, ROE, P/VP) e seguradoras (solvência), cobertura pelos pesos avaliados (inclusive dentro do critério), **sem redistribuir peso ausente** (pontuação comprovada + máximo possível), situações definitivo/provisório/em conferência/não calculado, impedimentos (PL negativo, recuperação judicial, suspensão) limitam a Moderada, estabilidade setorial objetiva (medianas do setor), valuation só por múltiplos, governança preliminar (segmento 60% + free float 40%).
- CVM: leitura da composição do capital (quantidade de ações) nos ZIPs da DFP/ITR.
- Tela **Werner Score**: ranking só com definitivos, abas de provisórios, em conferência e não calculados, pontuação "pode chegar a", detalhe por critério e indicador (valor, nota, fonte, data), impedimentos e motivos. Sem dados de exemplo.
### Ajustado pela validação da v0.10.0 (Radar)
- Provento acima de 2,5× a mediana só **sinaliza** possível extraordinário; a classificação documental prevalece; critério que só passa contando o suspeito fica sem decisão.
- Ausência de proventos só vale como "não pagou" com **cobertura comprovada** do ativo e do período (`mercado_cobertura_proventos`), não basta a fonte estar aprovada.
### Testes
- 217 testes do app/banco e 31 da coleta (Score com dados sintéticos; consultas reais do `score_banco.py` no PGlite).

## [0.10.0] — 2026-12-17 — Implementação: Claude · Critérios: ChatGPT (validação da v0.9.0)
### Adicionado — Radar diário (Fase 04)
- Migração `0014_radar.sql`: `radar_parametros` (versionados, `radar-v1` vigente), `radar_execucoes` (uma por data e versão; válido/defasado/falha), `radar_resultados` (situação, grupos, indicadores, critérios com fonte e data, motivos, sinais de risco), visão `radar_ultimo`; situação do emissor (CVM), negociação suspensa, `mercado_indices`, situação e marca de extraordinário em `mercado_proventos`; fontes `b3_indices`, `brapi`, `cvm_ipe` (em avaliação).
- `coleta/werner_coleta/radar.py` e `radar_banco.py`: grupos **dividendos consistentes**, **baixa volatilidade** e **ambos**; situações elegível, monitoramento (fonte não aprovada, dado defasado, histórico curto), conferência (divergência) e inelegível (suspensa, cancelada); critério essencial sem dado nunca é compensado; proventos extraordinários (> 2,5× a mediana) fora da consistência; PL negativo, recuperação judicial e suspensão fora da lista principal; sinais de risco (queda de lucro, payout > 100%). Ação apenas; FII/ETF/BDR com metodologia pendente.
- Tela **Radar** (`/radar`): data, último pregão, versão dos parâmetros, aviso de defasagem, abas (Dividendos + Estabilidade, Dividendos consistentes, Baixa volatilidade, Em monitoramento, Universo B3), motivos e critérios de cada ativo, entradas e saídas desde o Radar anterior. Rotulado "candidatos para análise, não recomendação de compra". Sem dados de exemplo.
### Testes
- 211 testes do app/banco e 18 da coleta (Radar com séries sintéticas).

## [0.9.0] — 2026-12-17 — Implementação: Claude · Especificação/revisão conceitual: ChatGPT (validação da v0.8.2)
### Adicionado — Fase 03, base pública de dados de mercado
- Migração `0013_dados_mercado.sql`: `fontes_dados` (9 fontes, todas "em avaliação"), `atualizacoes_mercado` (auditoria, trava de uma execução por rotina, ponto de retomada), `mercado_emissores`, `mercado_ativos` (espécie oficial e unit), `mercado_tickers_historico`, `mercado_cotacoes` (original, ajustada por eventos, índice de retorno total, volume), `mercado_proventos`, `mercado_eventos`, `mercado_fundamentos` (todas as versões, data de publicação), `mercado_indicadores`, `mercado_macroeconomia` (IBGE primária e BCB conferência lado a lado), `mercado_scores` (definitivo só com cobertura ≥ 80%). Rastreabilidade em todas: fonte, datas de referência/publicação/coleta/atualização, versão, hash, situação de qualidade.
- Funções sem look-ahead `fundamentos_em(data)` e `proventos_conhecidos_em(data)`; visão `situacao_rotinas_mercado`.
- Papel `coletor_mercado`: lê e grava só as tabelas de mercado, não apaga, sem login até o Lucas definir a senha. Usuários só leem.
- `coleta/` em Python: adaptadores BCB SGS, IBGE SIDRA, B3 COTAHIST e CVM (cadastro, DFP, ITR), validação antes de gravar, upsert idempotente por hash, retentativas, log sem segredos, simulação por padrão; séries ajustadas (`ajustes.py`). Proventos/eventos B3 e FRE ficam pendentes (fonte em avaliação).
- `.github/workflows/coleta-mercado.yml` com os horários aprovados, **desligado** (variável `COLETA_ATIVA`); testes da coleta no CI.
### Ajustado pela validação da v0.8.2
- DARF de mês com apuração incompleta: atenção antes do prazo; depois, crítico "conferência fiscal urgente" sem valor nem dívida confirmada.
- Meta de renda atingida não se resolve nem reabre sozinha (sem repetir conquista); sinaliza histórico menor que 12 meses.
- ETF de renda fixa: alíquotas 15/20/25% (22,5% removida) e situação "divergente do documento" (migração 0012).
- Units pela classificação informada no cadastro (coluna `ativos.unit`), com o código terminado em 11 só como indício.
- Frações sem data de alienação: competência provisória, mês fica incompleto.
- Concentração pelo custo rotulada como indicador provisório até haver cotações.
### Testes
- App e banco (vitest/PGlite) + 11 testes da coleta em Python (amostras sintéticas).

## [0.8.2] — 2026-12-17 — Implementação: Claude · Revisão conceitual: ChatGPT (validação da v0.8.1)
### Adicionado
- **Central de alertas** (`/alertas`) e sino com contador no cabeçalho: 14 tipos (DARF a vencer/vencido, IR incompleto, divergência de custódia, trânsito prolongado, provento sem crédito registrado, frações a confirmar, reserva abaixo da meta, concentração por ativo e por emissor, classe fora da meta, importação com pendências, relatório afetado por reversão, meta de renda atingida); filtros por situação e gravidade, link para a origem, histórico de resolvidos, adiar (não críticos), lido ≠ resolvido.
- Migração `0011_alertas_retencoes.sql`: `alertas`, `retencoes_etf_rf` (+ vínculo com operações), frações com data de alienação e justificativa, parâmetros dos alertas e saldos informados (reserva e renda fixa) no perfil.
- Relatórios: quadro do ETF de renda fixa com IR retido **por venda** (uma retenção da nota cobre várias vendas, sem duplicar).
- Configurações: saldos informados, prazos dos alertas, cópia **protegida por senha** (AES-256-GCM + PBKDF2) como padrão e verificação de cópias.
### Ajustado pela revisão
- Frações: BDR/ETF/FII nunca recebem a isenção de R$ 20 mil; units em conferência; competência pela data da alienação; justificativa obrigatória.
- Aporte do mês grava os saldos da reserva e da renda fixa no perfil.
- Pendências repetidas no mesmo mês aparecem uma só vez.
### Testes
- 202 testes (alertas, cópia protegida, retenções por venda, frações e banco 0011).

## [0.8.1] — 2026-12-17 — Implementação: Claude · Revisão: ChatGPT (validação da v0.8.0)
### Adicionado
- **Configurações** (`/configuracoes`): perfil do investidor (idades, aporte planejado), metas de alocação, limite por ativo, meta da reserva e cópia de segurança em JSON baixada no aparelho.
- Perfil gravado no Supabase (migração `0010_configuracoes_perfil.sql`): Simulador, Aporte do mês e Painel leem e salvam no perfil, sem depender do navegador.
- Relatórios: vencimento da Agenda Tributária e IR retido em ETF de renda fixa por mês.
### Ajustado pela revisão do ChatGPT
- 31/12 sem expediente bancário no cálculo do vencimento; vencimento oficial informado prevalece.
- ETF de renda fixa com IR retido na fonte (25/20/15% pelo prazo médio) controlado à parte.
- Natureza das frações em 6 categorias (inclui alienação de FII, exclusiva na fonte e "outro").
### Corrigido
- Política de atualização de `perfis` da 0001 causava recursão infinita no Postgres ao editar o próprio perfil; a 0010 troca por política simples + gatilho que impede mudar o papel.
### Testes
- 185 testes (app + banco), incluindo 0010 e os novos casos de calendário, ETF de renda fixa e frações.

## [0.8.0] — 2026-12-17 — Implementação: Claude · Revisão conceitual: ChatGPT (revisão consolidada de 17/12) · Padrões aprovados pelo Lucas
### Corrigido / ajustado pela revisão
- **IR (A.1–A.7):** ETF classificado como renda variável ou renda fixa no cadastro (ETF de renda fixa fora da apuração mensal; sem classe, mês incompleto); saldo fiscal inicial (prejuízos, DARF abaixo de R$ 10 e IRRF de antes do app); IRRF estimado separado do retido informado, sem crédito por estimativa; vencimento do DARF com feriados nacionais e bancários; controle de DARF pago (valor e data) por mês; possível day trade (mesmo ativo, dia e instituição) deixa o mês **incompleto**, sem DARF definitivo, e marca os meses seguintes como dependentes.
- **Eventos (D-031/D-032):** data de efetivação na custódia e data do crédito das frações; venda ou transferência entre a data-com e a efetivação pede conferência; natureza fiscal das frações informada por evento ("a confirmar" fica fora da base e deixa o mês incompleto; nunca entra sozinha no limite de R$ 20 mil).
- **Custódia (D-033):** transferência em trânsito (sai da origem e fica "Em trânsito" até ser marcada como concluída); confirmar uma divergência não a regulariza.
- **Reversão:** prévia de impacto (posições, custo, resultado realizado, proventos com quantidade alterada, eventos, transferências e competências do IR), revalidação no banco pelo token do estado da carteira e aviso nos Relatórios a partir da primeira competência afetada.
- **Simulador (D-036):** cinco cenários de rentabilidade real líquida (-2%, 0%, 2%, 4%, 6%), custo só para taxas brutas, aporte corrigido pela inflação ou fixo nominal; sem renda perpétua quando o real é zero ou negativo.
- **Aporte do mês (D-037):** metas padrão 80% renda fixa, 10% ações, 5% FIIs, 5% ETFs de renda variável; reserva de emergência controlada à parte; só ativos selecionados pelo usuário; identificado como rebalanceamento matemático.
### Adicionado
- Migração `0009_revisao_consolidada.sql` (classe do ETF, `saldos_fiscais_iniciais`, `apuracoes_controle`, efetivação e natureza das frações, status de transferência, `previa_reversao`, `reverter_importacao(id, token)`, `reversoes_do_titular`), com RLS.
- Testes: 180 no total (+6 apuração, +4 banco 0009, +2 impacto da reversão, +3 simulador, +3 aporte).

## [0.7.0] — 2026-12-17 — Implementação: Claude (premissas a revisar pelo ChatGPT)
### Adicionado
- **Simulador** (Fase 06, `src/lib/simulador.ts` + tela): porte do simulador v1 para o app. Quatro cenários (pessimista, conservador, intermediário, otimista), valores de hoje ou nominais, gráfico com rótulos diretos, dica ao passar o mouse/dedo e legenda, metas de renda passiva de R$ 100 a R$ 10 mil/mês com idade em que cada uma é alcançada e aporte necessário. Pode usar o custo atual da carteira como patrimônio inicial. Premissas guardadas só no navegador (sem o patrimônio).
- **Aporte do mês** (Fase 06, `src/lib/aporte.ts` + tela): sugestão consultiva por metas de alocação (ações, FIIs, ETFs, BDRs, renda fixa). Reserva de emergência incompleta → renda fixa. Preço atual e preço-teto digitados pelo usuário, opção de pular um ativo, limite por ativo, cotas inteiras com taxa B3 estimada; o que não fecha uma cota vai para renda fixa com o motivo; mostra a alocação antes e depois. Nunca sugere vender e nunca usa preço inventado.
- **Painel ligado aos dados:** total investido (custo), resultado realizado, dividendos no ano, renda passiva média de 12 meses, anunciados a receber, progresso da próxima meta de renda e distribuição por tipo, somando todas as carteiras. Patrimônio a mercado e rentabilidade seguem “—” até haver cotação (Fase 03).
- Testes: 163 no total (+5 do simulador, +6 do aporte).

## [0.6.0] — 2026-12-16 — Implementação: Claude (regras a revisar pelo ChatGPT)
### Adicionado
- **Relatórios → auxiliar de IR** (Fase 08, parcial): apuração mensal das vendas em bolsa (`src/lib/apuracaoIR.ts`), somando todas as carteiras do titular. Operações comuns (ações, ETF, BDR) a 15% com isenção de R$ 20 mil/mês só para ações; FII a 20%; prejuízos compensados por categoria e sem prazo; IRRF de 0,005% compensado no ano; DARF 6015 com mínimo de R$ 10 acumulado e vencimento no último dia útil do mês seguinte; meses com day trade marcados para conferência.
- Auxiliar anual: bens e direitos em 31/12 (custo de aquisição por ativo e instituição), ganhos isentos, imposto e DARFs do ano, dividendos, JCP, rendimentos de FII e outros proventos com bruto, IRRF, líquido e CNPJ da pagadora.
- Exportação em CSV (abre no Excel; texto com cara de fórmula é protegido) e impressão/salvar em PDF pelo navegador (layout próprio de impressão).
- Lista das regras usadas, cada uma com fundamento e situação (“a confirmar” até a revisão do ChatGPT).
- Testes: 152 no total (+10 da apuração e do auxiliar anual).
### Conferido
- MP 1.303/2025 teve a vigência encerrada (Planalto, Ato Declaratório do Congresso nº 67): a isenção de FII do art. 3º da Lei 11.033/2004 e as regras de ações seguem como antes.

## [0.5.0] — 2026-12-16 — Implementação: Claude · Especificação técnica e revisão conceitual: ChatGPT
### Adicionado
- **Bloco 1 — cadastro e referências (migração `0006_emissores_referencias.sql`):** `emissores` (CNPJ validado) e `ativos` (código → emissor, ISIN), por titular, com RLS; o CNPJ da pagadora do provento é completado pelo cadastro. `referencias_externas`: várias referências por registro (B3, corretora, manual) sem duplicar patrimônio, com marca oficial/sintética; criadas automaticamente na confirmação da importação; apagadas junto com o registro. Propriedade validada em todo vínculo (referência, conciliação, item de importação, emissor).
- **Reversão (D-025 complementada):** preserva registros editados depois (assinatura dos dados), confirmados por outra origem e com créditos posteriores; remove o resto; grava `reversoes_importacao` com removidos e preservados (motivo). A tela mostra o que foi preservado.
- **Bloco 2 — eventos corporativos (migração `0007_eventos_corporativos.sql`):** desdobramento, grupamento e bonificação, aplicados no fim do dia da data-com, por instituição, com arredondamento para baixo. Desdobramento/grupamento preservam o custo total; frações só baixam custo (e geram resultado) quando o valor do leilão é informado; até lá ficam como pendentes com alerta. Bonificação exige o custo atribuído pela empresa.
- **Bloco 3 — transferências de custódia (migração `0008_transferencias_custodia.sql`):** movem quantidade entre instituições do mesmo titular sem compra, venda, aporte, resultado ou mudança de PM. Saída acima do que consta na instituição exige confirmação (D-011).
- **Linha do tempo unificada** (`linha_do_tempo_posicao` no banco e `linhaDoTempo` no TypeScript): data; compras, vendas, transferências, eventos; criação; id. A validação de saldo da 0002 foi reescrita sobre ela, por instituição, e há teste de equivalência banco × TypeScript.
- Telas: aba **Eventos e custódia** (cadastro, prévia do efeito na data-com, exclusão protegida) e **Cadastro dos ativos** na aba Ativos (CNPJ e razão social). Quantidade na data-com de proventos, importações e validações passam a considerar eventos e transferências.
- Testes: 142 no total (+9 de banco e equivalência para eventos/transferências, +7 de referências e reversão, +9 do motor).
### Pendente nesta versão
- **Bloco 4 — adaptadores B3 (movimentação), Inter e Clear:** aguardando amostras reais anonimizadas (o ChatGPT pediu que não sejam feitos sem elas). Eventos e transferências importados continuam como pendentes na prévia.

## [0.4.1] — 2026-12-16 — Correção tributária e de integridade · Implementação: Claude · Especificação técnica e revisão conceitual: ChatGPT
### Corrigido
- **Dividendos (Lei 9.250/1995, art. 6º-A, incluído pela Lei 15.270/2025):** acima de R$ 50 mil no mês pagos pela mesma pessoa jurídica, a retenção de 10% passa a incidir sobre o **total** do mês, não só sobre o excedente (ex.: R$ 60 mil → R$ 6 mil). Pagamentos fracionados recalculam sobre o acumulado e descontam o IRRF já retido no mês (§2º). Lucros de resultados até 2025 aprovados até 31/12/2025 ficam fora (§3º). Fonte oficial conferida em 16/12/2026.
- A pessoa jurídica pagadora é identificada por **CNPJ validado** (numérico ou alfanumérico). O prefixo do código de negociação deixou de ser usado no cálculo (D-026 não aprovada) e virou só uma sugestão visual. Sem CNPJ, o sistema só afirma IR zero quando todos os dividendos do mês, de todas as empresas, não passam de R$ 50 mil; senão mostra “Tributação a confirmar”.
- **FII:** 20% com fundamento no art. 17 da Lei 8.668/1993 (redação da Lei 9.779/1999), conferido; isenção com as condições completas (pessoa física, bolsa/balcão, 100 cotistas, menos de 10% das cotas e até 10% dos rendimentos, ligados com menos de 30% e até 30%). Nenhuma das duas é automática.
- **D-023:** identificador oficial (código da linha na origem) separado do sintético (`origem:sintetico:…`). Sintético repetido vira possível duplicidade, nunca duplicidade comprovada.
- **D-024:** crédito com um único anúncio compatível não é mais vinculado sozinho: vai para conferência e só quita o anúncio se o usuário confirmar.
### Adicionado
- Migração `0005_correcao_tributaria.sql`: `incidencia_limite` nas regras, função `cnpj_valido`, `cnpj_pagador` e `excecao_lucros_ate_2025` em proventos.
- Formulário de provento: CNPJ da pagadora e “Lucros de resultados até 2025?” para dividendos, com a explicação do cálculo.
- **D-022 (proteção na leitura):** limite de 10 MB, 20 mil linhas e 200 colunas; limites de conteúdo descompactado e de razão de compressão (ZIP bomb); recusa de `.xlsm`/`.xlsb` e de arquivos com macros; fórmulas nunca executadas (só o valor salvo); células iniciadas por `=` ou `@` neutralizadas; datas do Excel em base 1904.
- Testes: 117 no total (+4 de banco para a 0005, +7 do motor tributário, +7 de leitura e duplicidade).

## [0.4.0] — 2026-12-16 — Implementação: Claude · Especificação técnica e revisão conceitual: ChatGPT
### Adicionado
- **Central de Importações (Fase 05).** Migração `0004_importacoes.sql`:
  - `importacoes` (instituição, origem, hash SHA-256 do arquivo, versão do parser, status, totais, período, datas de confirmação e reversão) e `importacoes_itens` (linha, tipo, dados normalizados, identificador externo, fingerprint, status, ação, mensagens e vínculos com operação/provento/crédito). RLS pela carteira; sem DELETE (histórico preservado).
  - `origem`, `importacao_id`, `identificador_externo` (único por carteira, com prefixo da origem) e `fingerprint` em operações; `importacao_id` e `fingerprint` em proventos e créditos.
  - `confirmar_importacao` grava tudo ou nada numa transação, com trava por carteira contra importações simultâneas e recusa de arquivo já importado. `reverter_importacao` desfaz só o que a importação criou, preserva lançamentos anteriores e recusa reverter se houver créditos posteriores dependentes ou se a reversão deixar vendas sem posição.
- Leitura no navegador (`src/lib/importacao/`): CSV (Papa Parse 5.7.0, detecção de separador e de codificação UTF-8/Windows-1252) e XLSX (leitor próprio sobre fflate 0.8.4). O arquivo não sai do aparelho; só os dados normalizados vão para o banco.
- Formatos: modelos próprios de operações e de proventos (para baixar na tela) e extrato de Negociação da B3. Adaptadores de Inter e Clear ficam para a próxima etapa.
- Fluxo seleção → identificação → normalização → validação → prévia → confirmação, com ação por linha (importar, conciliar, ignorar, deixar pendente).
- Duplicidade em 3 níveis: hash do arquivo, identificador externo e fingerprint financeiro. Fingerprint igual vira “possível duplicidade” para conciliar, nunca exclusão automática.
- Conciliação com lançamentos manuais; crédito importado vinculado a um anúncio existente só quando há exatamente um candidato compatível.
- Eventos corporativos, transferências, opções e linhas inválidas ficam pendentes no histórico, sem descarte silencioso.
- Aba **Importações** com prévia, filtros, bloqueios de posição, alertas de custódia e histórico com reversão.
- Testes: 101 no total (+15 de banco para importações, +18 de leitura/normalização/duplicidade).
### Alterado
- **D-018:** regras de IR ganharam condições, fundamento legal, fonte oficial, data de validação e autorização de aplicação automática. Sem regra automática única, a tela mostra “Tributação a confirmar”. FII: isenção condicional (Lei 11.033/2004 art. 3º, redação da Lei 14.754/2023) e 20% (Lei 8.668/1993) cadastrados como **a confirmar**, sem aplicação automática. ETF sem alíquota universal.
- **D-017:** créditos consolidam o IRRF efetivo no provento; trava de linha contra créditos simultâneos.
- **D-020:** média dos 12 meses completos e média móvel, bruto e líquido separados.
- **D-021:** quantidade informada pela instituição prevalece; divergência com a posição registrada é sinalizada.
- BDR: imposto no exterior, taxa da depositária, moeda, valor na moeda e câmbio registrados à parte; líquido considera tudo.
- Limite mensal de dividendos considera o titular e a empresa pagadora em todas as instituições e carteiras.

## [0.3.0] — 2026-12-16 — Implementação: Claude · Especificação e revisão conceitual: ChatGPT
### Adicionado
- **Central de proventos.** Migração `0003_proventos.sql`:
  - `proventos` com os campos especificados pelo ChatGPT, `valor_liquido` e `conta_como_renda` como colunas geradas, RLS pela carteira (SELECT/INSERT/UPDATE/DELETE).
  - `recebimentos_proventos` (créditos): pagamentos parciais sem perder histórico; status `parcialmente_recebido`/`recebido` mantido pelo banco; cadastrar como recebido cria o crédito total.
  - `aliquotas_ir_proventos` por vigência (somente leitura para usuários): JCP 15% até 2025 e 17,5% desde 2026 (LC 224/2025); dividendos 10% sobre o excedente de R$ 50 mil/mês por empresa desde 2026 (Lei 15.270/2025). FII e demais tipos sem regra: nada de isenção presumida.
  - Integridade: bruto = quantidade × unitário (tolerância R$ 0,01), IRRF + deduções ≤ bruto, ordem das datas, data de referência obrigatória.
  - Duplicidade: índice único por carteira/instituição/ativo/tipo/data/valor (ignora cancelados) e por identificador externo.
- `src/lib/proventos.ts`: quantidade na data-com (consolidada e por instituição), bruto, líquido, alíquota vigente, IRRF estimado (inclusive com limite mensal), resumos (recebido no ano, média 12 meses, IR retido, a receber, estimados, por mês, por ano, por instituição, capital devolvido) e agenda.
- Aba **Proventos** (também em Dividendos no menu): resumo com gráfico de 12 meses, histórico anual, por instituição, próximos recebimentos; lançamentos com filtros (situação, tipo, ano, ativo), cadastro/edição/exclusão e registro de crédito parcial; calendário por mês.
- Testes: 64 no total (+12 de banco para proventos, +12 do motor de proventos, +1 de custódia).
### Alterado
- **D-011 revisada:** venda acima do que consta numa instituição, mas dentro da posição consolidada, agora exige confirmação explícita na tela e registra a divergência na observação. Nenhuma transferência é presumida.
- Selo de situação: estimado (tracejado), anunciado, parcialmente recebido, recebido e cancelado, sempre separados nos totais.

## [0.2.0] — 2026-12-16 — Claude (proposta técnica revisada pelo ChatGPT)
### Adicionado
- **Fase 05 antecipada — cadastro manual de operações.**
- Migração `0002_operacoes.sql`: tabela `operacoes` (NUMERIC, RLS pela propriedade da carteira), validação transacional que impede venda acima da posição em qualquer ponto do histórico, inclusive em edição, troca de data/ticker e exclusão.
- `src/lib/carteira.ts`: posições, preço médio com custos, vendas parciais sem alterar PM, resultado realizado, consolidação Banco Inter + Clear + outras, `validarMudanca`. Porte do `engine.js` v0.2 da carteira manual, com aritmética decimal (big.js).
- Tela **Carteira** com abas Visão geral, Ativos, Operações (cadastrar, editar, excluir), Proventos e Importações (essas duas em construção).
- Taxa B3 estimada em 0,030% automaticamente, com opção de usar o valor da nota de corretagem (`origem_taxa_b3`).
- `src/lib/repositorioCarteira.ts`: acesso ao Supabase; versão em memória só no modo demonstração.
- Testes: 39 no total. Novos testes de banco num Postgres real em memória (PGlite) cobrindo RLS, isolamento entre usuários, vendas, edição e exclusão.
### Alterado
- D-003: paleta complementar aprovada (verde `#15803D`, vermelho `#DC2626`, âmbar `#D97706`, fundo `#F8FAFC`, escuro `#081522`) e fonte Inter (auto-hospedada via `@fontsource-variable/inter`).
- D-006 decidida: repositório público + GitHub Pages.
- Menu do celular: “Carteira” no lugar de “Dividendos” na barra inferior.

## [0.1.0] — 2026-12-16 — Claude
### Adicionado
- Base do app React + TypeScript (Vite 8, React 19, React Router 7, HashRouter).
- Layout responsivo: menu lateral (PC), menu só com ícones (iPad), gaveta + barra inferior (celular). Tema claro/escuro automático.
- Identidade visual provisória Hub Werner (azul-marinho + dourado) — ver D-003.
- Login com Supabase Auth: e-mail/senha, link mágico (só usuários existentes), recuperação de senha. Rotas protegidas.
- Modo demonstração apenas em desenvolvimento (`VITE_MODO_DEMO=true`), removido do build de produção.
- Painel com indicadores sem dados (“—”), perfil do investidor e mapa de módulos por fase.
- Página Werner Score (pesos e faixas do PDF) e `lib/wernerScore.ts` com validação.
- Calculadora de taxa B3 (0,030%) em `lib/custos.ts`.
- Migração `0001_base_autenticacao.sql`: perfis, carteiras, atividades, RLS e trigger de perfil.
- Workflows: testes em PR e publicação no GitHub Pages (inativo até decisão D-006).
- Testes: 7 testes (score, faixas, taxa B3).
- Documentação em `docs/`.

# Werner Invest — Validação da v0.15.0 (ChatGPT, 17/12/2026)

Implementação: Claude · Revisão conceitual: ChatGPT · Decisão final: Lucas
Resposta recebida na conversa fixada "Criar painel de investimentos". Resumo fiel dos pontos.

**Parecer:** v0.15.0 aprovada conceitualmente. Avançar para a v0.16.0 (motor de backtesting).

## 1. Assistente em modo local: aprovado
Aprovados: D-077 (roteamento por padrões), ferramentas somente leitura, conversa não armazenada, natureza de cada linha, sem interpretação tributária no modo local, IA externa desligada, amortização/restituição fora da renda, média mensal pela renda recebida.

Complementações obrigatórias:
| Item | Ajuste |
|---|---|
| Pedidos de ação | Diferenciar execução de pergunta informativa ("Por que não devo comprar este ativo?"). |
| Média mensal de dividendos | Considerar todos os meses do período, inclusive sem recebimento, desde que haja cobertura comprovada. |
| Consentimento para IA externa | Registrar no futuro fornecedor, finalidade, versão do termo, data de consentimento e revogação. |
| Aporte realizado | A marcação não substitui o registro das operações efetivas nem presume que o executado foi igual ao simulado. |
| Reservas por classe | Idempotência na confirmação e na utilização (sem movimentos duplicados). |
Não ampliar o repertório do assistente agora: prioridade é validar o sistema.

## 2. v0.16.0 — Motor de backtesting: aprovado com complementos
- v0.16.0 = construção e testes do motor; v0.16.1 = execução com dados reais. Testes sintéticos validam a matemática, não a estratégia.
- Estratégias: 100% CDI; Ibovespa retorno total; alocação fixa 80/10/5/5 (instrumentos/índices definidos, sem presumir rentabilidade de classe sem dado); Werner Score; Dividend Score; Stability Score; Safety Score; Dividendos + Estabilidade; Aporte Inteligente.
- Premissas configuráveis: capital inicial R$ 0; aporte R$ 500/mês; perfil extremamente conservador; 80/10/5/5; reinvestimento ligado; custos configuráveis; máx. 2 ativos por aporte; sem venda para rebalancear; IPCA histórico; períodos 1, 3, 5 e 10 anos conforme disponibilidade; aporte nominal fixo ou corrigido pela inflação.
- Vieses (prioridade): look-ahead (só informação disponível na data); survivorship (incluir deslistadas, incorporadas, insolventes); demonstrações na versão conhecida na data; universo negociável no período; proventos reinvestidos só após o crédito; eventos corporativos reconstruídos; execução no pregão seguinte à decisão (metodologia documentada); liquidez histórica; custos e tributação do período; ausente nunca vira zero; calibração × validação separadas.
- Métricas: patrimônio final nominal e real; total aportado; retorno acumulado, anualizado, TWR e XIRR; volatilidade anualizada e drawdown máximo; tempo de recuperação; dividendos total e média mensal; Sharpe e Sortino; HHI e concentração máxima; compras, vendas e turnover; custos (taxas, corretagem, tributação); desvio médio das metas; comparação com CDI, IPCA e Ibovespa; violações de limites. Separar patrimônio formado por aportes e resultado dos investimentos. Não calcular indicador com histórico insuficiente ou premissas não atendidas.
- Sensibilidade: aportes R$ 250/500/1.000; mínimos ±5 pontos; custos normal e elevado; reinvestimento ligado/desligado; limites de concentração; datas de aporte; períodos de alta, queda e recuperação. Nunca mudar automaticamente os parâmetros oficiais para maximizar retorno histórico. Avaliar sobretudo risco, preservação, estabilidade e disciplina.
- Arquitetura: Python em `backtesting/`, base histórica pública do Supabase, estratégias versionadas, execução reproduzível e determinística, parâmetros por execução, relatórios estruturados, sem dados pessoais, automação desativada até homologação. Reutilizar as regras existentes; se reimplementar em Python o que está em TypeScript, testes de paridade.
- Banco: backtest_estrategias, backtest_execucoes, backtest_operacoes, backtest_patrimonio, backtest_metricas, backtest_comparativos, backtest_validacoes — separadas das operações reais.
- Testes sintéticos mínimos: alta, queda, lateral; empresa que para de pagar; deslistada/insolvente; desdobramento, grupamento, bonificação; provento anunciado antes do pagamento; demonstração atrasada; revisão de fundamentos; sem cotação/liquidez; aporte insuficiente; limites atingidos; custos elevados; decisão correta de não comprar; sem look-ahead nem provento duplicado; paridade Python × TypeScript. Dados sintéticos só nos testes.

## 3. Cronograma
v0.15.0 aprovada · v0.16.0 motor de backtesting (avançar) · v0.16.1 com dados reais (aguarda infraestrutura) · v0.17.0 integrações e notificações · v0.18.0 auditoria de segurança · v0.19.0 homologação · v1.0.0 condicionada.

## 4. Parecer final
Avançar para a v0.16.0. Depois dela, pausar novas funcionalidades e focar na infraestrutura: GitHub e Supabase, migrações, validação de fontes e licenças, coleta histórica real, testes integrados, backtesting real e correções.

Registrar em CHANGELOG, DECISOES, PENDENCIAS e SEGURANCA. Limitações declaradas: o GPT não inspecionou o código; métricas e premissas são especificações propostas; eficácia financeira não comprovada; resultado histórico não garante o futuro. Não é consultoria financeira.

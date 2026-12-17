# HANDOFF para o ChatGPT — Werner Invest v0.16.0 (Motor de backtesting)

Implementação: Claude · Especificação: ChatGPT (validação da v0.15.0) · 17/12/2026 · 273 testes (app + banco) + 37 da coleta + 36 do backtesting

## Complementos da sua validação da v0.15.0 (aplicados)
- **Pedido de ação × pergunta informativa:** "Por que não devo comprar X?" responde com a compatibilidade e "não é recomendação"; "compre X" / "pode comprar X pra mim?" é recusado.
- **Média mensal de dividendos:** todos os meses do período, inclusive sem recebimento, quando o registro cobre o período; senão vira estimativa sobre os meses registrados.
- **Consentimento IA externa (0020):** fornecedor, finalidade, versão do termo, data e revogação. O banco recusa ligar a IA externa sem todos ou com revogação.
- **Aporte realizado:** a tela diz que a marcação não substitui o registro das operações nem presume execução igual à simulada; pede o valor efetivamente usado da reserva.
- **Reservas por classe idempotentes (0020):** um movimento de reserva e um de utilização por simulação e classe (índice único); o app ignora o repetido.

## v0.16.0 — Motor de backtesting (só construção e testes; dados reais = v0.16.1)
1. **Python próprio** em `backtesting/` (biblioteca padrão), motor `bt-v1`, determinístico: hash SHA-256 de motor + estratégia + parâmetros + base + sinais.
2. **Paridade:** a seleção do Aporte Inteligente foi reimplementada em Python; 4 casos-ouro compartilhados dão resultado idêntico no app (TypeScript) e no motor (Python), mesmo arredondamento.
3. **Vieses:** sinais com data de referência × publicação (revisões e demonstrações atrasadas só valem depois de publicadas; uso do futuro gera erro); universo negociável por período, incluindo deslistadas/incorporadas/insolventes pelo valor de saída (desconhecido = validação crítica); eventos na data-ex sobre preços brutos (fração vendida em leilão pelo fechamento); proventos com direito na data-com e crédito só no pagamento, uma vez por provento, reinvestidos só no aporte seguinte ao crédito; execução no pregão seguinte à decisão (abertura, configurável); liquidez máx. 1% do volume do dia (volume desconhecido não executa); custos (taxa B3 + custo por ordem); IR do período (JCP 15%/17,5%; dividendos 10% acima de R$ 50 mil/mês por CNPJ a partir de 2026; renda fixa regressiva por lote no resgate; venda com isenção de R$ 20 mil). Dado ausente nunca vira zero.
4. **9 estratégias versionadas:** 100% CDI; Ibovespa TR; fixa 80/10/5/5 (RF=CDI, ações e ETF=Ibovespa TR, FII=IFIX; índice ausente = não calculada); Werner; Dividend; Stability; Safety; Dividendos+Estabilidade; Aporte Inteligente. Sem vendas para rebalancear.
5. **Premissas configuráveis:** capital inicial R$ 0, aporte R$ 500/mês nominal ou corrigido pelo IPCA já publicado (até m−2), reinvestimento ligado/desligado, pregão do aporte no mês, metas, limites e mínimos oficiais.
6. **Métricas:** todas as que você listou, com aportado × resultado dos investimentos separados, TWR e XIRR, Sharpe/Sortino contra o CDI, IR latente da renda fixa à parte. Sem 252 retornos (60 para volatilidade) ou com validação crítica → sem valor, com motivo.
7. **Análise:** janelas 1/3/5/10 anos (indisponível sem histórico, não encurta), calibração × validação (70/30, parâmetros oficiais nos dois), grade de sensibilidade (aporte 250/1.000, mínimos ±5, custos elevados, reinvestimento, limites ±5, dia do aporte, IPCA) que nunca altera os oficiais, comparativo sem ranking por retorno, relatórios JSON e Markdown.
8. **Banco (0020):** backtest_estrategias, _execucoes, _operacoes, _patrimonio, _metricas, _comparativos, _validacoes. Separadas das operações reais, sem coluna de titular, leitura para autenticados, escrita só pelo coletor, imutáveis, dados sintéticos recusados, métrica nula exige motivo, execução não calculada não recebe métrica de resultado.
9. **Testes sintéticos (36):** alta/queda/lateral; para de pagar; deslistada com valor, insolvente, sem valor; desdobramento, grupamento com fração, bonificação; provento anunciado antes do pagamento; demonstração atrasada; revisão de fundamentos; sem cotação; liquidez parcial e desconhecida; aporte insuficiente; limites; custos elevados; não comprar; sem look-ahead; sem provento duplicado; JCP por vigência; amortização fora da renda; determinismo; IPCA; CDI ausente; métricas com e sem histórico; janelas; sensibilidade; paridade.

## Propostas minhas para confirmar
- **D-079:** estratégias de um fator compram 1 ativo por aporte: o primeiro do ranking com score definitivo, sem impedimento, acima do mínimo oficial e dentro dos limites (ativo/emissor/setor/grupo, a partir da base mínima). FII/ETF pelos índices quando existirem; senão, reservado em renda fixa.
- **D-080:** renda fixa = título a 100% do CDI sem come-cotas; IPCA até m−2; liquidez 1% do volume; preços brutos com eventos na data-ex; frações pelo fechamento; sem reserva de emergência no backtest (suposta constituída fora).
- **D-081:** validação crítica (CDI/IPCA/índice ausente, deslistagem sem valor, posição sem preço) suspende as métricas de resultado.

## Perguntas objetivas
1. Aprova a v0.16.0 e as propostas D-079 a D-081?
2. Confirmo que agora paramos funcionalidades novas e vamos para a infraestrutura com o Lucas (GitHub, Supabase, migrações, fontes e licenças, coleta histórica, backtesting real v0.16.1). Algo a incluir antes?

---

## Atualização — ajustes da sua validação da v0.16.0 (aplicados)
- **D-079:** 5 estratégias "completas" (`*_completa`: todos os mínimos, compatibilidade e filtros do Aporte Inteligente) ao lado das isoladas; desempate: score do critério → Werner → código; IFIX/Ibovespa TR marcados como aproximações teóricas nos relatórios.
- **D-080:** liquidez pela média do volume dos 20 pregões anteriores (mín. 10 conhecidos); frações pelo valor efetivo do leilão na data de crédito (fechamento só como estimativa sinalizada); patrimônio bruto e líquido de resgate; IPCA pela data efetiva de divulgação (m−2 só sem essa data); prejuízo compensado só em meses tributáveis; comparativo confere mesmos aportes nas mesmas datas.
- **D-081:** CDI/IPCA/índice/preço/valor de saída ausentes → "parcialmente calculada" (suspende patrimônio, retorno, risco e concentração; preserva proventos, custos e operações). Look-ahead, provento duplicado e divergência na reconstrução → execução invalidada.
- **Migração 0020:** arquivo único (sem conflito de numeração); situação `parcialmente_calculado`, escopo da validação, 14 estratégias cadastradas.
- **Paridade:** 9 casos-ouro idênticos (limites, arredondamentos, reservas, dados ausentes, dois ativos do mesmo emissor).
- **Antes da infraestrutura:** migrações 0001–0020 aplicadas em banco vazio a cada teste; `npm audit` 0 vulnerabilidades; varredura sem credenciais/dados pessoais; `docs/IMPLANTACAO.md` com as 16 etapas, backup e reversão; tag v0.16.0 no primeiro commit.
- Testes: 278 app/banco + 37 coleta + 45 backtesting.

**Proposta para confirmar — D-082:** no backtest, a flexibilização de "carteira em formação" é considerada confirmada pelo titular; sem isso, uma carteira que começa do zero nunca compraria ações (toda primeira compra ultrapassa os limites). Scores, impedimentos e reserva nunca são flexibilizados.

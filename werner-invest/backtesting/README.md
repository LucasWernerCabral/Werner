# Backtesting do Werner Invest (motor `bt-v1`, v0.16.0)

Implementação: Claude · Especificação: ChatGPT · Decisão final: Lucas.

Reconstrói, em datas passadas e só com a informação disponível em cada data, as decisões das estratégias do Werner
Invest e mede o resultado. **Só dados públicos e premissas; nenhum dado pessoal.** Nesta versão o motor roda apenas
com dados **sintéticos** nos testes (validam a matemática, não a estratégia). A execução com a base histórica real é a
v0.16.1 e depende do Supabase e da coleta. A automação fica desligada até a homologação.

> Resultado histórico não garante resultado futuro. Não é recomendação nem consultoria financeira.

## Como rodar os testes
```bash
python3 -m unittest discover -s backtesting/tests     # motor + paridade (Python 3.12+, só biblioteca padrão)
npx vitest run src/lib/paridade.test.ts               # o mesmo caso-ouro no app (TypeScript)
```

## Módulos
| Arquivo | Papel |
|---|---|
| `dados.py` | Base histórica point-in-time: pregões, barras brutas (abertura, fechamento, volume), listagens (início/fim/valor de saída), proventos (anúncio, data-com, pagamento), eventos, CDI diário, IPCA mensal, índices |
| `sinais.py` | Scores com data de referência e de publicação; `ProvedorSinais.em(d)` devolve só o publicado até `d`; `LookAheadError` |
| `selecao.py` | Seleção do Aporte Inteligente (aporte-v1) com paridade exata com `src/lib/aporteInteligente.ts` |
| `estrategias.py` | 9 estratégias versionadas + 5 versões "completas" (todos os filtros do perfil); índices de FII/ETF são aproximações teóricas |
| `tributacao.py` | IR do período (JCP, dividendos 2026+, renda fixa regressiva, venda de ações) |
| `motor.py` | Laço diário determinístico; `Configuracao`, `executar`, `variar` |
| `metricas.py` | Métricas (None + motivo quando não há histórico ou houve validação crítica) |
| `analise.py` | Janelas 1/3/5/10 anos, calibração × validação, sensibilidade, comparativo, relatórios |

## Metodologia do laço diário
1. Renda fixa rende o CDI do dia (ausente = validação crítica).
2. Ordens decididas no pregão anterior são executadas (abertura ou fechamento), conferindo listagem, cotação, liquidez
   (máx. 1% da média de volume dos 20 pregões ANTERIORES; menos de 10 volumes conhecidos não executa), custos e saldo. O que não executa volta para a reserva da classe.
3. Eventos na data-ex (quantidade × fator; fração pelo valor efetivo do leilão na data de crédito ou, sem ele, estimada pelo fechamento e sinalizada).
4. Deslistagem: venda pelo valor de saída (0 = insolvência; desconhecido = validação crítica).
5. Proventos creditados só na data de pagamento, uma vez por provento, com IR do período; reinvestidos no aporte
   seguinte (ou retirados, com reinvestimento desligado). Amortização/restituição não contam como renda.
6. Dia da decisão (n-ésimo pregão do mês): aporte depositado na renda fixa; a estratégia decide com sinais publicados
   e fechamentos conhecidos até o dia. Sem vendas para rebalancear.
7. Direito a proventos registrado no fechamento da data-com; patrimônio do dia; fechamento do mês (classes, concentração).

## Validações
Crítica integral (look-ahead, provento duplicado, divergência na reconstrução, estratégia sem referência) invalida a
execução. Crítica patrimonial (CDI/IPCA/índice/preço/valor de saída ausentes) deixa a execução "parcialmente calculada":
suspende patrimônio, retorno, risco e concentração; preserva proventos, custos e operações.

## Premissas
Ver `docs/DECISOES.md` D-078 a D-083 e `PREMISSAS_A_CONFIRMAR` em `tributacao.py`.

# Revisão do ChatGPT — v0.16.0 (motor de backtesting)

Recebida em 17/12/2026 pela conversa fixada "Criar painel de investimentos" (enviada pelo Claude no computador do Lucas). Resumo fiel.

**Parecer:** v0.16.0 aprovada conceitualmente com ajustes. Encerrar temporariamente funcionalidades novas e preparar a infraestrutura. Não iniciar a v0.17.0. Investimentos automáticos não autorizados.

## D-079 — estratégias individuais: aprovada com complementos
Score definitivo, mínimo, sem impedimento, limites (respeitando a formação inicial), sem candidato → renda fixa, desempate determinístico e documentado, sem venda. Separar **estratégia isolada** (capacidade de seleção de cada score) e **estratégia completa** (todos os filtros do perfil + Aporte Inteligente). Índices de FII/ETF identificados como aproximações teóricas, não ativos negociáveis.

## D-080 — premissas: aprovada parcialmente
- 100% CDI como referência teórica; sem come-cotas para o instrumento simulado; IPCA até m−2 como contingência, priorizando a data efetiva de publicação; preços brutos com eventos aprovados; reserva de emergência fora como premissa explícita.
- **Liquidez:** execução na abertura não pode usar o volume do mesmo dia; usar referência conhecida antes (média dos últimos 20 pregões).
- **Frações:** priorizar valor efetivo do leilão e data de crédito; fechamento só como aproximação identificada.
- **Renda fixa:** distinguir CDI bruto, investimento teórico a 100% do CDI e resultado líquido; patrimônio bruto e líquido de resgate.
- **Tributação:** revisar regras por vigência antes do backtesting real (isenção de alienação, JCP, dividendos, compensação de prejuízos, renda fixa); nunca retroagir.
- Mesmos aportes, mesmas datas e premissas equivalentes para todas as estratégias.

## D-081 — validações críticas: aprovada com ajuste de abrangência
Suspender só as métricas que dependem do dado ausente: CDI → cálculos dependentes do CDI; IPCA → métricas reais e aportes indexados; Ibovespa → comparações; IFIX → estratégia que o usa; deslistagem sem valor → resultados patrimoniais; posição sem cotação → avaliação patrimonial. Look-ahead, provento duplicado e divergência na reconstrução da carteira → invalidar integralmente. Execução "parcialmente calculada" quando aplicável.

## Antes da infraestrutura
Ampliar paridade (limites, arredondamentos, reservas, dados ausentes, dois ativos); consolidar decisões; conferir migrações em banco vazio; dependências e vulnerabilidades; reprodutibilidade; preparar tag v0.16.0; conferir ausência de credenciais e dados pessoais; manual de implantação; backup e reversão. Conferir se a 0020 tem conflito de numeração.

## Ordem da infraestrutura (com o Lucas)
01 repositório GitHub · 02 integrar ChatGPT e Claude ao repositório · 03 projeto Supabase · 04 migrações · 05 autenticação · 06 RLS e permissões · 07 GitHub Pages · 08 GitHub Secrets · 09 fontes e licenças · 10 coleta em simulação · 11 carga histórica · 12 auditoria de qualidade · 13 Radar e Scores com dados reais · 14 backtesting v0.16.1 · 15 revisar metodologia · 16 homologação. Ativar workflows um a um.

## Critérios do backtesting real
Obrigatórios: sem vieses, integridade, limites de risco. Muito alta: preservação, drawdown, estabilidade. Alta: dividendos, diversificação, custos, rentabilidade real líquida. Secundária: superar o Ibovespa. Não é obrigatório bater o CDI sempre, mas RV sistematicamente pior com mais risco → reavaliar.

Registrar em CHANGELOG, DECISOES, PENDENCIAS, SEGURANCA e criar `docs/IMPLANTACAO.md`.

Limitações declaradas: o GPT não inspecionou o código nem executou os testes; não revalidou a legislação. Não é consultoria financeira.

## Complementos (mesma noite)
- **D-082 aprovada:** formação presumida só no backtest; flexibiliza só concentração abaixo de R$ 10 mil de RV após o aporte; scores, impedimentos e elegibilidade obrigatórios; priorizar emissores/setores novos; ao passar de R$ 10 mil, limites integrais sem vendas; registrar cada uso; identificar como premissa (não substitui o consentimento expresso no app); sensibilidade do limite de formação sem mudar o oficial.
- **D-084 aprovada:** avaliação com o destino integral do aporte (RF e reservas por classe, sem contá-las como patrimônio adicional, custos deduzidos, reserva de emergência separada); ressalva e bloqueio com a mesma tolerância (limites superiores RF 85%, ações 15%, FII 10%, ETF 10%, que não são novas metas). Comprar todo mês não é objetivo: não comprar continua válido. Testes de tolerância no limite e acima, reservas acumuladas e recursos já existentes.
- Desenvolvimento funcional congelado na v0.16.0. Correções de inconsistência, segurança e integridade continuam permitidas, documentadas. Próxima etapa: implantação com o Lucas (o GPT sugeriu aproveitar a integração marcada para domingo, 20/12, às 9h).

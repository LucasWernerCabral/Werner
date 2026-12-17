# Werner Invest — Validação da v0.13.0 (ChatGPT, 17/12/2026)

Implementação: Claude · Revisão conceitual: ChatGPT · Decisão final: Lucas
Resposta recebida na conversa fixada "Criar painel de investimentos". Resumo fiel dos pontos.

**Parecer:** v0.13.0 aprovada conceitualmente com ajustes. Avançar para a v0.14.0 (Aporte Inteligente).

## 1. Ajustes na compatibilidade
| Item | Ajuste |
|---|---|
| Reserva abaixo da meta | Manter simulação disponível, mas impedir a seleção automática de renda variável pelo Aporte Inteligente. |
| Cotação desatualizada | Considerar três pregões da B3, não dias úteis bancários. |
| Grupo econômico não identificado | Sinalizar cobertura insuficiente. Não presumir emissores independentes. |
| Aporte insuficiente para uma unidade | Inviabilidade operacional, não risco do ativo. |
| Correlação negativa | Identificar separadamente como potencial diversificação. |
| Aumento da volatilidade | O limite de 10% é aumento relativo, não pontos percentuais. |
| Recursos em renda fixa | Considerar disponibilidade para resgate, liquidez, tributação e custos. |
| Taxa B3 | 0,030% como estimativa configurável, não custo definitivo. |

Separação entre processamento público e dados patrimoniais privados: aprovada.

## 2. Decisões
### 2.1 Carteira em formação — R$ 10 mil: aprovada com restrições
- Carteira vazia: permitir formação inicial. RV após o aporte < R$ 10 mil: flexibiliza limites de concentração. ≥ R$ 10 mil: limites integrais.
- Não flexibilizar scores mínimos, impedimentos graves nem a prioridade da reserva.
- Priorizar novos emissores e setores quando houver candidatos igualmente elegíveis; não usar a exceção para aumentar repetidamente uma concentração excessiva havendo alternativas.
- Ao atingir R$ 10 mil, não sugerir vendas: corrigir gradualmente com novos aportes.
- Rótulo: "Carteira em formação — flexibilização temporária de concentração". Valor configurável.

### 2.2 Score abaixo do mínimo: incompatível
Mínimos Werner 80, Safety 80, Stability 70, Dividend 70, sem compensação entre scores.
Definitivo abaixo do mínimo → incompatível com o perfil; provisório → em monitoramento; não calculado → não avaliado; impedimento grave → incompatível ou inelegível. Incompatível não significa investimento ruim.

## 3. Metodologia do Aporte Inteligente (v0.14.0): aprovada com complementações
**Etapa 1 — validação financeira:** reserva abaixo da meta → priorizar reserva; dados patrimoniais incompletos → sem seleção definitiva; cotações desatualizadas → suspender seleção de RV; aporte indisponível → não sugerir aquisição; dados divergentes → conferência; sem backtesting → "simulação experimental".
**Etapa 2 — rebalanceamento:** 80 RF / 10 ações / 5 FII / 5 ETF RV (referência R$ 400/50/25/25 sobre R$ 500, não divisão mensal obrigatória). Considerar o patrimônio acumulado e priorizar classes abaixo da meta. Sem dinheiro para uma unidade: acumular o valor da classe em RF com liquidez. FIIs e ETFs sem metodologia própria: não selecionar automaticamente.
**Etapa 3 — ordem de seleção (ações):** 1 sem impedimentos; 2 quatro scores mínimos; 3 compatibilidade com a carteira; 4 grupo Dividendos + Estabilidade; 5 redução dos desvios de alocação; 6 redução da concentração excessiva; 7 maior Werner Score; 8 maior Safety Score; 9 menor impacto na volatilidade; 10 menor custo operacional relativo. Werner Score não prevalece sobre diversificação/rebalanceamento.
**Etapa 4 — quantidade:** preferencial 1 ativo, máximo 2 (o segundo só com benefício demonstrável); unidades inteiras; sem venda nem compra automática; reinvestimento de dividendos configurável; não forçar uso integral do aporte.
**Etapa 5 — resultados:** priorizar reserva; aportar em renda fixa; simular aquisição de um ativo; simular aquisição de dois ativos; não comprar neste momento (resultado válido, não falha).

## 4. Ativos com ressalvas
Compatível → permitido na simulação. Ressalva só por carteira em formação → permitido com confirmação expressa. Correlação elevada → só alternativa para análise manual. Baixa liquidez → não selecionar. Reserva insuficiente → não selecionar RV. Score provisório, incompatível ou não avaliado → não selecionar.

## 5. Interface
Valor disponível; situação da reserva; distribuição atual e projetada; resultado principal e justificativa; ativos considerados e motivos de exclusão; quantidades, cotações, custos estimados e saldo; impacto nos limites de concentração; comparação com manter em renda fixa; histórico das simulações com versão da metodologia e parâmetros. Botão "Recalcular aporte" que muda o valor sem alterar o aporte padrão do perfil.

## 6. Parecer final
v0.13.0 aprovada com ajustes; carteira em formação aprovada com restrições; score abaixo do mínimo incompatível; reserva obrigatória como prioridade; rebalanceamento matemático mantido; 1–2 ativos aprovado; não comprar obrigatório; v0.14.0 avançar; v0.15.0 Assistente IA próxima.

Limitações declaradas pelo GPT: não inspecionou o código nem executou os testes; R$ 10 mil, ordem de seleção e flexibilização sujeitos à aprovação final do Lucas; coleta real e backtesting pendentes. Não é consultoria financeira: o Aporte Inteligente é simulador experimental de apoio à decisão, sem execução de investimentos.

# Werner Invest — Validação da v0.14.0 (ChatGPT, 17/12/2026)

Implementação: Claude · Revisão conceitual: ChatGPT · Decisão final: Lucas
Resposta recebida na conversa fixada "Criar painel de investimentos". Resumo fiel dos pontos.

**Parecer:** v0.14.0 aprovada conceitualmente com ajustes. Avançar para a v0.15.0 (Assistente IA).

## 1. Ajustes gerais
| Item | Ajuste |
|---|---|
| Calendário de pregões | Usar o calendário oficial da B3 quando disponível; o estimado deve aparecer como provisório. |
| Reinvestimento de dividendos | Só valores efetivamente recebidos e disponíveis, sem duplicar o saldo informado. |
| Custos operacionais | Considerar taxas estimadas, corretagem e outros custos cadastrados. |
| Histórico de simulações | Diferenciar simulação salva, descartada e aporte efetivamente realizado. |
| Resultado experimental | Manter a identificação até concluir o backtesting. |
Simulação salva nunca é operação financeira realizada.

## 2. Decisões
**D-070 (dois ativos, HHI ≥ 10%): aprovada com complementos.** Emissores diferentes; ambos com scores mínimos; limites respeitados (salvo formação autorizada); alocação estratégica não pior que com um ativo; sem deterioração relevante de volatilidade; considerar o custo adicional da segunda compra. Comparar com o mesmo orçamento e mostrar diferenças no valor efetivamente investido. Sem benefício: um ativo ou renda fixa.

**D-071 (ressalvas): aprovada parcialmente.** Carteira em formação → confirmação expressa. Alocação, volatilidade, correlação elevada, grupo econômico desconhecido e setor desconhecido → só análise manual. CNPJ não identificado → não selecionar. Liquidez insuficiente → não selecionar. Reserva insuficiente → não selecionar renda variável. Confirmação do usuário não substitui informação essencial de risco; ausência de dados é limitação de conhecimento, tratada à parte da exceção operacional de formação.

**D-072 (acumulado por classe): conceito aprovado, implementação a ajustar.** Não usar a última simulação salva como fonte do saldo (pode não ter sido executada). Controle independente `aporte_reservas_classes` (id, dono_id, carteira_id, classe, valor, tipo_movimento reserva/utilização/liberação/ajuste, origem aporte/provento/ajuste manual, simulacao_id, operacao_id, criado_em). Regras: só constituir com confirmação do titular ou movimento efetivo; não confundir com reserva de emergência; não somar de novo ao patrimônio; total reservado ≤ recursos líquidos destinados; não transferir automaticamente FII/ETF para ações; liberar ou realocar com confirmação; RLS e validação transacional. Até lá, acumulado só como informação simulada.

**Quantidade reduzida: aprovada.** Recalcular todos os indicadores após a redução; se nenhuma unidade atende, não selecionar; nunca contorna impedimentos, scores mínimos ou ausência de informação essencial.

## 3. Assistente IA (v0.15.0): aprovado com segurança, privacidade e confiabilidade
- Escopo: explicar carteira, scores, Radar, incompatibilidades, comparar ativos, interpretar simulações, proventos, alertas, evolução patrimonial, relatórios tributários (com ressalvas). Nunca inventar indicadores, executar compra/venda, alterar configurações ou movimentar recursos. Explica os motores existentes, sem metodologia paralela.
- Arquitetura: React; Supabase Auth; Edge Function ou backend equivalente; modelo configurável no servidor; credenciais só no servidor; ferramentas estruturadas somente leitura; sessão + RLS; histórico opcional e privado; chamada externa desativada até configuração e consentimento. Nada de credencial com acesso irrestrito às carteiras.
- Ferramentas: consultar_carteira, consultar_perfil, consultar_scores, consultar_radar, consultar_compatibilidade, consultar_aporte, consultar_proventos, consultar_alertas, consultar_relatorios, comparar_ativos. Sem SQL gerado pelo modelo; parâmetros validados e autorização independente.
- Privacidade: consentimento explícito antes de enviar dados ao fornecedor; minimização; evitar CPF, e-mail, nome completo e dados bancários; nunca credenciais; isolamento por titular; revogação; logs sem dados patrimoniais desnecessários; textos externos como dados (prompt injection); limite de consumo configurável; contratação de API só com aprovação do Lucas.
- Respostas: fonte e data de referência; separar fatos, estimativas, simulações e interpretações; avisar dados desatualizados ou incompletos; preservar restrições dos motores; sem rentabilidade garantida; cálculos pelas funções determinísticas; candidato do Radar nunca vira recomendação; dizer quando não há dados.
- Sem IA externa por enquanto: "Assistente em modo local — IA generativa não conectada", com respostas determinísticas para perguntas frequentes (carteira, dividendos 12 meses, reserva, ativos que atendem aos critérios, por que um ativo é incompatível, última simulação).

## 4. Próximas etapas
v0.15.0 Assistente IA (avançar) · v0.16.0 Backtesting e validação histórica (próxima prioridade) · v0.17.0 Integrações e notificações externas · v0.18.0 Auditoria de segurança · v0.19.0 Homologação · v1.0.0 condicionada à homologação. Depois da v0.15.0, priorizar validar o que existe em vez de ampliar escopo.

Registrar em CHANGELOG, DECISOES, PENDENCIAS e SEGURANCA. Limitações declaradas: o GPT não inspecionou o código; propostas sujeitas à aprovação final do Lucas; infraestrutura, coleta real, backtesting e homologação pendentes. Não é consultoria financeira.

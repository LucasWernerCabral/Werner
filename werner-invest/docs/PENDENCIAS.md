# Pendências

Marque `[x]` ao concluir e registre no CHANGELOG. Indique quem pegou a tarefa: `(ChatGPT)`, `(Claude)` ou `(Lucas)`.

## Mercado (v0.17.0)
- [x] Cotações reais: Supabase criado e coleta diária ligada (Yahoo Finance, 0023).
- [x] Conta do titular criada, cadastro público desligado e URL do app configurada (17/12).
- [ ] Validar com o ChatGPT os filtros e limites do Aporte do dia (D-087) e trocar o DY do Yahoo pelo da CVM/RI quando a coleta existir.
- [x] Previdência privada e simulador de aposentadoria/INSS (v0.19.0).
- [ ] Validar com o ChatGPT as regras do simulador de aposentadoria (D-088) e incluir fator previdenciário, tempo especial e contagem em dias.
- [ ] Lucas: importar o extrato CNIS e cadastrar os planos de previdência.
- [ ] Ligar coleta CVM (cadastro, DFP/ITR) para fundamentos, Radar e Werner Score.
- [ ] Remover o esquema temporário `implantacao_tmp` depois das próximas migrações.
- [ ] Fonte do Ibovespa/IFIX (`b3_indices`) com formato e condições de uso validados.
- [ ] Validar o módulo com o ChatGPT (aberto depois do congelamento da D-083, a pedido do Lucas).

## Bloqueadas pelo Lucas
- [ ] Criar o projeto no Supabase (grátis) e passar URL + chave pública — passo 3 do PASSO-A-PASSO.
- [x] Decidir público x privado: **público + GitHub Pages** (D-006).
- [ ] Criar o repositório público no GitHub.
- [ ] Aprovar a paleta da D-003 e enviar o logotipo definitivo.
- [x] Revisão do ChatGPT sobre a v0.1.0 trazida (16/12/2026).
- [ ] Aplicar as migrações 0002 a 0009 no Supabase real e rodar o teste de concorrência real (duas sessões).

## Revisão consolidada do ChatGPT (17/12/2026)
- [x] IR A.1–A.7, D-031 a D-033, reversão com prévia, simulador e aporte revisados (Claude, v0.8.0)
- [x] Calendário do DARF, ETF de renda fixa e natureza das frações confirmados e ajustados (ChatGPT; Claude, v0.8.1)
- [ ] Apuração de day trade completa (hoje o mês fica incompleto)
- [ ] Teste de concorrência real da reversão com token no Supabase

## Próximas versões (ordem aprovada pelo ChatGPT em 17/12)
- [x] v0.8.1 Configurações e perfil
- [x] v0.8.2 Central de alertas internos, IR de ETF por venda, regras das frações, cópia protegida (Claude; revisão ChatGPT)
- [ ] Alertas em segundo plano e envio por e-mail/WhatsApp/push (Fase 07)
- [ ] Restauração automática da cópia de segurança (precisa do Supabase ativo)
- [ ] Enquadramento fiscal de units nas frações (fica em conferência)
- [x] v0.9.0 Fase 03: estrutura de dados públicos (tabelas `mercado_*`, coletores BCB/IBGE/B3/CVM, workflow desligado) (Claude; revisão ChatGPT)
- [ ] Validar com arquivos reais os formatos de B3 COTAHIST, CVM, SGS e SIDRA e aprovar cada fonte (precisa do Supabase/GitHub do Lucas)
- [ ] Adaptadores de proventos/eventos públicos da B3 e FRE da CVM (fonte em avaliação)
- [ ] Calcular séries ajustadas e retorno total no banco quando houver proventos/eventos públicos
- [ ] Concentração e patrimônio a mercado no lugar do custo quando houver cotações
- [ ] Bloqueado pelo Lucas: senha do papel coletor_mercado, segredo WERNER_COLETOR_DB_URL e variável COLETA_ATIVA
- [ ] v0.10 Radar · v0.11 Werner Score · v0.12 sub-scores · v0.13 compatibilidade · v0.14 aporte inteligente · v0.15 assistente

## Fase 06 — Planejamento
- [x] Simulador de patrimônio e renda passiva no app (Claude, v0.7.0)
- [x] Aporte do mês consultivo com preços manuais (Claude, v0.7.0)
- [x] Premissas do simulador (D-036) e método do aporte (D-037) revisados pelo ChatGPT; padrões aprovados pelo Lucas (v0.8.0)
- [ ] Preços automáticos no aporte quando houver a atualização diária (Fase 07); candidatos novos vindos do Radar/Werner Score (Fases 03–04)
- [ ] Preço-teto calculado (ex.: dividendos de 12 meses ÷ yield mínimo) quando houver dados de proventos por ativo confiáveis
- [x] Metas de alocação, reserva e premissas do simulador no perfil do Supabase (Claude, v0.8.1)

## Fase 01 — Infraestrutura
- [x] Estrutura do repositório e documentação compartilhada (Claude)
- [x] Login e rotas protegidas (Claude)
- [x] Migração base com RLS (Claude)
- [ ] Aplicar a migração no Supabase real e testar o RLS com dois usuários
- [ ] Área administrativa (papel `admin`) e tela de histórico de atividades
- [ ] Gravar login/logout em `atividades`
- [ ] Rotina de backup (export semanal do Supabase)

## Fase 02 — Interface
- [x] Layout responsivo e menu (Claude)
- [ ] Logo oficial e ajuste de cores
- [ ] Componentes de gráfico (Recharts)
- [ ] Tela de Configurações (perfil do investidor editável)

## Fase 05 — Carteira (antecipada)
- [x] Migração 0002_operacoes com RLS e validação transacional (Claude)
- [x] Motor de posições e PM em TypeScript, porte do engine.js v0.2 (Claude)
- [x] Tela Carteira: visão geral, ativos, operações (Claude)
- [x] Compra e venda de ações, FIIs, ETFs e BDRs; várias instituições (Claude)
- [x] Ligar o Painel aos dados da carteira (custo, distribuição) (Claude, v0.7.0)
- [x] Proventos: migração 0003, motor e aba (Claude, v0.3.0)
- [x] Confirmação de divergência de custódia (D-011 revisada) (Claude, v0.3.0)
- [x] Ligar o Painel aos proventos (dividendos no ano, renda média) (Claude, v0.7.0)
- [x] Central de Importações: migração 0004, CSV/XLSX, modelos próprios e extrato de Negociação B3, duplicidade em 3 níveis, conciliação, reversão (Claude, v0.4.0)
- [ ] Adaptadores Inter, Clear e extrato de Movimentação da B3 (proventos) — precisa de arquivos de exemplo anonimizados do Lucas
- [ ] Teste de concorrência real (duas conexões) no Supabase: o PGlite tem uma conexão só; a proteção hoje é trava consultiva + índice único
- [x] 20% de FII conferido (Lei 8.668/1993, art. 17, redação da Lei 9.779/1999) (ChatGPT e Claude, v0.4.1)
- [ ] Decidir se alguma regra de FII pode ser automática (precisa dos dados do fundo: cotistas, participação)
- [x] MP 1.303/2025: vigência encerrada (ADC 67), conferido no Planalto (Claude, v0.6.0)
- [x] Dividendos: 10% sobre o total acima de R$ 50 mil/mês, recálculo fracionado e exceção de 2025 (Claude, v0.4.1, especificação ChatGPT)
- [x] Proteções da leitura (D-022) (Claude, v0.4.1)
- [x] CNPJ do provento preenchido pelo cadastro do ativo (Claude, v0.5.0)
- [ ] Web Worker na leitura, se os arquivos reais passarem de alguns MB
- [ ] Regras de ETF (por classe) e BDR (imposto no exterior) com fundamento, antes de qualquer cálculo automático
- [x] Pagadora por CNPJ validado, não pelo prefixo do código (v0.4.1)
- [ ] Projeção automática de proventos estimados (origem `estimativa_sistema`, Fase 03/04)
- [ ] Somar o limite de R$ 50 mil/mês por empresa entre instituições ao estimar IR de dividendos
- [ ] Nota de corretagem em PDF
- [x] Eventos: desdobramento, grupamento e bonificação (Claude, v0.5.0)
- [ ] Importar eventos e transferências (hoje ficam pendentes na prévia) — junto com os adaptadores reais
- [ ] Outros eventos: incorporação, cisão, atualização de código, subscrição
- [x] Apuração de IR mensal e auxiliar anual da declaração (Claude, v0.6.0)
- [ ] Revisar com o ChatGPT as regras de `REGRAS_IR_VENDA` (todas “a confirmar”)
- [x] Feriados nacionais no vencimento do DARF (Claude, v0.8.0)
- [ ] Apuração de day trade (hoje só marcado)
- [ ] Exportar XLSX nativo (hoje CSV) e PDF gerado (hoje impressão do navegador)
- [x] Transferência de custódia entre instituições (Claude, v0.5.0)
- [x] Cadastro de emissores e ativos por CNPJ; referências externas múltiplas (Claude, v0.5.0)
- [ ] Campos `hora_operacao` e `sequencia_operacao` em operações (D-012); `identificador_externo` feito na v0.4.0
- [ ] Identificação de day trade na apuração de IR
- [ ] Várias carteiras: tela de criar/renomear (o banco já permite)
- [x] Consolidação entre carteiras do mesmo CPF na apuração de IR (Claude, v0.6.0)

## Fases 03, 04, 06 a 10
Ver seção 21 do PDF. Nada iniciado nesta base. Próxima: **v0.5.0** (ChatGPT): emissores/ativos/referências externas, eventos corporativos (0006), transferências de custódia (0007), adaptadores B3/Inter/Clear com amostras reais anonimizadas; depois **Fase 03 (cotações)**.

## Radar (v0.10.0)
- [x] Radar diário de ações: dividendos, baixa volatilidade, monitoramento e conferência (Claude, v0.10.0)
- [ ] Backtesting dos parâmetros `radar-v1` com dados reais (depende da coleta ligada)
- [ ] Payout exige quantidade de ações (FRE/cadastro): hoje "sem dado" quando faltar
- [ ] Endividamento e caixa por setor (bancos e seguradoras à parte) — no Werner Score
- [ ] Fonte do Ibovespa (beta) a conferir (`b3_indices`)
- [ ] Avaliar fontes de proventos (B3, CVM IPE, Brapi) e marcar como aprovadas
- [ ] Metodologia do Radar para FII, ETF e BDR

## Werner Score (v0.11.0)
- [x] Werner Score automatizado score-v1 (Claude, v0.11.0, metodologia ChatGPT)
- [ ] Backtesting das faixas do Score e do Radar (obrigatório antes da validação definitiva)
- [ ] Fontes regulatórias: BCB IF.data (Basileia, inadimplência) e SUSEP (solvência) — hoje ficam sem dado
- [ ] Fonte de segmento de governança e free float (B3) e, depois, governança completa pelo FRE
- [ ] Payout no Radar e no Score com a composição do capital (já coletada)
- [ ] Classificação documental de proventos extraordinários (fatos relevantes / avisos aos acionistas)
- [ ] Rotina de conferência para marcar cobertura comprovada de proventos por ativo
- [x] v0.12 Dividend, Stability e Safety Score (Claude, v0.12.0, metodologia ChatGPT)
- [x] v0.13 compatibilidade com a carteira (Claude, v0.13.0, metodologia ChatGPT)
- [x] v0.14 aporte inteligente (Claude, v0.14.0, metodologia ChatGPT; simulação experimental)
- [x] v0.15 assistente em modo local (Claude, v0.15.0; IA generativa não conectada)
- [ ] Assistente com IA externa: função no servidor (Supabase Edge Function), escolha do fornecedor e contratação da API (só com aprovação do Lucas), tela de consentimento e revogação, limite de uso
- [ ] v0.16 backtesting e validação histórica (prioridade do ChatGPT depois da v0.15) · v0.17 integrações e notificações · v0.18 auditoria de segurança · v0.19 homologação · v1.0
- [ ] Calendário oficial de pregões da B3 na base pública (hoje estimado e marcado como provisório)
- [ ] Backtesting do Aporte Inteligente antes de deixar de ser "experimental"
- [ ] Metodologias próprias para FII e ETF (até lá o valor dessas classes fica acumulado em renda fixa)
- [ ] Reinvestimento de dividendos: sugerir o valor a partir dos créditos registrados ainda não aplicados (hoje informado à mão)
- [ ] Calendário de pregões da B3 a confirmar (feriados municipais de SP em que a B3 opera)
- [x] Propostas D-070 a D-072 revisadas pelo ChatGPT (D-073 a D-075)
- [ ] Grupo econômico dos emissores (fonte a definir; hoje manual)
- [ ] Volatilidade da carteira inteira quando houver série adequada de renda fixa (hoje só renda variável)
- [ ] Compatibilidade para FII/ETF quando houver metodologia de score própria
- [ ] Situações de insolvência/liquidação: conferir os textos reais do campo SIT_EMISSOR da CVM
- [ ] Espécie (ON/PN) de cada código para o valor de mercado por classe: conferir com o cadastro da B3

## Backtesting (v0.16.0)
- [x] Motor `bt-v1` com dados sintéticos, 9 estratégias, métricas, sensibilidade e paridade com o app (Claude, v0.16.0, especificação ChatGPT)
- [ ] v0.16.1: carregar a base histórica pública real (cotações brutas, proventos com datas de anúncio, eventos, listagens/deslistagens com valor de saída, CDI, IPCA, Ibovespa TR, IFIX) e os scores históricos point-in-time — depende do Supabase e da coleta real
- [ ] Scores históricos: recalcular cada score na data com as demonstrações na versão conhecida (hoje o motor recebe os sinais prontos)
- [ ] Gravar execuções nas tabelas `backtest_*` (rotina do coletor, desligada até a homologação)
- [x] Premissas D-079 a D-081 revisadas pelo ChatGPT e ajustes aplicados (v0.16.0)
- [x] D-082 aprovada pelo ChatGPT (v0.16.0)
- [x] Correção D-084 aprovada pelo ChatGPT (v0.16.0). Desenvolvimento funcional congelado; só correções documentadas de inconsistência, segurança e integridade
- [ ] Revisar as regras tributárias por vigência antes do backtesting real (isenção de alienação, JCP, dividendos, compensação de prejuízos, renda fixa) — nunca retroagir
- [ ] Base histórica com data de divulgação do IPCA e valor efetivo dos leilões de frações
- [ ] **Implantação (próxima etapa):** seguir `docs/IMPLANTACAO.md` com o Lucas, etapas 01 a 16
- [ ] Séries de preço no backtest para correlação e volatilidade do Aporte Inteligente (hoje sem cálculo, como no app sem série)
- [ ] Depois da v0.16.0: pausar funcionalidades novas e preparar a infraestrutura com o Lucas (GitHub, Supabase, migrações, fontes e licenças, coleta histórica, testes integrados, backtesting real)

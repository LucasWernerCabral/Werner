# Werner Invest

**Demonstração (dados fictícios):** https://lucaswernercabral.github.io/Werner/werner-invest/demo/ · roteiro de implantação em `docs/IMPLANTACAO.md`.

Central pessoal de inteligência financeira do **Hub Werner**: acompanhamento, análise e planejamento de investimentos para perfil **extremamente conservador** (dividendos + baixa volatilidade, longo prazo). Funciona em PC, iPad e celular.

> A plataforma é **somente consultiva**: nunca compra, vende ou movimenta recursos.
> Nenhum dado financeiro pessoal fica neste repositório. Ver [docs/SEGURANCA.md](docs/SEGURANCA.md).

## Estado atual — v0.8.0
- App React + TypeScript (Vite), responsivo em 3 layouts (PC, tablet, celular).
- Login via Supabase Auth (senha, link por e-mail, recuperação). Sem cadastro público.
- Painel com indicadores calculados da carteira (custo, resultado, dividendos, renda média, meta); o que depende de cotação fica “—”; Werner Score (metodologia); calculadora de taxa B3.
- **Carteira (Fase 05):** cadastro manual de compras e vendas (ações, FIIs, ETFs, BDRs) de várias instituições, preço médio com custos, posições e resultado realizado.
- **Central de proventos:** dividendos, JCP, rendimentos, amortizações; estimado, anunciado, parcial e recebido separados; créditos parciais; calendário; histórico mensal e anual; média de 12 meses; IR retido.
- **Central de Importações:** CSV e XLSX (modelos próprios e extrato de Negociação da B3), lidos no navegador; prévia, duplicidade em 3 níveis, conciliação com lançamentos manuais, pendências sem descarte, confirmação tudo-ou-nada e reversão.
- Tributação de proventos só automática com regra oficial única; senão “Tributação a confirmar”. Dividendos: 10% sobre o total acima de R$ 50 mil/mês pela mesma pagadora (CNPJ), com recálculo em pagamentos fracionados.
- **Eventos e custódia:** desdobramento, grupamento e bonificação (com frações e custo atribuído) e transferências entre instituições, numa linha do tempo única com o banco.
- **Cadastro de ativos:** empresa pagadora por CNPJ; referências externas múltiplas por registro.
- **Relatórios → auxiliar de IR:** apuração mensal (DARF 6015), bens em 31/12, proventos do ano; CSV e PDF pela impressão.
- **Simulador:** patrimônio e renda passiva em 4 cenários (valores de hoje e nominais), metas de R$ 100 a R$ 10 mil/mês e aporte necessário; pode partir do custo da carteira.
- **Aporte do mês:** sugestão consultiva por metas de alocação, com preços digitados pelo usuário, preço-teto, limite por ativo e cotas inteiras; pode indicar renda fixa ou não comprar.
- **v0.8.0 (revisão do ChatGPT):** apuração incompleta sinalizada (day trade, ordem incerta, ETF sem classe, frações sem natureza), saldo fiscal inicial, IRRF retido × estimado, controle de DARF pago, feriados no vencimento, transferência em trânsito, prévia de impacto da reversão; simulador com 5 cenários reais líquidos e aporte com reserva separada e metas 80/10/5/5.
- Demais módulos aparecem como “em construção”, com a fase prevista.
- Migrações SQL com RLS: perfis, carteiras, atividades (0001), operações com validação de posição (0002) proventos com créditos e alíquotas por vigência (0003) e importações (0004), correção tributária (0005), emissores e referências (0006), eventos corporativos (0007) transferências (0008) e revisão consolidada (0009: controle fiscal, efetivação/frações, trânsito, reversão com prévia) perfil do investidor (0010) alertas/retenções de ETF (0011), ajustes (0012) e base pública de dados de mercado (0013) Radar diário (0014: parâmetros versionados, execuções e resultados) Werner Score automatizado (0015) sub-scores Dividend/Stability/Safety com impedimentos (0016) compatibilidade com a carteira (0017: séries de preço, prazos regulatórios, limites do titular; cálculo no app) Aporte Inteligente (0018: parâmetros e histórico de simulações experimentais do titular) reservas por classe + parâmetros do assistente (0019) e backtesting (0020: estratégias, execuções, métricas e validações, separadas das operações reais). Motor de backtesting em Python em `backtesting/` (só dados sintéticos até a v0.16.1). Módulo Mercado (v0.17.0): índices, lista de acompanhamento e gráficos de evolução com dados do Supabase (fictícios na demonstração). Próxima etapa: implantação — ver `docs/IMPLANTACAO.md`. Coleta em Python em `coleta/` (agendamento desligado até a infraestrutura existir).

## Autoria
Implementação: Claude. Especificação técnica e revisão conceitual: ChatGPT. Decisões finais: Lucas Werner.

## Comandos
```bash
npm install          # instala dependências
cp .env.example .env.local   # preencha com seu projeto Supabase
npm run dev          # abre em http://localhost:5173
npm test             # testes automatizados (app + banco em Postgres de memória)
npm run build        # gera a pasta dist/ para publicação
```

## Documentação (leia antes de alterar qualquer coisa)
| Arquivo | Para quê |
|---|---|
| [docs/PASSO-A-PASSO.md](docs/PASSO-A-PASSO.md) | Guia do Lucas, do zero até o site publicado |
| [docs/PARA-IAS.md](docs/PARA-IAS.md) | Regras para ChatGPT e Claude continuarem o trabalho |
| [docs/HANDOFF-CHATGPT.md](docs/HANDOFF-CHATGPT.md) | Texto pronto para colar na conversa do ChatGPT |
| [docs/DECISOES.md](docs/DECISOES.md) | Decisões técnicas e suposições |
| [docs/PENDENCIAS.md](docs/PENDENCIAS.md) | O que falta, por fase |
| [docs/SEGURANCA.md](docs/SEGURANCA.md) | Onde ficam segredos e dados pessoais |
| [CHANGELOG.md](CHANGELOG.md) | Histórico de versões |

## Estrutura
```
src/
  auth/AuthProvider.tsx   sessão e login (Supabase)
  components/             Layout (menu responsivo), ícones
  lib/                    supabase, modulos (menu/rotas), wernerScore, custos,
                          carteira (motor de PM), proventos, repositorioCarteira (dados), formato
    importacao/           leitura CSV/XLSX, normalização, formatos, duplicidade
  pages/                  Login, Painel, Score, Custos, EmBreve, carteira/
supabase/migrations/      SQL versionado do banco
supabase/tests/           testes das migrações (PGlite)
.github/workflows/        testes em PR e publicação no GitHub Pages
docs/                     documentação compartilhada entre IAs
```

# Coleta de dados públicos de mercado (Fase 03)

Implementação: Claude · Especificação/revisão conceitual: ChatGPT · v0.12.0

Programas em Python que leem fontes **públicas** (B3, CVM, Banco Central, IBGE), validam e gravam nas tabelas
`mercado_*` do Supabase (migração `0013_dados_mercado.sql`). Nenhum dado pessoal ou da carteira passa por aqui.

## Regras
- Nada inventado: valor ausente fica vazio (nunca zero); registro inválido é rejeitado e contado.
- Toda linha tem fonte, data de referência, data de publicação, coleta, atualização, versão, hash e situação de qualidade.
- Idempotente: rodar de novo não duplica; só atualiza o que mudou (hash diferente) e conta a versão.
- Nunca apaga: se a fonte falhar, fica valendo a última atualização válida.
- Demonstrações reapresentadas: todas as versões são guardadas; `fundamentos_em(data)` só enxerga o que já era público.
- Cotações: série original, ajustada só por eventos e índice de retorno total separados (`ajustes.py`).
- Fonte "em_avaliacao" não grava sem `--permitir-em-avaliacao` (validação inicial de formato e licença).
- Credencial: papel `coletor_mercado` (só tabelas de mercado, sem apagar). **Nunca** a service_role.

## Uso
```bash
cd coleta
python -m unittest discover -s tests          # testes (amostras sintéticas)
python -m werner_coleta macro                 # simulação: lê e valida, não grava
WERNER_COLETOR_DB_URL=... python -m werner_coleta macro --gravar --permitir-em-avaliacao   # validação inicial
python -m werner_coleta cotacoes --modo carga_inicial --gravar   # 10 anos, retomável
```

## Rotinas
| Rotina | Fonte | Horário (Brasília) |
|---|---|---|
| cadastro | CVM cadastro | 07h, dias úteis |
| cotacoes | B3 COTAHIST | 20h, dias úteis |
| dfp, itr | CVM DFP/ITR | 21h, dias úteis |
| macro | BCB SGS + IBGE SIDRA | 21h30, dias úteis |
| reconciliação | todas acima, últimos 3 anos | domingo 06h |
| proventos, fre | B3 / CVM FRE | **pendentes**: fonte em avaliação |

O agendamento fica em `.github/workflows/coleta-mercado.yml` e está **desligado** até existir o repositório e o
Supabase (variável `COLETA_ATIVA`). Passo a passo para ligar: `docs/PASSO-A-PASSO.md`, seção "Dados de mercado".

## Pendências conhecidas
- Formatos implementados pela documentação pública de cada fonte; **conferir com arquivos reais** antes de aprovar a fonte
  (o ambiente de desenvolvimento não tinha acesso a esses sites).
- Proventos e eventos públicos (B3) e FRE (CVM): adaptadores só depois de validar formato e condições de uso.
- Cálculo das séries ajustadas no banco entra junto com os proventos públicos (precisa dos eventos e proventos da B3).

## Radar diário (v0.10.0)
`python -m werner_coleta radar --gravar` lê os parâmetros vigentes (`radar_parametros`, versão `radar-v1`),
calcula os critérios de cada ação (dividendos e baixa volatilidade) só com dados conhecidos até a data
(sem look-ahead) e grava `radar_execucoes` + `radar_resultados`. Não roda se as cotações do dia não
foram coletadas (o app mostra o último Radar válido como defasado). Critérios em `werner_coleta/radar.py`.

## Werner Score (v0.11.0)
`python -m werner_coleta score --gravar` roda depois do Radar com os parâmetros vigentes (`score_parametros`, `score-v1`):
8 critérios com os pesos originais, faixas fixas, indicadores próprios para bancos e seguradoras, cobertura pelos pesos
avaliados, sem redistribuir peso ausente. Grava `score_execucoes` + `mercado_scores` (histórico por data e versão).
A rotina `dfp`/`itr` passou a ler também a composição do capital (quantidade de ações). Cálculo em `werner_coleta/score.py`.

## Sub-scores (v0.12.0)
A mesma rotina `score` calcula Dividend, Stability e Safety Score (parâmetros `score-v2`), reaproveitando os indicadores
e as faixas do Werner Score com pesos próprios, e grava em `mercado_subscores`. Impedimentos graves limitam a
classificação efetiva (a matemática fica guardada) e tiram o ativo dos rankings.

# Calculadoras do DP

Calculadoras de Departamento Pessoal. Esta pasta guarda o código das **Calculadoras Trabalhistas** (salário líquido, adicional noturno e horas extras); as outras calculadoras do cartão ficam no Claude.

| Calculadora | Onde abrir |
|---|---|
| Salário líquido, adicional noturno e horas extras | No hub: https://lucaswernercabral.github.io/Werner/calculadoras-dp/ · No Claude: https://claude.ai/artifact/J9k58z1Xn6JdrB18Yeuam1 |
| Rescisão | https://claude.ai/artifact/5CR8R6Y24s9Rvb74SimXbx |
| NF e pró-labore | https://claude.ai/artifact/9v7bakC8qs7eDP99wrGBvZ |

Os links do Claude abrem só para quem está conectado na conta do dono. A página do hub abre para quem tiver o endereço; os valores digitados ficam só no navegador de quem usa.

## O que faz

**Salário líquido.** Proventos (salário, horas extras e DSR, adicional noturno e DSR, insalubridade, periculosidade, comissões, outros), dependentes, pensão alimentícia e descontos (vale-transporte em percentual ou valor, plano de saúde, vale-alimentação, consignado, outros). Cada provento e desconto tem as incidências de INSS, IRRF e FGTS configuráveis. Calcula INSS progressivo com teto, IRRF comparando deduções legais e desconto simplificado, redução da Lei 15.270/2025, dispensa de retenção até R$ 10,00, líquido e FGTS do mês (à parte). Mostra o contracheque, o gráfico da composição do bruto e a memória com as faixas.

**Adicional noturno.** Salário, divisor (220, 210, 200, 180, 150, 120 ou personalizado), percentual editável, regime urbano, rural (lavoura ou pecuária) ou personalizado. Modalidade simplificada (horas do mês, já convertidas ou não) ou por jornada (entrada, saída e intervalo, inclusive depois da meia-noite), hora reduzida de 52min30s, prorrogação da Súmula 60, II, do TST e reflexo no DSR pelo calendário da competência. Avisa quando o percentual fica abaixo do mínimo legal.

**Horas extras.** Considera a redução da jornada da EC 141/2026 (fim da escala 6x1):

| Período | Jornada | Repouso semanal | Divisor |
|---|---|---|---|
| até 15/12/2026 | 44h semanais, 8h por dia | 1 dia (6x1) | 220 |
| 16/12/2026 a 15/12/2027 | 42h semanais, 8h por dia (8h24 com norma coletiva, art. 7º) | 2 dias (5x2) | 210 |
| a partir de 16/12/2027 | 40h semanais, 8h por dia | 2 dias (5x2) | 200 |

O salário não muda (art. 2º da EC), então o valor da hora sobe. Dá para informar as horas do mês (a 50%, a 100% e a outro percentual) ou montar a semana de trabalho: o sistema separa o excesso diário, o excesso semanal e o trabalho em dia de repouso (100%, Súmula 146 do TST) e projeta para o mês. O reflexo no DSR usa dois repousos por semana a partir de 16/12/2026. O quadro **Impacto da redução da jornada** mostra a mesma escala nas três etapas, com a diferença em reais.

**Em todas:** cálculo em tempo real, limpar, nova simulação, PDF (A4), Excel com a memória e fórmulas editáveis, impressão, compartilhamento (resumo e, fora do Claude, link com os valores), histórico (só na sessão, ou guardado no navegador se você marcar), comparação de 2 a 4 cenários, tema claro e escuro, validação dos campos e fundamentação legal. O adicional noturno e as horas extras têm o botão **Transferir para a Calculadora de Salário Líquido**.

## Parâmetros (aba Parâmetros)

As tabelas ficam em versões com vigência inicial e final por competência: INSS, IRRF, dedução por dependente, desconto simplificado, redução da Lei 15.270/2025, FGTS, limite do vale-transporte, margem consignável, incidências padrão, adicional noturno e as etapas da EC 141/2026.

- Vêm embutidas as versões de jan–abr/2025, mai–dez/2025 e 2026 em diante. As antigas continuam valendo para competências retroativas.
- No painel (protegido por PIN neste aparelho) você duplica a versão vigente, altera, informa a fonte oficial, valida e publica. Rascunhos não entram nos cálculos; dá para testá-los antes de publicar.
- O que é criado no painel fica no navegador. Para tornar permanente, use **Exportar JSON** e acrescente a versão em `src/parametros.js` (lista `VERSOES_OFICIAIS`), depois rode o build.

## Arquivos

| Arquivo ou pasta | Para que serve |
|---|---|
| `index.html` | A página pronta (gerada pelo build), a mesma publicada no hub e no Claude |
| `src/parametros.js` | Versões de parâmetros, escolha da versão pela competência e validação |
| `src/motor-salario.js` | Motor do salário líquido (INSS, IRRF, FGTS, descontos) |
| `src/motor-noturno.js` | Motor do adicional noturno (jornada, hora reduzida, prorrogação, DSR) |
| `src/motor-horas-extras.js` | Motor das horas extras com as etapas da EC 141/2026 |
| `src/calendario.js` | Feriados nacionais, dias úteis e repousos (6x1 e 5x2) |
| `src/exportar-pdf.js`, `src/exportar-xlsx.js` | Relatório PDF (pdf-lib) e planilha Excel com fórmulas (JSZip), mesmo modelo da Calculadora de Rescisão |
| `src/app.js`, `src/index.src.html` | Telas, histórico, comparação e painel de parâmetros |
| `build.js` | Junta tudo em `index.html` |
| `test/` | 50 testes automáticos (faixas de INSS e IRRF, dependentes, divisores, percentuais, jornadas, EC 141, exportações) |

## Mudar o código

1. Edite os arquivos de `src/`.
2. `npm install` (uma vez) e `npm test`.
3. `npm run build` para gerar o `index.html`.
4. Copie o `index.html` para `calculadoras-dp/` no branch `gh-pages` e publique a mesma página no Claude.

## Limites

São simulações: não substituem a folha de pagamento. Não tratam médias de variáveis, faltas, afastamentos, previdência complementar nem outros rendimentos do mês. Regras de acordos e convenções coletivas entram como percentuais e jornadas personalizadas.

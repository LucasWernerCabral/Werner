# Segurança e privacidade

## Regra de ouro
**Nenhum dado financeiro pessoal, senha, token ou extrato entra no repositório.** Nem em código, nem em teste, nem em documentação, nem em print.

## Onde fica cada coisa
| Item | Onde fica | Pode ir para o GitHub? |
|---|---|---|
| Código do app | Repositório | Sim |
| URL do Supabase e chave **anon/publishable** | `.env.local` (local) e Variables do GitHub Actions | É pública por natureza; ainda assim fora do código |
| Chave **service_role** do Supabase | Só no painel do Supabase / Secrets de rotinas no servidor | **Nunca** |
| Posições, operações, dividendos recebidos | Banco Supabase, protegido por RLS | **Nunca** |
| Extratos, notas de corretagem, planilhas | Lidos só no navegador; o arquivo não é enviado nem guardado | **Nunca** (bloqueados no `.gitignore`) |
| Tokens de WhatsApp, e-mail, APIs de dados | Secrets do GitHub Actions / Supabase | **Nunca** no código |

## Carteira (Fase 05)
- Operações ficam só na tabela `operacoes` do Supabase. RLS: só o dono da carteira lê, grava, edita ou exclui.
- O banco recusa vendas acima da posição mesmo que alguém contorne a tela.
- Testes usam códigos reais da B3 com quantidades e preços inventados, em banco de memória que some ao fim do teste. Nunca use a sua carteira real em testes.
- O modo demonstração guarda dados só na memória do navegador e não existe no site publicado.

## Proventos (v0.3.0)
- `proventos` e `recebimentos_proventos` só são visíveis ao dono da carteira (RLS nas duas tabelas; a filha herda pela carteira do provento).
- `aliquotas_ir_proventos` é só leitura para usuários; alterações só pelo administrador no SQL Editor.
- `identificador_externo` deve guardar um código da linha do extrato, nunca número de conta, CPF ou dado bancário.

## Importações (v0.4.0)
- O arquivo é lido no navegador. Ao banco vão só os dados normalizados de cada linha e o hash SHA-256 do arquivo (que não permite reconstruí-lo).
- `importacoes` e `importacoes_itens` têm RLS pela carteira e não aceitam DELETE: o histórico fica, mesmo após reversão.
- Os modelos para baixar vêm vazios. Arquivos exportados da corretora ou da B3 nunca vão para o repositório, nem como exemplo de teste; os testes usam linhas inventadas.
- Nenhuma importação conecta na corretora ou na B3: é sempre o usuário quem escolhe o arquivo.
- v0.4.1 (D-022): limite de 10 MB, 20 mil linhas e 200 colunas; proteção contra ZIP bomb (limite descompactado e razão de compressão); `.xlsm`, `.xlsb` e arquivos com macros recusados; fórmulas nunca executadas (só o valor salvo); células iniciadas por `=` ou `@` neutralizadas.
- CNPJ da pagadora é dado público da empresa, não do usuário. Nunca guardar CPF do usuário em proventos ou importações.

## Cadastros, eventos e referências (v0.5.0)
- `emissores` e `ativos` são do titular (RLS por `dono_id`); um ativo só aponta para emissor do mesmo titular.
- `eventos_corporativos`, `transferencias_custodia`, `referencias_externas` e `reversoes_importacao` com RLS pela carteira.
- Todo vínculo (referência, conciliação, item de importação) é conferido no banco: o registro precisa ser da mesma carteira.
- Transferência é só registro de onde as ações estão; nenhuma função pede ou executa transferência real.

## Perfil, alertas e cópia de segurança (v0.8.1–v0.8.2)
- Perfil, saldos informados, alertas e retenções de ETF ficam no Supabase com RLS por titular (0010, 0011). O papel do usuário só muda pela administração (gatilho).
- Alertas só existem dentro do app; nada é enviado para fora (e-mail/WhatsApp na Fase 07, com credenciais apenas em segredos protegidos).
- Cópia de segurança gerada no aparelho. Padrão: **protegida por senha** (AES-256-GCM, chave PBKDF2-SHA-256 com 600 mil iterações, salt e IV aleatórios por arquivo, cabeçalho autenticado), via Web Crypto. A senha nunca é guardada nem enviada; senha errada ou arquivo alterado são recusados. JSON simples só com confirmação do aviso de privacidade. Tokens, senhas e chaves nunca entram no arquivo.
- Revisão conceitual: ChatGPT (validação da v0.8.1). Implementação: Claude.

## Dados de mercado (v0.9.0)
- Só dados públicos nas tabelas `mercado_*`; nada do titular. Leitura para usuários logados; escrita só pelo papel `coletor_mercado`, que não apaga e não enxerga carteiras (testado).
- A chave service_role **não** é usada na coleta (ignora RLS). A conexão do coletor fica só no segredo `WERNER_COLETOR_DB_URL` do GitHub.
- O workflow de coleta não roda em pull request, tem `permissions: contents: read`, fica desligado até `COLETA_ATIVA=true`, e os logs mascaram senhas e a URL de conexão.
- Revisão conceitual: ChatGPT (validação da v0.8.2). Implementação: Claude.

## Compatibilidade, Aporte Inteligente e Assistente (v0.13.0–v0.15.0)
- Compatibilidade, Aporte Inteligente e Assistente rodam no navegador, com o login do titular (RLS). A coleta pública nunca lê carteira, saldos ou simulações.
- `aporte_simulacoes` e `aporte_reservas_classes` (0018/0019): RLS por titular; simulações imutáveis (só a situação muda, uma vez); movimentos de reserva imutáveis e validados na mesma transação (trava por titular, saldo nunca negativo, total ≤ saldo de renda fixa informado).
- Simulação salva nunca é operação: "realizada" é só a marcação do titular depois de fazer o aporte na instituição.
- Assistente em modo local: respostas determinísticas, somente leitura; a conversa não é gravada; pedidos de compra, venda, resgate ou transferência são recusados; a pergunta nunca vira instrução.
- IA generativa externa (futuro): só por função no servidor, com a chave guardada no servidor (nunca no app ou no GitHub), consentimento explícito e revogável (`perfis.assistente_parametros`; o banco recusa `ia_externa` ligada sem `consentimento_em`), envio mínimo (sem nome, CPF, e-mail ou dados bancários), ferramentas fixas com parâmetros validados (nunca SQL gerado pelo modelo), sem credencial com acesso a todas as carteiras, limite de uso por período, logs sem dados patrimoniais desnecessários e textos externos tratados como dados. Contratação de API só com aprovação do Lucas.

## Backtesting (v0.16.0)
- O motor (`backtesting/`) usa só dados públicos e premissas; não lê nenhuma tabela de titular. Dados sintéticos existem só nos testes e o banco recusa gravá-los como resultado (`dados_sinteticos = false`).
- Tabelas `backtest_*` (0020) separadas das operações reais: leitura para autenticados, escrita só pelo papel `coletor_mercado` (sem `service_role`), resultados imutáveis.
- Automação do backtesting desligada até a homologação. Execução com look-ahead, provento duplicado ou divergência na reconstrução é invalidada por inteiro.
- Varredura da v0.16.0: sem chaves, tokens, senhas, CPF ou dados de carteira no código; `npm audit` sem vulnerabilidades. Repetir antes do primeiro commit público (etapa 01 de `docs/IMPLANTACAO.md`). Resultado histórico não garante resultado futuro e não é recomendação.
- Assistente: IA externa só com consentimento completo (fornecedor, finalidade, versão do termo, data) e não revogado — conferido pelo banco.

## Demonstração pública (Hub Werner)
- Build separado com `VITE_DEMO_PUBLICA=true` e sem variáveis do Supabase: nunca conecta a banco, guarda só dados fictícios digitados no próprio aparelho e mostra o aviso "Demonstração com dados fictícios". A plataforma real (com login) só será publicada na etapa 07 de `docs/IMPLANTACAO.md`.

## Parecer da IA (v0.22.0)
- A chave do Google Gemini fica só em Supabase → Edge Functions → Secrets (`GEMINI_API_KEY`). Nunca no app, no GitHub ou em conversa.
- A função `parecer-ia` confere o login no Auth em cada pedido (por isso é publicada com `verify_jwt` desligado) e lê o banco com o token de quem pediu.
- Vão ao Google o perfil escolhido e indicadores públicos de até 5 ações. Nunca carteira, saldos, nome ou e-mail. Não ativar faturamento no projeto do Google mantém o custo em zero.
- O texto da IA é mostrado como texto simples; as pesquisas sugeridas do Google ficam em quadro isolado, sem scripts.

## Checklist antes de cada commit
1. `git status` não mostra `.env*`, `.csv`, `.xlsx`, PDFs de nota.
2. Nenhum valor real de carteira em testes (use dados fictícios óbvios).
3. Toda tabela nova tem `enable row level security` e política por `auth.uid()`.

## Integração com bancos
Somente leitura. É proibido implementar qualquer função que envie ordens, transfira ou movimente recursos (PDF §4 e §22).

## Revisão de segurança (dez/2026, checklist de 27 itens)
- Redefinição de senha: o link de "Esqueci a senha" abre a tela **Nova senha** e o app só libera depois que a senha nova é gravada (mínimo 10 caracteres, letras e números). As outras sessões abertas são encerradas. O prazo do link é o do Supabase (Authentication → Emails → validade do link).
- Política de conteúdo (CSP) no `index.html`: só scripts do próprio site e o script do tema (liberado pelo hash, conferido em `src/lib/csp.test.ts`), conexões só com o Supabase, sem `object`/`base`. O GitHub Pages não deixa definir cabeçalhos HTTP, por isso a política vai em `<meta>`.
- 0029: RLS também nas tabelas dos esquemas internos (`daytrade`, `coleta_yahoo`) e limite de um e-mail de teste do Day Trade a cada 2 minutos.
- Testes do banco (`supabase/tests/seguranca0029.test.ts`): toda tabela com RLS, visitante sem acesso a tabelas e funções, toda função `security definer` com `search_path` fixo.

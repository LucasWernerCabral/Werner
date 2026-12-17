# Passo a passo — do zero até a plataforma no ar

Guia para o Lucas. Cada passo diz **quem faz** e **quanto custa**. Nada aqui gera cobrança se você ficar nos planos gratuitos.

---

## Passo 1 — Instalar as ferramentas no computador (Lucas · grátis · ~15 min)
1. Instale o **Node.js LTS** (versão 22 ou mais nova): https://nodejs.org
2. Instale o **Git**: https://git-scm.com
3. (Opcional, recomendado) Instale o **VS Code**: https://code.visualstudio.com
4. Confira no Terminal (Mac) ou PowerShell (Windows):
   ```
   node -v
   git --version
   ```

## Passo 2 — Rodar o app no seu computador (Lucas · grátis · ~5 min)
1. Descompacte `werner-invest-v0.16.0.zip` numa pasta, por exemplo `Documentos/werner-invest`.
2. Abra o Terminal nessa pasta e rode:
   ```
   npm install
   ```
3. Para ver as telas sem login (só no seu computador), crie um arquivo `.env.local` com:
   ```
   VITE_MODO_DEMO=true
   ```
4. Rode `npm run dev` e abra http://localhost:5173 no navegador.
5. Para testar no iPad/celular na mesma rede Wi-Fi: `npm run dev -- --host` e abra o endereço “Network” que aparecer.

## Passo 3 — Criar o banco e o login no Supabase (Lucas · grátis · ~15 min)
1. Crie uma conta em https://supabase.com e clique em **New project**.
   - Nome: `werner-invest` · Região: **South America (São Paulo)** · guarde a senha do banco num gerenciador de senhas.
2. Desligue o cadastro público: **Authentication → Sign In / Providers** → desative **Allow new users to sign up**.
3. Crie seu usuário: **Authentication → Users → Add user → Create new user** (seu e-mail + senha forte, marque *Auto Confirm User*).
4. Crie as tabelas: **SQL Editor → New query**, cole todo o conteúdo de `supabase/migrations/0001_base_autenticacao.sql` e clique **Run**. Depois repita com `0002_operacoes.sql`, `0003_proventos.sql`, `0004_importacoes.sql`, `0005_correcao_tributaria.sql`, `0006_emissores_referencias.sql`, `0007_eventos_corporativos.sql`, `0008_transferencias_custodia.sql` `0009_revisao_consolidada.sql` `0010_configuracoes_perfil.sql` `0011_alertas_retencoes.sql`, `0012_ajustes_revisao_v082.sql` `0013_dados_mercado.sql`, `0014_radar.sql`, `0015_werner_score.sql`, `0016_subscores.sql`, `0017_compatibilidade.sql`, `0018_aporte_inteligente.sql`, `0019_reservas_classes_assistente.sql` e `0020_backtesting.sql` (sempre em ordem numérica).
5. Pegue as chaves: botão **Connect** (ou **Project Settings → API Keys**). Copie a **Project URL** e a chave **publishable/anon**.
   - ⚠️ **Nunca** copie a `service_role`/`secret` para o app.
6. No `.env.local`, troque o conteúdo por:
   ```
   VITE_SUPABASE_URL=https://xxxx.supabase.co
   VITE_SUPABASE_ANON_KEY=cole-a-chave-publica
   ```
7. Reinicie `npm run dev` e entre com o usuário do passo 3.3.
8. Em **Authentication → URL Configuration**, coloque o endereço do site (passo 5) em *Site URL* e em *Redirect URLs*, para o link por e-mail e a recuperação de senha funcionarem.

## Passo 4 — Criar o repositório no GitHub (Lucas · grátis · ~10 min)
> Decisão D-006: repositório **público** (só código, nenhum dado pessoal).
1. Em https://github.com/new crie `werner-invest` como **Public**, **sem** README.
2. Na pasta do projeto:
   ```
   git init
   git add .
   git status            # confira: nenhum .env.local na lista!
   git commit -m "v0.1.0 — base da plataforma"
   git branch -M main
   git remote add origin https://github.com/SEU-USUARIO/werner-invest.git
   git push -u origin main
   ```
3. (Opcional) Autorize o Claude no repositório para ele trabalhar direto: https://claude.ai/connect-github

## Passo 5 — Publicar o site (Lucas · grátis · ~10 min)
1. No repositório: **Settings → Secrets and variables → Actions → Variables** → crie `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY`.
2. **Settings → Pages → Source: GitHub Actions**.
3. **Actions → Publicar no GitHub Pages → Run workflow**. Em ~2 min o site fica em `https://SEU-USUARIO.github.io/werner-invest/`.
4. Volte ao passo 3.8 e cadastre esse endereço no Supabase.
5. No iPhone/iPad: abra no Safari → Compartilhar → **Adicionar à Tela de Início**. No Android: menu do Chrome → **Adicionar à tela inicial**.

## Passo 6 — Trabalhar com ChatGPT e Claude juntos
1. Cole o conteúdo de `docs/HANDOFF-CHATGPT.md` na conversa fixada **“criar painel de investimento”**.
2. Sempre que uma IA terminar uma etapa, ela atualiza `CHANGELOG.md`, `docs/PENDENCIAS.md` e `docs/DECISOES.md`.
3. Ao trocar de IA, cole a outra o resumo do CHANGELOG e as pendências (ou dê acesso ao repositório).
4. Regras completas em `docs/PARA-IAS.md`.

## Próximas fases (resumo)
| Fase | O que entrega | Depende de |
|---|---|---|
| 02 Interface | Logo oficial, gráficos, configurações | Identidade do Hub Werner |
| 05 Carteira | Cadastro manual e importação CSV/Excel | Supabase ativo |
| 03 Dados | Cotações, dividendos, Selic/CDI/IPCA | Escolher fontes (brapi, Banco Central, CVM) |
| 04 Inteligência | Werner Score real, radar | Fase 03 |
| 06 Planejamento | Simulador, metas, aporte do mês | Fases 04 e 05 |
| 07 Automação | Rotina diária pós-pregão, alertas | Fase 03 |
| 08 Relatórios | PDF, Excel, auxiliar de IR | Fase 05 |

## Dados de mercado (Fase 03) — só depois do Supabase e do repositório
1. Rode as migrações `0013_dados_mercado.sql`, `0014_radar.sql`, `0015_werner_score.sql`, `0016_subscores.sql`, `0017_compatibilidade.sql`, `0018_aporte_inteligente.sql`, `0019_reservas_classes_assistente.sql` e `0020_backtesting.sql` (e as anteriores) no SQL Editor.
2. Crie a senha do papel de coleta (no SQL Editor, troque pela senha gerada num gerenciador de senhas):
   `alter role coletor_mercado with login password 'SENHA-FORTE';`
3. Monte a conexão do coletor: em **Project Settings → Database → Connection string (URI)**, use o usuário
   `coletor_mercado` e a senha acima. Guarde como segredo do GitHub `WERNER_COLETOR_DB_URL`
   (Settings → Secrets and variables → Actions → New repository secret). Nunca no código, nunca a service_role.
4. Validação inicial de cada fonte: em **Actions → Coleta de dados de mercado → Run workflow**, rode com
   `gravar=false` (simulação), confira o resumo; depois `gravar=true` e `permitir_em_avaliacao=true`.
   Conferidos formato e licença, marque a fonte como aprovada:
   `update public.fontes_dados set situacao = 'aprovada', validado_em = current_date where id = 'bcb_sgs';`
5. Carga histórica: rode `cotacoes`, `dfp`, `itr` e `macro` com `modo=carga_inicial` (retoma de onde parou).
6. Ligue o agendamento: variável de repositório `COLETA_ATIVA` = `true`.
7. Radar: roda às 23h (Brasília) depois das cotações do dia. Sem cotações válidas do dia, mantém o último Radar válido. Ativos só entram nos grupos com a fonte de cotações aprovada; sem fonte de proventos aprovada (B3, CVM IPE ou Brapi), o grupo de dividendos fica em monitoramento. Para rodar à mão: **Run workflow** com `rotina=radar` e `gravar=true`.
8. Werner Score e sub-scores (Dividend, Stability, Safety): rodam logo depois do Radar (mesmo horário). Três conferências manuais no SQL Editor melhoram a cobertura:
   - categoria contábil (bancos e seguradoras têm critérios próprios): `update public.mercado_emissores set categoria_contabil = 'banco' where cnpj = '...';`
   - cobertura comprovada de proventos (depois de comparar a fonte com o RI da empresa): `insert into public.mercado_cobertura_proventos (ticker, fonte_id, inicio, fim, metodo) values ('TAEE11', 'b3_proventos', '2020-01-01', '2026-12-31', 'conferido com o RI');`
   - governança preliminar (segmento B3 e free float), só depois de aprovar a fonte `b3_governanca`.
   - prorrogação ou dispensa de prazo da CVM (para não marcar demonstração como atrasada): `insert into public.mercado_prazos_regulatorios (cnpj, periodo_fim, prazo, motivo, fonte_url) values (null, '2026-09-30', '2026-12-20', 'Prorrogação geral', 'https://...');`
   - grupo econômico do emissor (limite de 25% na compatibilidade): `update public.mercado_emissores set grupo_economico = '...' where cnpj = '...';`
   Sem isso o Score continua funcionando, mas mais ativos ficam provisórios (fora do ranking).
9. Compatibilidade com a carteira: calculada no app (com o seu login), usando o Score e as cotações. Para a alocação por classe, informe o saldo de renda fixa e da reserva em **Aporte do mês**.
10. Aporte Inteligente: simulação experimental no app (nada é executado). Precisa da meta e do saldo da reserva e do saldo de renda fixa (Configurações). Use **Salvar no histórico** quando quiser guardar a simulação. Reservas por classe só existem quando você usa **Salvar e confirmar reservas por classe**; depois de fazer o aporte na sua instituição, marque a simulação como **realizada** (a parte usada sai da reserva).
11. Assistente: funciona em modo local, sem IA externa e sem custo. Ligar uma IA externa no futuro exige servidor, chave guardada só no servidor e o seu consentimento.

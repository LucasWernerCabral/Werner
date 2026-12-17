-- =====================================================================================
-- 0011 — Central de alertas internos, IR de ETF de renda fixa por venda e frações
-- Implementação: Claude · Revisão conceitual: ChatGPT (validação da v0.8.1, 17/12/2026)
-- Rodar depois da 0010. Nada aqui envia e-mail/WhatsApp nem movimenta dinheiro.
-- =====================================================================================

-- ---------- Frações: data da alienação e justificativa da natureza fiscal ----------
alter table public.eventos_corporativos
  add column if not exists data_alienacao_fracoes date,
  add column if not exists justificativa_natureza_fracoes text check (char_length(justificativa_natureza_fracoes) <= 500);

-- Fora de "a confirmar", a classificação exige justificativa ou fonte documental.
-- NOT VALID: vale para inclusões e alterações daqui em diante, sem barrar registros antigos.
alter table public.eventos_corporativos drop constraint if exists evento_natureza_justificada;
alter table public.eventos_corporativos add constraint evento_natureza_justificada check (
  natureza_fiscal_fracoes = 'a_confirmar'
  or char_length(btrim(coalesce(justificativa_natureza_fracoes, ''))) >= 3) not valid;

alter table public.eventos_corporativos drop constraint if exists evento_alienacao_fracoes;
alter table public.eventos_corporativos add constraint evento_alienacao_fracoes check (
  data_alienacao_fracoes is null or data_alienacao_fracoes >= data_com);

-- ---------- IR retido na fonte em vendas de ETF de renda fixa (registro por venda) ----------
create table if not exists public.retencoes_etf_rf (
  id               uuid primary key default gen_random_uuid(),
  dono_id          uuid not null default auth.uid() references auth.users(id) on delete cascade,
  data             date not null,
  instituicao      text not null check (char_length(btrim(instituicao)) between 1 and 60),
  ticker           text not null check (ticker ~ '^[A-Z0-9]{4}[0-9]{1,2}$'),
  valor_alienacao  numeric(18,2) not null check (valor_alienacao >= 0),
  custo            numeric(18,2) not null check (custo >= 0),
  resultado        numeric(18,2) not null,
  irrf             numeric(18,2) not null check (irrf >= 0),
  aliquota         numeric(5,2) check (aliquota is null or aliquota in (15, 20, 22.5, 25)),
  documento        text check (char_length(documento) <= 200),
  situacao         text not null default 'pendente' check (situacao in ('confirmado', 'pendente')),
  criado_em        timestamptz not null default now(),
  atualizado_em    timestamptz not null default now()
);
-- Uma retenção da nota pode cobrir várias vendas; cada venda só entra em uma retenção (não duplica o imposto).
create table if not exists public.retencoes_etf_rf_operacoes (
  retencao_id  uuid not null references public.retencoes_etf_rf(id) on delete cascade,
  operacao_id  uuid not null unique references public.operacoes(id) on delete cascade,
  primary key (retencao_id, operacao_id)
);

alter table public.retencoes_etf_rf enable row level security;
alter table public.retencoes_etf_rf_operacoes enable row level security;
create policy "retencoes_dono" on public.retencoes_etf_rf for all to authenticated
  using (dono_id = (select auth.uid())) with check (dono_id = (select auth.uid()));
create policy "retencoes_ops_dono" on public.retencoes_etf_rf_operacoes for all to authenticated
  using (exists (select 1 from public.retencoes_etf_rf r where r.id = retencao_id and r.dono_id = (select auth.uid())))
  with check (
    exists (select 1 from public.retencoes_etf_rf r where r.id = retencao_id and r.dono_id = (select auth.uid()))
    and exists (select 1 from public.operacoes o join public.carteiras c on c.id = o.carteira_id
                where o.id = operacao_id and c.dono_id = (select auth.uid())
                  and o.tipo_operacao = 'venda' and o.tipo_ativo = 'etf'));
create trigger retencoes_tocar before update on public.retencoes_etf_rf
  for each row execute function public.tocar_atualizado_em();

-- ---------- Central de alertas internos ----------
create table if not exists public.alertas (
  id                  uuid primary key default gen_random_uuid(),
  dono_id             uuid not null default auth.uid() references auth.users(id) on delete cascade,
  carteira_id         uuid references public.carteiras(id) on delete cascade,
  tipo                text not null check (tipo in (
                        'divergencia_custodia', 'transito_prolongado', 'ir_incompleto', 'darf_a_vencer', 'darf_vencido',
                        'provento_sem_credito', 'fracoes_a_confirmar', 'reserva_abaixo', 'concentracao_ativo',
                        'concentracao_emissor', 'classe_fora_meta', 'importacao_pendente', 'relatorio_revertido', 'meta_atingida')),
  gravidade           text not null check (gravidade in ('info', 'atencao', 'critico')),
  titulo              text not null check (char_length(titulo) between 1 and 160),
  mensagem            text not null check (char_length(mensagem) between 1 and 1000),
  origem              text not null check (char_length(origem) <= 60),
  referencia_id       text check (char_length(referencia_id) <= 160),
  link                text check (link ~ '^/[a-z0-9/_-]*$'),
  chave_deduplicacao  text not null check (char_length(chave_deduplicacao) <= 300),
  status              text not null default 'aberto' check (status in ('aberto', 'resolvido')),
  ocorrencias         integer not null default 1 check (ocorrencias >= 1),
  criado_em           timestamptz not null default now(),
  atualizado_em       timestamptz not null default now(),
  lido_em             timestamptz,
  resolvido_em        timestamptz,
  adiado_ate          timestamptz,
  unique (dono_id, chave_deduplicacao),
  constraint alerta_resolucao check ((status = 'resolvido') = (resolvido_em is not null)),
  -- críticos não podem ser silenciados
  constraint alerta_adiamento check (adiado_ate is null or gravidade <> 'critico')
);
create index if not exists alertas_abertos_idx on public.alertas (dono_id, status, gravidade);

alter table public.alertas enable row level security;
create policy "alertas_dono" on public.alertas for all to authenticated
  using (dono_id = (select auth.uid()))
  with check (dono_id = (select auth.uid())
    and (carteira_id is null or exists (select 1 from public.carteiras c where c.id = carteira_id and c.dono_id = (select auth.uid()))));
create trigger alertas_tocar before update on public.alertas
  for each row execute function public.tocar_atualizado_em();

-- ---------- Parâmetros dos alertas no perfil (prazos de acompanhamento, não prazos legais) ----------
alter table public.perfis
  add column if not exists parametros_alertas jsonb not null default
    '{"dias_transito": 5, "tolerancia_proventos": 2, "dias_aviso_darf": 5, "limite_por_emissor": 20, "tolerancia_classe": 5}'::jsonb;
alter table public.perfis drop constraint if exists perfis_parametros_alertas;
alter table public.perfis add constraint perfis_parametros_alertas check (jsonb_typeof(parametros_alertas) = 'object');

-- Saldos informados pelo titular (a plataforma não lê contas bancárias): reserva e renda fixa.
-- Sem o saldo de renda fixa, os alertas de concentração e de classe não são gerados (nada inventado).
alter table public.perfis
  add column if not exists reserva_saldo numeric(18,2) check (reserva_saldo >= 0),
  add column if not exists saldo_renda_fixa numeric(18,2) check (saldo_renda_fixa >= 0);

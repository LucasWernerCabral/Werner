-- Werner Invest · Migração 0001 · Base de autenticação e permissões
-- Aplicar no SQL Editor do Supabase (ou via `supabase db push`).
-- Princípio: RLS ligado em TODA tabela; cada usuário só enxerga o que é seu.

-- Perfis (1:1 com auth.users)
create table if not exists public.perfis (
  id uuid primary key references auth.users(id) on delete cascade,
  nome text,
  papel text not null default 'investidor' check (papel in ('investidor', 'admin')),
  perfil_risco text not null default 'extremamente_conservador',
  aporte_mensal numeric(12,2) not null default 500,
  idade_inicial int,
  idade_meta int default 60,
  criado_em timestamptz not null default now()
);

-- Carteiras (um usuário pode ter várias; instituição é só um rótulo)
create table if not exists public.carteiras (
  id uuid primary key default gen_random_uuid(),
  dono_id uuid not null references auth.users(id) on delete cascade,
  nome text not null,
  instituicao text,               -- ex.: 'Banco Inter' (sem credenciais!)
  criado_em timestamptz not null default now()
);
create index if not exists carteiras_dono_idx on public.carteiras(dono_id);

-- Histórico de atividades (auditoria simples)
create table if not exists public.atividades (
  id bigint generated always as identity primary key,
  usuario_id uuid not null references auth.users(id) on delete cascade,
  acao text not null,
  detalhe jsonb,
  criado_em timestamptz not null default now()
);
create index if not exists atividades_usuario_idx on public.atividades(usuario_id, criado_em desc);

alter table public.perfis enable row level security;
alter table public.carteiras enable row level security;
alter table public.atividades enable row level security;

-- Perfis: ler e editar o próprio (papel não pode ser alterado pelo próprio usuário)
create policy "perfil_ler_proprio" on public.perfis for select to authenticated using (id = (select auth.uid()));
create policy "perfil_editar_proprio" on public.perfis for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()) and papel = (select p.papel from public.perfis p where p.id = (select auth.uid())));

-- Carteiras: CRUD apenas do dono
create policy "carteira_dono" on public.carteiras for all to authenticated
  using (dono_id = (select auth.uid())) with check (dono_id = (select auth.uid()));

-- Atividades: inserir e ler apenas as próprias (sem update/delete = trilha imutável)
create policy "atividade_ler" on public.atividades for select to authenticated using (usuario_id = (select auth.uid()));
create policy "atividade_inserir" on public.atividades for insert to authenticated with check (usuario_id = (select auth.uid()));

-- Cria o perfil automaticamente quando o administrador cadastra um usuário
create or replace function public.criar_perfil()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.perfis (id, nome) values (new.id, new.raw_user_meta_data->>'nome');
  return new;
end $$;

drop trigger if exists ao_criar_usuario on auth.users;
create trigger ao_criar_usuario after insert on auth.users
  for each row execute function public.criar_perfil();

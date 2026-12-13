-- Agendador (itens 10.2 e 24.2): a cada 15 minutos o banco chama a função "api" com a chave do agendador.
-- A chave é gerada aqui dentro e fica numa tabela que só o banco e o servidor leem.
create extension if not exists pg_cron;
create extension if not exists pg_net;

create table public.segredos (
  chave text primary key,
  valor text not null
);
alter table public.segredos enable row level security;
revoke all on public.segredos from anon, authenticated;
insert into public.segredos (chave, valor) values ('agendador', encode(extensions.gen_random_bytes(32), 'hex'))
on conflict (chave) do nothing;

-- Troque SEU-PROJETO pelo identificador do projeto (Project Settings → General → Reference ID).
select cron.schedule(
  'passagens-agendador',
  '*/15 * * * *',
  $cron$
  select net.http_post(
    url := 'https://SEU-PROJETO.supabase.co/functions/v1/api',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-chave-agendador', (select valor from public.segredos where chave = 'agendador')),
    body := '{"acao":"agendador"}'::jsonb,
    timeout_milliseconds := 120000
  );
  $cron$
);

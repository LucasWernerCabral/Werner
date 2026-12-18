-- 0029: endurecimento de segurança (checklist de 27 itens, dez/2026)
-- 1) RLS também nas tabelas dos esquemas internos (daytrade, coleta_yahoo). Elas já não são acessíveis por
--    anon/authenticated (sem USAGE no esquema); o RLS sem política é uma segunda barreira caso algum GRANT
--    seja dado por engano. As funções security definer (donas das tabelas) continuam funcionando.
-- 2) Limite de requisições no "Enviar e-mail de teste" do Day Trade: um a cada 2 minutos.

alter table daytrade.config enable row level security;
alter table daytrade.universo enable row level security;
alter table coleta_yahoo.universo enable row level security;

alter table daytrade.config add column if not exists ultimo_teste_em timestamptz;

create or replace function public.daytrade_enviar_teste()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare cfg daytrade.config; resp record; j jsonb; frase text := 'Teste: os alertas de day trade do Werner Invest chegam assim.';
begin
  if auth.uid() is null then raise exception 'login necessário'; end if;
  -- limite de requisições: um teste a cada 2 minutos (protege a cota diária do Gmail e evita abuso)
  update daytrade.config set ultimo_teste_em = now()
   where id = 1 and (ultimo_teste_em is null or ultimo_teste_em < now() - interval '2 minutes');
  if not found then return jsonb_build_object('ok', false, 'erro', 'Aguarde 2 minutos entre um teste e outro.'); end if;
  select * into cfg from daytrade.config where id = 1;
  if cfg.email_url is null or cfg.email_destino is null then return jsonb_build_object('ok', false, 'erro', 'E-mail ainda não configurado no servidor.'); end if;
  perform set_config('http.timeout_msec', '20000', true);
  select status, content into resp from extensions.http(('POST', cfg.email_url, array[]::extensions.http_header[], 'application/json',
    jsonb_build_object('para', cfg.email_destino, 'chave', cfg.email_chave, 'assunto', frase,
      'texto', frase || E'\n\nQuando houver sinal, a primeira linha será "Hora de comprar a ação XXXX4" ou "Hora de vender a ação XXXX4".',
      'html', '<p style="font-family:Arial;font-size:18px"><b>' || frase || '</b></p><p style="font-family:Arial">Quando houver sinal, a primeira linha será "Hora de comprar a ação XXXX4" ou "Hora de vender a ação XXXX4".</p>')::text
    )::extensions.http_request);
  j := case when left(ltrim(resp.content), 1) = '{' then resp.content::jsonb end;
  if (resp.status = 200 and coalesce((j ->> 'ok')::boolean, false)) or resp.status in (301, 302, 303) then return jsonb_build_object('ok', true); end if;
  return jsonb_build_object('ok', false, 'erro', coalesce(j ->> 'erro', 'HTTP ' || resp.status));
exception when others then
  return jsonb_build_object('ok', false, 'erro', left(sqlerrm, 200));
end $$;

revoke all on function public.daytrade_enviar_teste() from public, anon;
grant execute on function public.daytrade_enviar_teste() to authenticated;

-- 0024 — Excluir carteira só quando vazia (pedido do Lucas, 17/12/2026). Implementação: Claude.
-- Pelo app (usuário logado) a exclusão é recusada se houver qualquer registro ligado à carteira;
-- a exclusão em cascata da conta inteira (auth.users) continua funcionando.
create or replace function public.carteira_so_excluir_vazia() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null then return old; end if;
  if exists (select 1 from public.operacoes where carteira_id = old.id)
     or exists (select 1 from public.proventos where carteira_id = old.id)
     or exists (select 1 from public.importacoes where carteira_id = old.id)
     or exists (select 1 from public.eventos_corporativos where carteira_id = old.id)
     or exists (select 1 from public.transferencias_custodia where carteira_id = old.id)
     or exists (select 1 from public.referencias_externas where carteira_id = old.id)
     or exists (select 1 from public.aporte_reservas_classes where carteira_id = old.id) then
    raise exception 'carteira_nao_vazia: a carteira só pode ser excluída quando não tiver operações, proventos, importações, eventos, transferências ou reservas.';
  end if;
  return old;
end $$;
revoke execute on function public.carteira_so_excluir_vazia() from public, anon, authenticated;
drop trigger if exists carteira_so_excluir_vazia on public.carteiras;
create trigger carteira_so_excluir_vazia before delete on public.carteiras
  for each row execute function public.carteira_so_excluir_vazia();

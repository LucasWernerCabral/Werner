-- Regras de acesso (RLS, item 21): só quem entrou com um e-mail autorizado vê e altera os dados.
-- Visitante sem login não vê nada. As funções do servidor usam a chave de serviço e gravam
-- pesquisas, ofertas, histórico, execuções, alertas, mensagens e uso.

do $$
declare t text;
begin
  foreach t in array array['emails_autorizados', 'perfis', 'projetos', 'contatos_whatsapp', 'fontes', 'preferencias', 'configuracoes',
    'atividades', 'pesquisas', 'ofertas', 'tarefas', 'historico_precos', 'execucoes', 'alertas', 'mensagens', 'uso_integracoes', 'favoritos']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
  end loop;
end $$;

-- Leitura para quem tem acesso
do $$
declare t text;
begin
  foreach t in array array['emails_autorizados', 'projetos', 'contatos_whatsapp', 'fontes', 'configuracoes', 'atividades', 'pesquisas', 'ofertas',
    'tarefas', 'historico_precos', 'execucoes', 'alertas', 'mensagens', 'uso_integracoes', 'favoritos']
  loop
    execute format('revoke insert, update, delete, truncate on public.%I from authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('create policy ver on public.%I for select to authenticated using (public.tem_acesso())', t);
  end loop;
end $$;

-- Alteração pelo app: contatos, fontes, configurações, tarefas e favoritos
do $$
declare t text;
begin
  foreach t in array array['contatos_whatsapp', 'fontes', 'configuracoes', 'tarefas', 'favoritos']
  loop
    execute format('grant insert, update, delete on public.%I to authenticated', t);
    execute format('create policy incluir on public.%I for insert to authenticated with check (public.tem_acesso())', t);
    execute format('create policy alterar on public.%I for update to authenticated using (public.tem_acesso()) with check (public.tem_acesso())', t);
    execute format('create policy excluir on public.%I for delete to authenticated using (public.tem_acesso())', t);
  end loop;
end $$;

-- Perfil e preferências: cada um os seus (o perfil existe mesmo sem acesso, para a tela avisar)
grant select, update on public.perfis to authenticated;
create policy perfil_proprio on public.perfis for select to authenticated using (id = auth.uid() or public.tem_acesso());
create policy perfil_editar on public.perfis for update to authenticated using (id = auth.uid()) with check (id = auth.uid());
grant select, insert, update on public.preferencias to authenticated;
create policy preferencias_proprias on public.preferencias for all to authenticated
  using (usuario_id = auth.uid() and public.tem_acesso()) with check (usuario_id = auth.uid() and public.tem_acesso());

grant execute on function public.tem_acesso() to authenticated;

-- Funções: o app só chama tem_acesso; o registro de uso é só do servidor (chave de serviço)
revoke execute on function public.registrar_uso(text, integer, boolean, numeric) from anon, authenticated;
grant execute on function public.registrar_uso(text, integer, boolean, numeric) to service_role;
revoke execute on function public.tem_acesso() from anon;

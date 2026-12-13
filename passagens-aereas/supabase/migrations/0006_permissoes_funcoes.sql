-- Funções de gatilho não são chamadas pela API; tem_acesso só para quem entrou.
revoke execute on function public.novo_usuario() from public, anon, authenticated;
revoke execute on function public.registrar_atividade() from public, anon, authenticated;
revoke execute on function public.tem_acesso() from public, anon;
grant execute on function public.tem_acesso() to authenticated, service_role;

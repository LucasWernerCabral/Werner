-- Passagens Aéreas Inteligente – regras de acesso (RLS, item 21)
-- Cada pessoa vê só os projetos, contatos e registros que foram liberados para ela.

alter table public.perfis            enable row level security;
alter table public.projetos          enable row level security;
alter table public.projeto_membros   enable row level security;
alter table public.convites          enable row level security;
alter table public.contatos_whatsapp enable row level security;
alter table public.fontes            enable row level security;
alter table public.preferencias      enable row level security;
alter table public.atividades        enable row level security;

revoke all on all tables in schema public from anon;
grant select, insert, update, delete on
  public.perfis, public.projetos, public.projeto_membros, public.convites,
  public.contatos_whatsapp, public.fontes, public.preferencias
  to authenticated;
grant select on public.atividades to authenticated;
grant execute on function public.eh_admin(), public.papel_no_projeto(uuid), public.pode_ver_projeto(uuid),
  public.pode_editar_projeto(uuid), public.pode_gerir_projeto(uuid), public.compartilha_projeto(uuid),
  public.usuario_ativo() to authenticated;

-- Perfis: cada um vê o seu, quem divide projeto com ele e, o administrador, todos.
create policy perfis_ver on public.perfis for select to authenticated
  using (id = auth.uid() or public.eh_admin() or public.compartilha_projeto(id));
create policy perfis_editar on public.perfis for update to authenticated
  using (id = auth.uid() or public.eh_admin()) with check (id = auth.uid() or public.eh_admin());
-- Perfis são criados pelo gatilho da conta; contas são excluídas pelo Supabase (Authentication).

-- Projetos: vê quem tem acesso; só o administrador cria, renomeia ou exclui.
create policy projetos_ver on public.projetos for select to authenticated using (public.pode_ver_projeto(id));
create policy projetos_criar on public.projetos for insert to authenticated with check (public.eh_admin());
create policy projetos_editar on public.projetos for update to authenticated using (public.eh_admin()) with check (public.eh_admin());
create policy projetos_excluir on public.projetos for delete to authenticated using (public.eh_admin());

-- Permissões por projeto: vê quem tem acesso ao projeto; quem é dono (ou administrador) libera e retira.
create policy membros_ver on public.projeto_membros for select to authenticated using (public.pode_ver_projeto(projeto_id));
create policy membros_criar on public.projeto_membros for insert to authenticated with check (public.pode_gerir_projeto(projeto_id));
create policy membros_editar on public.projeto_membros for update to authenticated
  using (public.pode_gerir_projeto(projeto_id)) with check (public.pode_gerir_projeto(projeto_id));
create policy membros_excluir on public.projeto_membros for delete to authenticated using (public.pode_gerir_projeto(projeto_id));

-- Convites: o administrador convida para qualquer coisa; o dono de um projeto convida só para o projeto dele.
create policy convites_ver on public.convites for select to authenticated
  using (public.eh_admin() or (projeto_id is not null and public.pode_gerir_projeto(projeto_id)));
create policy convites_criar on public.convites for insert to authenticated
  with check (public.eh_admin() or (papel_global = 'usuario' and projeto_id is not null and public.pode_gerir_projeto(projeto_id)));
create policy convites_excluir on public.convites for delete to authenticated
  using (usado_em is null and (public.eh_admin() or (projeto_id is not null and public.pode_gerir_projeto(projeto_id))));

-- Contatos do WhatsApp: vê quem tem acesso ao projeto; dono e editor alteram.
create policy contatos_ver on public.contatos_whatsapp for select to authenticated using (public.pode_ver_projeto(projeto_id));
create policy contatos_criar on public.contatos_whatsapp for insert to authenticated with check (public.pode_editar_projeto(projeto_id));
create policy contatos_editar on public.contatos_whatsapp for update to authenticated
  using (public.pode_editar_projeto(projeto_id)) with check (public.pode_editar_projeto(projeto_id));
create policy contatos_excluir on public.contatos_whatsapp for delete to authenticated using (public.pode_editar_projeto(projeto_id));

-- Fontes e integrações: qualquer usuário ativo vê; só o administrador inclui, altera e exclui.
create policy fontes_ver on public.fontes for select to authenticated using (public.usuario_ativo());
create policy fontes_criar on public.fontes for insert to authenticated with check (public.eh_admin());
create policy fontes_editar on public.fontes for update to authenticated using (public.eh_admin()) with check (public.eh_admin());
create policy fontes_excluir on public.fontes for delete to authenticated using (public.eh_admin());

-- Preferências: cada um só as suas.
create policy preferencias_proprias on public.preferencias for all to authenticated
  using (usuario_id = auth.uid()) with check (usuario_id = auth.uid());

-- Registro de atividades: só leitura. O administrador vê tudo; os demais, o que é dos seus projetos ou feito por eles.
create policy atividades_ver on public.atividades for select to authenticated
  using (public.eh_admin() or usuario_id = auth.uid() or (projeto_id is not null and public.pode_ver_projeto(projeto_id)));

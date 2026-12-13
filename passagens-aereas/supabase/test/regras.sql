-- Testes das regras de acesso, dos gatilhos e das restrições.
-- Rodam num banco com migrations (+ shim local) e dados iniciais. Qualquer falha interrompe com "FALHOU".
\set ON_ERROR_STOP 1
\set QUIET 1
\set A '''aaaaaaaa-0000-4000-8000-000000000001'''
\set B '''bbbbbbbb-0000-4000-8000-000000000002'''
\set C '''cccccccc-0000-4000-8000-000000000003'''
\set D '''dddddddd-0000-4000-8000-000000000004'''
\set P '''7a0e5d1c-3b2f-4c8a-9e61-2d4f8b0c5a01'''

-- ───────── 1. Primeira conta vira administradora e dona do projeto ─────────
insert into auth.users (id, email, raw_user_meta_data) values (:A, 'Ana@Teste.dev', '{"nome":"Ana Admin"}');
do $$ begin
  if (select papel from perfis where id = 'aaaaaaaa-0000-4000-8000-000000000001') <> 'admin' then raise exception 'FALHOU 1a: primeira conta não é admin'; end if;
  if (select email from perfis where id = 'aaaaaaaa-0000-4000-8000-000000000001') <> 'ana@teste.dev' then raise exception 'FALHOU 1b: e-mail não ficou em minúsculas'; end if;
  if (select papel from projeto_membros where usuario_id = 'aaaaaaaa-0000-4000-8000-000000000001') <> 'dono' then raise exception 'FALHOU 1c: não virou dono'; end if;
  if not exists (select 1 from preferencias where usuario_id = 'aaaaaaaa-0000-4000-8000-000000000001') then raise exception 'FALHOU 1d: sem preferências'; end if;
  if not exists (select 1 from atividades where acao = 'conta') then raise exception 'FALHOU 1e: sem registro da conta'; end if;
end $$;

-- ───────── 2. Convites aplicados ao criar a conta ─────────
set request.jwt.claim.sub = :A;
set role authenticated;
insert into convites (email, projeto_id, papel_projeto) values ('bruno@teste.dev', :P, 'editor'), ('carla@teste.dev', :P, 'leitor');
do $$ begin
  begin
    insert into convites (email) values ('Maiusculo@teste.dev');
    raise exception 'FALHOU 2a: aceitou e-mail com maiúscula';
  exception when check_violation then null; end;
end $$;
reset role;
insert into auth.users (id, email) values (:B, 'bruno@teste.dev'), (:C, 'carla@teste.dev'), (:D, 'davi@teste.dev');
do $$ begin
  if (select papel from projeto_membros where usuario_id = 'bbbbbbbb-0000-4000-8000-000000000002') <> 'editor' then raise exception 'FALHOU 2b: convite de editor não aplicado'; end if;
  if (select papel from projeto_membros where usuario_id = 'cccccccc-0000-4000-8000-000000000003') <> 'leitor' then raise exception 'FALHOU 2c: convite de leitor não aplicado'; end if;
  if exists (select 1 from projeto_membros where usuario_id = 'dddddddd-0000-4000-8000-000000000004') then raise exception 'FALHOU 2d: conta sem convite ganhou acesso'; end if;
  if (select papel from perfis where id = 'dddddddd-0000-4000-8000-000000000004') <> 'usuario' then raise exception 'FALHOU 2e: conta sem convite virou admin'; end if;
  if (select count(*) from convites where usado_em is null) <> 0 then raise exception 'FALHOU 2f: convite não marcado como usado'; end if;
  if (select nome from perfis where id = 'bbbbbbbb-0000-4000-8000-000000000002') <> 'bruno' then raise exception 'FALHOU 2g: nome padrão'; end if;
end $$;

-- ───────── 3. Conta sem acesso (Davi) ─────────
set request.jwt.claim.sub = :D;
set role authenticated;
do $$ begin
  if (select count(*) from projetos) <> 0 then raise exception 'FALHOU 3a: viu projeto sem acesso'; end if;
  if (select count(*) from perfis) <> 1 then raise exception 'FALHOU 3b: viu outros perfis'; end if;
  if (select count(*) from fontes) < 40 then raise exception 'FALHOU 3c: não viu as fontes'; end if;
  begin
    insert into contatos_whatsapp (projeto_id, nome, telefone) values ('7a0e5d1c-3b2f-4c8a-9e61-2d4f8b0c5a01', 'X', '+5582900000000');
    raise exception 'FALHOU 3d: incluiu contato sem acesso';
  exception when insufficient_privilege then null; end;
  begin
    insert into projeto_membros (projeto_id, usuario_id, papel) values ('7a0e5d1c-3b2f-4c8a-9e61-2d4f8b0c5a01', 'dddddddd-0000-4000-8000-000000000004', 'dono');
    raise exception 'FALHOU 3e: deu acesso a si mesmo';
  exception when insufficient_privilege then null; end;
  update perfis set papel = 'admin' where id = 'dddddddd-0000-4000-8000-000000000004';
  if (select papel from perfis where id = 'dddddddd-0000-4000-8000-000000000004') <> 'usuario' then raise exception 'FALHOU 3f: virou admin sozinho'; end if;
end $$;
reset role;

-- ───────── 4. Editor (Bruno) ─────────
set request.jwt.claim.sub = :B;
set role authenticated;
insert into contatos_whatsapp (projeto_id, nome, telefone) values (:P, 'Contato Teste', '+5582900000001');
do $$ begin
  if (select count(*) from projetos) <> 1 then raise exception 'FALHOU 4a: editor não viu o projeto'; end if;
  if (select count(*) from perfis) <> 3 then raise exception 'FALHOU 4b: editor deveria ver os 3 colegas de projeto (com ele)'; end if;
  begin
    insert into contatos_whatsapp (projeto_id, nome, telefone) values ('7a0e5d1c-3b2f-4c8a-9e61-2d4f8b0c5a01', 'Sem mais', '82999990000');
    raise exception 'FALHOU 4c: aceitou telefone fora do formato internacional';
  exception when check_violation then null; end;
  begin
    insert into contatos_whatsapp (projeto_id, nome, telefone) values ('7a0e5d1c-3b2f-4c8a-9e61-2d4f8b0c5a01', 'Repetido', '+5582900000001');
    raise exception 'FALHOU 4d: aceitou telefone repetido';
  exception when unique_violation then null; end;
  update contatos_whatsapp set consentimento_em = now() where telefone = '+5582900000001';
  begin
    update projeto_membros set papel = 'dono' where usuario_id = 'bbbbbbbb-0000-4000-8000-000000000002';
    if found then raise exception 'FALHOU 4e: editor mudou a própria permissão'; end if;
  end;
  update fontes set habilitada = true where id = 'duffel';
  if found then raise exception 'FALHOU 4f: editor alterou fonte'; end if;
  begin
    insert into convites (email, projeto_id, papel_projeto) values ('x@teste.dev', '7a0e5d1c-3b2f-4c8a-9e61-2d4f8b0c5a01', 'leitor');
    raise exception 'FALHOU 4g: editor convidou';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

-- ───────── 5. Leitora (Carla) ─────────
set request.jwt.claim.sub = :C;
set role authenticated;
do $$ begin
  if (select count(*) from contatos_whatsapp) <> 1 then raise exception 'FALHOU 5a: leitora não viu o contato'; end if;
  begin
    insert into contatos_whatsapp (projeto_id, nome, telefone) values ('7a0e5d1c-3b2f-4c8a-9e61-2d4f8b0c5a01', 'Não pode', '+5582900000002');
    raise exception 'FALHOU 5b: leitora incluiu contato';
  exception when insufficient_privilege then null; end;
  update contatos_whatsapp set nome = 'Mudado';
  if found then raise exception 'FALHOU 5c: leitora alterou contato'; end if;
  delete from contatos_whatsapp;
  if found then raise exception 'FALHOU 5d: leitora excluiu contato'; end if;
  if not exists (select 1 from atividades where detalhe like 'Consentimento registrado%') then raise exception 'FALHOU 5e: leitora não viu as atividades do projeto'; end if;
  update perfis set nome = 'Carla Leitora' where id = 'cccccccc-0000-4000-8000-000000000003';
  if (select nome from perfis where id = 'cccccccc-0000-4000-8000-000000000003') <> 'Carla Leitora' then raise exception 'FALHOU 5f: não mudou o próprio nome'; end if;
  update perfis set nome = 'Invasão' where id = 'aaaaaaaa-0000-4000-8000-000000000001';
  if found then raise exception 'FALHOU 5g: mudou o nome de outra pessoa'; end if;
  update preferencias set origem_padrao = 'REC';
  if (select count(*) from preferencias) <> 1 then raise exception 'FALHOU 5h: viu preferências de outros'; end if;
end $$;
reset role;

-- ───────── 6. Administradora (Ana) ─────────
set request.jwt.claim.sub = :A;
set role authenticated;
update fontes set habilitada = true where id = 'duffel';
insert into fontes (id, nome, categoria) values ('nova-fonte', 'Nova fonte', 'comparador');
delete from fontes where id = 'nova-fonte';
do $$ begin
  if (select count(*) from perfis) <> 4 then raise exception 'FALHOU 6a: admin não viu todos'; end if;
  if (select count(*) from atividades where acao = 'fonte') <> 3 then raise exception 'FALHOU 6b: alterações de fontes não registradas'; end if;
  begin
    update perfis set papel = 'usuario' where id = 'aaaaaaaa-0000-4000-8000-000000000001';
    raise exception 'FALHOU 6c: ficou sem administrador';
  exception when raise_exception then
    if sqlerrm not like 'É preciso manter%' then raise; end if;
  end;
  update perfis set ativo = false where id = 'cccccccc-0000-4000-8000-000000000003';
  update perfis set email = 'trocado@teste.dev' where id = 'bbbbbbbb-0000-4000-8000-000000000002';
  if (select email from perfis where id = 'bbbbbbbb-0000-4000-8000-000000000002') <> 'bruno@teste.dev' then raise exception 'FALHOU 6d: e-mail alterado pela tabela'; end if;
  insert into projeto_membros (projeto_id, usuario_id, papel) values ('7a0e5d1c-3b2f-4c8a-9e61-2d4f8b0c5a01', 'dddddddd-0000-4000-8000-000000000004', 'leitor');
  update perfis set papel = 'admin' where id = 'bbbbbbbb-0000-4000-8000-000000000002';
  if not exists (select 1 from atividades where detalhe = 'Perfil de bruno: administrador') then raise exception 'FALHOU 6e: promoção não registrada'; end if;
end $$;
reset role;

-- ───────── 6b. Convite para quem já tem conta vale na hora ─────────
set request.jwt.claim.sub = :A;
set role authenticated;
insert into convites (email, projeto_id, papel_projeto) values ('davi@teste.dev', :P, 'editor');
do $$ begin
  if (select papel from projeto_membros where usuario_id = 'dddddddd-0000-4000-8000-000000000004') <> 'editor' then raise exception 'FALHOU 6f: convite de conta existente não aplicado'; end if;
  if exists (select 1 from convites where email = 'davi@teste.dev' and usado_em is null) then raise exception 'FALHOU 6g: convite ficou pendente'; end if;
end $$;
reset role;

-- ───────── 7. Conta desativada perde o acesso ─────────
set request.jwt.claim.sub = :C;
set role authenticated;
do $$ begin
  if (select count(*) from projetos) <> 0 then raise exception 'FALHOU 7a: desativada ainda vê o projeto'; end if;
  if (select count(*) from contatos_whatsapp) <> 0 then raise exception 'FALHOU 7b: desativada ainda vê contatos'; end if;
  if (select count(*) from fontes) <> 0 then raise exception 'FALHOU 7c: desativada ainda vê fontes'; end if;
end $$;
reset role;

-- ───────── 8. Com dois administradores, um pode deixar de ser ─────────
set request.jwt.claim.sub = :A;
set role authenticated;
update perfis set papel = 'usuario' where id = 'aaaaaaaa-0000-4000-8000-000000000001';
reset role;
do $$ begin
  if (select papel from perfis where id = 'aaaaaaaa-0000-4000-8000-000000000001') <> 'usuario' then raise exception 'FALHOU 8a: não deixou de ser admin'; end if;
end $$;

-- ───────── 9. Visitante sem login não vê nada ─────────
set role anon;
do $$ begin
  perform 1 from projetos;
  raise exception 'FALHOU 9a: visitante leu projetos';
exception when insufficient_privilege then null; end $$;
reset role;

-- ───────── 10. Excluir o projeto leva junto contatos e permissões ─────────
delete from projetos where id = :P;
do $$ begin
  if exists (select 1 from contatos_whatsapp) or exists (select 1 from projeto_membros) then raise exception 'FALHOU 10a: sobrou dado do projeto'; end if;
end $$;

\echo 'Regras de acesso: todos os testes passaram.'

-- Testes das regras de acesso, dos gatilhos e das restrições (acesso único de Lucas e Amanda).
-- Rodam num banco com migrations (+ shim local) e dados iniciais. Qualquer falha interrompe com "FALHOU".
\set ON_ERROR_STOP 1
\set QUIET 1
\set A '''aaaaaaaa-0000-4000-8000-000000000001'''
\set B '''bbbbbbbb-0000-4000-8000-000000000002'''
\set X '''cccccccc-0000-4000-8000-000000000003'''

-- Duas contas autorizadas e uma de fora
insert into emails_autorizados (email) values ('lucas@teste.dev'), ('amanda@teste.dev');
insert into auth.users (id, email, raw_user_meta_data) values
  (:A, 'Lucas@Teste.dev', '{"nome":"Lucas"}'), (:B, 'amanda@teste.dev', '{}'), (:X, 'intruso@teste.dev', '{}');
do $$ begin
  if (select count(*) from perfis) <> 3 or (select count(*) from preferencias) <> 3 then raise exception 'FALHOU 1a: perfis e preferências não criados'; end if;
  if (select email from perfis where nome = 'Lucas') <> 'lucas@teste.dev' then raise exception 'FALHOU 1b: e-mail não ficou em minúsculas'; end if;
end $$;

-- ───────── Conta de fora não vê nada ─────────
set request.jwt.claim.sub = :X;
set role authenticated;
do $$ begin
  if (select count(*) from fontes) <> 0 or (select count(*) from projetos) <> 0 or (select count(*) from configuracoes) <> 0 then raise exception 'FALHOU 2a: conta não autorizada viu dados'; end if;
  if (select count(*) from perfis) <> 1 then raise exception 'FALHOU 2b: deveria ver só o próprio perfil'; end if;
  begin
    insert into contatos_whatsapp (nome, telefone) values ('X', '+5582900000000');
    raise exception 'FALHOU 2c: incluiu contato sem acesso';
  exception when insufficient_privilege then null; end;
  begin
    insert into emails_autorizados (email) values ('intruso@teste.dev');
    raise exception 'FALHOU 2d: se autorizou sozinho';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

-- ───────── Lucas: acesso completo ─────────
set request.jwt.claim.sub = :A;
set role authenticated;
insert into contatos_whatsapp (nome, telefone) values ('Lucas Werner', '+5582900000001');
insert into tarefas (nome, parametros, criterios, destinatarios)
  values ('Férias de janeiro', '{"modalidade":"exploratoria","origens":["MCZ"],"destinos":[],"adultos":2}', '{"quedaPct":5}',
          array[(select id from contatos_whatsapp limit 1)]);
update tarefas set status = 'pausada';
update fontes set habilitada = false where id = 'travelpayouts';
insert into favoritos (tipo, titulo) values ('destino', 'Buenos Aires');
update configuracoes set valor = '200' where chave = 'limite_tempo_real_mes';
do $$ begin
  if (select count(*) from fontes) < 44 then raise exception 'FALHOU 3a: não viu as fontes'; end if;
  if (select string_agg(detalhe, ' | ' order by id) from atividades) <> 'Contato do WhatsApp incluído: Lucas Werner | Tarefa criada: Férias de janeiro | Tarefa pausada: Férias de janeiro | Fonte desabilitada: Aviasales (Travelpayouts)'
    then raise exception 'FALHOU 3b: registro de atividades: %', (select string_agg(detalhe, ' | ' order by id) from atividades); end if;
  begin
    insert into contatos_whatsapp (nome, telefone) values ('Sem formato', '82999990000');
    raise exception 'FALHOU 3c: aceitou telefone fora do formato';
  exception when check_violation then null; end;
  begin
    insert into tarefas (nome, parametros, frequencia) values ('X', '{}', 'a cada minuto');
    raise exception 'FALHOU 3d: aceitou frequência inválida';
  exception when check_violation then null; end;
  begin
    insert into tarefas (nome, parametros, inicio, fim) values ('X', '{}', '2027-02-01', '2027-01-01');
    raise exception 'FALHOU 3e: aceitou fim antes do início';
  exception when check_violation then null; end;
  begin
    insert into pesquisas (modalidade, parametros) values ('tradicional', '{}');
    raise exception 'FALHOU 3f: app gravou pesquisa direto (só o servidor grava)';
  exception when insufficient_privilege then null; end;
  begin
    insert into mensagens (telefone, conteudo) values ('+5582900000001', 'x');
    raise exception 'FALHOU 3g: app gravou mensagem direto';
  exception when insufficient_privilege then null; end;
  update perfis set email = 'outro@teste.dev', nome = 'Lucas W.' where id = 'aaaaaaaa-0000-4000-8000-000000000001';
  if (select email from perfis where id = 'aaaaaaaa-0000-4000-8000-000000000001') <> 'lucas@teste.dev' then raise exception 'FALHOU 3h: trocou o e-mail pela tabela'; end if;
  update perfis set nome = 'Invasão' where id = 'bbbbbbbb-0000-4000-8000-000000000002';
  if found then raise exception 'FALHOU 3i: alterou o perfil da Amanda'; end if;
end $$;
reset role;

-- ───────── Servidor (chave de serviço) grava pesquisa, histórico, execução, alerta, mensagem e uso ─────────
insert into pesquisas (id, modalidade, parametros, total, tarefa_id) values ('11111111-0000-4000-8000-000000000001', 'exploratoria', '{}', 1, (select id from tarefas limit 1));
insert into ofertas (pesquisa_id, origem, destino, ida, volta, preco_por_pessoa, fonte, tipo_preco, nacional, dados)
  values ('11111111-0000-4000-8000-000000000001', 'MCZ', 'REC', '2027-01-10', '2027-01-17', 650, 'travelpayouts', 'cache_48h', true, '{}');
insert into historico_precos (chave_rota, origem, destino, ida, fonte, preco_por_pessoa, tarefa_id) values ('MCZ-REC-periodo-2', 'MCZ', 'REC', '2027-01-10', 'travelpayouts', 650, (select id from tarefas limit 1));
insert into execucoes (id, tarefa_id, ofertas, alertas) values ('22222222-0000-4000-8000-000000000001', (select id from tarefas limit 1), 1, 1);
insert into alertas (tarefa_id, execucao_id, tipo, chave, titulo, oferta) values ((select id from tarefas limit 1), '22222222-0000-4000-8000-000000000001', 'menor_preco', 'k', 'Menor preço', '{}');
insert into mensagens (alerta_id, contato_id, telefone, conteudo, wamid) values ((select id from alertas limit 1), (select id from contatos_whatsapp limit 1), '+5582900000001', 'oi', 'wamid.1');
select registrar_uso('google_flights', 800, true, 0) \g /dev/null
select registrar_uso('google_flights', 1200, false, 0) \g /dev/null
do $$ begin
  if (select consultas from uso_integracoes where fonte = 'google_flights') <> 2 or (select erros from uso_integracoes where fonte = 'google_flights') <> 1 then raise exception 'FALHOU 4a: uso não somado'; end if;
  begin
    insert into mensagens (telefone, conteudo, wamid) values ('+5582900000001', 'repetida', 'wamid.1');
    raise exception 'FALHOU 4b: aceitou wamid repetido';
  exception when unique_violation then null; end;
end $$;

-- ───────── Amanda vê tudo o que foi gravado ─────────
set request.jwt.claim.sub = :B;
set role authenticated;
do $$ begin
  if (select count(*) from ofertas) <> 1 or (select count(*) from alertas) <> 1 or (select count(*) from mensagens) <> 1 or (select count(*) from historico_precos) <> 1 then raise exception 'FALHOU 5a: Amanda não viu os dados do servidor'; end if;
  if (select count(*) from perfis) <> 3 then raise exception 'FALHOU 5b: com acesso, vê os perfis'; end if;
  if (select count(*) from preferencias) <> 1 then raise exception 'FALHOU 5c: viu preferências de outra pessoa'; end if;
  update tarefas set status = 'ativa';
  if not found then raise exception 'FALHOU 5d: Amanda não conseguiu reativar a tarefa'; end if;
end $$;
reset role;

-- ───────── Visitante sem login ─────────
set role anon;
do $$ begin
  perform 1 from tarefas;
  raise exception 'FALHOU 6a: visitante leu tarefas';
exception when insufficient_privilege then null; end $$;
reset role;

-- ───────── Excluir a tarefa leva execuções e alertas; histórico e mensagens ficam ─────────
delete from tarefas;
do $$ begin
  if exists (select 1 from execucoes) or exists (select 1 from alertas) then raise exception 'FALHOU 7a: sobrou execução ou alerta'; end if;
  if (select count(*) from historico_precos where tarefa_id is null) <> 1 or (select count(*) from mensagens where alerta_id is null) <> 1 then raise exception 'FALHOU 7b: histórico ou mensagem apagados'; end if;
end $$;

-- Tirar o e-mail da lista corta o acesso
delete from emails_autorizados where email = 'amanda@teste.dev';
set request.jwt.claim.sub = :B;
set role authenticated;
do $$ begin
  if (select count(*) from fontes) <> 0 then raise exception 'FALHOU 8a: sem autorização ainda vê dados'; end if;
end $$;
reset role;

\echo 'Regras de acesso: todos os testes passaram.'

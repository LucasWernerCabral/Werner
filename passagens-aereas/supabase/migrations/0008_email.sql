-- Alertas por e-mail (15/12/2026): a conta do WhatsApp na Meta está sem forma de pagamento,
-- então os alertas passam a sair pelo Gmail do Lucas (programa do Google Apps Script, sem custo).

-- E-mail de cada contato (vazio = só WhatsApp)
alter table public.contatos_whatsapp
  add column email text not null default ''
  check (email = '' or (length(email) <= 200 and email ~* '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'));
comment on column public.contatos_whatsapp.email is 'E-mail para os alertas. Vazio: o contato não recebe por e-mail.';

-- Canal de cada mensagem
alter table public.mensagens
  add column canal text not null default 'whatsapp' check (canal in ('whatsapp', 'email')),
  add column email text not null default '';
alter table public.mensagens alter column telefone set default '';

-- Canais ligados (Configurações)
insert into public.configuracoes (chave, valor) values
  ('canal_whatsapp', 'true'),
  ('canal_email', 'true')
on conflict (chave) do nothing;

-- Fonte "E-mail (Gmail)" na lista de integrações
insert into public.fontes (id, nome, categoria, observacao, ordem, habilitada, limite_mensal) values
  ('email-gmail', 'E-mail (Gmail do Lucas)', 'mensagens', 'Programa do Google Apps Script na conta do Lucas: envia pelo Gmail, sem custo, até 100 e-mails por dia.', 81, true, 3000)
on conflict (id) do nothing;

-- O endereço do programa de e-mail fica na tabela segredos (chave 'email_url'), só para o servidor.

-- Dados iniciais: a lista de fontes do item 3, mais os serviços escolhidos no item 24.1.
-- Não há e-mails, contatos nem chaves aqui: o repositório é público.

insert into public.fontes (id, nome, categoria, observacao, ordem) values
  -- 3.1 Comparadores
  ('google-flights-site', 'Google Flights', 'comparador', 'Consultado pela SerpApi (ver Provedores de dados).', 10),
  ('skyscanner', 'Skyscanner', 'comparador', '', 11),
  ('kayak', 'Kayak', 'comparador', '', 12),
  ('momondo', 'Momondo', 'comparador', '', 13),
  ('trabber', 'Trabber', 'comparador', '', 14),
  -- 3.2 Agências e plataformas de venda
  ('decolar', 'Decolar', 'agencia', '', 20),
  ('expedia', 'Expedia', 'agencia', '', 21),
  ('booking', 'Booking.com', 'agencia', '', 22),
  ('trip-com', 'Trip.com', 'agencia', '', 23),
  ('viajanet', 'Viajanet', 'agencia', '', 24),
  ('submarino-viagens', 'Submarino Viagens', 'agencia', 'Verificar se está operando (item 3.2).', 25),
  -- 3.3 Companhias nacionais
  ('latam', 'LATAM', 'cia_nacional', '', 30),
  ('gol', 'GOL', 'cia_nacional', '', 31),
  ('azul', 'Azul', 'cia_nacional', '', 32),
  -- 3.4 Companhias internacionais
  ('tap', 'TAP Air Portugal', 'cia_internacional', '', 40),
  ('air-france', 'Air France', 'cia_internacional', '', 41),
  ('klm', 'KLM', 'cia_internacional', '', 42),
  ('lufthansa', 'Lufthansa', 'cia_internacional', '', 43),
  ('iberia', 'Iberia', 'cia_internacional', '', 44),
  ('british-airways', 'British Airways', 'cia_internacional', '', 45),
  ('american-airlines', 'American Airlines', 'cia_internacional', '', 46),
  ('united', 'United Airlines', 'cia_internacional', '', 47),
  ('delta', 'Delta Air Lines', 'cia_internacional', '', 48),
  ('emirates', 'Emirates', 'cia_internacional', '', 49),
  ('qatar', 'Qatar Airways', 'cia_internacional', '', 50),
  ('turkish', 'Turkish Airlines', 'cia_internacional', '', 51),
  ('copa', 'Copa Airlines', 'cia_internacional', '', 52),
  ('avianca', 'Avianca', 'cia_internacional', '', 53),
  ('aerolineas', 'Aerolíneas Argentinas', 'cia_internacional', '', 54),
  ('air-europa', 'Air Europa', 'cia_internacional', '', 55),
  -- 3.5 Low-cost
  ('ryanair', 'Ryanair', 'low_cost', '', 60),
  ('easyjet', 'easyJet', 'low_cost', '', 61),
  ('wizz-air', 'Wizz Air', 'low_cost', '', 62),
  ('vueling', 'Vueling', 'low_cost', '', 63),
  ('jetsmart', 'JetSMART', 'low_cost', '', 64),
  ('sky-airline', 'SKY Airline', 'low_cost', '', 65),
  ('flybondi', 'Flybondi', 'low_cost', '', 66),
  ('transavia', 'Transavia', 'low_cost', '', 67),
  -- 24.1 Provedores de dados de voos
  ('travelpayouts', 'Aviasales (Travelpayouts)', 'provedor_dados', 'Preços vistos por outros viajantes nas últimas 48 h. Usado no Explorador, no calendário e nas datas flexíveis. Grátis.', 68),
  ('google-flights', 'Google Flights (SerpApi)', 'provedor_dados', 'Preço em tempo real para rota e datas. Plano grátis com 250 consultas por mês.', 69),
  ('duffel', 'Duffel', 'provedor_dados', 'Alternativa em tempo real (cerca de US$ 0,005 por pesquisa). Não usada.', 70),
  ('amadeus', 'Amadeus', 'provedor_dados', 'Portal Self-Service encerrado em 17/07/2026; hoje só por contrato Enterprise. Não usada.', 71),
  -- 13 e 15 Mensagens e IA
  ('whatsapp-cloud', 'WhatsApp Business Cloud API', 'mensagens', 'API oficial da Meta, com o número de teste (grátis para até 5 números).', 80),
  ('email-gmail', 'E-mail (Gmail do Lucas)', 'mensagens', 'Programa do Google Apps Script na conta do Lucas: envia pelo Gmail, sem custo, até 100 e-mails por dia.', 81),
  ('ia-linguagem', 'Interpretador de frases', 'ia', 'Entende pesquisas escritas como conversa por regras fixas, sem custo de IA.', 90)
on conflict (id) do nothing;

update public.fontes set habilitada = true, limite_mensal = case id when 'google-flights' then 250 else null end
where id in ('travelpayouts', 'google-flights', 'whatsapp-cloud', 'email-gmail', 'ia-linguagem');

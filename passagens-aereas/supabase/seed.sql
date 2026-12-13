-- Dados iniciais: o projeto e a lista de fontes do item 3 (mais os serviços do item 24.1).
-- Não há contatos nem usuários aqui: o repositório é público. Os contatos são cadastrados pelo app.

insert into public.projetos (id, slug, nome, descricao) values
  ('7a0e5d1c-3b2f-4c8a-9e61-2d4f8b0c5a01', 'passagens-aereas', 'Passagens Aéreas Inteligente',
   'Central de pesquisa, comparação e monitoramento de passagens aéreas com alertas no WhatsApp')
on conflict (id) do nothing;

insert into public.fontes (id, nome, categoria, observacao, ordem) values
  -- 3.1 Comparadores
  ('google-flights', 'Google Flights', 'comparador', 'Sem API pública; avaliar acesso por provedor autorizado.', 10),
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
  ('duffel', 'Duffel', 'provedor_dados', 'Provedor citado no item 24.1; comparar cobertura e custo por consulta na Fase 2.', 70),
  ('amadeus', 'Amadeus', 'provedor_dados', 'Portal Self-Service encerrado em 17/07/2026; hoje só por contrato Enterprise.', 71),
  -- 13 e 15 Mensagens e IA
  ('whatsapp-cloud', 'WhatsApp Business Cloud API', 'mensagens', 'API oficial da Meta (item 13). Configurada na Fase 5.', 80),
  ('ia-linguagem', 'API de modelos de linguagem', 'ia', 'Pesquisa por linguagem natural e análises (item 15). Configurada na Fase 6.', 90)
on conflict (id) do nothing;

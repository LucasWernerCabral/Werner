-- Novo tipo de preço: menor preço sugerido pelo Google Explore (datas escolhidas pelo Google).
alter table public.ofertas drop constraint if exists ofertas_tipo_preco_check;
alter table public.ofertas add constraint ofertas_tipo_preco_check check (tipo_preco in ('tempo_real', 'sugestao_google', 'cache_48h', 'simulado'));

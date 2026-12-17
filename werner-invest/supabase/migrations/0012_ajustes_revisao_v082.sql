-- =====================================================================================
-- 0012 — Ajustes da validação da v0.8.2 (ChatGPT, 17/12/2026). Implementação: Claude.
-- =====================================================================================

-- ETF de renda fixa: alíquotas do regime 25/20/15% (22,5% não se aplica); situação "divergente"
-- para retenção que não bate com o documento (fica em conferência).
alter table public.retencoes_etf_rf drop constraint if exists retencoes_etf_rf_aliquota_check;
alter table public.retencoes_etf_rf add constraint retencoes_etf_rf_aliquota_check check (aliquota is null or aliquota in (15, 20, 25));
alter table public.retencoes_etf_rf drop constraint if exists retencoes_etf_rf_situacao_check;
alter table public.retencoes_etf_rf add constraint retencoes_etf_rf_situacao_check check (situacao in ('confirmado', 'pendente', 'divergente'));

-- Unit: classificação oficial informada no cadastro (null = não informado; o app usa o código só como indício).
alter table public.ativos add column if not exists unit boolean;
alter table public.ativos drop constraint if exists ativos_unit_so_acao;
alter table public.ativos add constraint ativos_unit_so_acao check (unit is null or tipo_ativo = 'acao' or unit = false);

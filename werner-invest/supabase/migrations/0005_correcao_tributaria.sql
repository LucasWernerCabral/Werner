-- Werner Invest · Migração 0005 · Correção tributária (v0.4.1)
-- Implementação: Claude · Especificação técnica e revisão conceitual: ChatGPT (revisão da v0.4.0, 16/12/2026)
-- Depende de 0001–0004. Numeração: a v0.5.0 seguirá com 0006 (eventos corporativos) e 0007 (transferências).
--
-- 1. Dividendos (Lei 9.250/1995, art. 6º-A, incluído pela Lei 15.270/2025): acima de R$ 50 mil no mês,
--    pagos pela mesma pessoa jurídica à mesma pessoa física, a retenção de 10% incide sobre o TOTAL,
--    recalculada a cada pagamento do mês (§2º). Exceções do §3º (resultados até 2025, distribuição
--    aprovada até 31/12/2025 e paga nos termos originais) ficam fora.
-- 2. A pessoa jurídica pagadora é identificada por CNPJ validado (numérico ou alfanumérico). Nunca pelo
--    prefixo do código de negociação (D-026 não aprovada).
-- 3. FII: 20% com redação da Lei 9.779/1999 conferida; isenção com as condições completas. As duas
--    regras continuam sem aplicação automática.

-- ---------- Forma de incidência do limite mensal ----------
alter table public.aliquotas_ir_proventos
  add column if not exists incidencia_limite text
    check (incidencia_limite in ('total_quando_excede', 'excedente'));

update public.aliquotas_ir_proventos set
  incidencia_limite = 'total_quando_excede',
  fundamento = 'Lei 9.250/1995, art. 6º-A (incluído pela Lei 15.270/2025)',
  condicoes = 'Se os dividendos pagos pela mesma pessoa jurídica à mesma pessoa física passarem de R$ 50 mil no mês, retenção de 10% sobre o total do mês, sem deduções (§1º), recalculada a cada novo pagamento (§2º). Não entram os lucros de resultados apurados até 2025, com distribuição aprovada até 31/12/2025 e paga nos termos originais (§3º). Soma todas as instituições e carteiras do titular.',
  validado_em = date '2026-12-16'
where tipo_provento = 'dividendo' and vigencia_inicio = date '2026-01-01';

update public.aliquotas_ir_proventos set
  fundamento = 'Lei 8.668/1993, art. 17 (redação da Lei 9.779/1999)',
  condicoes = 'Retenção de 20% quando o rendimento não cumprir as condições de isenção da Lei 11.033/2004, art. 3º.',
  fonte_oficial = 'https://www.planalto.gov.br/ccivil_03/leis/l8668.htm',
  validado_em = date '2026-12-16',
  aplicacao_automatica = false
where tipo_provento = 'rendimento_fii' and aliquota = 20;

update public.aliquotas_ir_proventos set
  fundamento = 'Lei 11.033/2004, art. 3º, III e §1º, I a III (redação da Lei 14.754/2023)',
  condicoes = 'Isenção só para pessoa física e somente se, todas ao mesmo tempo: (1) cotas negociadas exclusivamente em bolsa ou balcão organizado; (2) fundo com no mínimo 100 cotistas, observados os prazos legais de enquadramento; (3) o cotista tem menos de 10% das cotas; (4) e não tem direito a mais de 10% dos rendimentos; (5) o conjunto de pessoas físicas ligadas tem menos de 30% das cotas; (6) e não tem direito a mais de 30% dos rendimentos. Conferir o informe do fundo.',
  validado_em = date '2026-12-16',
  aplicacao_automatica = false
where tipo_provento = 'rendimento_fii' and aliquota = 0;

-- ---------- CNPJ (numérico ou alfanumérico, IN RFB 2.229/2024) ----------
create or replace function public.cnpj_valido(p text) returns boolean
language plpgsql immutable as $$
declare
  c text := upper(coalesce(p, ''));
  pesos1 int[] := array[5,4,3,2,9,8,7,6,5,4,3,2];
  pesos2 int[] := array[6,5,4,3,2,9,8,7,6,5,4,3,2];
  s int; d1 int; d2 int; i int;
begin
  if c !~ '^[0-9A-Z]{12}[0-9]{2}$' or c ~ '^(.)\1{13}$' then return false; end if;
  s := 0;
  for i in 1..12 loop s := s + (ascii(substr(c, i, 1)) - 48) * pesos1[i]; end loop;
  d1 := case when s % 11 < 2 then 0 else 11 - s % 11 end;
  s := 0;
  for i in 1..13 loop
    s := s + (case when i = 13 then d1 else ascii(substr(c, i, 1)) - 48 end) * pesos2[i];
  end loop;
  d2 := case when s % 11 < 2 then 0 else 11 - s % 11 end;
  return substr(c, 13, 1)::int = d1 and substr(c, 14, 1)::int = d2;
end $$;

alter table public.proventos
  add column if not exists cnpj_pagador text
    constraint cnpj_pagador_valido check (cnpj_pagador is null or public.cnpj_valido(cnpj_pagador)),
  -- §3º do art. 6º-A: null = não informado; true = dentro da exceção; false = sujeito à regra
  add column if not exists excecao_lucros_ate_2025 boolean;

comment on column public.proventos.cnpj_pagador is 'CNPJ da pessoa jurídica pagadora (14 caracteres, sem máscara). Base do limite mensal de dividendos.';
comment on column public.proventos.excecao_lucros_ate_2025 is 'Lei 9.250/1995, art. 6º-A, §3º. Null = não informado.';

create index if not exists proventos_cnpj_mes on public.proventos (cnpj_pagador, data_pagamento_prevista)
  where tipo_provento = 'dividendo' and cnpj_pagador is not null;

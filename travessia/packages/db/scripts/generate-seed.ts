/**
 * Gera seed/demo.sql a partir do seed compartilhado (mesmos dados do modo demonstração do app).
 * Uso: pnpm --filter @travessia/db seed:generate
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { seed } from '@travessia/shared/seed';

const here = dirname(fileURLToPath(import.meta.url));
const out = resolve(here, '../seed/demo.sql');

type Value = string | number | boolean | null | undefined | string[] | object;

function lit(v: Value): string {
  if (v === null || v === undefined) return 'null';
  if (typeof v === 'number') return Number.isFinite(v) ? String(v) : 'null';
  if (typeof v === 'boolean') return v ? 'true' : 'false';
  if (Array.isArray(v) && v.every((x) => typeof x === 'string')) {
    return `array[${v.map((x) => lit(x)).join(', ')}]::text[]`;
  }
  if (typeof v === 'object') return `${lit(JSON.stringify(v))}::jsonb`;
  return `'${String(v).replace(/'/g, "''")}'`;
}

function insert(table: string, rows: Record<string, Value>[]): string {
  if (!rows.length) return '';
  const cols = Object.keys(rows[0] as object);
  const values = rows.map((r) => `  (${cols.map((c) => lit(r[c])).join(', ')})`).join(',\n');
  return `insert into ${table} (${cols.join(', ')}) values\n${values};\n\n`;
}

let sql = `-- GERADO AUTOMATICAMENTE por scripts/generate-seed.ts — não edite à mão.
-- DADOS DEMONSTRATIVOS: cidades reais; empresas, preços, taxas e propostas fictícios.
begin;

`;

sql += insert('countries', seed.countries.map((c) => ({ code: c.code, name: c.name, currency: c.currency, flag: c.flag })));
sql += insert('cities', seed.cities.map((c) => ({
  id: c.id, country_code: c.countryCode, name: c.name, timezone: c.timezone, airport: c.airport, tagline: c.tagline,
  art: c.art, weekly_living_amount: c.weeklyLiving.amount, weekly_living_currency: c.weeklyLiving.currency, popular: c.popular,
})));
sql += insert('partners', seed.partners.map((p) => ({
  id: p.id, name: p.name, legal_name: p.legalName, tax_id: p.taxId, category: p.category, status: p.status,
  country: p.country, commission_bps: p.commissionBps,
})));
sql += insert('commission_agreements', seed.partners.map((p) => ({
  partner_id: p.id, category: p.category, commission_bps: p.commissionBps, valid_from: '2026-10-01',
})));
sql += insert('cancellation_policies', seed.policies.map((p) => ({ id: p.id, title: p.title, summary: p.summary, rules: p.rules })));
sql += insert('schools', seed.schools.map((s) => ({
  id: s.id, partner_id: s.partnerId, city_id: s.cityId, name: s.name, monogram: s.monogram, color: s.color,
  description: s.description, address: s.address, founded: s.founded, students_per_class: s.studentsPerClass,
  nationalities: s.nationalities, included: s.included, accreditations: s.accreditations, featured: s.featured, policy_id: s.policyId,
})));
sql += insert('courses', seed.courses.map((c) => ({
  id: c.id, school_id: c.schoolId, name: c.name, type: c.type, language: c.language, lessons_per_week: c.lessonsPerWeek,
  hours_per_week: c.hoursPerWeek, min_level: c.minLevel, min_weeks: c.minWeeks, max_weeks: c.maxWeeks, schedule: c.schedule,
  description: c.description, highlights: c.highlights, work_rights: c.workRights,
})));
sql += insert('course_prices', seed.courses.flatMap((c) => c.prices.map((b) => ({
  course_id: c.id, from_weeks: b.fromWeeks, to_weeks: b.toWeeks, weekly_amount: b.weekly.amount, currency: b.weekly.currency,
}))));
sql += insert('course_start_dates', seed.courses.flatMap((c) => c.startDates.map((d) => ({
  id: d.id, course_id: c.id, start_date: d.date, seats_total: d.seats,
}))));
sql += insert('accommodations', seed.accommodations.map((a) => ({
  id: a.id, school_id: a.schoolId, type: a.type, name: a.name, room: a.room, meals: a.meals,
  weekly_amount: a.weekly.amount, currency: a.weekly.currency, distance_min: a.distanceMin, placement_fee_amount: a.placementFee.amount,
})));
sql += insert('school_fees', seed.schoolFees.map((f) => ({
  id: f.id, school_id: f.schoolId, label: f.label, amount: f.amount.amount, currency: f.amount.currency, per: f.per, mandatory: f.mandatory,
})));
sql += insert('service_offers', seed.offers.map((o) => ({
  id: o.id, partner_id: o.partnerId, category: o.category, title: o.title, description: o.description, countries: o.countries,
  price_amount: o.price?.amount ?? null, price_currency: o.price?.currency ?? null, per: o.per ?? null,
  details: { ...(o.fx ? { fx: o.fx } : {}), ...(o.telecom ? { telecom: o.telecom } : {}) }, policy_id: o.policyId, active: o.active,
})));
sql += insert('lenders', seed.lenders.map((l) => ({
  partner_id: l.partnerId, name: l.name, rates: l.rates, min_installments: l.minInstallments, max_installments: l.maxInstallments,
  tac_brl: l.tacBRL, min_down_pct: l.minDownPct, max_amount_brl: l.maxAmountBRL, max_income_commitment: l.maxIncomeCommitment,
})));
sql += insert('airlines', seed.airlines.map((a) => ({
  code: a.code, name: a.name, partner_id: a.partnerId, accepts_miles: Boolean(a.programId),
  miles_program: seed.loyaltyPrograms.find((p) => p.id === a.programId)?.name ?? null,
})));
sql += insert('loyalty_programs', seed.loyaltyPrograms.map((p) => ({
  id: p.id, name: p.name, airline_code: p.airlineCode, partner_id: p.partnerId,
})));
sql += insert('airports', seed.airports.map((a) => ({ code: a.code, city: a.city, country: a.country, name: a.name })));
sql += insert('fx_reference_rates', Object.entries(seed.fxRates).map(([currency, rate]) => ({
  currency, rate, as_of: '2026-10-01T00:00:00Z', source: 'demonstrativo', is_demo: true,
})));

sql += 'commit;\n';

mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, sql);
console.log(`seed escrito em ${out} (${(sql.length / 1024).toFixed(0)} KB)`);

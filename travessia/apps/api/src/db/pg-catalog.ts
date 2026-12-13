/** Carrega o catálogo do Postgres para o formato do pacote shared, com cache curto. */
import { Catalog, type CatalogData, type CurrencyCode, type FxTable } from '@travessia/shared';
import { Database, json, num, opt } from './database';

type Row = Record<string, unknown>;
const str = (v: unknown) => String(v);
const arr = (v: unknown): string[] => (Array.isArray(v) ? v.map(String) : typeof v === 'string' ? v.replace(/^{|}$/g, '').split(',').filter(Boolean) : []);

export async function loadCatalogData(db: Database): Promise<CatalogData> {
  return db.asService(async (q) => {
    const all = async (sql: string) => (await q.query<Row>(sql)).rows;
    const [countries, cities, partners, policies, schools, courses, prices, starts, accommodations, fees, offers, lenders, airlines, airports, rates, programs] =
      await Promise.all([
        all(`select * from countries order by name`),
        all(`select * from cities order by name`),
        all(`select * from partners where deleted_at is null`),
        all(`select * from cancellation_policies`),
        all(`select *, included::text[] as included_t, accreditations::text[] as accreditations_t from schools where active and deleted_at is null order by name`),
        all(`select *, highlights::text[] as highlights_t, hours_per_week::float8 as hours_f from courses where active order by id`),
        all(`select * from course_prices where valid_to is null or valid_to >= current_date order by course_id, from_weeks`),
        all(`select id, course_id, to_char(start_date, 'YYYY-MM-DD') as date, seats_total from course_start_dates order by course_id, start_date`),
        all(`select * from accommodations where active order by id`),
        all(`select * from school_fees order by id`),
        all(`select *, countries::text[] as countries_t from service_offers order by id`),
        all(`select *, min_down_pct::float8 as min_down, max_income_commitment::float8 as max_commit from lenders`),
        all(`select * from airlines order by code`),
        all(`select * from airports order by code`),
        all(`select distinct on (currency) currency, rate::float8 as rate from fx_reference_rates order by currency, as_of desc`),
        all(`select * from loyalty_programs where active order by id`),
      ]);

    const fxRates = Object.fromEntries(rates.map((r) => [str(r.currency), num(r.rate)])) as FxTable;
    fxRates.BRL = 1;
    const money = (amount: unknown, currency: unknown) => ({ amount: num(amount), currency: str(currency) as CurrencyCode });

    return {
      fxRates,
      countries: countries.map((r) => ({ code: str(r.code), name: str(r.name), currency: str(r.currency) as CurrencyCode, flag: str(r.flag) })),
      cities: cities.map((r) => ({
        id: str(r.id),
        countryCode: str(r.country_code),
        name: str(r.name),
        timezone: str(r.timezone),
        airport: str(r.airport),
        tagline: str(r.tagline),
        art: json(r.art),
        weeklyLiving: money(r.weekly_living_amount, r.weekly_living_currency),
        popular: Boolean(r.popular),
      })),
      partners: partners.map((r) => ({
        id: str(r.id),
        name: str(r.name),
        legalName: str(r.legal_name),
        taxId: str(r.tax_id),
        category: r.category as CatalogData['partners'][number]['category'],
        status: r.status as CatalogData['partners'][number]['status'],
        country: str(r.country),
        commissionBps: num(r.commission_bps),
      })),
      policies: policies.map((r) => ({ id: str(r.id), title: str(r.title), summary: str(r.summary), rules: json(r.rules) })),
      schools: schools.map((r) => ({
        id: str(r.id),
        partnerId: str(r.partner_id),
        cityId: str(r.city_id),
        name: str(r.name),
        monogram: str(r.monogram),
        color: str(r.color),
        description: str(r.description),
        address: str(r.address),
        founded: num(r.founded),
        studentsPerClass: num(r.students_per_class),
        nationalities: num(r.nationalities),
        included: arr(r.included_t),
        accreditations: arr(r.accreditations_t),
        featured: Boolean(r.featured),
        policyId: str(r.policy_id),
      })),
      courses: courses.map((r) => ({
        id: str(r.id),
        schoolId: str(r.school_id),
        name: str(r.name),
        type: r.type as CatalogData['courses'][number]['type'],
        language: str(r.language) as CatalogData['courses'][number]['language'],
        lessonsPerWeek: num(r.lessons_per_week),
        hoursPerWeek: num(r.hours_f),
        minLevel: str(r.min_level),
        minWeeks: num(r.min_weeks),
        maxWeeks: num(r.max_weeks),
        schedule: str(r.schedule) as CatalogData['courses'][number]['schedule'],
        description: str(r.description),
        highlights: arr(r.highlights_t),
        workRights: Boolean(r.work_rights),
        prices: prices
          .filter((p) => p.course_id === r.id)
          .map((p) => ({ fromWeeks: num(p.from_weeks), toWeeks: num(p.to_weeks), weekly: money(p.weekly_amount, p.currency) })),
        startDates: starts.filter((s) => s.course_id === r.id).map((s) => ({ id: str(s.id), date: str(s.date), seats: num(s.seats_total) })),
      })),
      accommodations: accommodations.map((r) => ({
        id: str(r.id),
        schoolId: str(r.school_id),
        type: r.type as CatalogData['accommodations'][number]['type'],
        name: str(r.name),
        room: r.room as 'individual' | 'compartilhado',
        meals: str(r.meals),
        weekly: money(r.weekly_amount, r.currency),
        distanceMin: num(r.distance_min),
        placementFee: money(r.placement_fee_amount, r.currency),
      })),
      schoolFees: fees.map((r) => ({
        id: str(r.id),
        schoolId: str(r.school_id),
        label: str(r.label),
        amount: money(r.amount, r.currency),
        per: r.per as 'once' | 'week',
        mandatory: Boolean(r.mandatory),
      })),
      offers: offers.map((r) => {
        const details = json<{ fx?: never; telecom?: never }>(r.details) ?? {};
        return {
          id: str(r.id),
          partnerId: str(r.partner_id),
          category: r.category as CatalogData['offers'][number]['category'],
          title: str(r.title),
          description: str(r.description),
          countries: arr(r.countries_t),
          price: r.price_amount === null ? undefined : money(r.price_amount, r.price_currency),
          per: opt(r.per as 'once' | 'week' | null),
          fx: details.fx,
          telecom: details.telecom,
          policyId: str(r.policy_id),
          active: Boolean(r.active),
        };
      }),
      lenders: lenders.map((r) => ({
        partnerId: str(r.partner_id),
        name: str(r.name),
        rates: json(r.rates),
        minInstallments: num(r.min_installments),
        maxInstallments: num(r.max_installments),
        tacBRL: num(r.tac_brl),
        minDownPct: num(r.min_down),
        maxAmountBRL: num(r.max_amount_brl),
        maxIncomeCommitment: num(r.max_commit),
      })),
      airlines: airlines.map((r) => ({
        code: str(r.code),
        name: str(r.name),
        partnerId: str(r.partner_id),
        programId: opt((programs.find((p) => p.airline_code === r.code)?.id as string | undefined) ?? null),
      })),
      loyaltyPrograms: programs.map((r) => ({ id: str(r.id), name: str(r.name), airlineCode: str(r.airline_code), partnerId: str(r.partner_id) })),
      airports: airports.map((r) => ({ code: str(r.code), city: str(r.city), country: str(r.country), name: str(r.name) })),
    };
  });
}

/** Catálogo com cache de 60 s (parceiros aprovados/bloqueados aparecem em até um minuto). */
export function cachedCatalog(db: Database, ttlMs = 60_000) {
  let cache: { at: number; value: Promise<Catalog> } | null = null;
  return () => {
    if (!cache || Date.now() - cache.at > ttlMs) {
      const value = loadCatalogData(db).then((d) => new Catalog(d));
      value.catch(() => {
        cache = null;
      });
      cache = { at: Date.now(), value };
    }
    return cache.value;
  };
}

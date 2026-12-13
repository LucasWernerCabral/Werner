import type { FxTable, Money } from './money';
import { convertToBRL } from './money';
import type {
  Accommodation,
  Airline,
  Airport,
  CancellationPolicy,
  City,
  Country,
  Course,
  Lender,
  LoyaltyProgram,
  OfferCategory,
  Partner,
  School,
  SchoolFee,
  SearchFilters,
  ServiceOffer,
} from './types';

export interface CatalogData {
  countries: Country[];
  cities: City[];
  partners: Partner[];
  policies: CancellationPolicy[];
  schools: School[];
  courses: Course[];
  accommodations: Accommodation[];
  schoolFees: SchoolFee[];
  offers: ServiceOffer[];
  lenders: Lender[];
  airlines: Airline[];
  airports: Airport[];
  loyaltyPrograms: LoyaltyProgram[];
  fxRates: FxTable;
}

function indexBy<T, K extends keyof T>(list: T[], key: K): Map<T[K], T> {
  return new Map(list.map((item) => [item[key], item]));
}

/**
 * Catálogo somente leitura com índices de busca.
 * No app (modo demo) vem do seed; na API, carregado do Postgres e mantido em cache.
 * Só parceiros aprovados aparecem.
 */
export class Catalog {
  readonly data: CatalogData;
  private countriesByCode: Map<string, Country>;
  private citiesById: Map<string, City>;
  private partnersById: Map<string, Partner>;
  private policiesById: Map<string, CancellationPolicy>;
  private schoolsById: Map<string, School>;
  private coursesById: Map<string, Course>;
  private accommodationsById: Map<string, Accommodation>;
  private offersById: Map<string, ServiceOffer>;

  constructor(raw: CatalogData) {
    const approved = new Set(raw.partners.filter((p) => p.status === 'approved').map((p) => p.id));
    const schools = raw.schools.filter((s) => approved.has(s.partnerId));
    const schoolIds = new Set(schools.map((s) => s.id));
    this.data = {
      ...raw,
      schools,
      courses: raw.courses.filter((c) => schoolIds.has(c.schoolId)),
      accommodations: raw.accommodations.filter((a) => schoolIds.has(a.schoolId)),
      schoolFees: raw.schoolFees.filter((f) => schoolIds.has(f.schoolId)),
      offers: raw.offers.filter((o) => o.active && approved.has(o.partnerId)),
      lenders: raw.lenders.filter((l) => approved.has(l.partnerId)),
      airlines: raw.airlines.filter((a) => approved.has(a.partnerId)),
      loyaltyPrograms: (raw.loyaltyPrograms ?? []).filter((p) => approved.has(p.partnerId)),
    };
    this.countriesByCode = indexBy(raw.countries, 'code');
    this.citiesById = indexBy(raw.cities, 'id');
    this.partnersById = indexBy(raw.partners, 'id');
    this.policiesById = indexBy(raw.policies, 'id');
    this.schoolsById = indexBy(this.data.schools, 'id');
    this.coursesById = indexBy(this.data.courses, 'id');
    this.accommodationsById = indexBy(this.data.accommodations, 'id');
    this.offersById = indexBy(this.data.offers, 'id');
  }

  get fxRates(): FxTable {
    return this.data.fxRates;
  }

  country(code: string | undefined) {
    return code ? this.countriesByCode.get(code) : undefined;
  }
  city(id: string | undefined) {
    return id ? this.citiesById.get(id) : undefined;
  }
  partner(id: string | undefined) {
    return id ? this.partnersById.get(id) : undefined;
  }
  policy(id: string | undefined) {
    return id ? this.policiesById.get(id) : undefined;
  }
  school(id: string | undefined) {
    return id ? this.schoolsById.get(id) : undefined;
  }
  course(id: string | undefined) {
    return id ? this.coursesById.get(id) : undefined;
  }
  accommodation(id: string | undefined) {
    return id ? this.accommodationsById.get(id) : undefined;
  }
  offer(id: string | undefined) {
    return id ? this.offersById.get(id) : undefined;
  }

  loyaltyProgram(id: string | undefined): LoyaltyProgram | undefined {
    return id ? this.data.loyaltyPrograms.find((p) => p.id === id) : undefined;
  }

  airline(code: string | undefined) {
    return code ? this.data.airlines.find((a) => a.code === code) : undefined;
  }

  airport(code: string | undefined) {
    return code ? this.data.airports.find((a) => a.code === code) : undefined;
  }

  /** Cidade de destino atendida por um aeroporto (ex.: DUB → Dublin). */
  cityByAirport(code: string | undefined): City | undefined {
    return code ? this.data.cities.find((c) => c.airport === code) : undefined;
  }

  destinationCities(): City[] {
    const withSchools = new Set(this.data.schools.map((s) => s.cityId));
    return this.data.cities.filter((c) => withSchools.has(c.id));
  }

  destinationCountries(): Country[] {
    const codes = new Set(this.destinationCities().map((c) => c.countryCode));
    return this.data.countries.filter((c) => codes.has(c.code));
  }

  schoolsInCity(cityId: string): School[] {
    return this.data.schools.filter((s) => s.cityId === cityId);
  }

  coursesOf(schoolId: string): Course[] {
    return this.data.courses.filter((c) => c.schoolId === schoolId);
  }

  accommodationsOf(schoolId: string): Accommodation[] {
    return this.data.accommodations.filter((a) => a.schoolId === schoolId);
  }

  feesOf(schoolId: string): SchoolFee[] {
    return this.data.schoolFees.filter((f) => f.schoolId === schoolId);
  }

  offersFor(category: OfferCategory, countryCode?: string): ServiceOffer[] {
    return this.data.offers.filter(
      (o) => o.category === category && (!countryCode || o.countries.includes('*') || o.countries.includes(countryCode)),
    );
  }

  /** Moeda local de uma escola (moeda do país da cidade). */
  currencyOfSchool(schoolId: string) {
    const school = this.school(schoolId);
    const city = this.city(school?.cityId);
    return this.country(city?.countryCode)?.currency ?? 'EUR';
  }

  toBRL(value: Money): number {
    return convertToBRL(value, this.fxRates[value.currency]);
  }

  /** Menor preço semanal de um curso (melhor faixa). */
  minWeekly(course: Course): Money {
    const sorted = [...course.prices].sort((a, b) => a.weekly.amount - b.weekly.amount);
    const first = sorted[0];
    if (!first) throw new Error(`Curso sem preço: ${course.id}`);
    return first.weekly;
  }
}

export interface SchoolSearchResult {
  school: School;
  city: City;
  country: Country;
  courses: Course[];
  fromWeekly: Money;
  fromWeeklyBRL: number;
  hasAccommodation: boolean;
}

/** Remove acentos e caixa para busca textual. */
export function normalize(text: string): string {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
}

export function searchSchools(catalog: Catalog, filters: SearchFilters): SchoolSearchResult[] {
  const text = filters.text ? normalize(filters.text) : '';
  const results: SchoolSearchResult[] = [];

  for (const school of catalog.data.schools) {
    const city = catalog.city(school.cityId);
    const country = catalog.country(city?.countryCode);
    if (!city || !country) continue;
    if (filters.cityId && city.id !== filters.cityId) continue;
    if (filters.countryCode && country.code !== filters.countryCode) continue;

    const accommodations = catalog.accommodationsOf(school.id);
    if (filters.withAccommodation && accommodations.length === 0) continue;

    let courses = catalog.coursesOf(school.id);
    if (filters.type) courses = courses.filter((c) => c.type === filters.type);
    if (filters.weeks) {
      const w = filters.weeks;
      courses = courses.filter((c) => w >= c.minWeeks && w <= c.maxWeeks);
    }
    if (filters.maxWeeklyBRL) {
      const max = filters.maxWeeklyBRL;
      courses = courses.filter((c) => catalog.toBRL(catalog.minWeekly(c)) <= max);
    }
    if (text) {
      const haystack = normalize([school.name, city.name, country.name, ...courses.map((c) => c.name)].join(' '));
      if (!text.split(/\s+/).every((t) => haystack.includes(t))) continue;
    }
    if (courses.length === 0) continue;

    const cheapest = courses
      .map((c) => catalog.minWeekly(c))
      .sort((a, b) => catalog.toBRL(a) - catalog.toBRL(b))[0];
    if (!cheapest) continue;

    results.push({
      school,
      city,
      country,
      courses,
      fromWeekly: cheapest,
      fromWeeklyBRL: catalog.toBRL(cheapest),
      hasAccommodation: accommodations.length > 0,
    });
  }

  const sort = filters.sort ?? 'price';
  results.sort((a, b) =>
    sort === 'name' ? a.school.name.localeCompare(b.school.name) : a.fromWeeklyBRL - b.fromWeeklyBRL,
  );
  return results;
}

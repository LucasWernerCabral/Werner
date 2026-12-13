/**
 * Busca de cursos com preço total pela duração escolhida (como os pacotes nos sites de viagem):
 * curso + taxas obrigatórias, e o pacote com a hospedagem mais barata da escola.
 */
import { normalize, type Catalog } from './catalog';
import { multiply } from './money';
import { bandFor } from './pricing';
import type { City, Country, Course, ExchangeType, School } from './types';

export interface CourseResult {
  course: Course;
  school: School;
  city: City;
  country: Country;
  weeks: number;
  weeklyBRL: number;
  courseBRL: number;
  feesBRL: number;
  /** Curso + taxas obrigatórias. */
  totalBRL: number;
  /** Curso + taxas + hospedagem mais barata (com taxa de colocação), quando a escola oferece. */
  withAccommodationBRL?: number;
  accommodationName?: string;
}

export interface CourseSearch {
  cityId?: string;
  type?: ExchangeType;
  weeks: number;
  text?: string;
  workRights?: boolean;
  withAccommodation?: boolean;
  schedule?: 'manha' | 'tarde_noite';
}

export type CourseSort = 'recommended' | 'price' | 'small_classes';

export function quoteCourse(catalog: Catalog, course: Course, weeks: number): Omit<CourseResult, 'course' | 'school' | 'city' | 'country'> | null {
  if (weeks < course.minWeeks || weeks > course.maxWeeks) return null;
  const band = bandFor(course, weeks);
  if (!band) return null;
  const courseBRL = catalog.toBRL(multiply(band.weekly, weeks));
  const feesBRL = catalog
    .feesOf(course.schoolId)
    .filter((f) => f.mandatory)
    .reduce((sum, f) => sum + catalog.toBRL(f.per === 'week' ? multiply(f.amount, weeks) : f.amount), 0);
  const totalBRL = courseBRL + feesBRL;
  const accs = catalog
    .accommodationsOf(course.schoolId)
    .map((a) => ({ a, total: catalog.toBRL(multiply(a.weekly, weeks)) + catalog.toBRL(a.placementFee) }))
    .sort((x, y) => x.total - y.total);
  const cheapest = accs[0];
  return {
    weeks,
    weeklyBRL: catalog.toBRL(band.weekly),
    courseBRL,
    feesBRL,
    totalBRL,
    withAccommodationBRL: cheapest ? totalBRL + cheapest.total : undefined,
    accommodationName: cheapest?.a.name,
  };
}

export function searchCourses(catalog: Catalog, s: CourseSearch, sort: CourseSort = 'recommended'): CourseResult[] {
  const text = s.text ? normalize(s.text) : '';
  const out: CourseResult[] = [];
  for (const course of catalog.data.courses) {
    const school = catalog.school(course.schoolId);
    const city = catalog.city(school?.cityId);
    const country = catalog.country(city?.countryCode);
    if (!school || !city || !country) continue;
    if (s.cityId && city.id !== s.cityId) continue;
    if (s.type && course.type !== s.type) continue;
    if (s.workRights && !course.workRights) continue;
    if (s.schedule === 'manha' && course.schedule !== 'manhã' && course.schedule !== 'integral') continue;
    if (s.schedule === 'tarde_noite' && course.schedule !== 'tarde' && course.schedule !== 'noite') continue;
    if (text && !normalize(`${course.name} ${school.name} ${city.name}`).includes(text)) continue;
    const quote = quoteCourse(catalog, course, s.weeks);
    if (!quote) continue;
    if (s.withAccommodation && quote.withAccommodationBRL === undefined) continue;
    out.push({ course, school, city, country, ...quote });
  }
  return sortCourses(out, sort);
}

export function sortCourses(list: CourseResult[], sort: CourseSort): CourseResult[] {
  const copy = [...list];
  if (sort === 'price') return copy.sort((a, b) => a.totalBRL - b.totalBRL);
  if (sort === 'small_classes') return copy.sort((a, b) => a.school.studentsPerClass - b.school.studentsPerClass || a.totalBRL - b.totalBRL);
  // Recomendados: escolas em destaque primeiro, depois menor preço total.
  return copy.sort((a, b) => Number(b.school.featured) - Number(a.school.featured) || a.totalBRL - b.totalBRL);
}

export interface DestinationQuote {
  city: City;
  country: Country;
  fromBRL: number;
  courses: number;
  weeklyLivingBRL: number;
}

/** "Qualquer destino": cidades pelo menor preço de curso para a duração escolhida. */
export function cheapestDestinations(catalog: Catalog, s: Omit<CourseSearch, 'cityId'>): DestinationQuote[] {
  const results = searchCourses(catalog, s, 'price');
  const byCity = new Map<string, DestinationQuote>();
  for (const r of results) {
    const cur = byCity.get(r.city.id);
    if (cur) {
      cur.courses += 1;
      cur.fromBRL = Math.min(cur.fromBRL, r.totalBRL);
    } else {
      byCity.set(r.city.id, { city: r.city, country: r.country, fromBRL: r.totalBRL, courses: 1, weeklyLivingBRL: catalog.toBRL(r.city.weeklyLiving) });
    }
  }
  return [...byCity.values()].sort((a, b) => a.fromBRL - b.fromBRL);
}

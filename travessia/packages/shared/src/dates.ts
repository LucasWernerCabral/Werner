/** Utilitários de data em UTC (datas de calendário em ISO yyyy-mm-dd). */

export function parseISODate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1));
}

export function toISODate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function addDays(iso: string, days: number): string {
  const d = parseISODate(iso);
  d.setUTCDate(d.getUTCDate() + days);
  return toISODate(d);
}

export function addMinutes(isoDateTime: string, minutes: number): string {
  return new Date(new Date(isoDateTime).getTime() + minutes * 60_000).toISOString();
}

export function daysBetween(fromISO: string, toISO: string): number {
  return Math.round((parseISODate(toISO).getTime() - parseISODate(fromISO).getTime()) / 86_400_000);
}

const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const MONTHS_LONG = [
  'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
];

/** "12 jan 2027" */
export function formatDate(iso: string): string {
  const d = parseISODate(iso.slice(0, 10));
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

/** "12 jan" */
export function formatDayMonth(iso: string): string {
  const d = parseISODate(iso.slice(0, 10));
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
}

/** "2027-02" → "fevereiro de 2027" */
export function formatMonth(yyyymm: string): string {
  const [y, m] = yyyymm.split('-').map(Number);
  return `${MONTHS_LONG[(m ?? 1) - 1]} de ${y}`;
}

/** "2027-02" → "fev 2027" */
export function formatMonthShort(yyyymm: string): string {
  const [y, m] = yyyymm.split('-').map(Number);
  return `${MONTHS[(m ?? 1) - 1]} ${y}`;
}

export function formatTime(isoDateTime: string): string {
  return isoDateTime.slice(11, 16);
}

export function formatDuration(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m ? `${h}h${String(m).padStart(2, '0')}` : `${h}h`;
}

export function formatDateTime(isoDateTime: string): string {
  const d = new Date(isoDateTime);
  const date = `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
  const time = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  return `${date}, ${time}`;
}

/** Próximos `count` meses a partir de `fromISO` (yyyy-mm). */
export function nextMonths(fromISO: string, count: number): string[] {
  const d = parseISODate(fromISO.slice(0, 10));
  const out: string[] = [];
  for (let i = 1; i <= count; i++) {
    const m = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + i, 1));
    out.push(m.toISOString().slice(0, 7));
  }
  return out;
}

const WEEKDAYS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
export const WEEKDAY_INITIALS = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];

/** "qua, 8 jan" */
export function formatWeekdayDate(iso: string): string {
  const d = parseISODate(iso.slice(0, 10));
  return `${WEEKDAYS[d.getUTCDay()]}, ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
}

/** "qua" */
export function weekdayShort(iso: string): string {
  return WEEKDAYS[parseISODate(iso.slice(0, 10)).getUTCDay()] ?? '';
}

/** Dia da semana (0 = domingo). */
export function weekdayIndex(iso: string): number {
  return parseISODate(iso.slice(0, 10)).getUTCDay();
}

/** Data local de hoje em yyyy-mm-dd (fuso do aparelho). */
export function todayISO(now: Date = new Date()): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

/** Soma meses a um yyyy-mm. */
export function addMonths(yyyymm: string, n: number): string {
  const [y, m] = yyyymm.split('-').map(Number);
  const d = new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1 + n, 1));
  return d.toISOString().slice(0, 7);
}

/** Todas as datas de um mês (yyyy-mm). */
export function monthDays(yyyymm: string): string[] {
  const first = `${yyyymm}-01`;
  const out: string[] = [];
  for (let d = first; d.startsWith(yyyymm); d = addDays(d, 1)) out.push(d);
  return out;
}

/** Datas de `from` a `to`, inclusive. */
export function dateRange(from: string, to: string): string[] {
  const out: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d);
  return out;
}

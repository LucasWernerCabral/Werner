/**
 * DADOS DEMONSTRATIVOS.
 * Cidades reais; escolas, empresas, preços, taxas e propostas são fictícios.
 * Nenhum valor aqui é cotação real de mercado.
 */
import { addDays } from '../dates';
import { money, type CurrencyCode, type FxTable } from '../money';
import { hashString } from '../random';
import type {
  Accommodation,
  Airline,
  Airport,
  CancellationPolicy,
  City,
  Country,
  Course,
  ExchangeType,
  Lender,
  LoyaltyProgram,
  Partner,
  PartnerCategory,
  PriceBand,
  Schedule,
  School,
  SchoolFee,
  ServiceOffer,
  StartDate,
} from '../types';

export const DEMO_NOTICE = 'Dados demonstrativos — não são cotações reais.';

/** Taxas de referência fictícias (reais por unidade). */
export const DEMO_FX_RATES: FxTable = {
  BRL: 1,
  EUR: 6.2,
  GBP: 7.3,
  CAD: 4.0,
  AUD: 3.6,
  NZD: 3.3,
  USD: 5.5,
};

export const countries: Country[] = [
  { code: 'IE', name: 'Irlanda', currency: 'EUR', flag: '🇮🇪' },
  { code: 'CA', name: 'Canadá', currency: 'CAD', flag: '🇨🇦' },
  { code: 'GB', name: 'Reino Unido', currency: 'GBP', flag: '🇬🇧' },
  { code: 'MT', name: 'Malta', currency: 'EUR', flag: '🇲🇹' },
  { code: 'AU', name: 'Austrália', currency: 'AUD', flag: '🇦🇺' },
  { code: 'NZ', name: 'Nova Zelândia', currency: 'NZD', flag: '🇳🇿' },
  { code: 'PT', name: 'Portugal', currency: 'EUR', flag: '🇵🇹' },
  { code: 'BR', name: 'Brasil', currency: 'BRL', flag: '🇧🇷' },
];

export const cities: City[] = [
  {
    id: 'dublin', countryCode: 'IE', name: 'Dublin', timezone: 'Europe/Dublin', airport: 'DUB',
    tagline: 'Inglês com trabalho de meio período', popular: true,
    weeklyLiving: money(30000, 'EUR'),
    art: { kind: 'harbour', sky: ['#BFE3F5', '#EEF8FC'], sun: '#FFE3A3', layers: ['#9CCDB9', '#5FA68E', '#2E6E62'] },
  },
  {
    id: 'toronto', countryCode: 'CA', name: 'Toronto', timezone: 'America/Toronto', airport: 'YYZ',
    tagline: 'Cidade grande, multicultural e segura', popular: true,
    weeklyLiving: money(40000, 'CAD'),
    art: { kind: 'skyline', sky: ['#A9C8FF', '#ECF2FF'], sun: '#FFD8A8', layers: ['#A3B9EE', '#6A86D9', '#2F4FA8'] },
  },
  {
    id: 'vancouver', countryCode: 'CA', name: 'Vancouver', timezone: 'America/Vancouver', airport: 'YVR',
    tagline: 'Montanhas e mar no mesmo dia', popular: true,
    weeklyLiving: money(42000, 'CAD'),
    art: { kind: 'hills', sky: ['#B8E6F0', '#F1FAFC'], sun: '#FFE3B3', layers: ['#A4D6D6', '#5AACAE', '#22707A'] },
  },
  {
    id: 'londres', countryCode: 'GB', name: 'Londres', timezone: 'Europe/London', airport: 'LHR',
    tagline: 'Inglês britânico e vida cultural intensa', popular: true,
    weeklyLiving: money(35000, 'GBP'),
    art: { kind: 'skyline', sky: ['#D7DCF2', '#F4F5FB'], sun: '#FFD1B8', layers: ['#B8BDE0', '#7F87C4', '#4A5296'] },
  },
  {
    id: 'st-julians', countryCode: 'MT', name: "St. Julian's", timezone: 'Europe/Malta', airport: 'MLA',
    tagline: 'Sol o ano inteiro e custo acessível', popular: true,
    weeklyLiving: money(25000, 'EUR'),
    art: { kind: 'coast', sky: ['#9FDDF2', '#E8F8FD'], sun: '#FFE08A', layers: ['#F2D7A6', '#3FB6C8', '#178FA6'] },
  },
  {
    id: 'sydney', countryCode: 'AU', name: 'Sydney', timezone: 'Australia/Sydney', airport: 'SYD',
    tagline: 'Praia, trabalho e estudo', popular: true,
    weeklyLiving: money(45000, 'AUD'),
    art: { kind: 'harbour', sky: ['#9ED0FF', '#E5F2FF'], sun: '#FFD27A', layers: ['#8CCBEB', '#3A98CF', '#1D6DA6'] },
  },
  {
    id: 'auckland', countryCode: 'NZ', name: 'Auckland', timezone: 'Pacific/Auckland', airport: 'AKL',
    tagline: 'Natureza perto da cidade', popular: false,
    weeklyLiving: money(42000, 'NZD'),
    art: { kind: 'coast', sky: ['#A8E0D8', '#ECF9F6'], sun: '#FFE3A1', layers: ['#A9D9BD', '#5DB08A', '#2F7D63'] },
  },
  {
    id: 'lisboa', countryCode: 'PT', name: 'Lisboa', timezone: 'Europe/Lisbon', airport: 'LIS',
    tagline: 'Graduação e pós em português', popular: false,
    weeklyLiving: money(22000, 'EUR'),
    art: { kind: 'skyline', sky: ['#FFD9B8', '#FFF4EA'], sun: '#FFB870', layers: ['#F2C2A6', '#E08E6D', '#B5634A'] },
  },
];

export const policies: CancellationPolicy[] = [
  {
    id: 'pol-escola',
    title: 'Escola — política padrão',
    summary: 'Até 30 dias antes do início: reembolso de 90% (a matrícula não é devolvida). De 14 a 29 dias: 50%. Menos de 14 dias: sem reembolso.',
    rules: [
      { daysBefore: 30, refundPercent: 90 },
      { daysBefore: 14, refundPercent: 50 },
      { daysBefore: 0, refundPercent: 0 },
    ],
  },
  {
    id: 'pol-escola-flex',
    title: 'Escola — flexível',
    summary: 'Até 7 dias antes do início: reembolso integral. Depois disso: 50%.',
    rules: [
      { daysBefore: 7, refundPercent: 100 },
      { daysBefore: 0, refundPercent: 50 },
    ],
  },
  {
    id: 'pol-aereo',
    title: 'Passagem — tarifa econômica',
    summary: 'Cancelamento sem custo em até 24 horas após a compra. Depois, reembolso conforme a regra tarifária da companhia, com multa.',
    rules: [
      { daysBefore: 30, refundPercent: 70 },
      { daysBefore: 0, refundPercent: 0 },
    ],
  },
  {
    id: 'pol-cambio',
    title: 'Câmbio',
    summary: 'Cancelamento sem custo até a entrega da moeda ou a carga do cartão. Depois, recompra à taxa do dia.',
    rules: [{ daysBefore: 1, refundPercent: 100 }],
  },
  {
    id: 'pol-telecom',
    title: 'Telefonia',
    summary: 'Reembolso integral até a ativação do chip ou eSIM. Após a ativação, sem reembolso.',
    rules: [{ daysBefore: 0, refundPercent: 100 }],
  },
  {
    id: 'pol-servico',
    title: 'Serviços complementares',
    summary: 'Reembolso integral até o início da vigência ou da prestação do serviço.',
    rules: [{ daysBefore: 1, refundPercent: 100 }],
  },
];

// ───────────────────────── Parceiros ─────────────────────────

const COMMISSION_BY_CATEGORY: Record<PartnerCategory, number> = {
  school: 1200,
  financial: 0,
  fx: 150,
  airline: 400,
  telecom: 1500,
  insurance: 2000,
  transfer: 1000,
  visa: 1500,
};

function partner(id: string, name: string, category: PartnerCategory, country = 'BR'): Partner {
  const digits = String(hashString(id)).padStart(10, '0').slice(0, 8);
  return {
    id,
    name,
    legalName: `${name} Ltda. (fictícia)`,
    taxId: country === 'BR' ? `${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(5, 8)}/0001-00` : `DEMO-${digits}`,
    category,
    status: 'approved',
    country,
    commissionBps: COMMISSION_BY_CATEGORY[category],
  };
}

// ───────────────────────── Escolas e cursos ─────────────────────────

/** Segundas-feiras quinzenais a partir de 02/11/2026. */
function biweeklyStarts(courseId: string, count = 22, first = '2026-11-02'): StartDate[] {
  return Array.from({ length: count }, (_, i) => {
    const date = addDays(first, i * 14);
    return { id: `${courseId}-${date}`, date, seats: seats(`${courseId}${date}`) };
  });
}

function fixedStarts(courseId: string, dates: string[]): StartDate[] {
  return dates.map((date) => ({ id: `${courseId}-${date}`, date, seats: seats(`${courseId}${date}`, 3, 20) }));
}

/** Vagas determinísticas; algumas datas esgotadas para demonstrar a regra. */
function seats(key: string, min = 0, max = 14): number {
  const h = hashString(key) % 100;
  if (h < 8) return 0;
  return min + (h % (max - min + 1));
}

function bands(currency: CurrencyCode, list: [number, number, number][]): PriceBand[] {
  return list.map(([fromWeeks, toWeeks, weekly]) => ({ fromWeeks, toWeeks, weekly: money(weekly * 100, currency) }));
}

interface CourseInput {
  key: string;
  name: string;
  type: ExchangeType;
  language?: Course['language'];
  lessons: number;
  hours: number;
  schedule: Schedule;
  minWeeks: number;
  maxWeeks: number;
  prices: [number, number, number][];
  description: string;
  highlights: string[];
  minLevel?: string;
  workRights?: boolean;
  starts?: string[];
}

interface SchoolInput {
  key: string;
  name: string;
  monogram: string;
  color: string;
  cityId: string;
  currency: CurrencyCode;
  address: string;
  founded: number;
  studentsPerClass: number;
  nationalities: number;
  description: string;
  included: string[];
  featured?: boolean;
  policyId?: string;
  courses: CourseInput[];
  accommodations: { type: Accommodation['type']; name: string; room: Accommodation['room']; meals: string; weekly: number; distanceMin: number; placement: number }[];
  fees: { label: string; amount: number; per?: 'once' | 'week'; mandatory?: boolean }[];
}

const schoolInputs: SchoolInput[] = [
  {
    key: 'liffey', name: 'Liffey Bay Language School', monogram: 'LB', color: '#2E7D6B', cityId: 'dublin', currency: 'EUR',
    address: '14 Quay Street, Dublin 2', founded: 2004, studentsPerClass: 12, nationalities: 45, featured: true,
    description: 'Escola no centro de Dublin, a cinco minutos do rio Liffey. Turmas pequenas, foco em conversação e um programa social com atividades toda semana.',
    included: ['Teste de nivelamento', 'Material digital', 'Wi-Fi e sala de estudos', 'Atividades sociais semanais', 'Certificado de conclusão'],
    courses: [
      { key: 'geral', name: 'Inglês Geral', type: 'idiomas', lessons: 20, hours: 15, schedule: 'manhã', minWeeks: 2, maxWeeks: 52,
        prices: [[1, 11, 235], [12, 24, 215], [25, 52, 199]],
        description: 'Gramática, vocabulário e conversação em aulas pela manhã, com tardes livres para estudo ou trabalho.',
        highlights: ['Aulas de manhã', 'Troca de turma a cada 4 semanas', 'Clube de conversação gratuito'] },
      { key: 'intensivo', name: 'Inglês Intensivo', type: 'idiomas', lessons: 30, hours: 22.5, schedule: 'integral', minWeeks: 2, maxWeeks: 36,
        prices: [[1, 11, 310], [12, 24, 285], [25, 36, 265]],
        description: 'Carga ampliada para quem quer evoluir rápido: aulas gerais pela manhã e oficinas de fala e escrita à tarde.',
        highlights: ['22,5 horas por semana', 'Oficinas à tarde', 'Relatório de progresso mensal'] },
      { key: 'trabalho', name: 'Programa Estudo e Trabalho', type: 'trabalho_estudo', lessons: 20, hours: 15, schedule: 'manhã', minWeeks: 25, maxWeeks: 25,
        prices: [[25, 25, 190]], workRights: true, minLevel: 'Iniciante',
        description: 'Programa de 25 semanas de inglês com período de férias, formatado para quem pretende trabalhar meio período durante o curso.',
        highlights: ['25 semanas de aula', 'Orientação para currículo local', 'Carta da escola para o processo migratório'] },
    ],
    accommodations: [
      { type: 'homestay', name: 'Casa de família — quarto individual', room: 'individual', meals: 'Café da manhã e jantar', weekly: 270, distanceMin: 35, placement: 90 },
      { type: 'residence', name: 'Residência Docklands', room: 'individual', meals: 'Sem refeições, cozinha compartilhada', weekly: 320, distanceMin: 15, placement: 100 },
    ],
    fees: [
      { label: 'Taxa de matrícula', amount: 90 },
      { label: 'Material didático', amount: 70 },
      { label: 'Seguro saúde exigido pela escola', amount: 160 },
    ],
  },
  {
    key: 'harbour', name: 'Harbour Lane English College', monogram: 'HL', color: '#1F6FB2', cityId: 'dublin', currency: 'EUR',
    address: '3 Harbour Lane, Dublin 1', founded: 2011, studentsPerClass: 14, nationalities: 38, policyId: 'pol-escola-flex',
    description: 'Escola com turmas à tarde e preços acessíveis, ideal para quem quer trabalhar pela manhã. Preparação para exames de proficiência.',
    included: ['Teste de nivelamento', 'Plataforma de exercícios online', 'Atividades culturais quinzenais'],
    courses: [
      { key: 'geral', name: 'Inglês Geral — tarde', type: 'idiomas', lessons: 15, hours: 11.25, schedule: 'tarde', minWeeks: 2, maxWeeks: 52,
        prices: [[1, 11, 180], [12, 24, 165], [25, 52, 150]],
        description: 'Curso geral à tarde, com foco em comunicação no dia a dia e no trabalho.',
        highlights: ['Aulas à tarde', 'Turmas de até 14 alunos', 'Aulas de reforço gratuitas às sextas'] },
      { key: 'exame', name: 'Preparatório para exame de proficiência', type: 'idiomas', lessons: 28, hours: 21, schedule: 'integral', minWeeks: 8, maxWeeks: 12,
        prices: [[8, 12, 290]], minLevel: 'Intermediário',
        description: 'Preparação intensiva para exames internacionais de inglês, com simulados semanais.',
        highlights: ['Simulados semanais', 'Correção individual de redação', 'Nível mínimo intermediário'] },
      { key: 'trabalho', name: 'Estudo e Trabalho — 25 semanas', type: 'trabalho_estudo', lessons: 15, hours: 11.25, schedule: 'tarde', minWeeks: 25, maxWeeks: 25,
        prices: [[25, 25, 170]], workRights: true, minLevel: 'Iniciante',
        description: 'Versão econômica do programa de 25 semanas, com aulas à tarde.',
        highlights: ['Aulas à tarde', 'Manhãs livres', 'Apoio na busca de vagas'] },
    ],
    accommodations: [
      { type: 'homestay', name: 'Casa de família — quarto compartilhado', room: 'compartilhado', meals: 'Café da manhã e jantar', weekly: 230, distanceMin: 40, placement: 80 },
      { type: 'apartment', name: 'Apartamento estudantil Smithfield', room: 'compartilhado', meals: 'Sem refeições', weekly: 250, distanceMin: 20, placement: 80 },
    ],
    fees: [
      { label: 'Taxa de matrícula', amount: 75 },
      { label: 'Material didático', amount: 60 },
    ],
  },
  {
    key: 'maplecrest', name: 'Maple Crest Academy', monogram: 'MC', color: '#C2410C', cityId: 'toronto', currency: 'CAD',
    address: '220 King Street West, Toronto', founded: 1998, studentsPerClass: 15, nationalities: 60, featured: true,
    description: 'Academia tradicional no centro financeiro de Toronto, com programas de inglês e high school em parceria com escolas locais.',
    included: ['Teste de nivelamento', 'Material incluso', 'Laboratório de pronúncia', 'Orientação acadêmica'],
    courses: [
      { key: 'geral', name: 'Inglês Geral', type: 'idiomas', lessons: 20, hours: 15, schedule: 'manhã', minWeeks: 2, maxWeeks: 52,
        prices: [[1, 11, 420], [12, 23, 395], [24, 52, 370]],
        description: 'Curso geral com foco em fluência, pronúncia e vocabulário para o cotidiano canadense.',
        highlights: ['Laboratório de pronúncia', 'Turmas de até 15 alunos', 'Atividades culturais'] },
      { key: 'intensivo', name: 'Inglês Intensivo', type: 'idiomas', lessons: 30, hours: 22.5, schedule: 'integral', minWeeks: 2, maxWeeks: 40,
        prices: [[1, 11, 520], [12, 23, 490], [24, 40, 460]],
        description: 'Programa de carga ampliada com módulos eletivos de negócios, escrita e conversação.',
        highlights: ['Eletivas à tarde', '22,5 horas por semana', 'Certificado por nível'] },
      { key: 'hs', name: 'High School — semestre', type: 'high_school', lessons: 25, hours: 25, schedule: 'integral', minWeeks: 20, maxWeeks: 40,
        prices: [[20, 40, 780]], minLevel: 'Pré-intermediário',
        description: 'Semestre ou ano letivo em escola parceira, para estudantes de 14 a 18 anos, com acompanhamento de tutor.',
        highlights: ['Idade de 14 a 18 anos', 'Tutor dedicado', 'Créditos escolares reconhecidos pela escola parceira'],
        starts: ['2027-01-25', '2027-08-30'] },
    ],
    accommodations: [
      { type: 'homestay', name: 'Casa de família — quarto individual', room: 'individual', meals: 'Três refeições por dia', weekly: 330, distanceMin: 40, placement: 250 },
      { type: 'residence', name: 'Residência Downtown', room: 'individual', meals: 'Café da manhã', weekly: 420, distanceMin: 10, placement: 200 },
    ],
    fees: [
      { label: 'Taxa de matrícula', amount: 200 },
      { label: 'Material didático', amount: 120 },
    ],
  },
  {
    key: 'lakeshore', name: 'Lakeshore Institute of English', monogram: 'LI', color: '#0E7490', cityId: 'toronto', currency: 'CAD',
    address: '88 Queens Quay, Toronto', founded: 2009, studentsPerClass: 14, nationalities: 42, policyId: 'pol-escola-flex',
    description: 'Instituto à beira do lago Ontário com cursos de inglês para negócios e preparação para entrada em faculdades canadenses.',
    included: ['Teste de nivelamento', 'Mentoria de carreira', 'Acesso à biblioteca digital'],
    courses: [
      { key: 'geral', name: 'Inglês Geral — 24 aulas', type: 'idiomas', lessons: 24, hours: 18, schedule: 'manhã', minWeeks: 2, maxWeeks: 52,
        prices: [[1, 11, 395], [12, 23, 370], [24, 52, 350]],
        description: 'Curso geral com carga de 18 horas semanais e projetos práticos em grupo.',
        highlights: ['18 horas por semana', 'Projetos em grupo', 'Feedback individual mensal'] },
      { key: 'negocios', name: 'Inglês para Negócios', type: 'idiomas', lessons: 28, hours: 21, schedule: 'integral', minWeeks: 4, maxWeeks: 24,
        prices: [[4, 24, 470]], minLevel: 'Intermediário',
        description: 'Reuniões, apresentações, negociação e escrita profissional, com estudos de caso de empresas locais.',
        highlights: ['Estudos de caso', 'Simulação de entrevistas', 'Nível mínimo intermediário'] },
      { key: 'pathway', name: 'Preparatório universitário (pathway)', type: 'graduacao', lessons: 25, hours: 20, schedule: 'integral', minWeeks: 12, maxWeeks: 36,
        prices: [[12, 36, 510]], minLevel: 'Intermediário',
        description: 'Prepara para ingresso em faculdades parceiras sem exame de proficiência, mediante aprovação no curso.',
        highlights: ['Escrita acadêmica', 'Orientação de candidatura', 'Faculdades parceiras (fictícias)'],
        starts: ['2027-01-11', '2027-05-03', '2027-09-06'] },
    ],
    accommodations: [
      { type: 'homestay', name: 'Casa de família — quarto individual', room: 'individual', meals: 'Café da manhã e jantar', weekly: 315, distanceMin: 45, placement: 220 },
    ],
    fees: [
      { label: 'Taxa de matrícula', amount: 175 },
      { label: 'Material didático', amount: 110 },
    ],
  },
  {
    key: 'pacificgate', name: 'Pacific Gate College', monogram: 'PG', color: '#0F766E', cityId: 'vancouver', currency: 'CAD',
    address: '1050 West Pender Street, Vancouver', founded: 2002, studentsPerClass: 14, nationalities: 50, featured: true,
    description: 'College com programas de inglês e de estudo com estágio supervisionado (co-op) em hotelaria e atendimento ao cliente.',
    included: ['Teste de nivelamento', 'Material digital', 'Clube de trilhas aos sábados', 'Orientação de carreira'],
    courses: [
      { key: 'geral', name: 'Inglês Geral', type: 'idiomas', lessons: 20, hours: 15, schedule: 'manhã', minWeeks: 2, maxWeeks: 52,
        prices: [[1, 11, 410], [12, 23, 385], [24, 52, 365]],
        description: 'Curso geral com foco em fluência e atividades ao ar livre que praticam o idioma.',
        highlights: ['Atividades ao ar livre', 'Turmas de até 14 alunos', 'Aulas de pronúncia'] },
      { key: 'coop', name: 'Co-op em Hotelaria', type: 'trabalho_estudo', lessons: 20, hours: 20, schedule: 'integral', minWeeks: 48, maxWeeks: 48,
        prices: [[48, 48, 300]], workRights: true, minLevel: 'Intermediário',
        description: '24 semanas de aulas de hotelaria e 24 semanas de estágio supervisionado em empresas parceiras do college.',
        highlights: ['Estágio supervisionado de 24 semanas', 'Certificado do college', 'Nível mínimo intermediário'],
        starts: ['2027-01-04', '2027-03-01', '2027-05-03', '2027-07-05', '2027-09-06'] },
      { key: 'ferias', name: 'Inglês e Aventura (férias)', type: 'ferias', lessons: 15, hours: 11.25, schedule: 'manhã', minWeeks: 2, maxWeeks: 6,
        prices: [[2, 6, 690]],
        description: 'Aulas pela manhã e atividades guiadas à tarde: trilhas, caiaque e passeios pela cidade.',
        highlights: ['Atividades guiadas incluídas', 'Grupo com monitor', 'Ideal para férias de dezembro a fevereiro'],
        starts: ['2026-12-07', '2026-12-21', '2027-01-04', '2027-01-18', '2027-02-01', '2027-06-28', '2027-07-12'] },
    ],
    accommodations: [
      { type: 'homestay', name: 'Casa de família — quarto individual', room: 'individual', meals: 'Três refeições por dia', weekly: 345, distanceMin: 35, placement: 250 },
      { type: 'residence', name: 'Residência Gastown', room: 'individual', meals: 'Sem refeições', weekly: 450, distanceMin: 10, placement: 200 },
    ],
    fees: [
      { label: 'Taxa de matrícula', amount: 190 },
      { label: 'Material didático', amount: 100 },
    ],
  },
  {
    key: 'thames', name: 'Thames Corner School of English', monogram: 'TC', color: '#4338CA', cityId: 'londres', currency: 'GBP',
    address: '41 Southwark Street, London SE1', founded: 1995, studentsPerClass: 12, nationalities: 55, featured: true,
    description: 'Escola tradicional perto do rio Tâmisa, com programas de inglês geral, intensivo e cursos de verão para adolescentes.',
    included: ['Teste de nivelamento', 'Material incluso', 'Passeios culturais mensais', 'Certificado por nível'],
    courses: [
      { key: 'geral', name: 'Inglês Geral', type: 'idiomas', lessons: 20, hours: 15, schedule: 'manhã', minWeeks: 1, maxWeeks: 48,
        prices: [[1, 11, 330], [12, 24, 305], [25, 48, 285]],
        description: 'Curso geral com professores nativos e prática de conversação em situações do dia a dia.',
        highlights: ['Professores nativos', 'Passeios culturais', 'Turmas de até 12 alunos'] },
      { key: 'intensivo', name: 'Inglês Intensivo', type: 'idiomas', lessons: 28, hours: 21, schedule: 'integral', minWeeks: 2, maxWeeks: 36,
        prices: [[1, 11, 410], [12, 24, 380], [25, 36, 360]],
        description: 'Programa de 21 horas semanais com módulos de escrita, apresentação e inglês para viagens.',
        highlights: ['21 horas por semana', 'Módulos eletivos', 'Tutoria quinzenal'] },
      { key: 'verao', name: 'Inglês de Verão (13 a 17 anos)', type: 'ferias', lessons: 20, hours: 15, schedule: 'manhã', minWeeks: 2, maxWeeks: 4,
        prices: [[2, 4, 890]],
        description: 'Curso de férias para adolescentes com aulas, monitoria em tempo integral e programa de passeios.',
        highlights: ['Monitoria em tempo integral', 'Passeios inclusos', 'Idade de 13 a 17 anos'],
        starts: ['2027-06-28', '2027-07-05', '2027-07-12', '2027-07-19', '2027-07-26'] },
    ],
    accommodations: [
      { type: 'homestay', name: 'Casa de família — quarto individual', room: 'individual', meals: 'Café da manhã e jantar', weekly: 300, distanceMin: 45, placement: 85 },
      { type: 'residence', name: 'Residência Borough', room: 'individual', meals: 'Café da manhã', weekly: 380, distanceMin: 15, placement: 95 },
    ],
    fees: [
      { label: 'Taxa de matrícula', amount: 95 },
      { label: 'Material didático', amount: 60 },
    ],
  },
  {
    key: 'kensington', name: 'Kensington Square Language Centre', monogram: 'KS', color: '#7C3AED', cityId: 'londres', currency: 'GBP',
    address: '9 Kensington Square, London W8', founded: 1989, studentsPerClass: 10, nationalities: 48,
    description: 'Centro de idiomas em bairro residencial, com turmas de até 10 alunos e uma pós-graduação em parceria com instituição de ensino superior (fictícia).',
    included: ['Teste de nivelamento', 'Material incluso', 'Aulas de reforço individuais', 'Sala de estudos 24h'],
    courses: [
      { key: 'geral', name: 'Inglês Geral Premium', type: 'idiomas', lessons: 20, hours: 15, schedule: 'manhã', minWeeks: 2, maxWeeks: 48,
        prices: [[1, 11, 380], [12, 24, 360], [25, 48, 340]],
        description: 'Turmas de até 10 alunos e acompanhamento individual de progresso.',
        highlights: ['Até 10 alunos por turma', 'Reforço individual', 'Relatório de progresso'] },
      { key: 'pos', name: 'Pós-graduação em Gestão Internacional', type: 'pos', lessons: 16, hours: 16, schedule: 'integral', minWeeks: 36, maxWeeks: 52, language: 'Inglês',
        prices: [[36, 52, 520]], minLevel: 'Avançado',
        description: 'Programa de pós-graduação em gestão, finanças e marketing internacional, em parceria com instituição de ensino superior (fictícia).',
        highlights: ['Nível avançado de inglês', 'Projeto final com empresa', 'Turmas em janeiro e setembro'],
        starts: ['2027-01-11', '2027-09-13'] },
    ],
    accommodations: [
      { type: 'residence', name: 'Residência Earls Court', room: 'individual', meals: 'Café da manhã', weekly: 410, distanceMin: 10, placement: 100 },
    ],
    fees: [
      { label: 'Taxa de matrícula', amount: 120 },
      { label: 'Material didático', amount: 80 },
    ],
  },
  {
    key: 'azure', name: 'Azure Coast English Academy', monogram: 'AC', color: '#0284C7', cityId: 'st-julians', currency: 'EUR',
    address: 'Triq San Gorg 12, St. Julian\'s', founded: 2007, studentsPerClass: 12, nationalities: 40, featured: true, policyId: 'pol-escola-flex',
    description: 'Academia de frente para o mar, com cursos de inglês o ano inteiro e programas de férias com mergulho e vela.',
    included: ['Teste de nivelamento', 'Material digital', 'Atividades de praia aos sábados'],
    courses: [
      { key: 'geral', name: 'Inglês Geral', type: 'idiomas', lessons: 20, hours: 15, schedule: 'manhã', minWeeks: 1, maxWeeks: 52,
        prices: [[1, 11, 225], [12, 24, 205], [25, 52, 185]],
        description: 'Curso geral com aulas pela manhã e tardes livres para aproveitar a ilha.',
        highlights: ['Aulas pela manhã', 'Atividades de praia', 'Turmas de até 12 alunos'] },
      { key: 'intensivo', name: 'Inglês Intensivo', type: 'idiomas', lessons: 30, hours: 22.5, schedule: 'integral', minWeeks: 2, maxWeeks: 36,
        prices: [[1, 11, 290], [12, 24, 270], [25, 36, 250]],
        description: 'Aulas gerais e oficinas temáticas à tarde.',
        highlights: ['Oficinas à tarde', '22,5 horas por semana', 'Certificado por nível'] },
      { key: 'mergulho', name: 'Inglês e Mergulho (férias)', type: 'ferias', lessons: 20, hours: 15, schedule: 'manhã', minWeeks: 1, maxWeeks: 4,
        prices: [[1, 4, 420]],
        description: 'Aulas de manhã e curso de mergulho básico à tarde com instrutores certificados.',
        highlights: ['Curso de mergulho básico', 'Equipamento incluso', 'Idade mínima 16 anos'],
        starts: ['2027-06-07', '2027-06-21', '2027-07-05', '2027-07-19', '2027-08-02', '2027-08-16'] },
    ],
    accommodations: [
      { type: 'homestay', name: 'Casa de família — quarto individual', room: 'individual', meals: 'Café da manhã e jantar', weekly: 210, distanceMin: 20, placement: 60 },
      { type: 'residence', name: 'Residência Seafront', room: 'compartilhado', meals: 'Café da manhã', weekly: 260, distanceMin: 5, placement: 60 },
      { type: 'apartment', name: 'Apartamento compartilhado Paceville', room: 'compartilhado', meals: 'Sem refeições', weekly: 230, distanceMin: 10, placement: 60 },
    ],
    fees: [
      { label: 'Taxa de matrícula', amount: 75 },
      { label: 'Material didático', amount: 50 },
    ],
  },
  {
    key: 'southerncross', name: 'Southern Cross Language Institute', monogram: 'SC', color: '#B45309', cityId: 'sydney', currency: 'AUD',
    address: '320 Pitt Street, Sydney NSW', founded: 2000, studentsPerClass: 16, nationalities: 52, featured: true,
    description: 'Instituto no centro de Sydney com cursos de inglês geral e programas de estudo compatíveis com trabalho de meio período.',
    included: ['Teste de nivelamento', 'Material incluso', 'Workshops de carreira', 'Aulas de surf mensais'],
    courses: [
      { key: 'geral', name: 'Inglês Geral', type: 'idiomas', lessons: 20, hours: 20, schedule: 'manhã', minWeeks: 2, maxWeeks: 52,
        prices: [[1, 11, 420], [12, 23, 390], [24, 52, 360]],
        description: 'Curso geral de 20 horas semanais com aulas de manhã.',
        highlights: ['20 horas por semana', 'Workshops de carreira', 'Atividades de praia'] },
      { key: 'trabalho', name: 'Estudo com permissão de trabalho', type: 'trabalho_estudo', lessons: 20, hours: 20, schedule: 'tarde', minWeeks: 14, maxWeeks: 52,
        prices: [[14, 52, 375]], workRights: true,
        description: 'Curso de 20 horas semanais em formato compatível com o visto de estudante, que permite trabalho em meio período.',
        highlights: ['Aulas à tarde', 'Mínimo de 14 semanas', 'Orientação sobre o visto'] },
    ],
    accommodations: [
      { type: 'homestay', name: 'Casa de família — quarto individual', room: 'individual', meals: 'Café da manhã e jantar', weekly: 380, distanceMin: 45, placement: 280 },
      { type: 'apartment', name: 'Apartamento compartilhado Surry Hills', room: 'compartilhado', meals: 'Sem refeições', weekly: 410, distanceMin: 15, placement: 250 },
    ],
    fees: [
      { label: 'Taxa de matrícula', amount: 250 },
      { label: 'Material didático', amount: 150 },
    ],
  },
  {
    key: 'coralstreet', name: 'Coral Street College', monogram: 'CS', color: '#DB2777', cityId: 'sydney', currency: 'AUD',
    address: '57 Coral Street, Bondi Junction NSW', founded: 2014, studentsPerClass: 18, nationalities: 35, policyId: 'pol-escola-flex',
    description: 'College com turmas noturnas, pensado para quem trabalha durante o dia.',
    included: ['Teste de nivelamento', 'Plataforma de exercícios online'],
    courses: [
      { key: 'noite', name: 'Inglês Geral — noite', type: 'idiomas', lessons: 20, hours: 20, schedule: 'noite', minWeeks: 4, maxWeeks: 52,
        prices: [[1, 11, 330], [12, 23, 310], [24, 52, 290]],
        description: 'Aulas noturnas de segunda a quinta, ideais para conciliar com trabalho diurno.',
        highlights: ['Aulas à noite', 'Dias livres para trabalhar', 'Turmas de até 18 alunos'] },
      { key: 'business', name: 'Business English', type: 'idiomas', lessons: 25, hours: 20, schedule: 'tarde', minWeeks: 4, maxWeeks: 24,
        prices: [[4, 24, 410]], minLevel: 'Intermediário',
        description: 'Inglês profissional com foco em entrevistas, e-mails e reuniões.',
        highlights: ['Simulação de entrevistas', 'Escrita profissional', 'Nível mínimo intermediário'] },
    ],
    accommodations: [
      { type: 'apartment', name: 'Apartamento compartilhado Bondi', room: 'compartilhado', meals: 'Sem refeições', weekly: 390, distanceMin: 20, placement: 200 },
    ],
    fees: [
      { label: 'Taxa de matrícula', amount: 200 },
      { label: 'Material didático', amount: 100 },
    ],
  },
  {
    key: 'kauri', name: 'Kauri Point School', monogram: 'KP', color: '#15803D', cityId: 'auckland', currency: 'NZD',
    address: '18 Queen Street, Auckland', founded: 2006, studentsPerClass: 14, nationalities: 30,
    description: 'Escola no centro de Auckland com programas de inglês, estudo com trabalho e férias com atividades na natureza.',
    included: ['Teste de nivelamento', 'Material incluso', 'Passeios de fim de semana'],
    courses: [
      { key: 'geral', name: 'Inglês Geral', type: 'idiomas', lessons: 20, hours: 20, schedule: 'manhã', minWeeks: 2, maxWeeks: 52,
        prices: [[1, 11, 430], [12, 23, 405], [24, 52, 380]],
        description: 'Curso geral de 20 horas semanais com professores nativos.',
        highlights: ['20 horas por semana', 'Passeios de fim de semana', 'Turmas de até 14 alunos'] },
      { key: 'trabalho', name: 'Estudo e Trabalho', type: 'trabalho_estudo', lessons: 20, hours: 20, schedule: 'manhã', minWeeks: 14, maxWeeks: 52,
        prices: [[14, 52, 400]], workRights: true,
        description: 'Curso de inglês em formato compatível com trabalho de meio período durante o visto de estudante.',
        highlights: ['Mínimo de 14 semanas', 'Orientação de carreira', 'Aulas pela manhã'] },
      { key: 'ferias', name: 'Inglês e Natureza (férias)', type: 'ferias', lessons: 15, hours: 15, schedule: 'manhã', minWeeks: 2, maxWeeks: 4,
        prices: [[2, 4, 720]],
        description: 'Aulas pela manhã e passeios guiados por praias, vulcões e trilhas à tarde.',
        highlights: ['Passeios guiados', 'Grupo com monitor', 'Dezembro a fevereiro'],
        starts: ['2026-12-07', '2027-01-04', '2027-01-18', '2027-02-01'] },
    ],
    accommodations: [
      { type: 'homestay', name: 'Casa de família — quarto individual', room: 'individual', meals: 'Três refeições por dia', weekly: 360, distanceMin: 35, placement: 250 },
      { type: 'residence', name: 'Residência Harbour View', room: 'individual', meals: 'Café da manhã', weekly: 430, distanceMin: 10, placement: 200 },
    ],
    fees: [
      { label: 'Taxa de matrícula', amount: 250 },
      { label: 'Material didático', amount: 120 },
    ],
  },
  {
    key: 'atlantico', name: 'Instituto Atlântico de Estudos', monogram: 'IA', color: '#B91C1C', cityId: 'lisboa', currency: 'EUR',
    address: 'Rua da Prata 120, Lisboa', founded: 1992, studentsPerClass: 25, nationalities: 22,
    description: 'Instituição de ensino superior (fictícia) com pós-graduações e um ano preparatório para licenciatura, com aulas em português.',
    included: ['Orientação acadêmica', 'Biblioteca e laboratórios', 'Apoio no reconhecimento de diploma'],
    courses: [
      { key: 'pos', name: 'Pós-graduação em Gestão de Projetos', type: 'pos', language: 'Português', lessons: 12, hours: 12, schedule: 'noite', minWeeks: 36, maxWeeks: 36,
        prices: [[36, 36, 160]],
        description: 'Pós-graduação com aulas em português, em horário noturno, e projeto final aplicado.',
        highlights: ['Aulas em português', 'Horário noturno', 'Projeto final aplicado'],
        starts: ['2027-02-15', '2027-09-27'] },
      { key: 'ano-zero', name: 'Ano preparatório para licenciatura', type: 'graduacao', language: 'Português', lessons: 20, hours: 20, schedule: 'integral', minWeeks: 32, maxWeeks: 32,
        prices: [[32, 32, 140]],
        description: 'Ano de preparação para ingresso em licenciatura, com disciplinas de base e orientação de candidatura.',
        highlights: ['Aulas em português', 'Orientação de candidatura', 'Disciplinas de base'],
        starts: ['2027-09-13'] },
    ],
    accommodations: [
      { type: 'residence', name: 'Residência universitária Alfama', room: 'individual', meals: 'Sem refeições', weekly: 240, distanceMin: 15, placement: 120 },
      { type: 'apartment', name: 'Apartamento compartilhado Arroios', room: 'compartilhado', meals: 'Sem refeições', weekly: 260, distanceMin: 20, placement: 120 },
    ],
    fees: [{ label: 'Taxa de matrícula', amount: 150 }],
  },
];

export const partners: Partner[] = [];
export const schools: School[] = [];
export const courses: Course[] = [];
export const accommodations: Accommodation[] = [];
export const schoolFees: SchoolFee[] = [];

for (const s of schoolInputs) {
  const city = cities.find((c) => c.id === s.cityId);
  if (!city) throw new Error(`Cidade desconhecida: ${s.cityId}`);
  const partnerId = `p-${s.key}`;
  partners.push(partner(partnerId, s.name, 'school', city.countryCode));
  const schoolId = `sch-${s.key}`;
  schools.push({
    id: schoolId,
    partnerId,
    cityId: s.cityId,
    name: s.name,
    monogram: s.monogram,
    color: s.color,
    description: s.description,
    address: s.address,
    founded: s.founded,
    studentsPerClass: s.studentsPerClass,
    nationalities: s.nationalities,
    included: s.included,
    accreditations: ['Selo de qualidade de ensino (fictício)'],
    featured: s.featured ?? false,
    policyId: s.policyId ?? 'pol-escola',
  });
  for (const c of s.courses) {
    const id = `crs-${s.key}-${c.key}`;
    courses.push({
      id,
      schoolId,
      name: c.name,
      type: c.type,
      language: c.language ?? 'Inglês',
      lessonsPerWeek: c.lessons,
      hoursPerWeek: c.hours,
      minLevel: c.minLevel ?? 'Iniciante',
      minWeeks: c.minWeeks,
      maxWeeks: c.maxWeeks,
      schedule: c.schedule,
      description: c.description,
      highlights: c.highlights,
      workRights: c.workRights ?? false,
      prices: bands(s.currency, c.prices),
      startDates: c.starts ? fixedStarts(id, c.starts) : biweeklyStarts(id),
    });
  }
  s.accommodations.forEach((a, i) =>
    accommodations.push({
      id: `acc-${s.key}-${i + 1}`,
      schoolId,
      type: a.type,
      name: a.name,
      room: a.room,
      meals: a.meals,
      weekly: money(a.weekly * 100, s.currency),
      distanceMin: a.distanceMin,
      placementFee: money(a.placement * 100, s.currency),
    }),
  );
  s.fees.forEach((f, i) =>
    schoolFees.push({
      id: `fee-${s.key}-${i + 1}`,
      schoolId,
      label: f.label,
      amount: money(f.amount * 100, s.currency),
      per: f.per ?? 'once',
      mandatory: f.mandatory ?? true,
    }),
  );
}

// ───────────────────────── Serviços ─────────────────────────

partners.push(
  partner('p-bussola', 'Câmbio Bússola', 'fx'),
  partner('p-prisma', 'Prisma Câmbio', 'fx'),
  partner('p-meridiano', 'Meridiano Câmbio', 'fx'),
  partner('p-orbita', 'Órbita eSIM', 'telecom'),
  partner('p-conecta', 'Conecta Global', 'telecom'),
  partner('p-nomade', 'NômadeTel', 'telecom'),
  partner('p-amparo', 'Amparo Seguros', 'insurance'),
  partner('p-chegada', 'Chegada Tranquila Transfers', 'transfer'),
  partner('p-vistofacil', 'Visto Fácil Assessoria', 'visa'),
  partner('p-horizonte', 'Banco Horizonte', 'financial'),
  partner('p-credifacil', 'Credifácil Educação', 'financial'),
  partner('p-aurora', 'Aurora Crédito', 'financial'),
  partner('p-ponte', 'Cooperativa Ponte', 'financial'),
  partner('p-atlantica', 'Atlântica Linhas Aéreas', 'airline'),
  partner('p-aerovia', 'Aerovia Sul', 'airline'),
  partner('p-boreal', 'Boreal Air', 'airline'),
  partner('p-austral', 'Austral Wings', 'airline'),
);

const ALL = ['*'];

export const offers: ServiceOffer[] = [
  // Câmbio
  { id: 'off-bussola-cartao', partnerId: 'p-bussola', category: 'fx', title: 'Cartão pré-pago internacional', description: 'Cartão recarregável aceito no exterior, com app para acompanhar gastos.', countries: ALL, fx: { product: 'cartao', spreadBps: 380, feeBRL: 0, deliveryDays: 3 }, policyId: 'pol-cambio', active: true },
  { id: 'off-bussola-especie', partnerId: 'p-bussola', category: 'fx', title: 'Moeda em espécie com entrega', description: 'Entrega em casa em até 2 dias úteis nas capitais.', countries: ALL, fx: { product: 'especie', spreadBps: 450, feeBRL: 1500, deliveryDays: 2 }, policyId: 'pol-cambio', active: true },
  { id: 'off-bussola-remessa', partnerId: 'p-bussola', category: 'fx', title: 'Remessa para conta no exterior', description: 'Envio para conta em seu nome no país de destino.', countries: ALL, fx: { product: 'remessa', spreadBps: 220, feeBRL: 4000, deliveryDays: 2 }, policyId: 'pol-cambio', active: true },
  { id: 'off-prisma-cartao', partnerId: 'p-prisma', category: 'fx', title: 'Cartão multimoedas', description: 'Até 6 moedas no mesmo cartão, com recarga pelo app.', countries: ALL, fx: { product: 'cartao', spreadBps: 340, feeBRL: 990, deliveryDays: 5 }, policyId: 'pol-cambio', active: true },
  { id: 'off-prisma-especie', partnerId: 'p-prisma', category: 'fx', title: 'Moeda em espécie para retirada', description: 'Retirada em loja parceira com hora marcada.', countries: ALL, fx: { product: 'especie', spreadBps: 500, feeBRL: 0, deliveryDays: 1 }, policyId: 'pol-cambio', active: true },
  { id: 'off-meridiano-cartao', partnerId: 'p-meridiano', category: 'fx', title: 'Cartão pré-pago sem tarifa', description: 'Cartão pré-pago sem tarifa de emissão.', countries: ALL, fx: { product: 'cartao', spreadBps: 420, feeBRL: 0, deliveryDays: 4 }, policyId: 'pol-cambio', active: true },
  { id: 'off-meridiano-remessa', partnerId: 'p-meridiano', category: 'fx', title: 'Remessa internacional', description: 'Transferência para escola ou conta no exterior.', countries: ALL, fx: { product: 'remessa', spreadBps: 190, feeBRL: 5900, deliveryDays: 1 }, policyId: 'pol-cambio', active: true },
  // Telefonia
  { id: 'off-orbita-10', partnerId: 'p-orbita', category: 'telecom', title: 'eSIM 10 GB · 30 dias', description: 'Ativação pelo QR code antes do embarque.', countries: ALL, price: money(11900, 'BRL'), per: 'once', telecom: { kind: 'esim', dataGB: 10, days: 30, calls: false, shippingDays: 0 }, policyId: 'pol-telecom', active: true },
  { id: 'off-orbita-20', partnerId: 'p-orbita', category: 'telecom', title: 'eSIM 20 GB · 30 dias', description: 'Ativação pelo QR code antes do embarque.', countries: ALL, price: money(17900, 'BRL'), per: 'once', telecom: { kind: 'esim', dataGB: 20, days: 30, calls: false, shippingDays: 0 }, policyId: 'pol-telecom', active: true },
  { id: 'off-orbita-ilimitado', partnerId: 'p-orbita', category: 'telecom', title: 'eSIM ilimitado · 30 dias', description: 'Dados ilimitados com velocidade reduzida após 3 GB por dia.', countries: ALL, price: money(25900, 'BRL'), per: 'once', telecom: { kind: 'esim', dataGB: 0, days: 30, calls: false, shippingDays: 0 }, policyId: 'pol-telecom', active: true },
  { id: 'off-conecta-chip', partnerId: 'p-conecta', category: 'telecom', title: 'Chip físico 15 GB + ligações · 30 dias', description: 'Chip enviado para sua casa, com número local e ligações ilimitadas no país.', countries: ALL, price: money(14900, 'BRL'), per: 'once', telecom: { kind: 'chip', dataGB: 15, days: 30, calls: true, shippingDays: 5 }, policyId: 'pol-telecom', active: true },
  { id: 'off-conecta-90', partnerId: 'p-conecta', category: 'telecom', title: 'eSIM 50 GB · 90 dias', description: 'Para os primeiros três meses, com recarga pelo app.', countries: ALL, price: money(38900, 'BRL'), per: 'once', telecom: { kind: 'esim', dataGB: 50, days: 90, calls: false, shippingDays: 0 }, policyId: 'pol-telecom', active: true },
  { id: 'off-nomade-5', partnerId: 'p-nomade', category: 'telecom', title: 'eSIM 5 GB · 15 dias', description: 'Para a chegada, até contratar um plano local.', countries: ALL, price: money(6900, 'BRL'), per: 'once', telecom: { kind: 'esim', dataGB: 5, days: 15, calls: false, shippingDays: 0 }, policyId: 'pol-telecom', active: true },
  { id: 'off-nomade-30', partnerId: 'p-nomade', category: 'telecom', title: 'eSIM 30 GB · 60 dias', description: 'Ativação automática ao chegar ao destino.', countries: ALL, price: money(28900, 'BRL'), per: 'once', telecom: { kind: 'esim', dataGB: 30, days: 60, calls: false, shippingDays: 0 }, policyId: 'pol-telecom', active: true },
  // Extras
  { id: 'off-amparo-essencial', partnerId: 'p-amparo', category: 'insurance', title: 'Seguro-viagem estudante — Essencial', description: 'Despesas médicas e hospitalares, bagagem e assistência 24 h. Valor por semana.', countries: ALL, price: money(4200, 'BRL'), per: 'week', policyId: 'pol-servico', active: true },
  { id: 'off-amparo-completo', partnerId: 'p-amparo', category: 'insurance', title: 'Seguro-viagem estudante — Completo', description: 'Cobertura ampliada, odontológica e retorno antecipado. Valor por semana.', countries: ALL, price: money(6800, 'BRL'), per: 'week', policyId: 'pol-servico', active: true },
  { id: 'off-chegada-transfer', partnerId: 'p-chegada', category: 'transfer', title: 'Transfer do aeroporto', description: 'Motorista com placa na saída do desembarque até sua hospedagem.', countries: ALL, price: money(29000, 'BRL'), per: 'once', policyId: 'pol-servico', active: true },
  { id: 'off-visto-completo', partnerId: 'p-vistofacil', category: 'visa', title: 'Assessoria completa para visto de estudante', description: 'Checklist, revisão de documentos e acompanhamento do pedido. As taxas consulares não estão incluídas.', countries: ['CA', 'AU', 'NZ', 'GB'], price: money(120000, 'BRL'), per: 'once', policyId: 'pol-servico', active: true },
  { id: 'off-visto-orientacao', partnerId: 'p-vistofacil', category: 'visa', title: 'Orientação documental para imigração', description: 'Sessão online e checklist para entrada como estudante.', countries: ['IE', 'MT', 'PT'], price: money(45000, 'BRL'), per: 'once', policyId: 'pol-servico', active: true },
];

export const lenders: Lender[] = [
  { partnerId: 'p-horizonte', name: 'Banco Horizonte', rates: [{ maxInstallments: 12, monthlyRate: 0.0149 }, { maxInstallments: 24, monthlyRate: 0.0165 }, { maxInstallments: 48, monthlyRate: 0.0179 }], minInstallments: 6, maxInstallments: 48, tacBRL: 35000, minDownPct: 0.1, maxAmountBRL: 15_000_000, maxIncomeCommitment: 0.3 },
  { partnerId: 'p-credifacil', name: 'Credifácil Educação', rates: [{ maxInstallments: 18, monthlyRate: 0.0129 }, { maxInstallments: 36, monthlyRate: 0.0145 }], minInstallments: 6, maxInstallments: 36, tacBRL: 0, minDownPct: 0.2, maxAmountBRL: 12_000_000, maxIncomeCommitment: 0.25 },
  { partnerId: 'p-aurora', name: 'Aurora Crédito', rates: [{ maxInstallments: 24, monthlyRate: 0.0189 }, { maxInstallments: 60, monthlyRate: 0.0215 }], minInstallments: 3, maxInstallments: 60, tacBRL: 19900, minDownPct: 0, maxAmountBRL: 20_000_000, maxIncomeCommitment: 0.35 },
  { partnerId: 'p-ponte', name: 'Cooperativa Ponte', rates: [{ maxInstallments: 12, monthlyRate: 0.0109 }, { maxInstallments: 24, monthlyRate: 0.0119 }], minInstallments: 6, maxInstallments: 24, tacBRL: 15000, minDownPct: 0.3, maxAmountBRL: 8_000_000, maxIncomeCommitment: 0.3 },
];

export const airlines: Airline[] = [
  { code: 'ATL', name: 'Atlântica Linhas Aéreas', partnerId: 'p-atlantica', programId: 'lp-atlantica' },
  { code: 'AVS', name: 'Aerovia Sul', partnerId: 'p-aerovia' },
  { code: 'BOR', name: 'Boreal Air', partnerId: 'p-boreal', programId: 'lp-boreal' },
  { code: 'AUS', name: 'Austral Wings', partnerId: 'p-austral', programId: 'lp-austral' },
];

/** Programas de fidelidade fictícios com resgate integrado (simula parceria com o programa). */
export const loyaltyPrograms: LoyaltyProgram[] = [
  { id: 'lp-atlantica', name: 'Atlântica Milhas', airlineCode: 'ATL', partnerId: 'p-atlantica' },
  { id: 'lp-boreal', name: 'Boreal Club', airlineCode: 'BOR', partnerId: 'p-boreal' },
  { id: 'lp-austral', name: 'Austral Points', airlineCode: 'AUS', partnerId: 'p-austral' },
];

export const airports: Airport[] = [
  { code: 'GRU', city: 'São Paulo', country: 'BR', name: 'Guarulhos' },
  { code: 'GIG', city: 'Rio de Janeiro', country: 'BR', name: 'Galeão' },
  { code: 'BSB', city: 'Brasília', country: 'BR', name: 'Presidente Juscelino Kubitschek' },
  { code: 'CNF', city: 'Belo Horizonte', country: 'BR', name: 'Confins' },
  { code: 'SSA', city: 'Salvador', country: 'BR', name: 'Salvador' },
  { code: 'REC', city: 'Recife', country: 'BR', name: 'Guararapes' },
  { code: 'FOR', city: 'Fortaleza', country: 'BR', name: 'Pinto Martins' },
  { code: 'MCZ', city: 'Maceió', country: 'BR', name: 'Zumbi dos Palmares' },
  { code: 'POA', city: 'Porto Alegre', country: 'BR', name: 'Salgado Filho' },
  { code: 'CWB', city: 'Curitiba', country: 'BR', name: 'Afonso Pena' },
  { code: 'FLN', city: 'Florianópolis', country: 'BR', name: 'Hercílio Luz' },
  { code: 'BEL', city: 'Belém', country: 'BR', name: 'Val-de-Cans' },
  { code: 'MAO', city: 'Manaus', country: 'BR', name: 'Eduardo Gomes' },
  { code: 'DUB', city: 'Dublin', country: 'IE', name: 'Dublin' },
  { code: 'YYZ', city: 'Toronto', country: 'CA', name: 'Pearson' },
  { code: 'YVR', city: 'Vancouver', country: 'CA', name: 'Vancouver' },
  { code: 'LHR', city: 'Londres', country: 'GB', name: 'Heathrow' },
  { code: 'MLA', city: 'Malta', country: 'MT', name: 'Malta' },
  { code: 'SYD', city: 'Sydney', country: 'AU', name: 'Kingsford Smith' },
  { code: 'AKL', city: 'Auckland', country: 'NZ', name: 'Auckland' },
  { code: 'LIS', city: 'Lisboa', country: 'PT', name: 'Humberto Delgado' },
];

export const seed = {
  countries,
  cities,
  partners,
  policies,
  schools,
  courses,
  accommodations,
  schoolFees,
  offers,
  lenders,
  airlines,
  airports,
  loyaltyPrograms,
  fxRates: DEMO_FX_RATES,
};

export type Seed = typeof seed;

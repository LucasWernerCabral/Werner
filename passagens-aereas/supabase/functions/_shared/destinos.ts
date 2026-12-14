// Cidades e aeroportos conhecidos pelo app: nomes, país, continente e posição no mapa.
// A Travelpayouts devolve destinos além destes; nesse caso o nome vem do próprio serviço.
import type { Destino } from './tipos.ts';

type L = [iata: string, cidade: string, ufOuPais: string, lat: number, lon: number, aeroportos?: string[]];

const BR: L[] = [
  ['MCZ', 'Maceió', 'AL', -9.51, -35.79], ['REC', 'Recife', 'PE', -8.13, -34.92], ['AJU', 'Aracaju', 'SE', -10.98, -37.07],
  ['SSA', 'Salvador', 'BA', -12.91, -38.33], ['JPA', 'João Pessoa', 'PB', -7.15, -34.95], ['NAT', 'Natal', 'RN', -5.77, -35.37],
  ['FOR', 'Fortaleza', 'CE', -3.78, -38.53], ['SLZ', 'São Luís', 'MA', -2.59, -44.24], ['THE', 'Teresina', 'PI', -5.06, -42.82],
  ['BEL', 'Belém', 'PA', -1.38, -48.48], ['MAO', 'Manaus', 'AM', -3.04, -60.05], ['BSB', 'Brasília', 'DF', -15.87, -47.92],
  ['GYN', 'Goiânia', 'GO', -16.63, -49.22], ['CGB', 'Cuiabá', 'MT', -15.65, -56.12], ['CGR', 'Campo Grande', 'MS', -20.47, -54.67],
  ['SAO', 'São Paulo', 'SP', -23.43, -46.47, ['GRU', 'CGH', 'VCP']], ['RIO', 'Rio de Janeiro', 'RJ', -22.81, -43.25, ['GIG', 'SDU']],
  ['BHZ', 'Belo Horizonte', 'MG', -19.63, -43.97, ['CNF', 'PLU']], ['VIX', 'Vitória', 'ES', -20.26, -40.29], ['CWB', 'Curitiba', 'PR', -25.53, -49.18],
  ['FLN', 'Florianópolis', 'SC', -27.67, -48.55], ['POA', 'Porto Alegre', 'RS', -29.99, -51.17], ['IGU', 'Foz do Iguaçu', 'PR', -25.6, -54.49],
  ['BPS', 'Porto Seguro', 'BA', -16.44, -39.08], ['IOS', 'Ilhéus', 'BA', -14.82, -39.03], ['FEN', 'Fernando de Noronha', 'PE', -3.85, -32.42],
  ['JJD', 'Jericoacoara', 'CE', -2.91, -40.36], ['NVT', 'Navegantes', 'SC', -26.88, -48.65], ['PMW', 'Palmas', 'TO', -10.29, -48.36],
  ['PVH', 'Porto Velho', 'RO', -8.71, -63.9], ['RBR', 'Rio Branco', 'AC', -9.87, -67.89], ['MCP', 'Macapá', 'AP', 0.05, -51.07],
  ['BVB', 'Boa Vista', 'RR', 2.85, -60.69], ['UDI', 'Uberlândia', 'MG', -18.88, -48.23], ['JDO', 'Juazeiro do Norte', 'CE', -7.22, -39.27],
  ['PNZ', 'Petrolina', 'PE', -9.36, -40.57], ['CPV', 'Campina Grande', 'PB', -7.27, -35.9], ['STM', 'Santarém', 'PA', -2.42, -54.79],
  ['LDB', 'Londrina', 'PR', -23.33, -51.14], ['BYO', 'Bonito', 'MS', -21.25, -56.45],
];

const MUNDO: L[] = [
  ['BUE', 'Buenos Aires', 'AR', -34.82, -58.54, ['EZE', 'AEP']], ['MVD', 'Montevidéu', 'UY', -34.84, -56.03], ['SCL', 'Santiago', 'CL', -33.39, -70.79],
  ['LIM', 'Lima', 'PE', -12.02, -77.11], ['BOG', 'Bogotá', 'CO', 4.7, -74.15], ['CTG', 'Cartagena', 'CO', 10.44, -75.51],
  ['ASU', 'Assunção', 'PY', -25.24, -57.52], ['CUZ', 'Cusco', 'PE', -13.54, -71.94], ['UIO', 'Quito', 'EC', -0.13, -78.36],
  ['MDZ', 'Mendoza', 'AR', -32.83, -68.79], ['BRC', 'Bariloche', 'AR', -41.15, -71.16], ['PDP', 'Punta del Este', 'UY', -34.86, -55.09],
  ['PTY', 'Cidade do Panamá', 'PA', 9.07, -79.38], ['CUN', 'Cancún', 'MX', 21.04, -86.87], ['MEX', 'Cidade do México', 'MX', 19.44, -99.07, ['MEX', 'NLU']],
  ['PUJ', 'Punta Cana', 'DO', 18.57, -68.36], ['HAV', 'Havana', 'CU', 22.99, -82.41], ['AUA', 'Aruba', 'AW', 12.5, -70.02],
  ['SJO', 'San José', 'CR', 9.99, -84.2], ['MIA', 'Miami', 'US', 25.79, -80.29], ['MCO', 'Orlando', 'US', 28.43, -81.31, ['MCO', 'SFB']],
  ['NYC', 'Nova York', 'US', 40.64, -73.78, ['JFK', 'EWR', 'LGA']], ['LAX', 'Los Angeles', 'US', 33.94, -118.41, ['LAX', 'BUR', 'LGB', 'SNA', 'ONT']], ['LAS', 'Las Vegas', 'US', 36.08, -115.15],
  ['YTO', 'Toronto', 'CA', 43.68, -79.63, ['YYZ', 'YTZ']], ['LIS', 'Lisboa', 'PT', 38.77, -9.13], ['OPO', 'Porto', 'PT', 41.24, -8.68],
  ['FAO', 'Faro', 'PT', 37.01, -7.97], ['MAD', 'Madri', 'ES', 40.47, -3.56], ['BCN', 'Barcelona', 'ES', 41.3, 2.08],
  ['PAR', 'Paris', 'FR', 49.01, 2.55, ['CDG', 'ORY', 'BVA']], ['ROM', 'Roma', 'IT', 41.8, 12.25, ['FCO', 'CIA']], ['MIL', 'Milão', 'IT', 45.63, 8.72, ['MXP', 'LIN', 'BGY']],
  ['LON', 'Londres', 'GB', 51.47, -0.45, ['LHR', 'LGW', 'STN', 'LTN', 'LCY', 'SEN']], ['AMS', 'Amsterdã', 'NL', 52.31, 4.76], ['FRA', 'Frankfurt', 'DE', 50.04, 8.56],
  ['BER', 'Berlim', 'DE', 52.37, 13.5], ['ZRH', 'Zurique', 'CH', 47.46, 8.55], ['VIE', 'Viena', 'AT', 48.11, 16.57],
  ['PRG', 'Praga', 'CZ', 50.1, 14.26], ['BUD', 'Budapeste', 'HU', 47.44, 19.26], ['ATH', 'Atenas', 'GR', 37.94, 23.94],
  ['DUB', 'Dublin', 'IE', 53.42, -6.27], ['BRU', 'Bruxelas', 'BE', 50.9, 4.48, ['BRU', 'CRL']], ['IST', 'Istambul', 'TR', 41.26, 28.74, ['IST', 'SAW']],
  ['DXB', 'Dubai', 'AE', 25.25, 55.36, ['DXB', 'DWC']], ['DOH', 'Doha', 'QA', 25.27, 51.61], ['TLV', 'Tel Aviv', 'IL', 32.01, 34.89],
  ['CAI', 'Cairo', 'EG', 30.12, 31.41], ['CPT', 'Cidade do Cabo', 'ZA', -33.97, 18.6], ['JNB', 'Joanesburgo', 'ZA', -26.14, 28.25],
  ['CMN', 'Casablanca', 'MA', 33.37, -7.59], ['LAD', 'Luanda', 'AO', -8.86, 13.23], ['RAI', 'Praia', 'CV', 14.92, -23.49],
  ['TYO', 'Tóquio', 'JP', 35.77, 140.39, ['NRT', 'HND']], ['BKK', 'Bangkok', 'TH', 13.69, 100.75, ['BKK', 'DMK']], ['SIN', 'Singapura', 'SG', 1.36, 103.99],
  ['HKG', 'Hong Kong', 'HK', 22.31, 113.91], ['DPS', 'Bali', 'ID', -8.75, 115.17], ['MLE', 'Maldivas', 'MV', 4.19, 73.53],
  ['DEL', 'Nova Délhi', 'IN', 28.56, 77.1], ['SYD', 'Sydney', 'AU', -33.95, 151.18], ['AKL', 'Auckland', 'NZ', -37.01, 174.79],
  ['WAS', 'Washington', 'US', 38.95, -77.45, ['IAD', 'DCA', 'BWI']], ['CHI', 'Chicago', 'US', 41.98, -87.9, ['ORD', 'MDW']],
  ['SFO', 'São Francisco', 'US', 37.62, -122.38, ['SFO', 'OAK', 'SJC']],
];

export const PAISES: Record<string, [nome: string, continente: string]> = {
  BR: ['Brasil', 'América do Sul'], AR: ['Argentina', 'América do Sul'], UY: ['Uruguai', 'América do Sul'], CL: ['Chile', 'América do Sul'],
  PE: ['Peru', 'América do Sul'], CO: ['Colômbia', 'América do Sul'], PY: ['Paraguai', 'América do Sul'], EC: ['Equador', 'América do Sul'],
  BO: ['Bolívia', 'América do Sul'], VE: ['Venezuela', 'América do Sul'], GY: ['Guiana', 'América do Sul'], SR: ['Suriname', 'América do Sul'],
  PA: ['Panamá', 'América Central e Caribe'], DO: ['República Dominicana', 'América Central e Caribe'], CU: ['Cuba', 'América Central e Caribe'],
  AW: ['Aruba', 'América Central e Caribe'], CW: ['Curaçao', 'América Central e Caribe'], CR: ['Costa Rica', 'América Central e Caribe'],
  JM: ['Jamaica', 'América Central e Caribe'], BS: ['Bahamas', 'América Central e Caribe'], GT: ['Guatemala', 'América Central e Caribe'],
  MX: ['México', 'América do Norte'], US: ['Estados Unidos', 'América do Norte'], CA: ['Canadá', 'América do Norte'],
  PT: ['Portugal', 'Europa'], ES: ['Espanha', 'Europa'], FR: ['França', 'Europa'], IT: ['Itália', 'Europa'], GB: ['Reino Unido', 'Europa'],
  NL: ['Holanda', 'Europa'], DE: ['Alemanha', 'Europa'], CH: ['Suíça', 'Europa'], AT: ['Áustria', 'Europa'], CZ: ['República Tcheca', 'Europa'],
  HU: ['Hungria', 'Europa'], GR: ['Grécia', 'Europa'], IE: ['Irlanda', 'Europa'], BE: ['Bélgica', 'Europa'], TR: ['Turquia', 'Europa'],
  PL: ['Polônia', 'Europa'], DK: ['Dinamarca', 'Europa'], SE: ['Suécia', 'Europa'], NO: ['Noruega', 'Europa'], FI: ['Finlândia', 'Europa'],
  HR: ['Croácia', 'Europa'], IS: ['Islândia', 'Europa'], RU: ['Rússia', 'Europa'],
  AE: ['Emirados Árabes', 'Ásia'], QA: ['Catar', 'Ásia'], IL: ['Israel', 'Ásia'], JP: ['Japão', 'Ásia'], TH: ['Tailândia', 'Ásia'],
  SG: ['Singapura', 'Ásia'], HK: ['Hong Kong', 'Ásia'], ID: ['Indonésia', 'Ásia'], MV: ['Maldivas', 'Ásia'], IN: ['Índia', 'Ásia'],
  CN: ['China', 'Ásia'], KR: ['Coreia do Sul', 'Ásia'], VN: ['Vietnã', 'Ásia'], SA: ['Arábia Saudita', 'Ásia'], JO: ['Jordânia', 'Ásia'],
  EG: ['Egito', 'África'], ZA: ['África do Sul', 'África'], MA: ['Marrocos', 'África'], AO: ['Angola', 'África'], CV: ['Cabo Verde', 'África'],
  MZ: ['Moçambique', 'África'], KE: ['Quênia', 'África'], TZ: ['Tanzânia', 'África'], SN: ['Senegal', 'África'],
  AU: ['Austrália', 'Oceania'], NZ: ['Nova Zelândia', 'Oceania'],
};

export const CONTINENTES = ['América do Sul', 'América Central e Caribe', 'América do Norte', 'Europa', 'África', 'Ásia', 'Oceania'];

export const UFS: Record<string, string> = {
  AC: 'Acre', AL: 'Alagoas', AP: 'Amapá', AM: 'Amazonas', BA: 'Bahia', CE: 'Ceará', DF: 'Distrito Federal', ES: 'Espírito Santo',
  GO: 'Goiás', MA: 'Maranhão', MT: 'Mato Grosso', MS: 'Mato Grosso do Sul', MG: 'Minas Gerais', PA: 'Pará', PB: 'Paraíba', PR: 'Paraná',
  PE: 'Pernambuco', PI: 'Piauí', RJ: 'Rio de Janeiro', RN: 'Rio Grande do Norte', RS: 'Rio Grande do Sul', RO: 'Rondônia', RR: 'Roraima',
  SC: 'Santa Catarina', SP: 'São Paulo', SE: 'Sergipe', TO: 'Tocantins',
};

/** Aeroporto principal de cada estado, para frases como "moro em Alagoas". */
export const AEROPORTO_DO_ESTADO: Record<string, string> = {
  AC: 'RBR', AL: 'MCZ', AP: 'MCP', AM: 'MAO', BA: 'SSA', CE: 'FOR', DF: 'BSB', ES: 'VIX', GO: 'GYN', MA: 'SLZ', MT: 'CGB', MS: 'CGR',
  MG: 'BHZ', PA: 'BEL', PB: 'JPA', PR: 'CWB', PE: 'REC', PI: 'THE', RJ: 'RIO', RN: 'NAT', RS: 'POA', RO: 'PVH', RR: 'BVB', SC: 'FLN',
  SP: 'SAO', SE: 'AJU', TO: 'PMW',
};

/** Aeroportos próximos de quem mora em Alagoas (item 8). */
export const PROXIMOS_DE_MACEIO = ['REC', 'AJU', 'SSA'];

function montar(l: L, br: boolean): Destino {
  const [iata, cidade, x, lat, lon, aeroportos] = l;
  const pais = br ? 'BR' : x;
  const [paisNome, continente] = PAISES[pais] ?? [pais, 'Outros'];
  return { iata, cidade, ...(br ? { uf: x } : {}), pais, paisNome, continente, lat, lon, ...(aeroportos ? { aeroportos } : {}) };
}

export const DESTINOS: Destino[] = [...BR.map((l) => montar(l, true)), ...MUNDO.map((l) => montar(l, false))];

const POR_IATA = new Map<string, Destino>();
for (const d of DESTINOS) {
  POR_IATA.set(d.iata, d);
  d.aeroportos?.forEach((a) => { if (!POR_IATA.has(a)) POR_IATA.set(a, d); });
}

export function destino(iata: string): Destino | undefined {
  return POR_IATA.get(iata.toUpperCase());
}

/** Aeroportos para a busca no Google: todos os da cidade, separados por vírgula (SAO → GRU,CGH,VCP). */
export function aeroportosDaBusca(iata: string): string {
  const d = destino(iata);
  return d && d.iata === iata.toUpperCase() && d.aeroportos?.length ? d.aeroportos.join(',') : iata.toUpperCase();
}

/** Código usado na busca em tempo real (aeroporto principal quando a cidade tem vários). */
export function aeroportoPrincipal(iata: string): string {
  const d = destino(iata);
  return d && d.iata === iata.toUpperCase() && d.aeroportos?.length ? d.aeroportos[0] : iata.toUpperCase();
}

export function nomeLocal(iata: string): string {
  const d = destino(iata);
  return d ? d.cidade : iata.toUpperCase();
}

export function semAcento(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

const APELIDOS: Record<string, string> = {
  'sampa': 'SAO', 'sp': 'SAO', 'guarulhos': 'SAO', 'congonhas': 'SAO', 'campinas': 'SAO', 'rio': 'RIO', 'bh': 'BHZ', 'confins': 'BHZ',
  'floripa': 'FLN', 'noronha': 'FEN', 'foz': 'IGU', 'new york': 'NYC', 'ny': 'NYC', 'nova iorque': 'NYC', 'london': 'LON', 'paris': 'PAR',
  'rome': 'ROM', 'milao': 'MIL', 'milan': 'MIL', 'madrid': 'MAD', 'lisbon': 'LIS', 'montevideo': 'MVD', 'assuncao': 'ASU',
  'cidade do mexico': 'MEX', 'panama': 'PTY', 'amsterda': 'AMS', 'amsterdam': 'AMS', 'toquio': 'TYO', 'tokyo': 'TYO', 'cabo verde': 'RAI',
  'buenos aires': 'BUE', 'santiago do chile': 'SCL', 'bariloche': 'BRC', 'disney': 'MCO', 'cape town': 'CPT',
};

/** Procura uma cidade pelo nome, código ou apelido (sem acento, sem diferença de maiúsculas). */
export function procurarLocal(texto: string): Destino | undefined {
  const t = semAcento(texto.trim());
  if (!t) return undefined;
  if (/^[a-z]{3}$/.test(t) && destino(t)) return destino(t);
  if (APELIDOS[t]) return destino(APELIDOS[t]);
  return DESTINOS.find((d) => semAcento(d.cidade) === t);
}

/** Sugestões para o campo de aeroporto. */
export function sugerirLocais(texto: string, limite = 8): Destino[] {
  const t = semAcento(texto.trim());
  if (!t) return [];
  const pont = (d: Destino) => {
    const c = semAcento(d.cidade);
    if (d.iata.toLowerCase() === t || d.aeroportos?.some((a) => a.toLowerCase() === t)) return 0;
    if (c.startsWith(t)) return 1;
    if (c.includes(t) || semAcento(d.paisNome).startsWith(t) || (d.uf && semAcento(UFS[d.uf]).startsWith(t))) return 2;
    return 9;
  };
  return DESTINOS.map((d) => [pont(d), d] as const).filter(([p]) => p < 9).sort((a, b) => a[0] - b[0]).slice(0, limite).map(([, d]) => d);
}

/** Distância em km entre duas cidades conhecidas (para estimar tempo e, na demonstração, preço). */
export function distanciaKm(a: string, b: string): number | null {
  const x = destino(a), y = destino(b);
  if (!x || !y) return null;
  const r = Math.PI / 180;
  const dLat = (y.lat - x.lat) * r, dLon = (y.lon - x.lon) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(x.lat * r) * Math.cos(y.lat * r) * Math.sin(dLon / 2) ** 2;
  return Math.round(2 * 6371 * Math.asin(Math.sqrt(h)));
}

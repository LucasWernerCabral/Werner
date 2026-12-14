// Fontes de preços.
// - Travelpayouts (Aviasales Data API): preços vistos por outros viajantes nas últimas 48 h; aceita pesquisa só com a origem.
// - Google Flights pela SerpApi: preço em tempo real para uma rota e datas, e o Google Explore
//   (destinos mais baratos saindo de um aeroporto num mês, com as datas sugeridas pelo Google).
// - Simulado: só na demonstração, para mostrar as telas sem chaves. Nunca é apresentado como preço real.
import { DESTINOS, PAISES, aeroportosDaBusca, destino, distanciaKm, semAcento } from './destinos.ts';
import { diasEntre, diaDaSemana, hojeMaceio, somarDias } from './datas.ts';
import type { FonteId, InsightsPreco, Oferta, TipoPreco } from './tipos.ts';

export interface ConsultaPeriodo {
  origem: string;
  destino?: string; // vazio = todos os destinos
  ida: string; // AAAA-MM ou AAAA-MM-DD
  volta?: string; // AAAA-MM ou AAAA-MM-DD
  somenteIda?: boolean;
  direto?: boolean;
  adultos: number;
  limite?: number;
}

export interface ConsultaTempoReal {
  origem: string;
  destino: string;
  ida: string;
  volta?: string;
  adultos: number;
  direto?: boolean;
  /** open jaw: a volta sai deste aeroporto */
  origemVolta?: string;
}

export interface ConsultaExplorar {
  origem: string;
  /** mês da ida, 1 a 12 (o Google só aceita os próximos 6 meses) */
  mes: number;
  /** 1 fim de semana, 2 uma semana, 3 duas semanas */
  duracao: 1 | 2 | 3;
  adultos: number;
  /** só destinos no Brasil */
  brasil?: boolean;
  direto?: boolean;
}

export interface RespostaTempoReal {
  ofertas: Oferta[];
  insights?: InsightsPreco;
  linkBusca: string;
}

export interface Provedor {
  id: FonteId;
  nome: string;
  porPeriodo?(q: ConsultaPeriodo): Promise<Oferta[]>;
  tempoReal?(q: ConsultaTempoReal): Promise<RespostaTempoReal>;
  explorar?(q: ConsultaExplorar): Promise<Oferta[]>;
}

export type Medidor = (fonte: FonteId, ms: number, ok: boolean) => void;

type Base = Omit<Oferta, 'chave' | 'destinoNome' | 'pais' | 'nacional' | 'continente' | 'vendedores' | 'avisos' | 'precoTotal' | 'moeda'> & Partial<Pick<Oferta, 'destinoNome' | 'pais' | 'avisos'>>;

/** Completa nome, país, continente, total e chave de uma oferta. */
export function completarOferta(b: Base): Oferta {
  const d = destino(b.destino);
  const pais = d?.pais ?? b.pais ?? '';
  const precoPorPessoa = Math.round(b.precoPorPessoa);
  const o: Oferta = {
    ...b,
    destinoNome: d?.cidade ?? b.destinoNome ?? b.destino,
    pais,
    nacional: pais === 'BR',
    continente: d?.continente ?? PAISES[pais]?.[1] ?? 'Outros',
    precoPorPessoa,
    precoTotal: precoPorPessoa * b.adultos,
    moeda: 'BRL',
    vendedores: [{ fonte: b.fonte, nome: nomeFonte(b.fonte), precoPorPessoa, link: b.link }],
    avisos: b.avisos ?? [],
    chave: '',
  };
  if (o.volta) o.dias = diasEntre(o.ida, o.volta);
  o.chave = [o.origem, o.destino, o.ida, o.volta ?? '', o.companhia, o.numeroVoo ?? o.partida ?? ''].join('|');
  return o;
}

export function nomeFonte(f: FonteId): string {
  return f === 'google_flights' ? 'Google Flights' : f === 'travelpayouts' ? 'Aviasales (Travelpayouts)' : 'Simulação';
}

/** Código do país a partir do nome em português que o Google devolve (ex.: "França" → FR). */
const PAIS_POR_NOME = new Map(Object.entries(PAISES).map(([c, [n]]) => [semAcento(n).toLowerCase(), c]));
const APELIDOS_PAIS: Record<string, string> = { 'estados unidos': 'US', 'reino unido': 'GB', 'tchequia': 'CZ', 'republica tcheca': 'CZ', 'paises baixos': 'NL', 'holanda': 'NL', 'emirados arabes unidos': 'AE' };
export function codigoPais(nome: string | undefined): string {
  if (!nome) return '';
  const k = semAcento(nome).toLowerCase().trim();
  return PAIS_POR_NOME.get(k) ?? APELIDOS_PAIS[k] ?? nome;
}

async function medir<T>(fonte: FonteId, medidor: Medidor | undefined, fn: () => Promise<T>): Promise<T> {
  const t0 = Date.now();
  try {
    const r = await fn();
    medidor?.(fonte, Date.now() - t0, true);
    return r;
  } catch (e) {
    medidor?.(fonte, Date.now() - t0, false);
    throw e;
  }
}

// ───────────── Travelpayouts ─────────────

interface CidadeTP { code: string; name: string | null; country_code: string; coordinates?: { lat: number; lon: number } }

export function travelpayouts(opts: { token: string; marker?: string; market?: string; medidor?: Medidor; fetcher?: typeof fetch }): Provedor {
  const f = opts.fetcher ?? fetch;
  let cidades: Map<string, CidadeTP> | null = null;
  async function nomes(): Promise<Map<string, CidadeTP>> {
    if (cidades) return cidades;
    try {
      const r = await f('https://api.travelpayouts.com/data/pt/cities.json');
      const lista = (await r.json()) as CidadeTP[];
      cidades = new Map(lista.map((c) => [c.code, c]));
    } catch {
      cidades = new Map();
    }
    return cidades;
  }
  return {
    id: 'travelpayouts',
    nome: 'Aviasales (Travelpayouts)',
    async porPeriodo(q) {
      return medir('travelpayouts', opts.medidor, async () => {
        const p = new URLSearchParams({
          origin: q.origem, departure_at: q.ida, sorting: 'price', currency: 'brl', page: '1',
          limit: String(q.limite ?? (q.destino ? 200 : 1000)), one_way: String(!!q.somenteIda), direct: String(!!q.direto),
          unique: String(!q.destino),
        });
        if (q.destino) p.set('destination', q.destino);
        if (q.volta && !q.somenteIda) p.set('return_at', q.volta);
        if (opts.market) p.set('market', opts.market);
        const r = await f(`https://api.travelpayouts.com/aviasales/v3/prices_for_dates?${p}`, { headers: { 'X-Access-Token': opts.token, 'Accept-Encoding': 'gzip' } });
        if (!r.ok) throw new Error(`Travelpayouts respondeu ${r.status}`);
        const j = await r.json() as { success: boolean; error?: string; data: TPItem[] };
        if (!j.success) throw new Error('Travelpayouts: ' + (j.error ?? 'erro'));
        const mapa = q.destino ? null : await nomes();
        const visto = new Date().toISOString();
        return j.data.map((it) => {
          const c = mapa?.get(it.destination);
          return completarOferta({
            fonte: 'travelpayouts', tipoPreco: 'cache_48h',
            origem: it.origin, destino: it.destination,
            destinoNome: c?.name ?? undefined, pais: c?.country_code,
            ida: it.departure_at.slice(0, 10), volta: it.return_at ? it.return_at.slice(0, 10) : undefined,
            adultos: q.adultos, precoPorPessoa: it.price,
            companhia: it.airline, numeroVoo: it.flight_number ? `${it.airline}${it.flight_number}` : undefined,
            escalas: Math.max(it.transfers ?? 0, it.return_transfers ?? 0),
            duracaoMin: it.duration_to ?? it.duration, partida: it.departure_at.slice(11, 16),
            link: 'https://www.aviasales.com' + it.link + (opts.marker ? `&marker=${encodeURIComponent(opts.marker)}` : ''),
            vistoEm: visto,
          });
        });
      });
    },
  };
}

interface TPItem {
  origin: string; destination: string; price: number; airline: string; flight_number?: string;
  departure_at: string; return_at?: string; transfers?: number; return_transfers?: number;
  duration?: number; duration_to?: number; link: string;
}

// ───────────── Google Flights (SerpApi) ─────────────

interface GEDestino {
  name?: string; country?: string; gps_coordinates?: { latitude: number; longitude: number };
  destination_airport?: { code?: string }; start_date?: string; end_date?: string;
  flight_price?: number; flight_duration?: number; number_of_stops?: number; airline?: string;
}

/** Link do Google Flights já com a rota e as datas. */
export function urlGoogleFlights(origem: string, destino: string, ida: string, volta?: string): string {
  const q = `Voos de ${origem} para ${destino} em ${ida}${volta ? ` volta ${volta}` : ' só ida'}`;
  return `https://www.google.com/travel/flights?hl=pt-BR&curr=BRL&q=${encodeURIComponent(q)}`;
}

interface GFTrecho { departure_airport: { id: string; time: string }; arrival_airport: { id: string; time: string }; duration: number; airline: string; flight_number: string; extensions?: string[] }
interface GFOpcao { flights: GFTrecho[]; layovers?: { duration: number; id: string; overnight?: boolean }[]; total_duration: number; price?: number; extensions?: string[] }

export function googleFlights(opts: { chave: string; medidor?: Medidor; fetcher?: typeof fetch }): Provedor {
  const f = opts.fetcher ?? fetch;
  return {
    id: 'google_flights',
    nome: 'Google Flights',
    async tempoReal(q) {
      return medir('google_flights', opts.medidor, async () => {
        // todos os aeroportos da cidade (São Paulo = Guarulhos, Congonhas e Viracopos), como no site do Google
        const o = aeroportosDaBusca(q.origem), d = aeroportosDaBusca(q.destino);
        // deep_search: mesmos resultados do Google Flights no navegador (um pouco mais lento)
        const p = new URLSearchParams({ engine: 'google_flights', currency: 'BRL', hl: 'pt-br', gl: 'br', adults: String(q.adultos), deep_search: 'true', api_key: opts.chave });
        if (q.origemVolta && q.volta) {
          p.set('type', '3');
          p.set('multi_city_json', JSON.stringify([
            { departure_id: o, arrival_id: d, date: q.ida },
            { departure_id: aeroportosDaBusca(q.origemVolta), arrival_id: o, date: q.volta },
          ]));
        } else {
          p.set('departure_id', o); p.set('arrival_id', d); p.set('outbound_date', q.ida);
          if (q.volta) { p.set('type', '1'); p.set('return_date', q.volta); } else p.set('type', '2');
        }
        if (q.direto) p.set('stops', '1');
        const r = await f(`https://serpapi.com/search.json?${p}`);
        const j = await r.json() as {
          error?: string; best_flights?: GFOpcao[]; other_flights?: GFOpcao[];
          price_insights?: { lowest_price?: number; price_level?: string; typical_price_range?: [number, number] };
          search_metadata?: { google_flights_url?: string };
        };
        if (!r.ok || j.error) throw new Error('Google Flights: ' + (j.error ?? r.status));
        const link = j.search_metadata?.google_flights_url ?? 'https://www.google.com/travel/flights';
        const visto = new Date().toISOString();
        const opcoes = [...(j.best_flights ?? []), ...(j.other_flights ?? [])].filter((x) => typeof x.price === 'number');
        const ofertas = opcoes.map((x) => {
          const avisos: string[] = [];
          for (let i = 0; i < x.flights.length - 1; i++) {
            if (x.flights[i].arrival_airport.id !== x.flights[i + 1].departure_airport.id) {
              avisos.push(`Troca de aeroporto na conexão (${x.flights[i].arrival_airport.id} → ${x.flights[i + 1].departure_airport.id})`);
            }
          }
          if (x.layovers?.some((l) => l.overnight)) avisos.push('Conexão com pernoite');
          if ((x.extensions ?? []).some((e) => /separate|separad/i.test(e))) avisos.push('Bilhetes separados');
          const primeiro = x.flights[0], ultimo = x.flights[x.flights.length - 1];
          const cias = [...new Set(x.flights.map((t) => t.airline))];
          return completarOferta({
            fonte: 'google_flights', tipoPreco: 'tempo_real',
            origem: q.origem, destino: q.destino, ida: q.ida, volta: q.volta,
            adultos: q.adultos,
            // No Google Flights o preço mostrado é o total de todos os passageiros (validar com a chave real na Fase 7).
            precoPorPessoa: x.price! / q.adultos,
            companhia: cias.join(' + '), numeroVoo: x.flights.map((t) => t.flight_number.replace(/\s/g, '')).join('/'),
            escalas: x.flights.length - 1, duracaoMin: x.total_duration,
            partida: primeiro.departure_airport.time.slice(11, 16), chegada: ultimo.arrival_airport.time.slice(11, 16),
            link, vistoEm: visto, avisos,
          });
        });
        const pi = j.price_insights;
        const insights: InsightsPreco | undefined = pi ? {
          menor: pi.lowest_price, faixaTipica: pi.typical_price_range,
          nivel: pi.price_level === 'low' ? 'baixo' : pi.price_level === 'high' ? 'alto' : pi.price_level ? 'tipico' : undefined,
        } : undefined;
        return { ofertas, insights, linkBusca: link };
      });
    },
    async explorar(q) {
      return medir('google_flights', opts.medidor, async () => {
        // adultos = 1: o preço volta por pessoa, sem depender de como o Google soma os passageiros
        const p = new URLSearchParams({
          engine: 'google_travel_explore', departure_id: aeroportosDaBusca(q.origem), currency: 'BRL', hl: 'pt-br', gl: 'br',
          adults: '1', month: String(q.mes), travel_duration: String(q.duracao), api_key: opts.chave,
        });
        if (q.brasil) p.set('arrival_area_id', '/m/015fr');
        if (q.direto) p.set('stops', '1');
        const r = await f(`https://serpapi.com/search.json?${p}`);
        const j = await r.json() as { error?: string; destinations?: GEDestino[] };
        if (!r.ok || j.error) throw new Error('Google Explore: ' + (j.error ?? r.status));
        const visto = new Date().toISOString();
        return (j.destinations ?? [])
          .filter((x) => typeof x.flight_price === 'number' && x.flight_price > 0 && x.destination_airport?.code && x.start_date)
          .map((x) => {
            const codigo = x.destination_airport!.code!;
            const cidade = destino(codigo)?.iata ?? codigo; // GIG → RIO, para juntar com as outras fontes
            const ida = x.start_date!, volta = x.end_date || undefined;
            const pais = q.brasil ? 'BR' : codigoPais(x.country);
            return completarOferta({
              fonte: 'google_flights', tipoPreco: 'sugestao_google',
              origem: q.origem, destino: cidade, destinoNome: x.name, pais,
              ida, volta, adultos: q.adultos, precoPorPessoa: x.flight_price!,
              companhia: x.airline ?? '—', escalas: x.number_of_stops ?? 0, duracaoMin: x.flight_duration,
              link: urlGoogleFlights(q.origem, codigo, ida, volta),
              vistoEm: visto,
              coords: x.gps_coordinates ? [x.gps_coordinates.latitude, x.gps_coordinates.longitude] : undefined,
            });
          });
      });
    },
  };
}

// ───────────── Simulação (demonstração) ─────────────

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  // mistura final (fmix32) para que mudar o último caractere mude o número inteiro
  h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

const CIAS: Record<string, string[]> = {
  BR: ['LATAM', 'GOL', 'Azul'],
  'América do Sul': ['LATAM', 'Aerolíneas Argentinas', 'GOL', 'JetSMART', 'SKY Airline', 'Avianca'],
  'América Central e Caribe': ['Copa Airlines', 'LATAM', 'Avianca'],
  'América do Norte': ['American Airlines', 'LATAM', 'United Airlines', 'Delta Air Lines', 'Copa Airlines'],
  Europa: ['TAP Air Portugal', 'Iberia', 'Air France', 'KLM', 'LATAM', 'Lufthansa', 'Air Europa'],
  'África': ['TAP Air Portugal', 'Emirates', 'Turkish Airlines', 'Qatar Airways'],
  'Ásia': ['Emirates', 'Qatar Airways', 'Turkish Airlines'],
  Oceania: ['Emirates', 'Qatar Airways', 'LATAM'],
};

export function simulado(opts: { agora?: () => Date } = {}): Provedor {
  const agora = opts.agora ?? (() => new Date());
  const preco = (o: string, d: string, ida: string, volta: string | undefined, extra: string) => {
    const km = distanciaKm(o, d) ?? 3000;
    const nacional = destino(d)?.pais === 'BR' && destino(o)?.pais === 'BR';
    let base = nacional ? 170 + km * 0.36 : 620 + km * 0.31;
    const mes = Number(ida.slice(5, 7));
    base *= [1.28, 1.12, 0.95, 0.92, 0.9, 0.98, 1.25, 1.02, 0.94, 0.96, 0.97, 1.22][mes - 1];
    const w = diaDaSemana(ida);
    base *= w === 5 || w === 0 ? 1.08 : w === 2 || w === 3 ? 0.92 : 1;
    const hoje = hojeMaceio(agora());
    const antes = diasEntre(hoje, ida);
    base *= antes < 14 ? 1.35 : antes < 30 ? 1.15 : antes > 150 ? 1.06 : 1;
    if (!volta) base *= 0.55;
    // oscilação ao longo dos dias, para o histórico ter movimento
    const dia = Math.floor(agora().getTime() / 86400000);
    const onda = 1 + 0.1 * Math.sin((dia + hash(o + d) * 20) / 3.2) + 0.06 * (hash(`${o}${d}${ida}${volta}${dia}${extra}`) - 0.5);
    return Math.max(nacional ? 189 : 690, Math.round(base * onda * (0.85 + 0.3 * hash(o + d + ida + (volta ?? '')))));
  };
  const ciasDe = (d: string) => CIAS[destino(d)?.pais === 'BR' ? 'BR' : destino(d)?.continente ?? 'Europa'] ?? CIAS.Europa;
  const oferta = (o: string, d: string, ida: string, volta: string | undefined, adultos: number, i: number, tipo: TipoPreco) => {
    const cias = ciasDe(d);
    const cia = cias[Math.floor(hash(o + d + ida + i) * cias.length)];
    const km = distanciaKm(o, d) ?? 3000;
    const nacional = destino(d)?.pais === 'BR';
    const escalas = km < 900 ? (hash(d + i) < 0.6 ? 0 : 1) : nacional ? (hash(d + i) < 0.25 ? 0 : 1) : 1 + (hash(o + d + i) < 0.35 ? 1 : 0);
    const h = 5 + Math.floor(hash(d + ida + i) * 17);
    const duracao = Math.round(km / 12.5 + 40 + escalas * (70 + hash(i + d) * 120));
    const fim = h * 60 + Math.floor(hash(ida + d) * 4) * 15 + duracao;
    const extra = String(i);
    return completarOferta({
      fonte: 'simulado', tipoPreco: tipo, origem: o, destino: d, ida, volta, adultos,
      precoPorPessoa: preco(o, d, ida, volta, extra) * (1 + escalas * -0.04 + i * 0.035),
      companhia: cia, numeroVoo: `${cia.slice(0, 2).toUpperCase()}${1000 + Math.floor(hash(o + d + i) * 8000)}`,
      escalas, duracaoMin: duracao,
      partida: `${String(h).padStart(2, '0')}:${String(Math.floor(hash(ida + d) * 4) * 15).padStart(2, '0')}`,
      chegada: `${String(Math.floor(fim / 60) % 24).padStart(2, '0')}:${String(fim % 60).padStart(2, '0')}`,
      bagagem: hash(cia + d) < 0.5 ? 'Só bagagem de mão' : '1 mala de 23 kg',
      link: `https://www.google.com/travel/flights?q=${encodeURIComponent(`voos de ${o} para ${d} em ${ida}${volta ? ' volta ' + volta : ''}`)}`,
      vistoEm: agora().toISOString(),
    });
  };
  return {
    id: 'simulado',
    nome: 'Simulação',
    async porPeriodo(q) {
      const mes = q.ida.slice(0, 7);
      const dias = Number(new Date(Date.UTC(Number(mes.slice(0, 4)), Number(mes.slice(5, 7)), 0)).getUTCDate());
      const destinos = q.destino ? [q.destino] : DESTINOS.map((d) => d.iata).filter((d) => d !== q.origem && destino(d)?.cidade !== destino(q.origem)?.cidade);
      const out: Oferta[] = [];
      for (const d of destinos) {
        const amostras = q.destino ? dias : 6;
        for (let k = 0; k < amostras; k++) {
          const diaIda = q.ida.length === 10 ? q.ida : `${mes}-${String(1 + Math.floor((q.destino ? k : hash(d + k) * dias)) % dias).padStart(2, '0')}`;
          let volta: string | undefined;
          if (!q.somenteIda) {
            if (q.volta && q.volta.length === 10) volta = q.volta;
            else volta = somarDias(diaIda, 4 + Math.floor(hash(d + diaIda) * 11));
            if (q.volta && q.volta.length === 7 && volta.slice(0, 7) !== q.volta) volta = somarDias(diaIda, 7);
          }
          const of = oferta(q.origem, d, diaIda, volta, q.adultos, 0, 'simulado');
          if (q.direto && of.escalas > 0) continue;
          out.push(of);
        }
      }
      return out.sort((a, b) => a.precoPorPessoa - b.precoPorPessoa).slice(0, q.limite ?? 1000);
    },
    async tempoReal(q) {
      const n = 4 + Math.floor(hash(q.origem + q.destino + q.ida) * 4);
      const ofertas = Array.from({ length: n }, (_, i) => {
        const o = oferta(q.origem, q.destino, q.ida, q.volta, q.adultos, i, 'simulado');
        if (q.origemVolta) o.avisos.push(`Volta sai de ${q.origemVolta}`);
        return o;
      }).filter((o) => !q.direto || o.escalas === 0);
      const precos = ofertas.map((o) => o.precoPorPessoa).sort((a, b) => a - b);
      return {
        ofertas,
        insights: precos.length ? { menor: precos[0] * q.adultos, faixaTipica: [Math.round(precos[0] * 0.95 * q.adultos), Math.round(precos[precos.length - 1] * 1.1 * q.adultos)], nivel: 'tipico' } : undefined,
        linkBusca: ofertas[0]?.link ?? 'https://www.google.com/travel/flights',
      };
    },
  };
}

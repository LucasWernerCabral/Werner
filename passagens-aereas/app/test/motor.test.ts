import { describe, expect, it } from 'vitest';
import { avaliarAlertas, camposDoModelo, dentroDoHorario, pontosParaHistorico, proximaExecucao, textoDoAlerta } from '../../supabase/functions/_shared/alertas.ts';
import { classificar, estatisticas, tendencia } from '../../supabase/functions/_shared/analise.ts';
import { feriados } from '../../supabase/functions/_shared/datas.ts';
import { aeroportosDaBusca } from '../../supabase/functions/_shared/destinos.ts';
import { consolidar, executarPesquisa, rankear } from '../../supabase/functions/_shared/motor.ts';
import { completarOferta, googleFlights, simulado, travelpayouts } from '../../supabase/functions/_shared/provedores.ts';
import type { Oferta, PontoHistorico, Tarefa } from '../../supabase/functions/_shared/tipos.ts';

const agora = new Date('2026-12-13T15:00:00Z');
const sim = simulado({ agora: () => agora });

function tarefa(extra: Partial<Tarefa> = {}): Tarefa {
  return {
    id: 't1', nome: 'Férias de janeiro', descricao: '', companhiasPreferidas: [], fontes: ['simulado'],
    parametros: { modalidade: 'exploratoria', origens: ['MCZ'], destinos: [], adultos: 2, periodoInicio: '2027-01-01', periodoFim: '2027-01-31', duracaoMin: 7, duracaoMax: 10, escopo: 'ambos' },
    frequencia: 'diaria', horarios: ['08:00'], diasSemana: [], inicio: null, fim: null,
    criterios: { quedaPct: 5, menorPreco: true }, intervaloMinHoras: 12, modoEnvio: 'imediato', destinatarios: [],
    status: 'ativa', proximaExecucao: null, ultimaExecucao: null, criadoEm: agora.toISOString(), ...extra,
  };
}

describe('motor de pesquisa', () => {
  it('explorador: um destino por cidade, nacionais e internacionais, dentro do período e da duração', async () => {
    const r = await executarPesquisa(tarefa().parametros, { periodo: sim, tempoReal: sim, saldoTempoReal: 10 }, agora);
    const destinos = r.ofertas.map((o) => o.destino);
    expect(new Set(destinos).size).toBe(destinos.length);
    expect(r.ofertas.some((o) => o.nacional)).toBe(true);
    expect(r.ofertas.some((o) => !o.nacional)).toBe(true);
    expect(r.ofertas.every((o) => o.ida >= '2027-01-01' && o.volta! <= '2027-01-31' && o.dias! >= 7 && o.dias! <= 10)).toBe(true);
    expect(r.ofertas.every((o, i, a) => i === 0 || a[i - 1].precoPorPessoa <= o.precoPorPessoa)).toBe(true);
    expect(r.ofertas.every((o) => o.tipoPreco === 'simulado' && o.precoTotal === o.precoPorPessoa * 2)).toBe(true);
    expect(r.ofertas.find((o) => o.destino === 'MCZ')).toBeUndefined();
  });

  it('filtros: orçamento, região, escalas e destinos excluídos', async () => {
    const p = { ...tarefa().parametros, orcamentoPorPessoa: 6000, continentes: ['Europa'], escopo: 'internacional' as const, excluir: ['LIS'] };
    const r = await executarPesquisa(p, { periodo: sim, saldoTempoReal: 0 }, agora);
    expect(r.ofertas.length).toBeGreaterThan(0);
    expect(r.ofertas.every((o) => o.continente === 'Europa' && o.precoPorPessoa <= 6000 && o.destino !== 'LIS')).toBe(true);
  });

  it('datas exatas usam o tempo real e contam as consultas; sem saldo, usam o preço por período', async () => {
    const p = { modalidade: 'tradicional' as const, origens: ['MCZ'], destinos: ['SAO'], adultos: 2, ida: '2027-01-10', volta: '2027-01-17' };
    const r = await executarPesquisa(p, { periodo: sim, tempoReal: sim, saldoTempoReal: 5 }, agora);
    expect(r.consultas.simulado).toBe(1);
    expect(r.ofertas.length).toBeGreaterThan(2);
    expect(r.ofertas.every((o) => o.ida === '2027-01-10' && o.volta === '2027-01-17')).toBe(true);
    const sem = await executarPesquisa(p, { periodo: sim, tempoReal: sim, saldoTempoReal: 0 }, agora);
    expect(sem.ofertas.length).toBeGreaterThan(0);
    expect(sem.avisos.join(' ')).toMatch(/Limite de consultas/);
  });

  it('várias origens comparam os aeroportos', async () => {
    const p = { modalidade: 'multiplas_origens' as const, origens: ['MCZ', 'REC', 'AJU'], destinos: ['LIS'], adultos: 1, ida: '2027-05-10', volta: '2027-05-20' };
    const r = await executarPesquisa(p, { periodo: sim, tempoReal: sim, saldoTempoReal: 9 }, agora);
    expect(new Set(r.ofertas.map((o) => o.origem))).toEqual(new Set(['MCZ', 'REC', 'AJU']));
  });

  it('chegada e volta por aeroportos diferentes compara com ida e volta comum', async () => {
    const p = { modalidade: 'open_jaw' as const, origens: ['SAO'], destinos: ['LON'], origemVolta: 'ROM', adultos: 1, ida: '2027-06-01', volta: '2027-06-15' };
    const r = await executarPesquisa(p, { periodo: sim, tempoReal: sim, saldoTempoReal: 9 }, agora);
    expect(r.ofertas.some((o) => o.avisos.some((a) => a.startsWith('Bilhetes separados')))).toBe(true);
    expect(r.avisos.some((a) => /economiza|mais barato/.test(a))).toBe(true);
  });

  it('consolida a mesma viagem de duas fontes guardando os dois vendedores', () => {
    const base = { origem: 'MCZ', destino: 'REC', ida: '2027-01-10', volta: '2027-01-17', adultos: 1, companhia: 'GOL', escalas: 0, partida: '06:00', link: 'x', vistoEm: '' };
    const a = completarOferta({ ...base, fonte: 'travelpayouts', tipoPreco: 'cache_48h', precoPorPessoa: 500 });
    const b = completarOferta({ ...base, fonte: 'google_flights', tipoPreco: 'tempo_real', precoPorPessoa: 520 });
    const r = consolidar([a, b]);
    expect(r).toHaveLength(1);
    expect(r[0].tipoPreco).toBe('tempo_real');
    expect(r[0].vendedores.map((v) => v.precoPorPessoa)).toEqual([500, 520]);
  });

  it('rankings por continente e custo-benefício', async () => {
    const r = await executarPesquisa(tarefa().parametros, { periodo: sim, saldoTempoReal: 0 }, agora);
    const cont = rankear(r.ofertas, 'continente');
    expect(cont.length).toBeGreaterThan(3);
    expect(rankear(r.ofertas, 'estado').every((g) => g.ofertas.every((o) => o.nacional))).toBe(true);
    expect(rankear(r.ofertas, 'direto')[0].ofertas.every((o) => o.escalas === 0)).toBe(true);
  });
});

describe('fontes reais (respostas no formato documentado)', () => {
  it('Travelpayouts: lê prices_for_dates e monta o link', async () => {
    const fetcher = (async (url: string) => {
      if (String(url).includes('cities.json')) return new Response(JSON.stringify([{ code: 'XYZ', name: 'Cidade Nova', country_code: 'PT' }]));
      expect(String(url)).toContain('origin=MCZ');
      expect(String(url)).toContain('unique=true');
      return new Response(JSON.stringify({ success: true, data: [
        { origin: 'MCZ', destination: 'LIS', price: 3100, airline: 'TP', flight_number: '86', departure_at: '2027-01-12T22:40:00-03:00', return_at: '2027-01-20T10:00:00+00:00', transfers: 1, return_transfers: 1, duration_to: 600, link: '/search/MCZ1201LIS20011?t=1' },
        { origin: 'MCZ', destination: 'XYZ', price: 2000, airline: 'TP', departure_at: '2027-01-15T10:00:00-03:00', transfers: 0, link: '/search/x' },
      ] }));
    }) as typeof fetch;
    const tp = travelpayouts({ token: 't', marker: '123', fetcher });
    const r = await tp.porPeriodo!({ origem: 'MCZ', ida: '2027-01', volta: '2027-01', adultos: 2 });
    expect(r[0]).toMatchObject({ destino: 'LIS', destinoNome: 'Lisboa', ida: '2027-01-12', volta: '2027-01-20', dias: 8, precoTotal: 6200, tipoPreco: 'cache_48h', escalas: 1, nacional: false });
    expect(r[0].link).toBe('https://www.aviasales.com/search/MCZ1201LIS20011?t=1&marker=123');
    expect(r[1]).toMatchObject({ destinoNome: 'Cidade Nova', pais: 'PT' });
  });

  it('Google Flights: lê as opções, os avisos de troca de aeroporto e a faixa de preço', async () => {
    const fetcher = (async (url: string) => {
      expect(String(url)).toContain('departure_id=GRU%2CCGH%2CVCP'); // todos os aeroportos de São Paulo
      expect(String(url)).toContain('deep_search=true');
      return new Response(JSON.stringify({
        best_flights: [{ flights: [
          { departure_airport: { id: 'GRU', time: '2027-06-01 21:00' }, arrival_airport: { id: 'LHR', time: '2027-06-02 13:00' }, duration: 660, airline: 'LATAM', flight_number: 'LA 8084' },
        ], total_duration: 660, price: 9000 }],
        other_flights: [{ flights: [
          { departure_airport: { id: 'GRU', time: '2027-06-01 10:00' }, arrival_airport: { id: 'ORY', time: '2027-06-02 02:00' }, duration: 600, airline: 'Air France', flight_number: 'AF 1' },
          { departure_airport: { id: 'CDG', time: '2027-06-02 08:00' }, arrival_airport: { id: 'LHR', time: '2027-06-02 09:00' }, duration: 60, airline: 'Air France', flight_number: 'AF 2' },
        ], layovers: [{ duration: 360, id: 'ORY' }], total_duration: 1020, price: 7000 }],
        price_insights: { lowest_price: 7000, price_level: 'low', typical_price_range: [8000, 11000] },
        search_metadata: { google_flights_url: 'https://www.google.com/travel/flights?x' },
      }));
    }) as typeof fetch;
    const gf = googleFlights({ chave: 'k', fetcher });
    const r = await gf.tempoReal!({ origem: 'SAO', destino: 'LON', ida: '2027-06-01', volta: '2027-06-10', adultos: 2 });
    expect(r.ofertas).toHaveLength(2);
    expect(r.ofertas[0]).toMatchObject({ precoPorPessoa: 4500, precoTotal: 9000, escalas: 0, partida: '21:00', tipoPreco: 'tempo_real' });
    expect(r.ofertas[1].avisos[0]).toMatch(/Troca de aeroporto/);
    expect(r.insights).toEqual({ menor: 7000, faixaTipica: [8000, 11000], nivel: 'baixo' });
  });
});

describe('Google Explore (SerpApi)', () => {
  const resposta = {
    destinations: [
      { name: 'Rio de Janeiro', country: 'Brasil', destination_airport: { code: 'GIG' }, start_date: '2027-01-24', end_date: '2027-01-30', flight_price: 1564, flight_duration: 160, number_of_stops: 1, airline: 'Gol e LATAM', gps_coordinates: { latitude: -22.9, longitude: -43.2 } },
      { name: 'Paris', country: 'França', destination_airport: { code: 'ORY' }, start_date: '2027-01-31', end_date: '2027-02-06', flight_price: 7763, number_of_stops: 2, airline: 'Gol e Air Europa' },
      { name: 'Roma', country: 'Itália', destination_airport: { code: 'FCO' }, start_date: '2027-01-20', end_date: '2027-01-27', flight_price: 6369, number_of_stops: 1, airline: 'LATAM' },
      { name: 'Singapura', country: 'Singapura', start_date: '2027-01-01', end_date: '2027-01-07' },
      { name: 'Ushuaia', country: 'Argentina', destination_airport: { code: 'USH' }, start_date: '2027-01-10', end_date: '2027-01-17', flight_price: 3900, number_of_stops: 2, airline: 'Aerolíneas Argentinas', gps_coordinates: { latitude: -54.8, longitude: -68.3 } },
    ],
  };
  const urls: string[] = [];
  const fetcher = (async (u: string) => { urls.push(u); return new Response(JSON.stringify(resposta)); }) as unknown as typeof fetch;

  it('lê os destinos, pergunta por pessoa (1 adulto) e junta aeroporto com a cidade', async () => {
    const of = await googleFlights({ chave: 'k', fetcher }).explorar!({ origem: 'MCZ', mes: 1, duracao: 2, adultos: 2, brasil: false });
    expect(urls[0]).toContain('engine=google_travel_explore');
    expect(urls[0]).toContain('adults=1');
    expect(urls[0]).toContain('month=1');
    expect(of).toHaveLength(4); // Singapura sem preço fica de fora
    const rio = of.find((o) => o.destinoNome.includes('Rio'))!;
    expect(rio.destino).toBe('RIO');
    expect(rio.precoTotal).toBe(1564 * 2);
    expect(rio.tipoPreco).toBe('sugestao_google');
    const ush = of.find((o) => o.destino === 'USH')!;
    expect(ush.pais).toBe('AR');
    expect(ush.coords).toEqual([-54.8, -68.3]);
    expect(of.find((o) => o.destino === 'FCO' || o.destinoNome === 'Roma')!.continente).toBe('Europa');
  });

  it('no explorador, gasta uma consulta por área e deixa de fora viagens que passam do período', async () => {
    urls.length = 0;
    const gf = googleFlights({ chave: 'k', fetcher });
    const r = await executarPesquisa({ modalidade: 'exploratoria', origens: ['MCZ'], destinos: [], adultos: 2, periodoInicio: '2027-01-01', periodoFim: '2027-01-31', duracaoMin: 7, duracaoMax: 10, escopo: 'ambos' },
      { tempoReal: gf, saldoTempoReal: 10 }, agora);
    expect(urls).toHaveLength(2);
    expect(urls.some((u) => u.includes('arrival_area_id'))).toBe(true);
    expect(r.consultas.google_flights).toBe(2);
    expect(r.ofertas.some((o) => o.destinoNome === 'Paris')).toBe(false); // volta em fevereiro
    expect(r.ofertas.some((o) => o.destinoNome === 'Roma')).toBe(true);
  });

  it('destino com datas flexíveis: usa a data que o Google sugere e confere em tempo real', async () => {
    urls.length = 0;
    const gf = googleFlights({ chave: 'k', fetcher });
    const r = await executarPesquisa({ modalidade: 'flexivel', origens: ['MCZ'], destinos: ['ROM'], adultos: 2, periodoInicio: '2027-01-01', periodoFim: '2027-01-31', duracaoMin: 6, duracaoMax: 8, escopo: 'ambos' },
      { tempoReal: gf, saldoTempoReal: 10 }, agora);
    expect(urls[0]).toContain('engine=google_travel_explore');
    expect(urls[0]).not.toContain('arrival_area_id'); // Roma fica fora do Brasil
    const conferencia = urls.find((u) => u.includes('engine=google_flights&') || u.includes('engine=google_flights'));
    expect(conferencia).toContain('outbound_date=2027-01-20');
    expect(r.ofertas.some((o) => o.ida === '2027-01-20' && o.destino === 'ROM')).toBe(true);
  });

  it('destino com datas flexíveis e nenhuma pista: confere datas espalhadas pelo período', async () => {
    const vistas: string[] = [];
    const vazio = (async (u: string) => { vistas.push(u); return new Response(JSON.stringify({})); }) as unknown as typeof fetch;
    const r = await executarPesquisa({ modalidade: 'flexivel', origens: ['MCZ'], destinos: ['BUE'], adultos: 2, periodoInicio: '2027-05-01', periodoFim: '2027-05-31', duracaoMin: 5, duracaoMax: 5, escopo: 'ambos' },
      { tempoReal: googleFlights({ chave: 'k', fetcher: vazio }), saldoTempoReal: 10 }, agora);
    const idas = vistas.filter((u) => u.includes('outbound_date')).map((u) => new URL(u).searchParams.get('outbound_date'));
    expect(idas.length).toBe(3);
    expect(idas.every((d) => d! >= '2027-05-01' && d! <= '2027-05-26')).toBe(true);
    expect(r.avisos.some((a) => a.includes('datas espalhadas'))).toBe(true);
  });
});

describe('aeroportos da cidade', () => {
  it('busca em todos os aeroportos das cidades que têm mais de um', () => {
    expect(aeroportosDaBusca('SAO')).toBe('GRU,CGH,VCP');
    expect(aeroportosDaBusca('LON').split(',')).toEqual(expect.arrayContaining(['LHR', 'LGW', 'STN', 'LTN', 'LCY']));
    expect(aeroportosDaBusca('NYC')).toBe('JFK,EWR,LGA');
    expect(aeroportosDaBusca('WAS')).toBe('IAD,DCA,BWI');
    expect(aeroportosDaBusca('MCZ')).toBe('MCZ');
    expect(aeroportosDaBusca('GRU')).toBe('GRU'); // aeroporto escolhido de propósito continua sozinho
  });
});

describe('alertas, agenda e mensagens', () => {
  const ponto = (preco: number, dias: number, destino = 'REC'): PontoHistorico => ({
    chaveRota: `MCZ-${destino}-periodo-2`, origem: 'MCZ', destino, ida: '2027-01-10', fonte: 'simulado', precoPorPessoa: preco, companhia: 'GOL',
    registradoEm: new Date(agora.getTime() - dias * 86400000).toISOString(), tarefaId: 't1',
  });
  const oferta = (preco: number, destino = 'REC'): Oferta => completarOferta({
    fonte: 'simulado', tipoPreco: 'simulado', origem: 'MCZ', destino, ida: '2027-01-10', volta: '2027-01-17', adultos: 2, precoPorPessoa: preco, companhia: 'GOL', escalas: 0, link: 'https://x', vistoEm: agora.toISOString(),
  });

  it('gera alerta de queda e de menor preço, e não repete o mesmo preço', () => {
    const t = tarefa();
    const hist = [ponto(800, 3), ponto(760, 2), ponto(750, 1)];
    const novos = avaliarAlertas({ tarefa: t, ofertas: [oferta(690)], historico: hist, recentes: [], agora });
    expect(novos).toHaveLength(1);
    expect(novos[0]).toMatchObject({ tipo: 'menor_preco', precoAnterior: 750, economiaPorPessoa: 60, percentual: 8 });
    const repetido = avaliarAlertas({ tarefa: t, ofertas: [oferta(690)], historico: [...hist, ponto(690, 0)], recentes: [{ ...novos[0], id: 'a', enviado: true }], agora });
    expect(repetido).toHaveLength(0);
    const poucoMenor = avaliarAlertas({ tarefa: { ...t, criterios: { quedaReais: 5 } }, ofertas: [oferta(680)], historico: [...hist, ponto(690, 0)], recentes: [{ ...novos[0], id: 'a', enviado: true }], agora });
    expect(poucoMenor).toHaveLength(0); // dentro do intervalo e menos de 5% abaixo do último aviso
  });

  it('novo destino e limite nacional', () => {
    const t = tarefa({ criterios: { novoDestino: true, precoMaxNacional: 700 } });
    const novos = avaliarAlertas({ tarefa: t, ofertas: [oferta(650, 'SSA'), oferta(900, 'REC')], historico: [ponto(800, 1)], recentes: [], agora });
    expect(novos.map((a) => a.tipo)).toEqual(['novo_destino']);
  });

  it('próxima execução respeita frequência, horário de Maceió, dias e fim', () => {
    expect(proximaExecucao({ ...tarefa(), frequencia: '3h' }, agora)).toBe('2026-12-13T18:00:00.000Z');
    expect(proximaExecucao(tarefa(), agora)).toBe('2026-12-14T11:00:00.000Z'); // 08:00 em Maceió
    expect(proximaExecucao({ ...tarefa(), horarios: ['13:00', '07:00'] }, agora)).toBe('2026-12-13T16:00:00.000Z');
    expect(proximaExecucao({ ...tarefa(), frequencia: 'semanal', diasSemana: [5] }, agora)).toBe('2026-12-18T11:00:00.000Z');
    expect(proximaExecucao({ ...tarefa(), frequencia: 'manual' }, agora)).toBeNull();
    expect(proximaExecucao({ ...tarefa(), status: 'pausada' }, agora)).toBeNull();
    expect(proximaExecucao({ ...tarefa(), fim: '2026-12-13' }, agora)).toBeNull();
    expect(proximaExecucao({ ...tarefa(), frequencia: '6h', inicio: '2027-01-01' }, agora)).toBe('2027-01-01T03:00:00.000Z');
  });

  it('texto da mensagem segue o modelo do item 13.4 e os campos do modelo não têm quebra de linha', () => {
    const a = { tarefaNome: 'Férias de janeiro de 2027', titulo: 'Queda de preço', oferta: oferta(1450, 'BUE'), precoAnterior: 2150, economiaPorPessoa: 700, percentual: 32.56 };
    const txt = textoDoAlerta(a, agora);
    expect(txt).toContain('Destino: Buenos Aires – Argentina (BUE)');
    expect(txt).toContain('Preço anterior por pessoa: R$ 2.150,00');
    expect(txt).toContain('Valor total: R$ 2.900,00');
    expect(txt).toContain('Economia total: R$ 1.400,00');
    expect(txt).toContain('Redução: 32,56%');
    expect(camposDoModelo(a).every((c) => !c.includes('\n') && c.length > 0)).toBe(true);
    expect(dentroDoHorario('08:00', '22:00', agora)).toBe(true); // 12:00 em Maceió
    expect(dentroDoHorario('08:00', '22:00', new Date('2026-12-13T03:00:00Z'))).toBe(false);
  });

  it('histórico, tendência e indicador de oportunidade', () => {
    const pts = [900, 880, 860, 850, 830, 820, 800].map((p, i) => ponto(p, 7 - i));
    const e = estatisticas(pts, agora);
    expect(e).toMatchObject({ n: 7, menor: 800, maior: 900, ultimo: 800 });
    expect(tendencia(pts).tendencia).toBe('caindo');
    expect(classificar(760, pts).classe).toBe('excelente');
    expect(classificar(950, pts).classe).toBe('acima');
    expect(classificar(500, pts.slice(0, 2)).classe).toBe('insuficiente');
    expect(classificar(700, [], { faixaTipica: [1600, 2000] }, 2).classe).toBe('excelente');
    expect(pontosParaHistorico([oferta(700), oferta(650)], tarefa(), agora)).toHaveLength(1);
  });

  it('feriados de 2027 com Carnaval, Sexta-feira Santa e Corpus Christi', () => {
    const f = feriados(2027);
    expect(f.find((x) => x.nome === 'Sexta-feira Santa')!.data).toBe('2027-03-26');
    expect(f.filter((x) => x.nome === 'Carnaval').map((x) => x.data)).toEqual(['2027-02-08', '2027-02-09']);
    expect(f.find((x) => x.nome === 'Corpus Christi')!.data).toBe('2027-05-27');
  });
});

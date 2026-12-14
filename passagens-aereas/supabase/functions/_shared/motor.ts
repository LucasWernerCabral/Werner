// Motor de pesquisa (Fases 2 e 3): transforma os parâmetros em consultas às fontes,
// junta as ofertas repetidas, aplica os filtros e monta os rankings.
import { diasEntre, hojeMaceio, mesesDoPeriodo, somarDias, ultimoDiaDoMes } from './datas.ts';
import { destino } from './destinos.ts';
import type { Provedor } from './provedores.ts';
import { completarOferta, nomeFonte } from './provedores.ts';
import type { FonteId, InsightsPreco, Oferta, ParametrosPesquisa, ResultadoPesquisa } from './tipos.ts';

export interface Fontes {
  /** preços por período (Travelpayouts ou simulação) */
  periodo?: Provedor;
  /** preço em tempo real (Google Flights ou simulação) */
  tempoReal?: Provedor;
  /** quantas consultas em tempo real ainda cabem no limite do mês */
  saldoTempoReal: number;
}

const AVISO_BILHETES_SEPARADOS = 'Bilhetes separados: se o primeiro voo atrasar, a outra companhia não tem obrigação de remarcar. Pode exigir novo check-in e retirada de bagagem.';

export async function executarPesquisa(p: ParametrosPesquisa, fontes: Fontes, agora = new Date()): Promise<ResultadoPesquisa> {
  const consultas: Partial<Record<FonteId, number>> = {};
  const avisos: string[] = [];
  const insights: Record<string, InsightsPreco> = {};
  let saldo = fontes.saldoTempoReal;
  const hoje = hojeMaceio(agora);
  const conta = (f: FonteId) => { consultas[f] = (consultas[f] ?? 0) + 1; };

  async function tempoReal(origem: string, dest: string, ida: string, volta?: string, origemVolta?: string): Promise<Oferta[] | null> {
    if (!fontes.tempoReal?.tempoReal || saldo <= 0) return null;
    saldo--;
    conta(fontes.tempoReal.id);
    try {
      const r = await fontes.tempoReal.tempoReal({ origem, destino: dest, ida, volta, adultos: p.adultos, direto: p.maxEscalas === 0, origemVolta });
      if (r.insights) insights[`${origem}-${dest}-${ida}-${volta ?? ''}`] = r.insights;
      return r.ofertas;
    } catch (e) {
      avisos.push(`${nomeFonte(fontes.tempoReal.id)} indisponível agora: ${(e as Error).message}`);
      return null;
    }
  }

  async function periodo(origem: string, dest: string | undefined, ida: string, volta?: string, somenteIda = !!p.somenteIda): Promise<Oferta[]> {
    if (!fontes.periodo?.porPeriodo) return [];
    conta(fontes.periodo.id);
    try {
      return await fontes.periodo.porPeriodo({ origem, destino: dest, ida, volta, somenteIda, direto: p.maxEscalas === 0, adultos: p.adultos });
    } catch (e) {
      avisos.push(`${nomeFonte(fontes.periodo.id)} indisponível agora: ${(e as Error).message}`);
      return [];
    }
  }

  /** Datas exatas: tempo real primeiro; sem saldo ou sem resposta, o preço visto nas últimas 48 h. */
  async function datasExatas(o: string, d: string, ida: string, volta?: string): Promise<Oferta[]> {
    const real = await tempoReal(o, d, ida, volta);
    if (real && real.length) return real;
    const cache = await periodo(o, d, ida, volta);
    return cache.filter((x) => x.ida === ida && (!volta || x.volta === volta));
  }

  /** Período flexível: todas as combinações vistas, dentro do período e da duração. */
  async function flexivel(o: string, d: string | undefined): Promise<Oferta[]> {
    const inicio = p.periodoInicio && p.periodoInicio > hoje ? p.periodoInicio : hoje;
    const fim = p.periodoFim ?? ultimoDiaDoMes(inicio.slice(0, 7));
    const meses = mesesDoPeriodo(inicio, fim);
    const out: Oferta[] = [];
    for (const m of meses) {
      const voltas = p.somenteIda ? [undefined] : [...new Set([m, mesesDoPeriodo(m + '-01', somarDias(ultimoDiaDoMes(m), p.duracaoMax ?? 15))].flat())].slice(0, 2);
      for (const v of voltas) out.push(...(await periodo(o, d, m, v)));
    }
    return out.filter((x) => x.ida >= inicio && x.ida <= fim && (p.somenteIda || !x.volta || (
      x.volta <= fim && (x.dias ?? 0) >= (p.duracaoMin ?? 1) && (x.dias ?? 0) <= (p.duracaoMax ?? 30)
    )));
  }

  /** Google Explore: os destinos mais baratos do mês, com as datas que o Google sugere (até 6 consultas por pesquisa). */
  async function explorarGoogle(o: string, soArea?: boolean[]): Promise<Oferta[]> {
    const prov = fontes.tempoReal;
    if (!prov?.explorar) return [];
    const inicio = p.periodoInicio && p.periodoInicio > hoje ? p.periodoInicio : hoje;
    const fim = p.periodoFim ?? ultimoDiaDoMes(inicio.slice(0, 7));
    const limite = somarDias(hoje, 183).slice(0, 7);
    const meses = mesesDoPeriodo(inicio, fim).filter((m) => m <= limite);
    if (meses.length < mesesDoPeriodo(inicio, fim).length) avisos.push('O Google só sugere viagens nos próximos 6 meses; os meses seguintes usam só a Aviasales.');
    const faixa = (d: number): 1 | 2 | 3 => (d <= 4 ? 1 : d <= 10 ? 2 : 3);
    const duracoes = [...new Set([faixa(p.duracaoMin ?? 7), faixa(p.duracaoMax ?? p.duracaoMin ?? 7)])];
    const areas = soArea ?? (p.escopo === 'nacional' ? [true] : p.escopo === 'internacional' ? [false] : [true, false]);
    const pedidos = meses.flatMap((m) => duracoes.flatMap((d) => areas.map((brasil) => ({ m, d, brasil }))));
    if (pedidos.length > 6) avisos.push('Período longo: o Google foi consultado só nos primeiros meses para não gastar o limite do mês.');
    const out: Oferta[] = [];
    for (const q of pedidos.slice(0, 6)) {
      if (saldo <= 0) break;
      saldo--;
      conta(prov.id);
      try {
        out.push(...await prov.explorar({ origem: o, mes: Number(q.m.slice(5)), duracao: q.d, adultos: p.adultos, brasil: q.brasil, direto: p.maxEscalas === 0 }));
      } catch (e) {
        avisos.push(`${nomeFonte(prov.id)} indisponível agora: ${(e as Error).message}`);
      }
    }
    // o Google escolhe as datas: fica o que cabe no período disponível
    return out.filter((x) => x.ida >= inicio && x.ida <= fim && (!x.volta || x.volta <= fim));
  }

  /** Até 3 datas de ida espalhadas pelo período, com a duração média pedida. */
  function datasAmostra(): Array<{ ida: string; volta?: string }> {
    const inicio = p.periodoInicio && p.periodoInicio > hoje ? p.periodoInicio : somarDias(hoje, 1);
    const fim = p.periodoFim ?? ultimoDiaDoMes(inicio.slice(0, 7));
    const dur = Math.max(1, Math.round(((p.duracaoMin ?? 7) + (p.duracaoMax ?? p.duracaoMin ?? 7)) / 2));
    const ultima = p.somenteIda ? fim : somarDias(fim, -dur);
    if (ultima < inicio) return [];
    const total = diasEntre(inicio, ultima);
    const passos = total < 5 ? [0] : total < 14 ? [0, 1] : [0.1, 0.5, 0.9];
    const idas = [...new Set(passos.map((f) => somarDias(inicio, Math.round(total * f))))];
    return idas.map((ida) => ({ ida, volta: p.somenteIda ? undefined : somarDias(ida, dur) }));
  }

  let ofertas: Oferta[] = [];
  const datas = !!p.ida;
  const destinos = p.destinos.length ? p.destinos : [];

  if (p.ida && p.ida < hoje) avisos.push('A data de ida já passou.');

  switch (p.modalidade) {
    case 'exploratoria': {
      for (const o of p.origens) {
        const todas = [...(await explorarGoogle(o)), ...(await flexivel(o, undefined))];
        // um resultado por destino: o mais barato
        const melhor = new Map<string, Oferta>();
        for (const x of todas) {
          const k = `${x.origem}-${x.destino}`;
          if (!melhor.has(k) || x.precoPorPessoa < melhor.get(k)!.precoPorPessoa) melhor.set(k, x);
        }
        ofertas.push(...melhor.values());
      }
      if (!ofertas.length) avisos.push('Nenhum preço encontrado para essa origem e período.');
      break;
    }
    case 'open_jaw': {
      const o = p.origens[0], d = destinos[0], ov = p.origemVolta;
      if (!o || !d || !ov || !p.ida || !p.volta) { avisos.push('Informe origem, destino de ida, cidade de onde sai a volta e as duas datas.'); break; }
      const real = await tempoReal(o, d, p.ida, p.volta, ov);
      if (real) ofertas.push(...real.map((x) => ({ ...x, avisos: [...x.avisos, `Volta saindo de ${destino(ov)?.cidade ?? ov}`] })));
      // alternativa com dois bilhetes só de ida
      const ida = (await periodo(o, d, p.ida, undefined, true)).filter((x) => x.ida === p.ida).sort((a, b) => a.precoPorPessoa - b.precoPorPessoa)[0];
      const volta = (await periodo(ov, o, p.volta, undefined, true)).filter((x) => x.ida === p.volta).sort((a, b) => a.precoPorPessoa - b.precoPorPessoa)[0];
      if (ida && volta) {
        const comb = completarOferta({
          fonte: ida.fonte, tipoPreco: ida.tipoPreco, origem: o, destino: d, ida: p.ida, volta: p.volta, adultos: p.adultos,
          precoPorPessoa: ida.precoPorPessoa + volta.precoPorPessoa, companhia: ida.companhia === volta.companhia ? ida.companhia : `${ida.companhia} + ${volta.companhia}`,
          numeroVoo: `${ida.numeroVoo ?? ''}/${volta.numeroVoo ?? ''}`, escalas: Math.max(ida.escalas, volta.escalas), duracaoMin: ida.duracaoMin,
          partida: ida.partida, link: ida.link, vistoEm: ida.vistoEm,
          avisos: [`Volta saindo de ${destino(ov)?.cidade ?? ov}`, AVISO_BILHETES_SEPARADOS],
        });
        ofertas.push(comb);
      }
      // comparação com ida e volta tradicional para o mesmo destino
      const tradicional = (await datasExatas(o, d, p.ida, p.volta)).sort((a, b) => a.precoPorPessoa - b.precoPorPessoa)[0];
      const melhorOJ = ofertas.sort((a, b) => a.precoPorPessoa - b.precoPorPessoa)[0];
      if (tradicional && melhorOJ) {
        const dif = tradicional.precoPorPessoa - melhorOJ.precoPorPessoa;
        avisos.push(dif > 0
          ? `Voltando por ${destino(ov)?.cidade ?? ov} você economiza R$ ${dif.toLocaleString('pt-BR')} por pessoa em relação a ida e volta por ${destino(d)?.cidade ?? d}.`
          : `Ida e volta por ${destino(d)?.cidade ?? d} sai R$ ${Math.abs(dif).toLocaleString('pt-BR')} mais barato por pessoa.`);
        ofertas.push({ ...tradicional, avisos: [...tradicional.avisos, 'Ida e volta tradicional, para comparar'] });
      }
      break;
    }
    default: {
      if (!destinos.length) { avisos.push('Informe pelo menos um destino.'); break; }
      for (const o of p.origens) {
        for (const d of destinos) {
          if (o === d) continue;
          if (datas) ofertas.push(...(await datasExatas(o, d, p.ida!, p.somenteIda ? undefined : p.volta)));
          else {
            const flex = await flexivel(o, d);
            // datas que o Google sugere para esse destino (o Explore traz o destino só quando ele é procurado a partir da origem)
            if (fontes.tempoReal?.explorar && !p.somenteIda) {
              const noBrasil = destino(d)?.pais === 'BR';
              flex.push(...(await explorarGoogle(o, [noBrasil])).filter((x) => x.destino === d));
            }
            ofertas.push(...flex);
            // confere em tempo real as duas datas mais baratas; sem pistas, confere datas espalhadas pelo período
            if (p.conferir !== false) {
              let top: Array<{ ida: string; volta?: string }> = [...new Map(flex.sort((a, b) => a.precoPorPessoa - b.precoPorPessoa).map((x) => [`${x.ida}|${x.volta}`, x])).values()].slice(0, 2);
              if (!top.length) {
                top = datasAmostra();
                if (top.length) avisos.push('Poucos preços guardados para esse trecho: conferimos no Google Flights algumas datas espalhadas pelo período.');
              }
              for (const t of top) {
                const real = await tempoReal(o, d, t.ida, t.volta);
                if (real) ofertas.push(...real);
              }
            }
          }
        }
      }
      if (!ofertas.length) avisos.push('Nenhuma oferta encontrada para essa pesquisa.');
    }
  }

  ofertas = filtrar(consolidar(ofertas), p);
  if (saldo <= 0 && fontes.tempoReal) avisos.push('Limite de consultas em tempo real do mês atingido: os preços são os vistos nas últimas 48 horas.');
  return { parametros: p, ofertas, consultas, avisos: [...new Set(avisos)], insights, geradoEm: agora.toISOString() };
}

/** Junta a mesma viagem vinda de fontes diferentes, guardando o preço de cada vendedor (item 7). */
export function consolidar(lista: Oferta[]): Oferta[] {
  const mapa = new Map<string, Oferta>();
  for (const o of lista) {
    const k = [o.origem, o.destino, o.ida, o.volta ?? '', o.companhia, o.partida ?? o.numeroVoo ?? ''].join('|');
    const atual = mapa.get(k);
    if (!atual) { mapa.set(k, { ...o, vendedores: [...o.vendedores], avisos: [...o.avisos] }); continue; }
    for (const v of o.vendedores) if (!atual.vendedores.some((x) => x.fonte === v.fonte && x.precoPorPessoa === v.precoPorPessoa)) atual.vendedores.push(v);
    atual.avisos = [...new Set([...atual.avisos, ...o.avisos])];
    // prefere o preço em tempo real; entre iguais, o menor
    const melhor = o.tipoPreco === 'tempo_real' && atual.tipoPreco !== 'tempo_real' ? o : o.precoPorPessoa < atual.precoPorPessoa && o.tipoPreco === atual.tipoPreco ? o : null;
    if (melhor) mapa.set(k, { ...melhor, vendedores: atual.vendedores, avisos: atual.avisos });
  }
  return [...mapa.values()].map((o) => ({ ...o, vendedores: o.vendedores.sort((a, b) => a.precoPorPessoa - b.precoPorPessoa) }));
}

export function filtrar(lista: Oferta[], p: ParametrosPesquisa): Oferta[] {
  const excluir = new Set((p.excluir ?? []).map((x) => x.toUpperCase()));
  return lista.filter((o) =>
    (p.maxEscalas === undefined || o.escalas <= p.maxEscalas) &&
    (!p.orcamentoPorPessoa || o.precoPorPessoa <= p.orcamentoPorPessoa) &&
    (!p.escopo || p.escopo === 'ambos' || (p.escopo === 'nacional') === o.nacional) &&
    (!p.continentes?.length || p.continentes.includes(o.continente)) &&
    (!p.paises?.length || p.paises.includes(o.pais)) &&
    !excluir.has(o.destino),
  ).sort((a, b) => a.precoPorPessoa - b.precoPorPessoa);
}

export type CriterioRanking = 'preco' | 'continente' | 'pais' | 'estado' | 'direto' | 'tempo' | 'custo_beneficio' | 'orcamento';

/** Nota de custo-benefício: preço mais um custo por hora de viagem e por escala (quanto menor, melhor). */
export function custoBeneficio(o: Oferta): number {
  return o.precoPorPessoa + (o.duracaoMin ?? 0) / 60 * 30 + o.escalas * 120;
}

export interface GrupoRanking { titulo: string; ofertas: Oferta[] }

/** Rankings do Explorador (item 5.4). */
export function rankear(lista: Oferta[], criterio: CriterioRanking, orcamento?: number): GrupoRanking[] {
  const porPreco = [...lista].sort((a, b) => a.precoPorPessoa - b.precoPorPessoa);
  const agrupar = (chave: (o: Oferta) => string) => {
    const m = new Map<string, Oferta[]>();
    porPreco.forEach((o) => { const k = chave(o); m.set(k, [...(m.get(k) ?? []), o]); });
    return [...m.entries()].sort((a, b) => a[1][0].precoPorPessoa - b[1][0].precoPorPessoa).map(([titulo, ofertas]) => ({ titulo, ofertas }));
  };
  switch (criterio) {
    case 'continente': return agrupar((o) => o.continente);
    case 'pais': return agrupar((o) => destino(o.destino)?.paisNome ?? o.pais);
    case 'estado': return agrupar((o) => (o.nacional ? destino(o.destino)?.uf ?? 'Outros' : 'Exterior')).filter((g) => g.titulo !== 'Exterior');
    case 'direto': return [{ titulo: 'Voos diretos', ofertas: porPreco.filter((o) => o.escalas === 0) }];
    case 'tempo': return [{ titulo: 'Menor tempo de viagem', ofertas: [...lista].filter((o) => o.duracaoMin).sort((a, b) => a.duracaoMin! - b.duracaoMin!) }];
    case 'custo_beneficio': return [{ titulo: 'Melhor custo-benefício', ofertas: [...lista].sort((a, b) => custoBeneficio(a) - custoBeneficio(b)) }];
    case 'orcamento': return [{ titulo: orcamento ? `Até R$ ${orcamento.toLocaleString('pt-BR')} por pessoa` : 'Dentro do orçamento', ofertas: porPreco.filter((o) => !orcamento || o.precoPorPessoa <= orcamento) }];
    default: return [{ titulo: 'Do mais barato ao mais caro', ofertas: porPreco }];
  }
}

/** Datas mais baratas por dia de ida (calendário, item 6). */
export function melhorPorDia(lista: Oferta[]): Map<string, Oferta> {
  const m = new Map<string, Oferta>();
  for (const o of lista) if (!m.has(o.ida) || o.precoPorPessoa < m.get(o.ida)!.precoPorPessoa) m.set(o.ida, o);
  return m;
}

/** Custo efetivo de sair por outro aeroporto (item 8): passagem + deslocamento, para todos os passageiros. */
export interface CustoDeslocamento { km: number; litrosPor100: number; precoLitro: number; pedagio: number; estacionamentoDia: number; hospedagem: number }

export function custoEfetivo(o: Oferta, c: CustoDeslocamento | null): number {
  if (!c) return o.precoTotal;
  const dias = o.dias ?? 1;
  const combustivel = (c.km * 2 / 100) * c.litrosPor100 * c.precoLitro;
  return Math.round(o.precoTotal + combustivel + c.pedagio * 2 + c.estacionamentoDia * dias + c.hospedagem);
}

export function duracaoTexto(min?: number): string {
  if (!min) return '';
  const h = Math.floor(min / 60), m = min % 60;
  return h ? `${h}h${m ? String(m).padStart(2, '0') : ''}` : `${m} min`;
}

export function diasDaViagem(o: Oferta): number | undefined {
  return o.volta ? diasEntre(o.ida, o.volta) : undefined;
}

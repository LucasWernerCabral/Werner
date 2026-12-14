// Fase 4 e 5: quando uma execução gera alerta, como evitar repetição, quando a tarefa roda de novo
// e o texto da mensagem do WhatsApp (itens 10, 12 e 13).
import { br } from './datas.ts';
import { destino } from './destinos.ts';
import { duracaoTexto } from './motor.ts';
import type { Alerta, Oferta, PontoHistorico, Tarefa, TipoAlerta } from './tipos.ts';

/** Grupo de comparação: com datas fixas, a rota e as datas; com período flexível, só a rota (o mais barato do período). */
export function chaveGrupo(t: Pick<Tarefa, 'parametros'>, o: Pick<Oferta, 'origem' | 'destino' | 'ida' | 'volta' | 'adultos'>): string {
  const p = t.parametros;
  const fixo = !!p.ida && p.modalidade !== 'exploratoria' && p.modalidade !== 'flexivel';
  return fixo ? `${o.origem}-${o.destino}-${o.ida}-${o.volta ?? 'so-ida'}-${o.adultos}` : `${o.origem}-${o.destino}-periodo-${o.adultos}`;
}

export const NOME_ALERTA: Record<TipoAlerta, string> = {
  preco_max: 'Preço dentro do limite',
  queda_pct: 'Queda de preço',
  queda_reais: 'Queda de preço',
  menor_preco: 'Menor preço do monitoramento',
  promocao: 'Promoção',
  novo_destino: 'Novo destino barato',
  voo_direto: 'Voo direto no orçamento',
  aeroporto_alternativo: 'Aeroporto alternativo mais barato',
};

const PRIORIDADE: TipoAlerta[] = ['menor_preco', 'promocao', 'queda_pct', 'queda_reais', 'novo_destino', 'aeroporto_alternativo', 'voo_direto', 'preco_max'];

export interface NovoAlerta extends Omit<Alerta, 'id' | 'enviado'> { grupo: string }

export function avaliarAlertas(args: {
  tarefa: Tarefa;
  ofertas: Oferta[];
  /** histórico desta tarefa antes desta execução */
  historico: PontoHistorico[];
  /** alertas desta tarefa já gerados (para não repetir) */
  recentes: Alerta[];
  agora: Date;
  maximo?: number;
}): NovoAlerta[] {
  const { tarefa: t, ofertas, historico, recentes, agora } = args;
  const c = t.criterios;
  if (!ofertas.length) return [];
  const prefer = t.companhiasPreferidas.map((x) => x.toLowerCase());
  const lista = prefer.length ? ofertas.filter((o) => prefer.some((p) => o.companhia.toLowerCase().includes(p))) : ofertas;

  // melhor oferta de cada grupo
  const melhores = new Map<string, Oferta>();
  for (const o of lista) {
    const g = chaveGrupo(t, o);
    if (!melhores.has(g) || o.precoPorPessoa < melhores.get(g)!.precoPorPessoa) melhores.set(g, o);
  }
  const porGrupo = new Map<string, PontoHistorico[]>();
  for (const h of historico) porGrupo.set(h.chaveRota, [...(porGrupo.get(h.chaveRota) ?? []), h]);
  const destinosVistos = new Set(historico.map((h) => h.destino));
  const principal = t.parametros.origens[0];

  const novos: NovoAlerta[] = [];
  for (const [grupo, o] of melhores) {
    const ant = (porGrupo.get(grupo) ?? []).sort((a, b) => a.registradoEm.localeCompare(b.registradoEm));
    const ultimo = ant.length ? ant[ant.length - 1].precoPorPessoa : null;
    const minimo = ant.length ? Math.min(...ant.map((h) => h.precoPorPessoa)) : null;
    const media = ant.length ? ant.reduce((s, h) => s + h.precoPorPessoa, 0) / ant.length : null;
    const limite = (o.nacional ? c.precoMaxNacional : c.precoMaxInternacional) ?? c.precoMax ?? t.parametros.orcamentoPorPessoa;
    const p = o.precoPorPessoa;
    const tipos: TipoAlerta[] = [];
    if (limite && p <= limite) tipos.push('preco_max');
    if (c.quedaPct && ultimo && (ultimo - p) / ultimo * 100 >= c.quedaPct) tipos.push('queda_pct');
    if (c.quedaReais && ultimo && ultimo - p >= c.quedaReais) tipos.push('queda_reais');
    if (c.menorPreco && minimo !== null && p < minimo) tipos.push('menor_preco');
    if (c.promocao && media && ant.length >= 5 && p <= media * 0.8) tipos.push('promocao');
    if (c.novoDestino && historico.length && !destinosVistos.has(o.destino) && (!limite || p <= limite)) tipos.push('novo_destino');
    if (c.vooDireto && o.escalas === 0 && (!limite || p <= limite)) tipos.push('voo_direto');
    if (c.aeroportoAlternativo && o.origem !== principal && t.parametros.origens.length > 1) {
      const doPrincipal = lista.filter((x) => x.origem === principal && x.destino === o.destino).sort((a, b) => a.precoPorPessoa - b.precoPorPessoa)[0];
      if (doPrincipal && p <= doPrincipal.precoPorPessoa * 0.9) tipos.push('aeroporto_alternativo');
    }
    if (!tipos.length) continue;
    const tipo = PRIORIDADE.find((x) => tipos.includes(x))!;

    // sem repetição: dentro do intervalo mínimo, só avisa de novo se o preço caiu pelo menos 5% desde o último aviso
    const ultimos = recentes.filter((a) => a.chave.startsWith(`${t.id}:${grupo}:`)).sort((a, b) => b.criadoEm.localeCompare(a.criadoEm));
    const u = ultimos[0];
    if (u) {
      const horas = (agora.getTime() - Date.parse(u.criadoEm)) / 3600000;
      if (p >= u.oferta.precoPorPessoa) continue;
      if (horas < t.intervaloMinHoras && p > u.oferta.precoPorPessoa * 0.95) continue;
    }
    const anterior = ultimo ?? null;
    const economia = anterior !== null && anterior > p ? anterior - p : null;
    novos.push({
      tarefaId: t.id, tarefaNome: t.nome, tipo, grupo,
      chave: `${t.id}:${grupo}:${tipo}`,
      titulo: NOME_ALERTA[tipo],
      oferta: o,
      precoAnterior: anterior,
      economiaPorPessoa: economia,
      percentual: economia && anterior ? Math.round((economia / anterior) * 10000) / 100 : null,
      criadoEm: agora.toISOString(),
    });
  }
  return novos.sort((a, b) => (b.economiaPorPessoa ?? 0) - (a.economiaPorPessoa ?? 0) || a.oferta.precoPorPessoa - b.oferta.precoPorPessoa).slice(0, args.maximo ?? 5);
}

// ───────────── Agenda (item 10.2) ─────────────

const HORAS: Record<string, number> = { '1h': 1, '3h': 3, '6h': 6, '12h': 12 };
const UTC_MCZ = -3;

/** Próxima execução, em ISO (UTC). Horários e dias da semana são do horário de Maceió. */
export function proximaExecucao(t: Pick<Tarefa, 'frequencia' | 'horarios' | 'diasSemana' | 'inicio' | 'fim' | 'status'>, agora: Date): string | null {
  if (t.status !== 'ativa' || t.frequencia === 'manual') return null;
  const inicioMs = t.inicio ? Date.parse(t.inicio + 'T00:00:00-03:00') : 0;
  const base = new Date(Math.max(agora.getTime(), inicioMs));
  let proxima: Date | null = null;
  if (HORAS[t.frequencia]) {
    proxima = new Date(base.getTime() + (inicioMs > agora.getTime() ? 0 : HORAS[t.frequencia] * 3600000));
    proxima.setUTCSeconds(0, 0);
  } else {
    const horarios = (t.horarios.length ? t.horarios : ['08:00']).slice().sort();
    const dias = t.frequencia === 'semanal' ? (t.diasSemana.length ? t.diasSemana.slice(0, 1) : [1]) : t.diasSemana.length ? t.diasSemana : [0, 1, 2, 3, 4, 5, 6];
    const local = new Date(base.getTime() + UTC_MCZ * 3600000); // relógio de Maceió
    const diaMesInicial = local.getUTCDate();
    for (let d = 0; d <= 62 && !proxima; d++) {
      const dia = new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() + d));
      if (t.frequencia === 'mensal') { if (dia.getUTCDate() !== Math.min(diaMesInicial, 28)) continue; }
      else if (!dias.includes(dia.getUTCDay())) continue;
      for (const h of horarios) {
        const [hh, mm] = h.split(':').map(Number);
        const quando = new Date(dia.getTime() + (hh - UTC_MCZ) * 3600000 + mm * 60000);
        if (quando.getTime() > base.getTime() + 30000) { proxima = quando; break; }
      }
    }
  }
  if (!proxima) return null;
  if (t.fim && proxima.getTime() > Date.parse(t.fim + 'T23:59:59-03:00')) return null;
  return proxima.toISOString();
}

// ───────────── Mensagens (item 13.3 e 13.4) ─────────────

function reais(v: number): string {
  return 'R$ ' + v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

const NOME_TIPO_PRECO = { tempo_real: 'preço consultado agora', sugestao_google: 'menor preço sugerido pelo Google', cache_48h: 'preço visto nas últimas 48 h', simulado: 'SIMULAÇÃO, não é preço real' } as const;

/** Texto completo, no modelo do item 13.4 (usado no histórico e nas mensagens dentro da janela de 24 h). */
export function textoDoAlerta(a: Pick<Alerta, 'tarefaNome' | 'titulo' | 'oferta' | 'precoAnterior' | 'economiaPorPessoa' | 'percentual'>, quando = new Date()): string {
  const o = a.oferta;
  const linhas = [
    '*OPORTUNIDADE DE PASSAGEM AÉREA*',
    `${a.titulo}`,
    '',
    `Pesquisa: ${a.tarefaNome}`,
    `Origem: ${destino(o.origem)?.cidade ?? o.origem} (${o.origem})`,
    `Destino: ${o.destinoNome}${destino(o.destino)?.paisNome && !o.nacional ? ' – ' + destino(o.destino)!.paisNome : ''} (${o.destino})`,
    `Ida: ${br(o.ida)}`,
    ...(o.volta ? [`Retorno: ${br(o.volta)}`] : []),
    `Passageiros: ${o.adultos} ${o.adultos === 1 ? 'adulto' : 'adultos'}`,
    `Companhia: ${o.companhia} · ${o.escalas === 0 ? 'voo direto' : o.escalas + (o.escalas === 1 ? ' escala' : ' escalas')}${o.duracaoMin ? ' · ' + duracaoTexto(o.duracaoMin) : ''}`,
    ...(o.bagagem ? [`Bagagem: ${o.bagagem}`] : []),
    ...(a.precoAnterior ? [`Preço anterior por pessoa: ${reais(a.precoAnterior)}`] : []),
    `${a.precoAnterior ? 'Novo preço' : 'Preço'} por pessoa: ${reais(o.precoPorPessoa)}`,
    `Valor total: ${reais(o.precoTotal)}`,
    ...(a.economiaPorPessoa ? [`Economia total: ${reais(a.economiaPorPessoa * o.adultos)}`, `Redução: ${String(a.percentual).replace('.', ',')}%`] : []),
    `Fonte: ${o.vendedores[0]?.nome ?? o.fonte} (${NOME_TIPO_PRECO[o.tipoPreco]})`,
    ...o.avisos.map((x) => `⚠️ ${x}`),
    `Compra: ${o.link}`,
    `Pesquisa feita em ${quando.toLocaleString('pt-BR', { timeZone: 'America/Maceio', dateStyle: 'short', timeStyle: 'short' })}.`,
    'Preço e disponibilidade podem mudar até a conclusão da compra.',
  ];
  return linhas.join('\n');
}

/** Os 4 campos do modelo aprovado na Meta (cada campo numa linha só, sem quebra). */
export function camposDoModelo(a: Pick<Alerta, 'tarefaNome' | 'oferta' | 'precoAnterior' | 'economiaPorPessoa' | 'percentual'>): [string, string, string, string] {
  const o = a.oferta;
  const rota = `${destino(o.origem)?.cidade ?? o.origem} → ${o.destinoNome} · ida ${br(o.ida)}${o.volta ? ', volta ' + br(o.volta) : ''} · ${o.adultos} ${o.adultos === 1 ? 'adulto' : 'adultos'} · ${o.companhia}${o.escalas === 0 ? ', direto' : ''}`;
  const precos = `${reais(o.precoPorPessoa)} por pessoa (total ${reais(o.precoTotal)})` +
    (a.precoAnterior && a.economiaPorPessoa ? ` · antes ${reais(a.precoAnterior)}, economia de ${String(a.percentual).replace('.', ',')}%` : '') +
    (o.tipoPreco === 'cache_48h' ? ' · visto nas últimas 48 h' : o.tipoPreco === 'simulado' ? ' · SIMULAÇÃO' : '');
  const limpar = (s: string) => s.replace(/\s+/g, ' ').trim().slice(0, 900);
  return [limpar(a.tarefaNome), limpar(rota), limpar(precos), limpar(o.link)];
}

/** Resumo para o relatório diário: vários alertas numa mensagem só. */
export function textoDoRelatorio(tarefaNome: string, alertas: Pick<Alerta, 'titulo' | 'oferta'>[]): string {
  const linhas = alertas.slice(0, 10).map((a, i) =>
    `${i + 1}. ${a.oferta.destinoNome} (${a.oferta.destino}) – ${reais(a.oferta.precoPorPessoa)}/pessoa · ${br(a.oferta.ida)}${a.oferta.volta ? '–' + br(a.oferta.volta) : ''} · ${a.oferta.companhia}`);
  return [`*Relatório de passagens: ${tarefaNome}*`, `${alertas.length} oportunidade(s):`, '', ...linhas, '', 'Preço e disponibilidade podem mudar até a conclusão da compra.'].join('\n');
}

/** Está dentro do horário permitido para o contato? (HH:MM, horário de Maceió) */
export function dentroDoHorario(inicio: string, fim: string, agora: Date): boolean {
  const local = new Date(agora.getTime() + UTC_MCZ * 3600000);
  const hm = `${String(local.getUTCHours()).padStart(2, '0')}:${String(local.getUTCMinutes()).padStart(2, '0')}`;
  return inicio <= fim ? hm >= inicio && hm <= fim : hm >= inicio || hm <= fim;
}

/** Pontos do histórico de preços (item 14): o menor preço de cada grupo nesta execução ou pesquisa. */
export function pontosParaHistorico(ofertas: Oferta[], t: Pick<Tarefa, 'parametros'> & { id?: string | null }, agora: Date): PontoHistorico[] {
  const m = new Map<string, Oferta>();
  for (const o of ofertas) {
    const g = chaveGrupo(t, o);
    if (!m.has(g) || o.precoPorPessoa < m.get(g)!.precoPorPessoa) m.set(g, o);
  }
  return [...m.entries()].map(([g, o]) => ({
    chaveRota: g, origem: o.origem, destino: o.destino, ida: o.ida, volta: o.volta, fonte: o.fonte,
    precoPorPessoa: o.precoPorPessoa, companhia: o.companhia, registradoEm: agora.toISOString(), tarefaId: t.id ?? null,
  }));
}

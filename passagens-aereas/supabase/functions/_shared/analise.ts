// Fase 6: estatísticas do histórico (item 14), tendência e indicador de oportunidade (item 15.3).
import type { InsightsPreco, PontoHistorico } from './tipos.ts';

export interface Estatisticas {
  n: number;
  menor: number | null;
  maior: number | null;
  media: number | null;
  ultimo: number | null;
  variacaoDia: number | null;
  variacaoSemana: number | null;
  variacaoMes: number | null;
  /** queda em % do maior para o último */
  reducaoPct: number | null;
}

/** Último preço registrado até um instante (para calcular variações). */
function precoEm(pontos: PontoHistorico[], ms: number): number | null {
  let r: number | null = null;
  for (const p of pontos) if (Date.parse(p.registradoEm) <= ms) r = p.precoPorPessoa;
  return r;
}

/** Junta pontos do mesmo momento (várias ofertas na mesma execução) pelo menor preço. */
export function serie(pontos: PontoHistorico[]): PontoHistorico[] {
  const m = new Map<string, PontoHistorico>();
  for (const p of [...pontos].sort((a, b) => a.registradoEm.localeCompare(b.registradoEm))) {
    const k = p.registradoEm.slice(0, 16);
    if (!m.has(k) || p.precoPorPessoa < m.get(k)!.precoPorPessoa) m.set(k, p);
  }
  return [...m.values()];
}

export function estatisticas(pontosBrutos: PontoHistorico[], agora = new Date()): Estatisticas {
  const pontos = serie(pontosBrutos);
  if (!pontos.length) return { n: 0, menor: null, maior: null, media: null, ultimo: null, variacaoDia: null, variacaoSemana: null, variacaoMes: null, reducaoPct: null };
  const v = pontos.map((p) => p.precoPorPessoa);
  const ultimo = v[v.length - 1];
  const t = agora.getTime();
  const variacao = (dias: number) => {
    const antes = precoEm(pontos, t - dias * 86400000);
    return antes ? Math.round(((ultimo - antes) / antes) * 1000) / 10 : null;
  };
  const maior = Math.max(...v);
  return {
    n: pontos.length,
    menor: Math.min(...v),
    maior,
    media: Math.round(v.reduce((s, x) => s + x, 0) / v.length),
    ultimo,
    variacaoDia: variacao(1),
    variacaoSemana: variacao(7),
    variacaoMes: variacao(30),
    reducaoPct: maior > ultimo ? Math.round(((maior - ultimo) / maior) * 1000) / 10 : 0,
  };
}

export type Tendencia = 'caindo' | 'subindo' | 'estavel' | 'sem_dados';

/** Tendência dos últimos pontos por regressão linear simples (estimativa, sem garantia). */
export function tendencia(pontosBrutos: PontoHistorico[]): { tendencia: Tendencia; porDia: number } {
  const pontos = serie(pontosBrutos).slice(-20);
  if (pontos.length < 4) return { tendencia: 'sem_dados', porDia: 0 };
  const xs = pontos.map((p) => Date.parse(p.registradoEm) / 86400000), ys = pontos.map((p) => p.precoPorPessoa);
  const mx = xs.reduce((a, b) => a + b, 0) / xs.length, my = ys.reduce((a, b) => a + b, 0) / ys.length;
  let num = 0, den = 0;
  xs.forEach((x, i) => { num += (x - mx) * (ys[i] - my); den += (x - mx) ** 2; });
  const porDia = den ? num / den : 0;
  const rel = my ? (porDia / my) * 100 : 0;
  return { tendencia: rel <= -0.4 ? 'caindo' : rel >= 0.4 ? 'subindo' : 'estavel', porDia: Math.round(porDia) };
}

export type ClasseOportunidade = 'excelente' | 'boa' | 'media' | 'acima' | 'insuficiente';

export const NOME_OPORTUNIDADE: Record<ClasseOportunidade, string> = {
  excelente: 'Excelente oportunidade',
  boa: 'Boa oportunidade',
  media: 'Preço dentro da média',
  acima: 'Preço acima da média',
  insuficiente: 'Dados insuficientes para avaliação',
};

/** Classifica um preço comparando com o histórico da mesma rota e, se houver, com a faixa típica do Google Flights. */
export function classificar(preco: number, comparaveis: PontoHistorico[], insights?: InsightsPreco, adultos = 1): { classe: ClasseOportunidade; criterio: string } {
  const v = serie(comparaveis).map((p) => p.precoPorPessoa).sort((a, b) => a - b);
  if (v.length >= 5) {
    const abaixo = v.filter((x) => x > preco).length / v.length; // fração do histórico que foi mais cara
    const classe: ClasseOportunidade = abaixo >= 0.9 ? 'excelente' : abaixo >= 0.65 ? 'boa' : abaixo >= 0.35 ? 'media' : 'acima';
    return { classe, criterio: `Mais barato que ${Math.round(abaixo * 100)}% dos ${v.length} preços registrados para esta rota.` };
  }
  if (insights?.faixaTipica) {
    const [a, b] = insights.faixaTipica.map((x) => x / adultos);
    const classe: ClasseOportunidade = preco < a * 0.92 ? 'excelente' : preco < a ? 'boa' : preco <= b ? 'media' : 'acima';
    return { classe, criterio: `Faixa típica no Google Flights: R$ ${Math.round(a).toLocaleString('pt-BR')} a R$ ${Math.round(b).toLocaleString('pt-BR')} por pessoa.` };
  }
  return { classe: 'insuficiente', criterio: `Só ${v.length} preço(s) registrado(s) para esta rota; são precisos pelo menos 5.` };
}

// Datas no formato AAAA-MM-DD (sem fuso) e feriados nacionais (item 6: feriados prolongados).

export function somarDias(d: string, n: number): string {
  const [a, m, dia] = d.split('-').map(Number);
  const x = new Date(Date.UTC(a, m - 1, dia + n));
  return x.toISOString().slice(0, 10);
}

export function diasEntre(a: string, b: string): number {
  return Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000);
}

export function diaDaSemana(d: string): number {
  return new Date(d + 'T12:00:00Z').getUTCDay();
}

export function br(d: string): string {
  const [a, m, dia] = d.split('-');
  return `${dia}/${m}/${a}`;
}

export function brCurta(d: string): string {
  const [, m, dia] = d.split('-');
  return `${dia}/${m}`;
}

/** Hoje no horário de Maceió (UTC−3, sem horário de verão). */
export function hojeMaceio(agora = new Date()): string {
  return new Date(agora.getTime() - 3 * 3600000).toISOString().slice(0, 10);
}

/** Meses (AAAA-MM) que o período cobre. */
export function mesesDoPeriodo(inicio: string, fim: string): string[] {
  const out: string[] = [];
  let [a, m] = inicio.slice(0, 7).split('-').map(Number);
  const [af, mf] = fim.slice(0, 7).split('-').map(Number);
  while (a < af || (a === af && m <= mf)) {
    out.push(`${a}-${String(m).padStart(2, '0')}`);
    m++;
    if (m > 12) { m = 1; a++; }
    if (out.length > 24) break;
  }
  return out;
}

export function ultimoDiaDoMes(mes: string): string {
  const [a, m] = mes.split('-').map(Number);
  return new Date(Date.UTC(a, m, 0)).toISOString().slice(0, 10);
}

export const NOME_MES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
export const DIA_SEMANA_CURTO = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];

function pascoa(ano: number): string {
  const a = ano % 19, b = Math.floor(ano / 100), c = ano % 100, d = Math.floor(b / 4), e = b % 4;
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31), dia = ((h + l - 7 * m + 114) % 31) + 1;
  return `${ano}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
}

export interface Feriado { data: string; nome: string; prolongado: boolean }

/** Feriados nacionais do ano, com Carnaval e Corpus Christi (pontos facultativos muito usados para viajar). */
export function feriados(ano: number): Feriado[] {
  const p = pascoa(ano);
  const lista: [string, string][] = [
    [`${ano}-01-01`, 'Confraternização Universal'], [somarDias(p, -48), 'Carnaval'], [somarDias(p, -47), 'Carnaval'],
    [somarDias(p, -2), 'Sexta-feira Santa'], [`${ano}-04-21`, 'Tiradentes'], [`${ano}-05-01`, 'Dia do Trabalho'],
    [somarDias(p, 60), 'Corpus Christi'], [`${ano}-09-07`, 'Independência'], [`${ano}-10-12`, 'Nossa Senhora Aparecida'],
    [`${ano}-11-02`, 'Finados'], [`${ano}-11-15`, 'Proclamação da República'], [`${ano}-11-20`, 'Consciência Negra'],
    [`${ano}-12-25`, 'Natal'],
  ];
  return lista.map(([data, nome]) => {
    const w = diaDaSemana(data);
    return { data, nome, prolongado: w === 1 || w === 2 || w === 4 || w === 5 };
  });
}

export function feriadosNoPeriodo(inicio: string, fim: string): Feriado[] {
  const anos = new Set([Number(inicio.slice(0, 4)), Number(fim.slice(0, 4))]);
  return [...anos].flatMap(feriados).filter((f) => f.data >= inicio && f.data <= fim);
}

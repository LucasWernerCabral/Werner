// Fase 6: pesquisa escrita como conversa (item 15.1), sem custo de IA.
// Regras fixas que entendem origem, destino ou região, datas e meses, duração, passageiros,
// orçamento, voo direto e pedidos de monitoramento. O resultado sempre volta para conferência.
import { NOME_MES, somarDias, ultimoDiaDoMes } from './datas.ts';
import { AEROPORTO_DO_ESTADO, CONTINENTES, DESTINOS, PAISES, UFS, procurarLocal, semAcento } from './destinos.ts';
import type { Frequencia, ParametrosPesquisa } from './tipos.ts';

export interface Interpretacao {
  acao: 'explorar' | 'pesquisar' | 'monitorar';
  parametros: ParametrosPesquisa;
  frequencia: Frequencia;
  quedaPct?: number;
  precoMax?: number;
  entendido: string[];
  suposicoes: string[];
}

const NUMEROS: Record<string, number> = {
  um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10,
  onze: 11, doze: 12, treze: 13, catorze: 14, quatorze: 14, quinze: 15, vinte: 20, trinta: 30,
};

const REGIOES: Record<string, string> = {
  'europa': 'Europa', 'america do sul': 'América do Sul', 'caribe': 'América Central e Caribe', 'america central': 'América Central e Caribe',
  'america do norte': 'América do Norte', 'africa': 'África', 'asia': 'Ásia', 'oceania': 'Oceania', 'oriente medio': 'Ásia',
};

/** Palavras que também são nomes de cidade (Praia, em Cabo Verde) mas quase sempre aparecem no sentido comum. */
const PALAVRAS_COMUNS = new Set(['praia', 'praias', 'porto', 'natal', 'bonito', 'vitoria', 'palmas', 'sol', 'campo']);

function numero(s: string): number {
  return Number(s.replace(/\./g, '').replace(',', '.'));
}

/** Nome de lugar → código: cidade, apelido, estado ("Alagoas") ou código IATA. */
function lugar(trecho: string): { iata?: string; pais?: string; regiao?: string } {
  const t = trecho.trim().replace(/^(a|o|as|os|de|da|do|em|na|no)\s+/, '').trim();
  if (!t) return {};
  for (const [k, v] of Object.entries(REGIOES)) if (t === k || t.startsWith(k + ' ')) return { regiao: v };
  const d = procurarLocal(t);
  if (d) return { iata: d.iata };
  for (const [uf, nome] of Object.entries(UFS)) if (semAcento(nome) === t || t === uf.toLowerCase()) return { iata: AEROPORTO_DO_ESTADO[uf] };
  for (const [cod, [nome]] of Object.entries(PAISES)) if (semAcento(nome) === t || (cod === 'US' && /^(eua|usa)$/.test(t))) return { pais: cod };
  // primeira palavra que for cidade conhecida (ex.: "londres em julho")
  const palavras = t.split(/\s+/);
  for (let n = Math.min(4, palavras.length); n >= 1; n--) {
    const d2 = procurarLocal(palavras.slice(0, n).join(' '));
    if (d2) return { iata: d2.iata };
  }
  return {};
}

function proximoAnoDoMes(mes: number, hoje: string): number {
  const [a, m] = hoje.split('-').map(Number);
  return mes < m ? a + 1 : a;
}

export function interpretarFrase(texto: string, opcoes: { hoje: string; origemPadrao: string; adultosPadrao: number }): Interpretacao {
  let t = ' ' + semAcento(texto).replace(/[?!;]/g, ' ').replace(/\s+/g, ' ') + ' ';
  for (const [w, n] of Object.entries(NUMEROS)) t = t.replace(new RegExp(`\\b${w}\\b(?= (dias|semanas|adultos|pessoas|passageiros|horas|noites))`, 'g'), String(n));
  const entendido: string[] = [];
  const suposicoes: string[] = [];
  const p: ParametrosPesquisa = { modalidade: 'exploratoria', origens: [], destinos: [], adultos: opcoes.adultosPadrao };

  // ── Orçamento
  const din = /(?:ate|menos de|abaixo de|no maximo|maximo de|por ate|gastando ate|orcamento de|limite de)\s*r?\$?\s*([\d.,]+)\s*(mil)?/.exec(t);
  let orcamento: number | undefined;
  if (din) {
    orcamento = numero(din[1]) * (din[2] ? 1000 : 1);
    if (orcamento < 50) orcamento *= 1000; // "até 3,5 mil"
  }

  // ── Passageiros
  const pax = /(\d+) (adultos|pessoas|passageiros)/.exec(t);
  if (pax) p.adultos = Number(pax[1]);
  else if (/\b(com minha esposa|com meu marido|com minha mulher|eu e minha esposa|eu e meu marido|casal|nos dois|para dois|a dois)\b/.test(t)) p.adultos = 2;
  else if (/\b(sozinho|so eu|uma pessoa)\b/.test(t)) p.adultos = 1;
  else suposicoes.push(`${p.adultos} ${p.adultos === 1 ? 'adulto' : 'adultos'} (padrão)`);
  entendido.push(`${p.adultos} ${p.adultos === 1 ? 'adulto' : 'adultos'}`);

  if (orcamento) {
    const total = /\b(no total|para os dois|para todos|total)\b/.test(t) && p.adultos > 1;
    p.orcamentoPorPessoa = Math.round(total ? orcamento / p.adultos : orcamento);
    entendido.push(`Até R$ ${p.orcamentoPorPessoa.toLocaleString('pt-BR')} por pessoa${total ? ` (R$ ${orcamento.toLocaleString('pt-BR')} no total)` : ''}`);
  }

  // ── Duração
  let m = /(\d+) (?:a|ate|e|ou) (\d+) (dias|noites)/.exec(t);
  if (m) { p.duracaoMin = Number(m[1]); p.duracaoMax = Number(m[2]); }
  else if ((m = /(\d+) (dias|noites)/.exec(t))) { p.duracaoMin = p.duracaoMax = Number(m[1]); }
  else if ((m = /(\d+|uma) semanas?/.exec(t))) { p.duracaoMin = p.duracaoMax = (m[1] === 'uma' ? 1 : Number(m[1])) * 7; }
  else if (/fim de semana|final de semana/.test(t)) { p.duracaoMin = 2; p.duracaoMax = 3; }
  if (p.duracaoMin) entendido.push(p.duracaoMin === p.duracaoMax ? `Viagem de ${p.duracaoMin} dias` : `Viagem de ${p.duracaoMin} a ${p.duracaoMax} dias`);

  // ── Datas
  const datas = [...t.matchAll(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/g)].map((x) => {
    const mes = Number(x[2]);
    const ano = x[3] ? (x[3].length === 2 ? 2000 + Number(x[3]) : Number(x[3])) : proximoAnoDoMes(mes, opcoes.hoje);
    return `${ano}-${String(mes).padStart(2, '0')}-${String(Number(x[1])).padStart(2, '0')}`;
  });
  const mesesCitados = NOME_MES.map((n, i) => ({ i: i + 1, pos: t.indexOf(' ' + semAcento(n)) })).filter((x) => x.pos >= 0).sort((a, b) => a.pos - b.pos);
  const intervalo = /de (\d{1,2}) a (\d{1,2}) de ([a-z]+)/.exec(t);
  if (datas.length >= 2) {
    p.ida = datas[0]; p.volta = datas[1];
    entendido.push(`Ida ${datas[0].split('-').reverse().join('/')} e volta ${datas[1].split('-').reverse().join('/')}`);
  } else if (datas.length === 1) {
    p.ida = datas[0];
    if (p.duracaoMin) p.volta = somarDias(datas[0], p.duracaoMin);
    else p.somenteIda = /\bso (de )?ida\b/.test(t);
    entendido.push(`Ida ${datas[0].split('-').reverse().join('/')}${p.volta ? ', volta ' + p.volta.split('-').reverse().join('/') : ''}`);
  } else if (intervalo && NOME_MES.map(semAcento).includes(intervalo[3])) {
    const mes = NOME_MES.map(semAcento).indexOf(intervalo[3]) + 1;
    const ano = proximoAnoDoMes(mes, opcoes.hoje);
    const mm = String(mes).padStart(2, '0');
    p.periodoInicio = `${ano}-${mm}-${intervalo[1].padStart(2, '0')}`;
    p.periodoFim = `${ano}-${mm}-${intervalo[2].padStart(2, '0')}`;
    entendido.push(`Período de ${intervalo[1]} a ${intervalo[2]} de ${NOME_MES[mes - 1]} de ${ano}`);
  } else if (mesesCitados.length) {
    const a = mesesCitados[0].i, b = mesesCitados[mesesCitados.length - 1].i;
    const anoA = proximoAnoDoMes(a, opcoes.hoje);
    const anoB = b < a ? anoA + 1 : anoA;
    const mmA = `${anoA}-${String(a).padStart(2, '0')}`;
    p.periodoInicio = mmA + '-01' > opcoes.hoje ? mmA + '-01' : opcoes.hoje;
    p.periodoFim = ultimoDiaDoMes(`${anoB}-${String(b).padStart(2, '0')}`);
    entendido.push(a === b ? `Em ${NOME_MES[a - 1]} de ${anoA}` : `De ${NOME_MES[a - 1]} a ${NOME_MES[b - 1]}`);
  } else {
    p.periodoInicio = somarDias(opcoes.hoje, 1);
    p.periodoFim = somarDias(opcoes.hoje, 90);
    suposicoes.push('Próximos 3 meses (nenhuma data citada)');
  }
  const duracaoCitada = !!p.duracaoMin;
  const intervaloCitado = !!intervalo && !!p.periodoInicio && !datas.length;
  if (!p.ida && !p.duracaoMin && !p.somenteIda && !intervaloCitado) { p.duracaoMin = 4; p.duracaoMax = 10; suposicoes.push('Viagem de 4 a 10 dias (padrão)'); }

  // ── Origens
  const origens: string[] = [];
  const om = /(?:saindo de|partindo de|moro em|sair de|saida de|a partir de|desde) (.+?)(?= (?:para|pra|ate|em|durante|no|na|com|por|gastando|quero|qualquer|e me|monitor)\b| ?$|\.|,(?! [a-z]+ (?:e|,)))/.exec(t);
  if (om) {
    for (const parte of om[1].split(/,| e /)) { const l = lugar(parte); if (l.iata) origens.push(l.iata); }
  }
  const cmp = /compar\w* .*?(?:saindo de|de) ([a-z ,]+?)(?:$| para| pra| em )/.exec(t);
  if (!origens.length && cmp) for (const parte of cmp[1].split(/,| e /)) { const l = lugar(parte); if (l.iata) origens.push(l.iata); }
  p.origens = origens.length ? [...new Set(origens)] : [opcoes.origemPadrao];
  if (!origens.length) suposicoes.push(`Saindo de ${opcoes.origemPadrao} (origem padrão)`);
  entendido.push(`Saindo de ${p.origens.join(', ')}`);

  // ── Destino ou região
  const dm = /(?: para | pra | ir a | conhecer | viajar a )(?:a |o |as |os )?([a-z ]+?)(?= em | durante | no | na | de \d| saindo| partindo| gastando| por | com | ate | entre |,|\.| $)/.exec(t);
  const destinos: string[] = [];
  if (dm && !/^(qualquer|algum|onde)/.test(dm[1])) {
    const l = lugar(dm[1]);
    if (l.iata && !p.origens.includes(l.iata)) destinos.push(l.iata);
    else if (l.regiao) { p.continentes = [l.regiao]; entendido.push(`Região: ${l.regiao}`); }
    else if (l.pais) { p.paises = [l.pais]; entendido.push(`País: ${PAISES[l.pais][0]}`); }
  }
  // sem "para X": procura o nome de uma cidade conhecida em qualquer parte da frase (ex.: "Buenos Aires em maio")
  if (!destinos.length && !p.continentes && !p.paises && !/\bqualquer (lugar|destino)\b/.test(t)) {
    const semOrigem = om ? t.replace(om[0], ' ') : t;
    const tokens = semOrigem.trim().split(' ').filter(Boolean);
    procura: for (let n = 4; n >= 1; n--) {
      for (let i = 0; i + n <= tokens.length; i++) {
        const trecho = tokens.slice(i, i + n).join(' ');
        if (n === 1 && (trecho.length <= 3 || PALAVRAS_COMUNS.has(trecho))) continue; // evita "cai", "praia" etc. virarem cidade
        const d = procurarLocal(trecho);
        if (d && !p.origens.includes(d.iata)) { destinos.push(d.iata); break procura; }
      }
    }
  }
  for (const [k, v] of Object.entries(REGIOES)) if (!p.continentes && t.includes(' ' + k + ' ')) { p.continentes = [v]; entendido.push(`Região: ${v}`); }
  const nac = /\bnaciona(l|is)\b|\b(no|pelo|dentro do) brasil\b/.test(t), inter = /\binternaciona(l|is)\b|\bexterior\b|\bfora do brasil\b/.test(t);
  p.escopo = nac && !inter ? 'nacional' : inter && !nac ? 'internacional' : p.continentes?.some((c) => c !== 'América do Sul') || p.paises ? 'internacional' : 'ambos';
  if (p.escopo !== 'ambos') entendido.push(p.escopo === 'nacional' ? 'Destinos nacionais' : 'Destinos internacionais');
  p.destinos = destinos;

  if (/\b(voo direto|voos diretos|sem escala|sem escalas|direto)\b/.test(t)) { p.maxEscalas = 0; entendido.push('Só voos diretos'); }

  // ── Modalidade
  if (destinos.length && intervaloCitado && !duracaoCitada) {
    // "de 10 a 20 de janeiro" com destino: ida no primeiro dia e volta no último
    p.ida = p.periodoInicio; p.volta = p.periodoFim;
    delete p.periodoInicio; delete p.periodoFim;
  } else if (intervaloCitado && !p.duracaoMin) { p.duracaoMin = 2; p.duracaoMax = 30; }
  if (destinos.length) {
    p.modalidade = p.origens.length > 1 ? 'multiplas_origens' : p.ida ? 'tradicional' : 'flexivel';
    entendido.push(`Destino: ${destinos.map((d) => DESTINOS.find((x) => x.iata === d)?.cidade ?? d).join(', ')}`);
  } else {
    p.modalidade = 'exploratoria';
    if (p.ida) { p.periodoInicio = p.ida; p.periodoFim = p.volta ?? somarDias(p.ida, p.duracaoMax ?? 10); delete p.ida; delete p.volta; }
    entendido.push('Qualquer destino, do mais barato ao mais caro');
  }

  // ── Monitoramento
  const monitorar = /\b(monitor\w*|acompanh\w*|me avis\w*|avis\w* (quando|se)|alert\w*|vigi\w*)\b/.test(t) || /whatsapp/.test(t);
  let frequencia: Frequencia = 'diaria';
  if (/de hora em hora|a cada hora|toda hora/.test(t)) frequencia = '1h';
  else if ((m = /a cada (3|6|12) horas/.exec(t))) frequencia = `${m[1]}h` as Frequencia;
  else if (/semanal|toda semana|todas as semanas|por semana/.test(t)) frequencia = 'semanal';
  else if (/mensal|todo mes|por mes/.test(t)) frequencia = 'mensal';
  const quedaPct = /(reducao|queda|baixar|cair|abaix)/.test(t) ? (Number((/(\d+) ?%/.exec(t) ?? [])[1]) || 5) : undefined;
  if (monitorar) {
    entendido.push(`Monitorar ${{ '1h': 'a cada hora', '3h': 'a cada 3 horas', '6h': 'a cada 6 horas', '12h': 'a cada 12 horas', diaria: 'diariamente', semanal: 'semanalmente', mensal: 'mensalmente', horarios: '', manual: '' }[frequencia]} e avisar no WhatsApp`);
    if (quedaPct) entendido.push(`Alerta quando o preço cair ${quedaPct}% ou mais`);
  }
  return {
    acao: monitorar ? 'monitorar' : p.modalidade === 'exploratoria' ? 'explorar' : 'pesquisar',
    parametros: p,
    frequencia,
    quedaPct,
    precoMax: monitorar ? p.orcamentoPorPessoa : undefined,
    entendido,
    suposicoes,
  };
}

export const EXEMPLOS_FRASES = [
  'Tenho férias em janeiro e moro em Alagoas. Quais são os destinos nacionais e internacionais mais baratos?',
  'Quero viajar para a Europa em julho, gastando até R$ 3.500 por pessoa.',
  'Qualquer destino internacional saindo de Maceió por menos de R$ 1.500.',
  'Quero passar sete dias viajando com minha esposa durante fevereiro.',
  'Compare as passagens saindo de Maceió, Recife e São Paulo para Lisboa em maio.',
  'Monitore passagens para Buenos Aires em janeiro diariamente e me avise no WhatsApp quando o preço cair.',
];

export { CONTINENTES };

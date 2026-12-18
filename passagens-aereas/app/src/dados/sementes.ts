// Dados iniciais da demonstração. A lista de fontes é gerada de supabase/seed.sql.
import type { CategoriaFonte, Fonte } from './tipos';

type F = [id: string, nome: string, categoria: CategoriaFonte, observacao: string, ordem: number, habilitada: boolean, limite: number | null];

const LISTA: F[] = [
  ['google-flights-site', 'Google Flights', 'comparador', 'Consultado pela SerpApi (ver Provedores de dados).', 10, false, null],
  ['skyscanner', 'Skyscanner', 'comparador', '', 11, false, null],
  ['kayak', 'Kayak', 'comparador', '', 12, false, null],
  ['momondo', 'Momondo', 'comparador', '', 13, false, null],
  ['trabber', 'Trabber', 'comparador', '', 14, false, null],
  ['decolar', 'Decolar', 'agencia', '', 20, false, null],
  ['expedia', 'Expedia', 'agencia', '', 21, false, null],
  ['booking', 'Booking.com', 'agencia', '', 22, false, null],
  ['trip-com', 'Trip.com', 'agencia', '', 23, false, null],
  ['viajanet', 'Viajanet', 'agencia', '', 24, false, null],
  ['submarino-viagens', 'Submarino Viagens', 'agencia', 'Verificar se está operando (item 3.2).', 25, false, null],
  ['latam', 'LATAM', 'cia_nacional', '', 30, false, null],
  ['gol', 'GOL', 'cia_nacional', '', 31, false, null],
  ['azul', 'Azul', 'cia_nacional', '', 32, false, null],
  ['tap', 'TAP Air Portugal', 'cia_internacional', '', 40, false, null],
  ['air-france', 'Air France', 'cia_internacional', '', 41, false, null],
  ['klm', 'KLM', 'cia_internacional', '', 42, false, null],
  ['lufthansa', 'Lufthansa', 'cia_internacional', '', 43, false, null],
  ['iberia', 'Iberia', 'cia_internacional', '', 44, false, null],
  ['british-airways', 'British Airways', 'cia_internacional', '', 45, false, null],
  ['american-airlines', 'American Airlines', 'cia_internacional', '', 46, false, null],
  ['united', 'United Airlines', 'cia_internacional', '', 47, false, null],
  ['delta', 'Delta Air Lines', 'cia_internacional', '', 48, false, null],
  ['emirates', 'Emirates', 'cia_internacional', '', 49, false, null],
  ['qatar', 'Qatar Airways', 'cia_internacional', '', 50, false, null],
  ['turkish', 'Turkish Airlines', 'cia_internacional', '', 51, false, null],
  ['copa', 'Copa Airlines', 'cia_internacional', '', 52, false, null],
  ['avianca', 'Avianca', 'cia_internacional', '', 53, false, null],
  ['aerolineas', 'Aerolíneas Argentinas', 'cia_internacional', '', 54, false, null],
  ['air-europa', 'Air Europa', 'cia_internacional', '', 55, false, null],
  ['ryanair', 'Ryanair', 'low_cost', '', 60, false, null],
  ['easyjet', 'easyJet', 'low_cost', '', 61, false, null],
  ['wizz-air', 'Wizz Air', 'low_cost', '', 62, false, null],
  ['vueling', 'Vueling', 'low_cost', '', 63, false, null],
  ['jetsmart', 'JetSMART', 'low_cost', '', 64, false, null],
  ['sky-airline', 'SKY Airline', 'low_cost', '', 65, false, null],
  ['flybondi', 'Flybondi', 'low_cost', '', 66, false, null],
  ['transavia', 'Transavia', 'low_cost', '', 67, false, null],
  ['travelpayouts', 'Aviasales (Travelpayouts)', 'provedor_dados', 'Preços vistos por outros viajantes nas últimas 48 h. Usado no Explorador, no calendário e nas datas flexíveis. Grátis.', 68, true, null],
  ['google-flights', 'Google Flights (SerpApi)', 'provedor_dados', 'Preço em tempo real para rota e datas. Plano grátis com 250 consultas por mês.', 69, true, 250],
  ['duffel', 'Duffel', 'provedor_dados', 'Alternativa em tempo real (cerca de US$ 0,005 por pesquisa). Não usada.', 70, false, null],
  ['amadeus', 'Amadeus', 'provedor_dados', 'Portal Self-Service encerrado em 17/07/2026; hoje só por contrato Enterprise. Não usada.', 71, false, null],
  ['whatsapp-cloud', 'WhatsApp Business Cloud API', 'mensagens', 'API oficial da Meta, com o número de teste (grátis para até 5 números).', 80, true, null],
  ['ia-linguagem', 'Interpretador de frases', 'ia', 'Entende pesquisas escritas como conversa por regras fixas, sem custo de IA.', 90, true, null],
];

export function fontesIniciais(agora: string): Fonte[] {
  return LISTA.map(([id, nome, categoria, observacao, ordem, habilitada, limite_mensal]) => ({
    id, nome, categoria, observacao, ordem, habilitada, limite_mensal, situacao: 'nao_configurada', atualizado_em: agora,
  }));
}

export const NOME_CATEGORIA: Record<CategoriaFonte, string> = {
  comparador: 'Comparadores de passagens',
  agencia: 'Agências e plataformas de venda',
  cia_nacional: 'Companhias aéreas nacionais',
  cia_internacional: 'Companhias aéreas internacionais',
  low_cost: 'Companhias de baixo custo',
  provedor_dados: 'Provedores de dados de voos',
  mensagens: 'Mensagens',
  ia: 'Inteligência artificial',
};

/** Contatos iniciais da prévia privada (vêm de .env.privada.local, fora do repositório). */
export function contatosIniciaisDoAmbiente(): { nome: string; telefone: string; email?: string }[] | null {
  const bruto = import.meta.env.VITE_CONTATOS_INICIAIS as string | undefined;
  if (!bruto) return null;
  try {
    const lista = JSON.parse(bruto) as { nome: string; telefone: string; email?: string }[];
    return Array.isArray(lista) ? lista.filter((c) => c && typeof c.nome === 'string' && typeof c.telefone === 'string') : null;
  } catch {
    return null;
  }
}

/** Na prévia pública os números não aparecem: só os nomes, com o número a informar. */
export const CONTATOS_PUBLICOS = [
  { nome: 'Lucas Werner', final: '7997', email: 'l••••••@gmail.com' },
  { nome: 'Amanda Fontan', final: '7975', email: 'a•••••••••••@hotmail.com' },
];

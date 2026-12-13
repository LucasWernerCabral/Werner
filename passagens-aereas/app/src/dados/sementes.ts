// Dados iniciais da demonstração. A lista de fontes é a mesma de supabase/seed.sql.
import type { CategoriaFonte, Fonte, Projeto } from './tipos';

export const PROJETO_PRINCIPAL: Projeto = {
  id: '7a0e5d1c-3b2f-4c8a-9e61-2d4f8b0c5a01',
  slug: 'passagens-aereas',
  nome: 'Passagens Aéreas Inteligente',
  descricao: 'Central de pesquisa, comparação e monitoramento de passagens aéreas com alertas no WhatsApp',
};

type F = [id: string, nome: string, categoria: CategoriaFonte, observacao?: string];

const LISTA: F[] = [
  ['google-flights', 'Google Flights', 'comparador', 'Sem API pública; avaliar acesso por provedor autorizado.'],
  ['skyscanner', 'Skyscanner', 'comparador'],
  ['kayak', 'Kayak', 'comparador'],
  ['momondo', 'Momondo', 'comparador'],
  ['trabber', 'Trabber', 'comparador'],
  ['decolar', 'Decolar', 'agencia'],
  ['expedia', 'Expedia', 'agencia'],
  ['booking', 'Booking.com', 'agencia'],
  ['trip-com', 'Trip.com', 'agencia'],
  ['viajanet', 'Viajanet', 'agencia'],
  ['submarino-viagens', 'Submarino Viagens', 'agencia', 'Verificar se está operando (item 3.2).'],
  ['latam', 'LATAM', 'cia_nacional'],
  ['gol', 'GOL', 'cia_nacional'],
  ['azul', 'Azul', 'cia_nacional'],
  ['tap', 'TAP Air Portugal', 'cia_internacional'],
  ['air-france', 'Air France', 'cia_internacional'],
  ['klm', 'KLM', 'cia_internacional'],
  ['lufthansa', 'Lufthansa', 'cia_internacional'],
  ['iberia', 'Iberia', 'cia_internacional'],
  ['british-airways', 'British Airways', 'cia_internacional'],
  ['american-airlines', 'American Airlines', 'cia_internacional'],
  ['united', 'United Airlines', 'cia_internacional'],
  ['delta', 'Delta Air Lines', 'cia_internacional'],
  ['emirates', 'Emirates', 'cia_internacional'],
  ['qatar', 'Qatar Airways', 'cia_internacional'],
  ['turkish', 'Turkish Airlines', 'cia_internacional'],
  ['copa', 'Copa Airlines', 'cia_internacional'],
  ['avianca', 'Avianca', 'cia_internacional'],
  ['aerolineas', 'Aerolíneas Argentinas', 'cia_internacional'],
  ['air-europa', 'Air Europa', 'cia_internacional'],
  ['ryanair', 'Ryanair', 'low_cost'],
  ['easyjet', 'easyJet', 'low_cost'],
  ['wizz-air', 'Wizz Air', 'low_cost'],
  ['vueling', 'Vueling', 'low_cost'],
  ['jetsmart', 'JetSMART', 'low_cost'],
  ['sky-airline', 'SKY Airline', 'low_cost'],
  ['flybondi', 'Flybondi', 'low_cost'],
  ['transavia', 'Transavia', 'low_cost'],
  ['duffel', 'Duffel', 'provedor_dados', 'Provedor citado no item 24.1; comparar cobertura e custo por consulta na Fase 2.'],
  ['amadeus', 'Amadeus', 'provedor_dados', 'Portal Self-Service encerrado em 17/07/2026; hoje só por contrato Enterprise.'],
  ['whatsapp-cloud', 'WhatsApp Business Cloud API', 'mensagens', 'API oficial da Meta (item 13). Configurada na Fase 5.'],
  ['ia-linguagem', 'API de modelos de linguagem', 'ia', 'Pesquisa por linguagem natural e análises (item 15). Configurada na Fase 6.'],
];

const ORDEM_CATEGORIA: Record<CategoriaFonte, number> = {
  comparador: 10, agencia: 20, cia_nacional: 30, cia_internacional: 40, low_cost: 60, provedor_dados: 70, mensagens: 80, ia: 90,
};

export function fontesIniciais(agora: string): Fonte[] {
  const cont: Partial<Record<CategoriaFonte, number>> = {};
  return LISTA.map(([id, nome, categoria, observacao = '']) => {
    const i = (cont[categoria] = (cont[categoria] ?? -1) + 1);
    return { id, nome, categoria, observacao, habilitada: false, situacao: 'nao_configurada', ordem: ORDEM_CATEGORIA[categoria] + i, atualizado_em: agora };
  });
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
export function contatosIniciaisDoAmbiente(): { nome: string; telefone: string }[] | null {
  const bruto = import.meta.env.VITE_CONTATOS_INICIAIS as string | undefined;
  if (!bruto) return null;
  try {
    const lista = JSON.parse(bruto) as { nome: string; telefone: string }[];
    return Array.isArray(lista) ? lista.filter((c) => c && typeof c.nome === 'string' && typeof c.telefone === 'string') : null;
  } catch {
    return null;
  }
}

/** Na prévia pública os números não aparecem: só os nomes, com o número a informar. */
export const CONTATOS_PUBLICOS = [
  { nome: 'Lucas Werner', final: '7997' },
  { nome: 'Amanda Fontan', final: '7975' },
];

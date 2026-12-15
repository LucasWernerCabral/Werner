// Tipos do motor de pesquisa, usados pelo app e pelas funções do servidor (Supabase Edge Functions).

export type Modalidade = 'tradicional' | 'flexivel' | 'multiplas_origens' | 'multiplos_destinos' | 'open_jaw' | 'exploratoria';
export type Escopo = 'nacional' | 'internacional' | 'ambos';
export type FonteId = 'google_flights' | 'travelpayouts' | 'simulado';
/** tempo_real: consultado agora; sugestao_google: menor preço que o Google sugere para o destino (datas escolhidas por ele);
 *  cache_48h: visto por outros viajantes nas últimas 48 h; simulado: só na demonstração. */
export type TipoPreco = 'tempo_real' | 'sugestao_google' | 'cache_48h' | 'simulado';

export interface ParametrosPesquisa {
  modalidade: Modalidade;
  origens: string[];
  destinos: string[];
  /** open jaw: aeroporto de onde sai a volta (ex.: ida São Paulo → Londres, volta Roma → São Paulo) */
  origemVolta?: string;
  ida?: string; // AAAA-MM-DD
  volta?: string; // AAAA-MM-DD
  periodoInicio?: string;
  periodoFim?: string;
  duracaoMin?: number;
  duracaoMax?: number;
  somenteIda?: boolean;
  adultos: number;
  orcamentoPorPessoa?: number;
  escopo?: Escopo;
  continentes?: string[];
  /** códigos ISO de país (ex.: US, PT) */
  paises?: string[];
  maxEscalas?: number;
  excluir?: string[];
  /** confere os melhores resultados em tempo real (Google Flights), se houver consultas disponíveis */
  conferir?: boolean;
}

export interface Vendedor {
  fonte: FonteId;
  nome: string;
  precoPorPessoa: number;
  link: string;
}

export interface Oferta {
  chave: string;
  fonte: FonteId;
  tipoPreco: TipoPreco;
  origem: string;
  destino: string;
  destinoNome: string;
  pais: string;
  nacional: boolean;
  continente: string;
  ida: string;
  volta?: string;
  dias?: number;
  adultos: number;
  precoPorPessoa: number;
  precoTotal: number;
  moeda: 'BRL';
  companhia: string;
  numeroVoo?: string;
  escalas: number;
  duracaoMin?: number;
  partida?: string;
  chegada?: string;
  bagagem?: string;
  link: string;
  vistoEm: string;
  vendedores: Vendedor[];
  avisos: string[];
  /** latitude e longitude, quando a fonte informa (destinos fora da lista própria) */
  coords?: [number, number];
}

export interface InsightsPreco {
  menor?: number;
  faixaTipica?: [number, number];
  nivel?: 'baixo' | 'tipico' | 'alto';
}

export interface ResultadoPesquisa {
  parametros: ParametrosPesquisa;
  ofertas: Oferta[];
  consultas: Partial<Record<FonteId, number>>;
  avisos: string[];
  insights?: Record<string, InsightsPreco>;
  geradoEm: string;
}

export interface DiaCalendario {
  data: string;
  preco: number | null;
  volta?: string;
  tipoPreco: TipoPreco;
}

export interface PontoHistorico {
  chaveRota: string;
  origem: string;
  destino: string;
  ida: string;
  volta?: string;
  fonte: FonteId;
  precoPorPessoa: number;
  companhia: string;
  registradoEm: string;
  tarefaId?: string | null;
}

export type Frequencia = '1h' | '3h' | '6h' | '12h' | 'diaria' | 'semanal' | 'mensal' | 'horarios' | 'manual';
export type ModoEnvio = 'imediato' | 'relatorio_diario' | 'ambos';

export interface Criterios {
  precoMax?: number;
  precoMaxNacional?: number;
  precoMaxInternacional?: number;
  quedaPct?: number;
  quedaReais?: number;
  menorPreco?: boolean;
  promocao?: boolean;
  novoDestino?: boolean;
  vooDireto?: boolean;
  aeroportoAlternativo?: boolean;
}

export interface Tarefa {
  id: string;
  nome: string;
  descricao: string;
  parametros: ParametrosPesquisa;
  companhiasPreferidas: string[];
  fontes: FonteId[];
  frequencia: Frequencia;
  horarios: string[]; // HH:MM no horário de Maceió
  diasSemana: number[]; // 0 = domingo
  inicio: string | null;
  fim: string | null;
  criterios: Criterios;
  intervaloMinHoras: number;
  modoEnvio: ModoEnvio;
  destinatarios: string[]; // ids dos contatos
  status: 'ativa' | 'pausada' | 'encerrada';
  proximaExecucao: string | null;
  ultimaExecucao: string | null;
  criadoEm: string;
}

export interface Execucao {
  id: string;
  tarefaId: string;
  inicio: string;
  fim: string | null;
  status: 'ok' | 'erro' | 'parcial';
  ofertas: number;
  alertas: number;
  consultas: Partial<Record<FonteId, number>>;
  erro: string;
}

export type TipoAlerta = 'preco_max' | 'queda_pct' | 'queda_reais' | 'menor_preco' | 'promocao' | 'novo_destino' | 'voo_direto' | 'aeroporto_alternativo';

export interface Alerta {
  id: string;
  tarefaId: string;
  tarefaNome: string;
  tipo: TipoAlerta;
  chave: string;
  titulo: string;
  oferta: Oferta;
  precoAnterior: number | null;
  economiaPorPessoa: number | null;
  percentual: number | null;
  criadoEm: string;
  enviado: boolean;
}

export interface Mensagem {
  id: string;
  alertaId: string | null;
  tarefaId: string | null;
  contatoId: string;
  contatoNome: string;
  telefone: string;
  /** Canal da mensagem (antigas: WhatsApp). */
  canal?: 'whatsapp' | 'email';
  email?: string;
  conteudo: string;
  status: 'pendente' | 'aguardando_horario' | 'enviada' | 'entregue' | 'lida' | 'falhou' | 'simulada';
  erro: string;
  tentativas: number;
  custoEstimado: number;
  criadoEm: string;
}

export interface UsoIntegracao {
  fonte: string;
  mes: string; // AAAA-MM
  consultas: number;
  erros: number;
  tempoMedioMs: number;
  custoEstimado: number;
  ultimaConsulta: string | null;
}

export interface Destino {
  iata: string;
  cidade: string;
  uf?: string;
  pais: string; // código ISO de 2 letras
  paisNome: string;
  continente: string;
  lat: number;
  lon: number;
  /** aeroportos usados na busca em tempo real (o primeiro é o principal) */
  aeroportos?: string[];
}

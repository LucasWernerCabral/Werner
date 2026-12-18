// Tipos do app. Os do motor (ofertas, tarefas, alertas…) vêm de supabase/functions/_shared/tipos.ts.
import type { Alerta, CategoriaFonteBase, Execucao, Mensagem, ParametrosPesquisa, PontoHistorico, ResultadoPesquisa, Tarefa, UsoIntegracao } from './motor';

export type { Alerta, Execucao, Mensagem, ParametrosPesquisa, PontoHistorico, ResultadoPesquisa, Tarefa, UsoIntegracao };

export interface Perfil { id: string; nome: string; email: string }

export interface Sessao {
  usuario: Perfil;
  /** o e-mail está na lista de autorizados */
  autorizado: boolean;
}

export interface Contato {
  id: string;
  nome: string;
  /** Formato internacional (+5582999990000). Vazio só na prévia pública, onde os números não aparecem. */
  telefone: string;
  /** Só na prévia pública: o número com dígitos escondidos. */
  telefone_oculto?: string;
  /** E-mail para os alertas (vazio: não recebe por e-mail). */
  email: string;
  /** Só na prévia pública: o e-mail com letras escondidas. */
  email_oculto?: string;
  ativo: boolean;
  envio_inicio: string;
  envio_fim: string;
  consentimento_em: string | null;
  consentimento_obs: string;
  criado_em: string;
  atualizado_em: string;
}

export type ContatoEntrada = Pick<Contato, 'nome' | 'telefone' | 'ativo' | 'envio_inicio' | 'envio_fim' | 'consentimento_em' | 'consentimento_obs'> & { id?: string; email?: string };

export type CategoriaFonte = CategoriaFonteBase;
export type SituacaoFonte = 'nao_configurada' | 'em_avaliacao' | 'conectada' | 'com_falha';

export interface Fonte {
  id: string;
  nome: string;
  categoria: CategoriaFonte;
  habilitada: boolean;
  situacao: SituacaoFonte;
  observacao: string;
  limite_mensal: number | null;
  ordem: number;
  atualizado_em: string;
}

export type FonteEntrada = Pick<Fonte, 'id' | 'nome' | 'categoria' | 'habilitada' | 'situacao' | 'observacao' | 'limite_mensal'>;

export interface Atividade { id: number; usuario_id: string | null; acao: string; detalhe: string; criado_em: string }

export type Moeda = 'BRL' | 'USD' | 'EUR' | 'GBP';

export interface Preferencias { moeda: Moeda; origem_padrao: string; aeroportos_proximos: string[]; adultos_padrao: number }

export interface Configuracoes { limite_tempo_real_mes: number; limite_mensagens_mes: number; horario_relatorio: string; canal_whatsapp: boolean; canal_email: boolean }

export interface PesquisaResumo { id: string; parametros: ParametrosPesquisa; total: number; criadoEm: string; tarefaId: string | null }

export interface Favorito {
  id: string;
  tipo: 'destino' | 'pesquisa' | 'oferta' | 'viagem';
  titulo: string;
  dados: Record<string, unknown>;
  comprado: boolean;
  criado_em: string;
}

export interface RotaMonitorada { chaveRota: string; origem: string; destino: string; pontos: number; ultimo: number; ultimoEm: string }

export interface StatusServidor { travelpayouts: boolean; googleFlights: boolean; whatsapp: boolean; modelo: string | null; saldoTempoReal: number; email?: boolean; canais?: { whatsapp: boolean; email: boolean } }

export interface ResumoExecucao { status: 'ok' | 'erro' | 'parcial'; erro: string; ofertas: number; alertas: number }

export type TarefaEntrada = Omit<Tarefa, 'id' | 'proximaExecucao' | 'ultimaExecucao' | 'criadoEm'> & { id?: string };

export type ModoDados = 'demo' | 'supabase';

export interface Repositorio {
  modo: ModoDados;

  sessao(): Promise<Sessao | null>;
  aoMudarSessao(cb: () => void): () => void;
  entrar(email: string, senha: string): Promise<void>;
  criarConta(nome: string, email: string, senha: string): Promise<{ confirmarEmail: boolean }>;
  recuperarSenha(email: string): Promise<void>;
  definirSenha(senha: string): Promise<void>;
  sair(): Promise<void>;
  atualizarNome(nome: string): Promise<void>;
  /** Só na demonstração */
  entrarDemo?(): Promise<void>;
  exportar?(): string;
  importar?(json: string): void;
  reiniciar?(): void;

  contatos(): Promise<Contato[]>;
  salvarContato(c: ContatoEntrada): Promise<void>;
  excluirContato(id: string): Promise<void>;
  enviarTeste(id: string): Promise<string>;

  fontes(): Promise<Fonte[]>;
  salvarFonte(f: FonteEntrada, nova: boolean): Promise<void>;
  excluirFonte(id: string): Promise<void>;
  uso(): Promise<UsoIntegracao[]>;
  statusServidor(): Promise<StatusServidor>;

  preferencias(): Promise<Preferencias>;
  salvarPreferencias(p: Preferencias): Promise<void>;
  configuracoes(): Promise<Configuracoes>;
  salvarConfiguracoes(c: Configuracoes): Promise<void>;
  atividades(limite: number): Promise<Atividade[]>;

  pesquisar(p: ParametrosPesquisa): Promise<ResultadoPesquisa & { pesquisaId: string }>;
  pesquisasRecentes(limite: number): Promise<PesquisaResumo[]>;
  resultadoDaPesquisa(id: string): Promise<ResultadoPesquisa | null>;

  tarefas(): Promise<Tarefa[]>;
  salvarTarefa(t: TarefaEntrada): Promise<Tarefa>;
  excluirTarefa(id: string): Promise<void>;
  executarTarefa(id: string): Promise<ResumoExecucao>;
  execucoes(tarefaId: string | null, limite: number): Promise<Execucao[]>;
  alertas(limite: number): Promise<Alerta[]>;
  mensagens(limite: number): Promise<Mensagem[]>;

  rotasMonitoradas(): Promise<RotaMonitorada[]>;
  historico(chaveRota: string): Promise<PontoHistorico[]>;

  favoritos(): Promise<Favorito[]>;
  salvarFavorito(f: Omit<Favorito, 'id' | 'criado_em'> & { id?: string }): Promise<void>;
  excluirFavorito(id: string): Promise<void>;
}

/** Erro com mensagem pronta para mostrar na tela. */
export class ErroApp extends Error {}

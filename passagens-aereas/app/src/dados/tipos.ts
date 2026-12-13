// Tipos do app. Os nomes seguem as tabelas do banco (supabase/migrations).

export type PapelGlobal = 'admin' | 'usuario';
export type PapelProjeto = 'dono' | 'editor' | 'leitor';

export interface Perfil {
  id: string;
  nome: string;
  email: string;
  papel: PapelGlobal;
  ativo: boolean;
  criado_em: string;
}

export interface Projeto {
  id: string;
  slug: string;
  nome: string;
  descricao: string;
}

/** Projeto visto por quem está logado: o papel dele no projeto ('admin' quando é administrador geral). */
export interface ProjetoAcessivel extends Projeto {
  meuPapel: PapelProjeto | 'admin';
}

export interface Membro {
  projeto_id: string;
  usuario_id: string;
  papel: PapelProjeto;
}

export interface Convite {
  id: string;
  email: string;
  papel_global: PapelGlobal;
  projeto_id: string | null;
  papel_projeto: PapelProjeto | null;
  criado_em: string;
  usado_em: string | null;
}

export interface NovoConvite {
  email: string;
  papel_global: PapelGlobal;
  projeto_id: string | null;
  papel_projeto: PapelProjeto | null;
}

export interface Contato {
  id: string;
  projeto_id: string;
  nome: string;
  /** Formato internacional (+5582999990000). Vazio só na prévia pública, onde os números não aparecem. */
  telefone: string;
  /** Só na prévia pública: o número com dígitos escondidos, para mostrar no lugar do completo. */
  telefone_oculto?: string;
  ativo: boolean;
  envio_inicio: string; // HH:MM
  envio_fim: string; // HH:MM
  consentimento_em: string | null;
  consentimento_obs: string;
  criado_em: string;
  atualizado_em: string;
}

export type ContatoEntrada = Pick<Contato, 'projeto_id' | 'nome' | 'telefone' | 'ativo' | 'envio_inicio' | 'envio_fim' | 'consentimento_em' | 'consentimento_obs'> & { id?: string };

export type CategoriaFonte = 'comparador' | 'agencia' | 'cia_nacional' | 'cia_internacional' | 'low_cost' | 'provedor_dados' | 'mensagens' | 'ia';
export type SituacaoFonte = 'nao_configurada' | 'em_avaliacao' | 'conectada' | 'com_falha';

export interface Fonte {
  id: string;
  nome: string;
  categoria: CategoriaFonte;
  habilitada: boolean;
  situacao: SituacaoFonte;
  observacao: string;
  ordem: number;
  atualizado_em: string;
}

export interface Atividade {
  id: number;
  projeto_id: string | null;
  usuario_id: string | null;
  acao: string;
  detalhe: string;
  criado_em: string;
}

export type Moeda = 'BRL' | 'USD' | 'EUR' | 'GBP';

export interface Preferencias {
  moeda: Moeda;
  origem_padrao: string;
  aeroportos_proximos: string[];
}

export interface Sessao {
  usuario: Perfil;
}

export type ModoDados = 'demo' | 'supabase';

export interface Repositorio {
  modo: ModoDados;

  // Conta
  sessao(): Promise<Sessao | null>;
  aoMudarSessao(cb: () => void): () => void;
  entrar(email: string, senha: string): Promise<void>;
  criarConta(nome: string, email: string, senha: string): Promise<{ confirmarEmail: boolean }>;
  recuperarSenha(email: string): Promise<void>;
  definirSenha(senha: string): Promise<void>;
  sair(): Promise<void>;
  /** Só na demonstração: contas para entrar sem senha. */
  contasDemo?(): Promise<Perfil[]>;
  entrarComo?(id: string): Promise<void>;
  /** Só na demonstração: cópia de segurança dos dados guardados no navegador. */
  exportar?(): string;
  importar?(json: string): void;
  reiniciar?(): void;

  // Projetos, pessoas e permissões
  projetos(): Promise<ProjetoAcessivel[]>;
  perfis(): Promise<Perfil[]>;
  membros(projetoId: string): Promise<Membro[]>;
  definirAcesso(projetoId: string, usuarioId: string, papel: PapelProjeto | null): Promise<void>;
  atualizarPerfil(id: string, dados: Partial<Pick<Perfil, 'nome' | 'papel' | 'ativo'>>): Promise<void>;
  convites(): Promise<Convite[]>;
  convidar(c: NovoConvite): Promise<void>;
  cancelarConvite(id: string): Promise<void>;

  // Contatos do WhatsApp
  contatos(projetoId: string): Promise<Contato[]>;
  salvarContato(c: ContatoEntrada): Promise<void>;
  excluirContato(id: string): Promise<void>;

  // Fontes e integrações
  fontes(): Promise<Fonte[]>;
  salvarFonte(f: Pick<Fonte, 'id' | 'nome' | 'categoria' | 'habilitada' | 'situacao' | 'observacao'>, nova: boolean): Promise<void>;
  excluirFonte(id: string): Promise<void>;

  // Registro e preferências
  atividades(limite: number): Promise<Atividade[]>;
  preferencias(): Promise<Preferencias>;
  salvarPreferencias(p: Preferencias): Promise<void>;
}

/** Erro com mensagem pronta para mostrar na tela. */
export class ErroApp extends Error {}

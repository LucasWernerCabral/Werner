// Módulos da plataforma (item 17). O gerenciamento de usuários saiu: o acesso é único, de Lucas e Amanda.

export type IdAba = 'inicio' | 'buscar' | 'vigiando' | 'mais';

/** As 4 abas do app; as demais telas ficam dentro de "Mais". */
export const ABAS: { id: IdAba; nome: string; icone: string }[] = [
  { id: 'inicio', nome: 'Início', icone: 'casa' },
  { id: 'buscar', nome: 'Buscar', icone: 'busca' },
  { id: 'vigiando', nome: 'Vigiando', icone: 'sino' },
  { id: 'mais', nome: 'Mais', icone: 'grade' },
];

export type IdModulo =
  | IdAba
  | 'painel' | 'pesquisa' | 'explorador' | 'mapa' | 'calendario' | 'comparador' | 'tarefas' | 'alertas'
  | 'contatos' | 'historico' | 'relatorios' | 'ia' | 'integracoes' | 'configuracoes';

export interface Modulo {
  id: IdModulo;
  nome: string;
  curto: string;
  grupo: 'Visão geral' | 'Pesquisar' | 'Monitorar' | 'Analisar' | 'Administrar';
  icone: string;
  itens: string;
  resumo: string;
}

export const FASES: { n: number; nome: string; situacao: 'pronta' | 'validando' }[] = [
  { n: 1, nome: 'Estrutura inicial', situacao: 'pronta' },
  { n: 2, nome: 'Motor de pesquisa', situacao: 'pronta' },
  { n: 3, nome: 'Explorador de destinos', situacao: 'pronta' },
  { n: 4, nome: 'Automações', situacao: 'pronta' },
  { n: 5, nome: 'WhatsApp', situacao: 'pronta' },
  { n: 6, nome: 'IA e indicadores', situacao: 'pronta' },
  { n: 7, nome: 'Validação e expansão', situacao: 'validando' },
];

export const MODULOS: Modulo[] = [
  { id: 'painel', nome: 'Dashboard geral', curto: 'Início', grupo: 'Visão geral', icone: 'painel', itens: '16', resumo: 'Números, oportunidades, rankings e andamento.' },
  { id: 'pesquisa', nome: 'Pesquisa de passagens', curto: 'Pesquisar', grupo: 'Pesquisar', icone: 'busca', itens: '4', resumo: 'Ida e volta, datas flexíveis, várias origens ou destinos e volta por outro aeroporto.' },
  { id: 'explorador', nome: 'Explorador de destinos', curto: 'Explorar', grupo: 'Pesquisar', icone: 'globo', itens: '5', resumo: 'Só a origem e o período: todos os destinos, do mais barato ao mais caro.' },
  { id: 'mapa', nome: 'Mapa de oportunidades', curto: 'Mapa', grupo: 'Pesquisar', icone: 'mapa', itens: '5.5', resumo: 'Os destinos encontrados no mapa, com o preço de cada um.' },
  { id: 'calendario', nome: 'Calendário de preços', curto: 'Calendário', grupo: 'Pesquisar', icone: 'calendario', itens: '6', resumo: 'Os dias mais baratos para ir e voltar.' },
  { id: 'comparador', nome: 'Comparador de passagens', curto: 'Comparar', grupo: 'Pesquisar', icone: 'comparar', itens: '7, 8 e 9', resumo: 'Ofertas lado a lado e aeroportos alternativos com o custo da estrada.' },
  { id: 'tarefas', nome: 'Gerenciador de tarefas', curto: 'Tarefas', grupo: 'Monitorar', icone: 'relogio', itens: '10 e 11', resumo: 'Monitoramentos que rodam sozinhos.' },
  { id: 'alertas', nome: 'Central de alertas', curto: 'Alertas', grupo: 'Monitorar', icone: 'sino', itens: '12 e 13.5', resumo: 'Oportunidades encontradas e mensagens enviadas.' },
  { id: 'contatos', nome: 'Contatos', curto: 'Contatos', grupo: 'Monitorar', icone: 'carta', itens: '13.1', resumo: 'Quem recebe os alertas, por e-mail e WhatsApp.' },
  { id: 'historico', nome: 'Histórico de preços', curto: 'Histórico', grupo: 'Monitorar', icone: 'grafico', itens: '14', resumo: 'Evolução dos preços de cada rota.' },
  { id: 'relatorios', nome: 'Relatórios', curto: 'Relatórios', grupo: 'Analisar', icone: 'documento', itens: '20', resumo: 'Rankings, histórico e alertas para baixar ou imprimir.' },
  { id: 'ia', nome: 'Pergunte em português', curto: 'Perguntar', grupo: 'Analisar', icone: 'brilho', itens: '15', resumo: 'Pesquisa escrita como conversa e análise das oportunidades.' },
  { id: 'integracoes', nome: 'Integrações e custos', curto: 'Integrações', grupo: 'Administrar', icone: 'tomada', itens: '3, 22 e 25', resumo: 'Fontes, chaves, consultas do mês e limites.' },
  { id: 'configuracoes', nome: 'Configurações', curto: 'Ajustes', grupo: 'Administrar', icone: 'engrenagem', itens: '18, 19 e 21', resumo: 'Conta, preferências, favoritos e registro de atividades.' },
];

export const GRUPOS = ['Visão geral', 'Pesquisar', 'Monitorar', 'Analisar', 'Administrar'] as const;

const NOMES_ABAS: Modulo[] = ABAS.map((a) => ({ id: a.id, nome: a.nome, curto: a.nome, grupo: 'Visão geral', icone: a.icone, itens: '', resumo: '' }));

export function moduloPorId(id: string): Modulo | undefined {
  return NOMES_ABAS.find((m) => m.id === id) ?? MODULOS.find((m) => m.id === id);
}

/** A aba que fica marcada quando uma tela de "Mais" está aberta. */
export function abaDe(id: IdModulo): IdAba {
  if (id === 'inicio' || id === 'buscar' || id === 'vigiando' || id === 'mais') return id;
  if (['tarefas', 'alertas', 'historico'].includes(id)) return 'vigiando';
  return 'mais';
}

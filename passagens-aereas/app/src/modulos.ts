// Os 15 módulos da plataforma (item 17), com a fase em que cada um fica pronto (item 27).

export type IdModulo =
  | 'painel' | 'pesquisa' | 'explorador' | 'mapa' | 'calendario' | 'comparador' | 'tarefas' | 'alertas'
  | 'contatos' | 'historico' | 'relatorios' | 'ia' | 'usuarios' | 'integracoes' | 'configuracoes';

export interface Modulo {
  id: IdModulo;
  numero: number;
  nome: string;
  curto: string;
  grupo: 'Visão geral' | 'Pesquisar' | 'Monitorar' | 'Analisar' | 'Administrar';
  icone: string;
  fase: number;
  /** true quando o módulo já funciona nesta versão (mesmo que ganhe mais recursos depois). */
  pronto: boolean;
  itens: string;
  resumo: string;
  recursos: string[];
}

export const FASES: { n: number; nome: string; conteudo: string }[] = [
  { n: 1, nome: 'Estrutura inicial', conteudo: 'Interface, banco de dados, usuários, login e permissões, dashboard e navegação' },
  { n: 2, nome: 'Motor de pesquisa', conteudo: 'Fornecedores de dados, pesquisa tradicional, datas flexíveis, vários aeroportos e validação' },
  { n: 3, nome: 'Explorador de destinos', conteudo: 'Pesquisa sem destino, rankings nacional e internacional, calendário, mapa e filtros' },
  { n: 4, nome: 'Automações', conteudo: 'Gerenciador de tarefas, agendamento, histórico de execuções e critérios de alerta' },
  { n: 5, nome: 'WhatsApp', conteudo: 'API oficial, destinatários, envio de alertas e relatórios, histórico de mensagens' },
  { n: 6, nome: 'IA e indicadores', conteudo: 'Linguagem natural, tendências, oportunidades, gráficos e relatórios' },
  { n: 7, nome: 'Validação e expansão', conteudo: 'Testes, validação de preços e automações, custos e novas fontes' },
];

export const FASE_ATUAL = 1;

export const MODULOS: Modulo[] = [
  {
    id: 'painel', numero: 1, nome: 'Dashboard geral', curto: 'Início', grupo: 'Visão geral', icone: 'painel', fase: 1, pronto: true, itens: '16',
    resumo: 'Números do projeto, andamento, integrações e últimas atividades.',
    recursos: [],
  },
  {
    id: 'pesquisa', numero: 2, nome: 'Pesquisa de passagens', curto: 'Pesquisar', grupo: 'Pesquisar', icone: 'busca', fase: 2, pronto: false, itens: '4',
    resumo: 'Pesquisa com origem, destino e datas, nas fontes habilitadas, com todas as opções classificadas pelo critério escolhido.',
    recursos: [
      'Ida e volta com origem, destino, datas e passageiros',
      'Datas flexíveis dentro de um período',
      'Várias origens (ex.: Maceió, Recife, Aracaju, Salvador) numa pesquisa só',
      'Vários destinos, países ou regiões, com ranking',
      'Chegada por um aeroporto e volta por outro, comparada com ida e volta comum',
    ],
  },
  {
    id: 'explorador', numero: 3, nome: 'Explorador de destinos', curto: 'Explorar', grupo: 'Pesquisar', icone: 'globo', fase: 3, pronto: false, itens: '5 e 11',
    resumo: 'Só a origem e o período: a plataforma encontra os destinos mais baratos e monta um ranking nacional e outro internacional, sem parar nos 10 primeiros.',
    recursos: [
      'Origem, período, duração mínima e máxima, passageiros e orçamento opcional',
      'Ranking nacional e internacional completos, do menor para o maior preço',
      'Rankings por continente, país, estado, voos diretos e custo-benefício',
      'Destinos a desconsiderar, escalas máximas e bagagem',
      'Exportação de todos os destinos encontrados',
    ],
  },
  {
    id: 'mapa', numero: 4, nome: 'Mapa de oportunidades', curto: 'Mapa', grupo: 'Pesquisar', icone: 'mapa', fase: 3, pronto: false, itens: '5.5',
    resumo: 'Mapa do Brasil e do mundo com os destinos encontrados e seus preços.',
    recursos: [
      'Preço em cada cidade, com detalhes da oferta ao tocar',
      'Filtros por preço, região, país, continente e modalidade',
      'Histórico de preços e links de compra de cada destino',
    ],
  },
  {
    id: 'calendario', numero: 5, nome: 'Calendário de preços', curto: 'Calendário', grupo: 'Pesquisar', icone: 'calendario', fase: 3, pronto: false, itens: '6',
    resumo: 'Os dias mais baratos para ir e voltar dentro do período disponível.',
    recursos: [
      'Preço por dia e melhores combinações de ida e volta',
      'Ex.: 30 dias de férias e 7 dias de viagem, testando todas as combinações',
      'Comparação entre meses e feriados prolongados',
    ],
  },
  {
    id: 'comparador', numero: 6, nome: 'Comparador de passagens', curto: 'Comparar', grupo: 'Pesquisar', icone: 'comparar', fase: 2, pronto: false, itens: '7, 8 e 9',
    resumo: 'O mesmo voo em vários vendedores, com bagagem, taxas, regras e riscos lado a lado.',
    recursos: [
      'Ofertas repetidas reunidas, com a diferença de preço entre vendedores',
      'Bagagem, taxas, alteração, cancelamento e parcelamento',
      'Aviso de bilhetes separados, troca de aeroporto e novo check-in',
      'Aeroportos próximos com custo de deslocamento, estacionamento e hospedagem',
      'Combinação de companhias tradicionais e low-cost',
    ],
  },
  {
    id: 'tarefas', numero: 7, nome: 'Gerenciador de tarefas', curto: 'Tarefas', grupo: 'Monitorar', icone: 'relogio', fase: 4, pronto: false, itens: '10 e 11',
    resumo: 'Monitoramentos que rodam sozinhos, mesmo com a plataforma fechada.',
    recursos: [
      'Frequência de hora em hora até mensal, ou em dias e horários escolhidos',
      'Orçamento, limites nacional e internacional, fontes e companhias preferidas',
      'Criar, editar, duplicar, pausar, reativar e executar na hora',
      'Histórico de execuções, erros e próxima execução',
      'Monitoramento sem destino definido, ligado ao Explorador',
    ],
  },
  {
    id: 'alertas', numero: 8, nome: 'Central de alertas', curto: 'Alertas', grupo: 'Monitorar', icone: 'sino', fase: 4, pronto: false, itens: '12',
    resumo: 'Avisos quando aparece uma oportunidade, sem repetição nem excesso.',
    recursos: [
      'Preço abaixo do valor definido ou queda em % ou em reais',
      'Menor preço do monitoramento, nova promoção ou novo destino barato',
      'Voo direto dentro do orçamento, datas ou aeroportos mais baratos',
      'Intervalo mínimo entre avisos e escolha entre alerta imediato e relatório',
    ],
  },
  {
    id: 'contatos', numero: 9, nome: 'Contatos do WhatsApp', curto: 'Contatos', grupo: 'Monitorar', icone: 'whatsapp', fase: 1, pronto: true, itens: '13',
    resumo: 'Quem recebe alertas e relatórios. O cadastro já funciona; o envio entra na Fase 5.',
    recursos: [],
  },
  {
    id: 'historico', numero: 10, nome: 'Histórico de preços', curto: 'Histórico', grupo: 'Monitorar', icone: 'grafico', fase: 4, pronto: false, itens: '14',
    resumo: 'Tudo o que as pesquisas encontram fica guardado para mostrar a evolução dos preços.',
    recursos: [
      'Menor, maior e preço médio, último preço e variações',
      'Por destino, companhia, plataforma de venda, aeroporto e período',
      'Comparação só entre tarifas equivalentes (bagagem, passageiros, itinerário)',
    ],
  },
  {
    id: 'relatorios', numero: 11, nome: 'Relatórios', curto: 'Relatórios', grupo: 'Analisar', icone: 'documento', fase: 6, pronto: false, itens: '20',
    resumo: 'Relatórios em PDF e Excel, por link com controle de acesso ou pelo WhatsApp.',
    recursos: [
      'Rankings completos nacional e internacional',
      'Comparação entre companhias e plataformas',
      'Histórico, economia potencial, alertas e desempenho das tarefas',
    ],
  },
  {
    id: 'ia', numero: 12, nome: 'Inteligência artificial', curto: 'IA', grupo: 'Analisar', icone: 'brilho', fase: 6, pronto: false, itens: '15',
    resumo: 'Pesquisa escrita como numa conversa e análise das oportunidades.',
    recursos: [
      'Ex.: "Tenho férias em janeiro e moro em Alagoas. Quais os destinos mais baratos?"',
      'Tendências, datas e aeroportos alternativos, combinações de voos',
      'Selo de oportunidade: excelente, boa, na média, acima da média ou dados insuficientes',
      'Previsões sempre marcadas como estimativa',
    ],
  },
  {
    id: 'usuarios', numero: 13, nome: 'Gerenciamento de usuários', curto: 'Usuários', grupo: 'Administrar', icone: 'pessoas', fase: 1, pronto: true, itens: '21',
    resumo: 'Contas, perfis de acesso e permissões por projeto.',
    recursos: [],
  },
  {
    id: 'integracoes', numero: 14, nome: 'Integrações', curto: 'Integrações', grupo: 'Administrar', icone: 'tomada', fase: 1, pronto: true, itens: '3 e 22',
    resumo: 'Fontes de pesquisa e serviços externos. A lista já funciona; as conexões entram a partir da Fase 2.',
    recursos: [],
  },
  {
    id: 'configuracoes', numero: 15, nome: 'Configurações', curto: 'Ajustes', grupo: 'Administrar', icone: 'engrenagem', fase: 1, pronto: true, itens: '19 e 21',
    resumo: 'Sua conta, preferências de pesquisa, registro de atividades e dados.',
    recursos: [],
  },
];

export const GRUPOS = ['Visão geral', 'Pesquisar', 'Monitorar', 'Analisar', 'Administrar'] as const;

export function moduloPorId(id: string): Modulo | undefined {
  return MODULOS.find((m) => m.id === id);
}

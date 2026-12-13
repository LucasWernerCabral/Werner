/**
 * SAC: chamados com protocolo e chatbot de atendimento.
 * Prazo de resposta de 5 dias para demandas do consumidor em comércio eletrônico (Decreto 7.962/2013, art. 4º).
 * O chatbot responde dúvidas frequentes e sempre oferece falar com uma pessoa.
 */
import { hashString } from './random';

export type TicketCategory = 'pedido' | 'estorno' | 'pagamento' | 'financiamento' | 'milhas' | 'conta' | 'duvida' | 'outro';

export const TICKET_CATEGORY_LABEL: Record<TicketCategory, string> = {
  pedido: 'Meu pedido',
  estorno: 'Cancelamento e estorno',
  pagamento: 'Pagamento',
  financiamento: 'Financiamento',
  milhas: 'Milhas',
  conta: 'Conta e dados pessoais',
  duvida: 'Dúvida sobre o intercâmbio',
  outro: 'Outro assunto',
};

export type TicketStatus = 'open' | 'in_progress' | 'resolved' | 'closed';

export const TICKET_STATUS_LABEL: Record<TicketStatus, string> = {
  open: 'Aberto',
  in_progress: 'Em atendimento',
  resolved: 'Respondido',
  closed: 'Encerrado',
};

export interface TicketMessage {
  id: string;
  author: 'user' | 'agent' | 'bot';
  authorName: string;
  body: string;
  at: string;
}

export interface SupportTicket {
  id: string;
  protocol: string;
  userId: string;
  category: TicketCategory;
  subject: string;
  orderId?: string;
  refundId?: string;
  channel: 'app' | 'chat';
  status: TicketStatus;
  messages: TicketMessage[];
  createdAt: string;
  updatedAt: string;
  /** Prazo para a primeira resposta de uma pessoa. */
  dueAt: string;
  isTest: true;
}

export const SUPPORT_SLA_DAYS = 5;

/** Protocolo legível e único por chamado: TRV + data + 6 caracteres. */
export function ticketProtocol(ticketId: string, createdAt: string): string {
  return `TRV${createdAt.slice(0, 10).replace(/-/g, '')}${hashString(ticketId).toString(36).toUpperCase().padStart(6, '0').slice(-6)}`;
}

// ───────────── Chatbot ─────────────

export interface BotAction {
  label: string;
  /** Rota do app (ex.: /orders) ou ação especial "handoff" (abrir chamado com uma pessoa). */
  href: string;
}

export interface BotReply {
  intent: string;
  text: string;
  actions: BotAction[];
  suggestions: string[];
  /** true quando o bot entende que precisa de uma pessoa. */
  handoff: boolean;
}

export const BOT_NAME = 'Assistente Travessia';
export const HANDOFF = 'handoff';

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9 ]/g, ' ');

interface Intent {
  id: string;
  keywords: string[];
  text: string;
  actions?: BotAction[];
  suggestions?: string[];
  handoff?: boolean;
}

const INTENTS: Intent[] = [
  {
    id: 'humano',
    keywords: ['atendente', 'humano', 'pessoa', 'falar com alguem', 'reclamacao', 'reclamar', 'ouvidoria'],
    text: 'Claro. Abra um chamado e uma pessoa da equipe responde em até 5 dias, com protocolo para acompanhar.',
    actions: [{ label: 'Falar com uma pessoa', href: HANDOFF }],
    handoff: true,
  },
  {
    id: 'golpe',
    keywords: ['golpe', 'fraude', 'whatsapp', 'senha', 'codigo de verificacao', 'pediram codigo', 'suspeita', 'suspeito', 'seguranca', 'e seguro'],
    text:
      'A Travessia nunca pede senha, código de verificação ou pagamento por WhatsApp, e-mail ou link fora do app. Todo pagamento acontece só no checkout do app, com o nome do provedor de pagamento. Se recebeu um pedido assim, não pague e fale com a gente.',
    actions: [{ label: 'Relatar suspeita', href: HANDOFF }],
    suggestions: ['Como funciona o pagamento?'],
  },
  {
    id: 'estorno_prazo',
    keywords: ['quando cai', 'prazo do estorno', 'prazo estorno', 'quanto tempo estorno', 'nao caiu', 'ainda nao recebi', 'demora estorno'],
    text:
      'Depois de aprovado, o estorno vai para o mesmo meio de pagamento: PIX volta para a conta de origem em até 1 dia útil; no cartão, o crédito aparece em até 2 faturas, conforme o banco emissor. A parte financiada volta para a instituição e abate o saldo devedor.',
    actions: [{ label: 'Ver meus pedidos', href: '/trip' }],
  },
  {
    id: 'estorno',
    keywords: ['estorno', 'estornar', 'reembolso', 'reembolsar', 'cancelar', 'cancelamento', 'devolucao', 'devolver', 'desistir', 'arrependimento', 'visto negado'],
    text:
      'Você pede o estorno no próprio pedido, item por item, e vê na hora quanto volta e por qual regra: até 7 dias da compra vale o direito de arrependimento; a passagem tem 24 horas sem custo (compra feita 7 dias ou mais antes do voo); depois disso valem as políticas de cada fornecedor. Casos fora da regra, como visto negado, vão para análise do SAC.',
    actions: [{ label: 'Ver meus pedidos', href: '/trip' }],
    suggestions: ['Quando cai o estorno?', 'Falar com uma pessoa'],
  },
  {
    id: 'pagamento',
    keywords: ['pagamento', 'pagar', 'pix', 'cartao', 'parcelar', 'parcela', 'boleto', 'cobranca', 'cobrado', 'custodia', 'repasse'],
    text:
      'Você paga o pacote inteiro num checkout só, por PIX, cartão ou financiamento. O valor fica guardado em custódia no provedor de pagamento e só é repassado a cada fornecedor quando o serviço dele está garantido (por exemplo, a escola recebe 30 dias antes do início). Assim, se precisar cancelar, o estorno sai mais rápido.',
    suggestions: ['Como peço estorno?', 'Posso financiar?'],
  },
  {
    id: 'financiamento',
    keywords: ['financiamento', 'financiar', 'credito', 'emprestimo', 'juros', 'cet', 'parcelas'],
    text:
      'No resumo do pacote, toque em Financiar: você escolhe entrada e parcelas e compara propostas das instituições parceiras pelo custo total (CET). Só mostramos propostas de 3 a 60 parcelas com CET de até 36% ao ano. A aprovação é sempre da instituição.',
    actions: [{ label: 'Meus intercâmbios', href: '/trip' }],
  },
  {
    id: 'milhas',
    keywords: ['milhas', 'pontos', 'fidelidade', 'smiles', 'latam pass', 'azul fidelidade', 'tudoazul'],
    text:
      'Nas passagens, os voos de companhias com programa parceiro mostram o valor em milhas. Você paga só com milhas (taxas em reais) ou milhas + reais, sempre da sua própria conta e com sua autorização no checkout. Não compramos nem vendemos milhas.',
    actions: [{ label: 'Buscar passagens', href: '/' }],
  },
  {
    id: 'cambio',
    keywords: ['cambio', 'moeda', 'dolar', 'euro', 'cartao pre pago', 'remessa', 'vet', 'iof'],
    text:
      'Comparamos casas de câmbio autorizadas pelo Banco Central pelo custo total em reais (taxa + tarifa). Na contratação real, a casa informa o VET com os tributos. Câmbio liquidado não tem estorno: a casa pode recomprar a moeda à taxa do dia.',
    actions: [{ label: 'Comparar câmbio', href: '/search/fx' }],
  },
  {
    id: 'chip',
    keywords: ['chip', 'esim', 'internet', 'celular', 'dados moveis', 'roaming'],
    text: 'Em Chip e eSIM você compara planos para o país de destino pelo preço e pelos dias de cobertura. O eSIM chega por QR code; o chip físico, pelo correio.',
    actions: [{ label: 'Ver planos', href: '/search/telecom' }],
  },
  {
    id: 'visto',
    keywords: ['visto', 'passaporte', 'documento', 'carta da escola', 'carta de aceite', 'loa', 'coe', 'imigracao'],
    text:
      'A escola envia a carta de matrícula depois da confirmação do pagamento; ela é um dos documentos do pedido de visto. As regras de visto variam por país e por duração do curso: confira sempre no site oficial do consulado. Se o visto for negado, peça o estorno com o motivo "Visto negado" e anexe a carta do consulado ao chamado.',
    suggestions: ['Como peço estorno?'],
  },
  {
    id: 'datas',
    keywords: ['mudar data', 'alterar data', 'trocar data', 'remarcar', 'adiar'],
    text:
      'Antes de pagar, é só voltar à etapa do construtor e trocar. Depois do pagamento, a mudança depende de cada fornecedor (escola e companhia aérea): abra um chamado com as novas datas e a gente negocia por você.',
    actions: [{ label: 'Abrir chamado', href: HANDOFF }],
  },
  {
    id: 'pedido',
    keywords: ['meu pedido', 'status', 'confirmacao', 'comprovante', 'contrato', 'andamento', 'localizador'],
    text: 'Em Meu Intercâmbio ficam seus pedidos com comprovantes, a situação de cada fornecedor e onde está o seu dinheiro (em custódia, repassado ou estornado).',
    actions: [{ label: 'Abrir Meu Intercâmbio', href: '/trip' }],
  },
  {
    id: 'conta',
    keywords: ['conta', 'dados', 'lgpd', 'privacidade', 'excluir', 'apagar', 'exportar'],
    text: 'Em Perfil você baixa uma cópia dos seus dados, ajusta consentimentos e pode excluir a conta. Pedidos ficam anonimizados pelo prazo legal.',
    actions: [{ label: 'Abrir Perfil', href: '/profile' }],
  },
  {
    id: 'montar',
    keywords: ['montar', 'planejar', 'qual destino', 'mais barato', 'melhor preco', 'sugestao', 'recomenda', 'onde estudar'],
    text: 'O assistente de viagem monta um pacote completo pela sua estratégia: menor preço, equilíbrio, usar milhas, voo mais curto ou datas flexíveis.',
    actions: [{ label: 'Abrir o assistente', href: '/assistant' }],
  },
  {
    id: 'saudacao',
    keywords: ['oi', 'ola', 'bom dia', 'boa tarde', 'boa noite', 'ajuda'],
    text: 'Olá! Sou o assistente de atendimento da Travessia. Posso ajudar com pedidos, pagamento, estorno, milhas, câmbio e chip.',
    suggestions: ['Como peço estorno?', 'Como funciona o pagamento?', 'Falar com uma pessoa'],
  },
];

const FALLBACK: BotReply = {
  intent: 'nao_entendi',
  text: 'Não tenho certeza de que entendi. Posso ajudar com estorno, pagamento, financiamento, milhas, câmbio, chip e visto, ou passar você para uma pessoa.',
  actions: [{ label: 'Falar com uma pessoa', href: HANDOFF }],
  suggestions: ['Como peço estorno?', 'Como funciona o pagamento?', 'Pagar com milhas'],
  handoff: false,
};

/** Responde por palavras-chave (sem IA). Ganha a intenção com mais termos encontrados; empate fica com a primeira da lista. */
export function botReply(message: string): BotReply {
  const text = ` ${norm(message)} `;
  let best: { intent: Intent; score: number } | null = null;
  for (const intent of INTENTS) {
    const score = intent.keywords.reduce((acc, k) => acc + (text.includes(` ${k} `) || (k.includes(' ') && text.includes(k)) ? k.length : 0), 0);
    if (score > 0 && (!best || score > best.score)) best = { intent, score };
  }
  if (!best) return FALLBACK;
  const { intent } = best;
  return { intent: intent.id, text: intent.text, actions: intent.actions ?? [], suggestions: intent.suggestions ?? [], handoff: !!intent.handoff };
}

export const BOT_WELCOME: BotReply = {
  intent: 'boas_vindas',
  text: 'Olá! Sou o assistente de atendimento da Travessia. Pergunte sobre pedidos, pagamento, estorno, milhas, câmbio ou chip. Se preferir, chamo uma pessoa.',
  actions: [],
  suggestions: ['Como peço estorno?', 'Como funciona o pagamento?', 'Falar com uma pessoa'],
  handoff: false,
};

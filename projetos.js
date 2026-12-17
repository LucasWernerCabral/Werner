/*
  LISTA DO PAINEL (Meu Hub de Projetos)

  Cada bloco de "assuntos" vira um cartão de projeto no painel. Dentro dele, "itens" são os apps e páginas do projeto.

  Campos do projeto (assunto):
    id         identificador curto, sem espaço e sem acento (ex.: 'sitio-do-vale'). Não mude depois de criado:
               as permissões e o progresso ficam guardados por esse id.
    nome       título do cartão
    resumo     frase curta que aparece no cartão (opcional; se faltar, usa a descrição)
    descricao  texto da página do projeto
    categoria  Pessoais, Profissionais, Investimentos, Esportivos ou Viagens (é o filtro do painel)
    icone      casa, lapis, cubo, folha, planilha, documento, grafico, dinheiro, saude, bola, prato, aviao,
               pasta, link, notebook, hamburguer, haltere, banco
    cor        cor do cartão (#rrggbb)
    itens      lista de apps e páginas:
               { titulo, descricao, link, icone, destaque }
               link: pasta deste site (ex.: 'risco/') ou link do Claude (https://claude.ai/artifact/...)

  Quem pode ver cada projeto e o percentual de progresso são definidos no próprio painel
  (Configurações → Permissões, ou na página do projeto), e ficam guardados no banco com login, não aqui.

  ATENÇÃO: este arquivo é público. Não coloque aqui dados pessoais, salários, documentos ou senhas.
*/
window.PAINEL = {
  nome: 'Lucas',
  dono: 'Lucas Cabral',
  subtitulo: 'Hub Pessoal',
  repositorio: 'LucasWernerCabral/Werner',
  ramo: 'gh-pages',
  /* Agendas da Minha Agenda: cada compromisso aparece com a cor de quem é (os links das agendas ficam no banco, em Configurações). */
  agendas: [
    { id: 'lucas', nome: 'Lucas', cor: '#1d6bff' },
    { id: 'amanda', nome: 'Amanda', cor: '#ec4899' },
    { id: 'beach', nome: 'Beach House', cor: '#0ea5e9' }
  ],
  assuntos: [
    {
      id: 'construcoes',
      nome: 'Construções',
      resumo: 'Plantas, casa, pontos comerciais e Sítio do Vale',
      descricao: 'Plantas, casa, pontos comerciais e o Sítio do Vale',
      categoria: 'Pessoais',
      icone: 'casa',
      cor: '#2456e6',
      itens: [
        { titulo: 'Criar plantas', descricao: 'Desenhe plantas com a caneta no iPad ou com o mouse: 3D ao vivo, validação, Adequar e planta baixa. Projetos sincronizados entre iPad, celular e computador.', link: 'https://claude.ai/artifact/SNVvT5g1gaGwiHjkHEaYvo', icone: 'lapis', destaque: true },
        { titulo: 'Criar plantas sem internet', descricao: 'A mesma ferramenta funcionando sem internet. Os projetos ficam só neste aparelho; use Backup para levar à versão do Claude.', link: 'risco/', icone: 'lapis' },
        { titulo: 'Casa em 3D', descricao: 'Maquete 3D da casa.', link: 'https://claude.ai/artifact/FKPM1jvsZEoyRqN2B8V3Sa', icone: 'cubo' },
        { titulo: 'Parecer técnico da casa', descricao: 'Análise do projeto feito no Sweet Home 3D.', link: 'https://claude.ai/artifact/92Q17DXvdn4fYJqqovtWQd', icone: 'documento' },
        { titulo: '4 pontos comerciais', descricao: 'Planta das lojas no terreno de 11 × 23 m.', link: 'https://claude.ai/artifact/MGsYz1bGYx73Pmo4cH6sNc', icone: 'casa' },
        { titulo: 'Sítio do Vale – projeto e passeio 3D', descricao: 'Explore o vale, a cabana e o lago. Consulte o plano da horta e do galinheiro, as plantas e os materiais.', link: 'sitio-do-vale/', icone: 'cubo' },
        { titulo: 'Sítio do Vale – plantas', descricao: 'Cabana e lago no vale de eucaliptos.', link: 'https://claude.ai/artifact/ErZ5zwv9R2t7kKtGL2MXDU', icone: 'folha' },
        { titulo: 'Sítio do Vale – materiais', descricao: 'Lista de materiais da cabana em concreto armado.', link: 'https://claude.ai/artifact/Q6bqhPk6wzwhUuVvjBtHdN', icone: 'planilha' }
      ]
    },
    {
      id: 'saude',
      nome: 'Saúde & Performance',
      resumo: 'Academia, dieta e futebol',
      descricao: 'Evolução física com o personal, academia e futebol',
      categoria: 'Esportivos',
      icone: 'haltere',
      cor: '#f97316',
      itens: [
        { titulo: 'Evolução física', descricao: 'Trilha até a meta de peso, avaliações mensais do personal com fotos de antes e depois, academia, rachas do Senadinho FC e condicionamento. Os dados ficam no Claude e só abrem para quem você convidar.', link: 'https://claude.ai/artifact/GSypCcED6gqCemw1w4N5nR', icone: 'saude', destaque: true }
      ]
    },
    {
      id: 'senadinho-fc',
      nome: 'Senadinho FC',
      resumo: 'Site, rankings e campeonatos',
      descricao: 'Portal do Senadinho FC: rankings, súmulas, sorteio de times, jogadores, estatuto, financeiro e painel da diretoria.',
      categoria: 'Esportivos',
      icone: 'bola',
      cor: '#22c55e',
      itens: [
        { titulo: 'Portal do Senadinho FC', descricao: 'Rankings, súmulas, sorteio de times equilibrados, jogadores, estatuto e financeiro.', link: 'https://claude.ai/artifact/4zJWjqLQkHHxYx4BxZHZKf', icone: 'bola', destaque: true }
      ]
    },
    {
      id: 'intercambio',
      nome: 'Intercâmbio',
      resumo: 'Travessia: app de intercâmbio',
      descricao: 'Travessia: app para montar, financiar e contratar o intercâmbio completo',
      categoria: 'Profissionais',
      icone: 'aviao',
      cor: '#6a4fd8',
      itens: [
        { titulo: 'Travessia – app de intercâmbio', descricao: 'Protótipo navegável com dados fictícios: escolas, passagens com milhas, câmbio, chip, financiamento, pagamento com estorno, SAC e assistente de viagem. Dá para instalar no celular e testar com amigos.', link: 'travessia/', icone: 'aviao', destaque: true },
        { titulo: 'Travessia – versão no Claude', descricao: 'A mesma prévia publicada no Claude, onde as alterações são feitas.', link: 'https://claude.ai/artifact/65UKLjXAYn3KvtU7QTTLWc', icone: 'link' },
        { titulo: 'Arquitetura e plano do MVP', descricao: 'Arquitetura, banco de dados, telas, regras de negócio, pontos legais e fases do projeto.', link: 'https://claude.ai/artifact/MNUqNRE7dj71T66FXXGrRe', icone: 'documento' },
        { titulo: 'Testes no celular e lojas', descricao: 'Passo a passo para Android e iPhone, exigências da App Store e da Play Store e textos das lojas.', link: 'https://claude.ai/artifact/NUsbnu9MZ9ydvYX6MLj1pH', icone: 'documento' },
        { titulo: 'Travessia – código', descricao: 'Código do app, da API e do banco de dados no GitHub.', link: 'https://github.com/LucasWernerCabral/Werner/tree/main/travessia', icone: 'pasta' }
      ]
    },
    {
      id: 'passagens-aereas',
      nome: 'Passagens Aéreas Inteligente',
      resumo: 'Pesquisa e alertas de passagens',
      descricao: 'Central de pesquisa, comparação e monitoramento de passagens aéreas, com os destinos mais baratos a partir de Maceió e alertas no WhatsApp',
      categoria: 'Viagens',
      icone: 'aviao',
      cor: '#0d9488',
      itens: [
        { titulo: 'Plataforma', descricao: 'Pesquisa, explorador, mapa, calendário, tarefas automáticas e alertas no WhatsApp. Login com o acesso único de Lucas e Amanda; dados no Supabase.', link: 'passagens-aereas/app/', icone: 'aviao', destaque: true },
        { titulo: 'Demonstração', descricao: 'Todas as telas com preços simulados. Os dados ficam no aparelho e os números aparecem ocultos.', link: 'passagens-aereas/demo/', icone: 'aviao' },
        { titulo: 'Demonstração no Claude', descricao: 'A mesma demonstração, com os números completos dos contatos.', link: 'https://claude.ai/artifact/YRmHSsLtuv5vvR6dEdfk7m', icone: 'link' },
        { titulo: 'Projeto Passagens Aéreas', descricao: 'Resumo, contatos, etapas e o texto completo do projeto.', link: 'passagens-aereas/', icone: 'documento' },
        { titulo: 'Projeto no Claude', descricao: 'Abre o projeto no Claude, com as conversas e os arquivos dele.', link: 'https://claude.ai/project/01a27092-7bd3-72b0-afea-c45a793257ae', icone: 'notebook' },
        { titulo: 'Passagens Aéreas – código', descricao: 'Código do app, do banco de dados e o texto do projeto no GitHub.', link: 'https://github.com/LucasWernerCabral/Werner/tree/main/passagens-aereas', icone: 'pasta' }
      ]
    },
    {
      id: 'dark-canal-ia',
      nome: 'Dark Canal IA',
      resumo: 'Conteúdo, automação e IA',
      descricao: 'Projeto no Claude para o canal de conteúdo com IA.',
      categoria: 'Profissionais',
      icone: 'notebook',
      cor: '#8b5cf6',
      itens: [
        { titulo: 'Projeto Dark Canal IA no Claude', descricao: 'Abre o projeto no Claude, com as conversas e os arquivos dele.', link: 'https://claude.ai/project/01a16fb0-69f0-70ab-9f0d-ff6ba8322e74', icone: 'notebook', destaque: true }
      ]
    },
    {
      id: 'restaurante',
      nome: 'Gunga & Empório',
      resumo: 'Cardápio do restaurante',
      descricao: 'Cardápio do Gunga & Empório em português, inglês e espanhol',
      categoria: 'Profissionais',
      icone: 'hamburguer',
      cor: '#c8471b',
      itens: [
        { titulo: 'Cardápio Gunga & Empório', descricao: 'Edite preços e pratos na tela, gere o código de cada item novo para o sistema e baixe para a gráfica em PDF, imagem, CorelDRAW, PowerPoint ou Excel. O Salvar grava para todos.', link: 'https://claude.ai/artifact/CvtJSU7Vni4Cfesi31jGZj', icone: 'prato', destaque: true },
        { titulo: 'Cardápio no site', descricao: 'A mesma ferramenta sem precisar entrar no Claude, boa para ver e baixar. O que for alterado aqui fica só neste aparelho; use a cópia de segurança para levar ao Claude.', link: 'cardapio/', icone: 'prato' }
      ]
    },
    {
      id: 'beach-house',
      nome: 'Beach House',
      resumo: 'Locações e reservas diretas',
      descricao: 'Casa de temporada na Barra Nova e a plataforma de reservas diretas',
      categoria: 'Investimentos',
      icone: 'casa',
      cor: '#0ea5e9',
      itens: [
        { titulo: 'Beach House – reservas', descricao: 'Protótipo navegável: página da casa, reserva em 6 etapas, PIX parcelado, contrato, área do hóspede e painel do proprietário.', link: 'beach-house/', icone: 'casa', destaque: true },
        { titulo: 'Beach House – versão no Claude', descricao: 'A mesma página publicada no Claude, onde as alterações são feitas.', link: 'https://claude.ai/artifact/UhyQ4kkjC4EZZaaRC5UKuv', icone: 'link' }
      ]
    },
    {
      id: 'gestao-patrimonial',
      nome: 'Gestão Patrimonial',
      resumo: 'Patrimônio na Barra Nova',
      descricao: 'Gestão patrimonial da Barra Nova.',
      categoria: 'Investimentos',
      icone: 'grafico',
      cor: '#eab308',
      itens: [
        { titulo: 'Gestão Patrimonial Barra Nova', descricao: 'Painel de gestão patrimonial no Claude.', link: 'https://claude.ai/artifact/SvPTNWf6V6TRVVhKQxwsu1', icone: 'grafico', destaque: true }
      ]
    },
    {
      id: 'werner-invest',
      nome: 'Werner Invest',
      resumo: 'Investimentos: dividendos e baixa volatilidade',
      descricao: 'Central pessoal de investimentos para perfil extremamente conservador: mercado com gráficos (Ibovespa, ações e indicadores), carteira, dividendos, Radar de ações, Werner Score, Aporte Inteligente, simulador, IR auxiliar e backtesting. Só consulta: nunca executa ordens.',
      categoria: 'Investimentos',
      icone: 'grafico',
      cor: '#b8860b',
      itens: [
        { titulo: 'Werner Invest – app (login)', descricao: 'Plataforma com seus dados e cotações reais (Yahoo Finance, atualizadas todo dia útil às 19h30). Entra com o e-mail e a senha criados no Supabase.', link: 'werner-invest/app/', icone: 'grafico', destaque: true },
        { titulo: 'Werner Invest – demonstração', descricao: 'Todas as telas com dados fictícios, incluindo o Mercado com gráficos, no PC, iPad e celular. Nada é salvo fora do aparelho. A versão com login e dados reais entra na implantação (GitHub + Supabase).', link: 'werner-invest/demo/', icone: 'grafico' },
        { titulo: 'Roteiro de implantação', descricao: 'As 16 etapas para colocar a plataforma no ar com dados reais, backup e reversão.', link: 'https://github.com/LucasWernerCabral/Werner/blob/main/werner-invest/docs/IMPLANTACAO.md', icone: 'documento' },
        { titulo: 'Simulador de renda passiva (v1)', descricao: 'Primeira versão do simulador, publicada no Claude.', link: 'https://claude.ai/artifact/UNmHayEkaZJsmE5cWLDCjX', icone: 'link' },
        { titulo: 'Werner Invest – código', descricao: 'Código do app, do banco, da coleta, do backtesting e toda a documentação no GitHub.', link: 'https://github.com/LucasWernerCabral/Werner/tree/main/werner-invest', icone: 'pasta' }
      ]
    },
    {
      id: 'calculadoras-dp',
      nome: 'Calculadoras do DP',
      resumo: 'Rescisão, NF e pró-labore',
      descricao: 'Calculadoras de Departamento Pessoal.',
      categoria: 'Profissionais',
      icone: 'dinheiro',
      cor: '#0891b2',
      itens: [
        { titulo: 'Calculadora de Rescisão', descricao: 'Simulação de rescisões CLT com tabelas INSS e IRRF 2026, FGTS e exportação em PDF e Excel.', link: 'https://claude.ai/artifact/5CR8R6Y24s9Rvb74SimXbx', icone: 'dinheiro', destaque: true },
        { titulo: 'Calculadora NF e Pró-labore', descricao: 'Cálculo de nota fiscal e pró-labore.', link: 'https://claude.ai/artifact/9v7bakC8qs7eDP99wrGBvZ', icone: 'dinheiro' }
      ]
    }
  ]
};

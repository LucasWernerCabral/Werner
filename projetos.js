/*
  LISTA DO PAINEL
  Para adicionar um projeto, copie um bloco { ... } dentro de "itens" e troque os textos.
  Para adicionar um assunto novo, copie um bloco inteiro de assunto (nome, descricao, cor, itens).

  link:   pasta deste site (ex.: 'risco/') ou link do Claude (https://claude.ai/artifact/...).
          Links do Claude abrem só quando você está conectado na sua conta.
  icone:  casa, lapis, cubo, folha, planilha, documento, grafico, dinheiro, saude, bola, prato, aviao, pasta, link
  destaque: true deixa o cartão maior (use no principal de cada assunto).

  ATENÇÃO: este site é público. Não coloque aqui dados pessoais, salários, documentos ou senhas.
*/
window.PAINEL = {
  nome: 'Lucas',
  repositorio: 'LucasWernerCabral/Werner',
  ramo: 'gh-pages',
  assuntos: [
    {
      nome: 'Construções',
      descricao: 'Plantas, casa, sítio e pontos comerciais',
      cor: '#2456e6',
      itens: [
        { titulo: 'Criar plantas', descricao: 'Desenhe plantas com a caneta no iPad ou com o mouse: 3D ao vivo, validação, Adequar e planta baixa. Projetos sincronizados entre iPad, celular e computador.', link: 'https://claude.ai/artifact/SNVvT5g1gaGwiHjkHEaYvo', icone: 'lapis', destaque: true },
        { titulo: 'Criar plantas sem internet', descricao: 'A mesma ferramenta funcionando sem internet. Os projetos ficam só neste aparelho; use Backup para levar à versão do Claude.', link: 'risco/', icone: 'lapis' },
        { titulo: 'Casa em 3D', descricao: 'Maquete 3D da casa.', link: 'https://claude.ai/artifact/FKPM1jvsZEoyRqN2B8V3Sa', icone: 'cubo' },
        { titulo: 'Parecer técnico da casa', descricao: 'Análise do projeto feito no Sweet Home 3D.', link: 'https://claude.ai/artifact/92Q17DXvdn4fYJqqovtWQd', icone: 'documento' },
        { titulo: 'Sítio do Vale – projeto e passeio 3D', descricao: 'Explore o vale, a cabana e o lago. Consulte o plano da horta e do galinheiro, as plantas e os materiais.', link: 'sitio-do-vale/', icone: 'casa' },
        { titulo: 'Sítio do Vale – plantas', descricao: 'Cabana e lago no vale de eucaliptos.', link: 'https://claude.ai/artifact/ErZ5zwv9R2t7kKtGL2MXDU', icone: 'folha' },
        { titulo: 'Sítio do Vale – materiais', descricao: 'Lista de materiais da cabana em concreto armado.', link: 'https://claude.ai/artifact/Q6bqhPk6wzwhUuVvjBtHdN', icone: 'planilha' },
        { titulo: '4 pontos comerciais', descricao: 'Planta das lojas no terreno de 11 × 23 m.', link: 'https://claude.ai/artifact/MGsYz1bGYx73Pmo4cH6sNc', icone: 'casa' }
      ]
    },
    {
      nome: 'Saúde',
      descricao: 'Evolução física com o personal, academia e futebol',
      cor: '#0d8a6a',
      itens: [
        { titulo: 'Evolução física', descricao: 'Trilha até a meta de peso, avaliações mensais do personal com fotos de antes e depois, academia, rachas do Senadinho FC e condicionamento. Os dados ficam no Claude e só abrem para quem você convidar.', link: 'https://claude.ai/artifact/GSypCcED6gqCemw1w4N5nR', icone: 'saude', destaque: true }
      ]
    },
    {
      nome: 'Intercâmbio',
      descricao: 'Travessia: app para montar, financiar e contratar o intercâmbio completo',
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
      nome: 'Beach House',
      descricao: 'Casa de temporada na Barra Nova e a plataforma de reservas diretas',
      cor: '#d99a00',
      itens: [
        { titulo: 'Beach House – reservas', descricao: 'Protótipo navegável: página da casa, reserva em 6 etapas, PIX parcelado, contrato, área do hóspede e painel do proprietário.', link: 'beach-house/', icone: 'casa', destaque: true },
        { titulo: 'Beach House – versão no Claude', descricao: 'A mesma página publicada no Claude, onde as alterações são feitas.', link: 'https://claude.ai/artifact/UhyQ4kkjC4EZZaaRC5UKuv', icone: 'link' }
      ]
    },
    {
      nome: 'Restaurante',
      descricao: 'Cardápio do Gunga & Empório em português, inglês e espanhol',
      cor: '#c8471b',
      itens: [
        { titulo: 'Cardápio Gunga & Empório', descricao: 'Edite preços e pratos na tela, gere o código de cada item novo para o sistema e baixe para a gráfica em PDF, imagem, CorelDRAW, PowerPoint ou Excel. O Salvar grava para todos.', link: 'https://claude.ai/artifact/CvtJSU7Vni4Cfesi31jGZj', icone: 'prato', destaque: true },
        { titulo: 'Cardápio no site', descricao: 'A mesma ferramenta sem precisar entrar no Claude, boa para ver e baixar. O que for alterado aqui fica só neste aparelho; use a cópia de segurança para levar ao Claude.', link: 'cardapio/', icone: 'prato' }
      ]
    }
  ]
};

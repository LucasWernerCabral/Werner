# Central Inteligente de Pesquisa e Monitoramento de Passagens Aéreas

Texto do projeto como está no projeto **PASSAGENS AÉREAS INTELIGENTE** do Claude, em 13/12/2026.

## 1. Apresentação do projeto

Desenvolver uma plataforma inteligente, moderna e automatizada para pesquisa, comparação e monitoramento de passagens aéreas nacionais e internacionais, centralizando informações provenientes de diferentes fontes confiáveis, incluindo agências de viagens, comparadores de preços, plataformas de comercialização de passagens e sites oficiais das companhias aéreas.

A plataforma deverá proporcionar ao usuário uma experiência completa de planejamento de viagens, permitindo tanto a pesquisa de destinos específicos quanto a descoberta dos destinos mais econômicos a partir de determinada origem e período disponível.

O sistema deverá contar com inteligência artificial, histórico de preços, gerenciamento de tarefas automatizadas, indicadores gerenciais e envio de alertas personalizados para números de WhatsApp previamente cadastrados.

## 2. Objetivos do projeto

- Centralizar pesquisas de passagens aéreas em uma única plataforma.
- Identificar as melhores oportunidades de compra.
- Comparar preços entre diferentes fontes confiáveis.
- Identificar os destinos nacionais e internacionais mais econômicos.
- Monitorar automaticamente preços e promoções.
- Reduzir a necessidade de pesquisas manuais.
- Permitir o planejamento de viagens com datas e destinos flexíveis.
- Disponibilizar informações para tomada de decisão.
- Enviar notificações automatizadas pelo WhatsApp.
- Manter um histórico de preços para análise de tendências.
- Proporcionar economia financeira e segurança na aquisição de passagens.

## 3. Fontes de pesquisa

A plataforma deverá realizar pesquisas no maior número possível de fontes confiáveis, incluindo, mas não se limitando a:

### 3.1. Comparadores de passagens

- Google Flights;
- Skyscanner;
- Kayak;
- Momondo;
- Trabber;
- Outros comparadores reconhecidos no mercado.

### 3.2. Agências e plataformas de vendas

- Decolar;
- Expedia;
- Booking.com;
- Trip.com;
- Viajanet;
- Submarino Viagens, caso esteja operacional;
- Outras plataformas devidamente avaliadas e autorizadas.

### 3.3. Companhias aéreas nacionais

- LATAM;
- GOL;
- Azul;
- Demais companhias nacionais em operação.

### 3.4. Companhias aéreas internacionais

- TAP Air Portugal;
- Air France;
- KLM;
- Lufthansa;
- Iberia;
- British Airways;
- American Airlines;
- United Airlines;
- Delta Air Lines;
- Emirates;
- Qatar Airways;
- Turkish Airlines;
- Copa Airlines;
- Avianca;
- Aerolíneas Argentinas;
- Air Europa;
- Outras companhias internacionais em operação.

### 3.5. Companhias aéreas de baixo custo – Low-cost

- Ryanair;
- easyJet;
- Wizz Air;
- Vueling;
- JetSMART;
- SKY Airline;
- Flybondi;
- Transavia;
- Outras companhias de baixo custo.

A relação de fontes deverá ser dinâmica, permitindo a inclusão, exclusão, atualização e desativação de fornecedores.

As pesquisas deverão ocorrer por meio de APIs, integrações oficiais, provedores de dados aéreos e outros mecanismos autorizados, respeitando as condições de utilização de cada plataforma.

## 4. Modalidades de pesquisa

O sistema deverá disponibilizar diferentes modalidades de pesquisa, conforme a necessidade do usuário.

### 4.1. Pesquisa tradicional

Pesquisa com origem, destino e período previamente definidos.

Exemplo:

- Origem: Maceió;
- Destino: São Paulo;
- Ida: 10/01/2027;
- Retorno: 17/01/2027;
- Passageiros: dois adultos.

A plataforma deverá apresentar todas as opções encontradas, classificadas conforme os critérios selecionados.

### 4.2. Pesquisa com datas flexíveis

Permitir que o usuário informe um período disponível para viajar, sem estabelecer datas exatas de embarque e retorno.

O sistema deverá analisar diferentes combinações de datas, identificando os dias mais econômicos.

### 4.3. Pesquisa com múltiplas origens

Permitir a seleção de diferentes cidades ou aeroportos de origem em uma única pesquisa.

Exemplo:

- Maceió;
- Recife;
- Aracaju;
- Salvador;
- São Paulo.

O sistema deverá identificar qual aeroporto oferece a melhor oportunidade para o destino pretendido.

### 4.4. Pesquisa com múltiplos destinos

Permitir que o usuário informe diferentes destinos, países, continentes ou regiões de interesse.

A plataforma deverá comparar automaticamente os valores e apresentar um ranking das melhores oportunidades.

### 4.5. Pesquisa com chegada e retorno por aeroportos diferentes

Permitir pesquisas nas quais o aeroporto de chegada seja diferente do aeroporto utilizado para retorno.

Exemplo:

- Ida: São Paulo para Londres;
- Retorno: Roma para São Paulo.

O sistema deverá comparar essa modalidade com as opções tradicionais de ida e volta, identificando possíveis economias.

### 4.6. Pesquisa exploratória sem destino definido

Permitir que o usuário informe apenas sua cidade, estado ou aeroporto de origem e o período disponível para viajar.

A plataforma deverá identificar automaticamente quais destinos nacionais e internacionais possuem os menores preços.

O preenchimento do destino não deverá ser obrigatório.

## 5. Explorador Inteligente de Destinos

O Explorador Inteligente de Destinos deverá ser um dos principais diferenciais da plataforma.

Seu objetivo será auxiliar usuários que possuem disponibilidade para viajar, mas ainda não definiram o destino, permitindo que a escolha seja realizada com base nas melhores oportunidades financeiras.

### 5.1. Parâmetros de pesquisa

O usuário poderá informar:

- Cidade, estado ou aeroporto de origem;
- Período disponível para viagem;
- Mês ou intervalo de meses;
- Quantidade mínima e máxima de dias de viagem;
- Quantidade de passageiros;
- Destinos nacionais, internacionais ou ambos;
- Orçamento máximo, opcionalmente;
- Continentes ou países de interesse;
- Quantidade máxima de escalas;
- Preferência por voos diretos;
- Bagagens necessárias;
- Inclusão de aeroportos próximos;
- Destinos que deverão ser desconsiderados.

A plataforma deverá permitir pesquisas utilizando somente a origem e o período disponível, adotando parâmetros complementares claramente identificados e ajustáveis pelo usuário.

### 5.2. Exemplo prático

O usuário informa:

- Origem: Alagoas;
- Aeroporto principal: Maceió;
- Período disponível: 01/01/2027 a 31/01/2027;
- Duração da viagem: sete a dez dias;
- Passageiros: dois adultos;
- Destino: qualquer lugar;
- Orçamento: não definido.

A plataforma deverá pesquisar os destinos disponíveis e apresentar dois rankings independentes:

**Ranking nacional:**

Todos os destinos brasileiros encontrados, organizados do menor para o maior preço.

**Ranking internacional:**

Todos os destinos internacionais encontrados, organizados do menor para o maior preço.

A pesquisa não deverá ser limitada aos destinos mais populares ou aos dez primeiros resultados.

Todos os destinos identificados dentro da cobertura das fontes consultadas deverão permanecer disponíveis para visualização, filtragem e exportação.

### 5.3. Informações por destino

Cada destino encontrado deverá apresentar:

- Cidade;
- Estado ou país;
- Aeroporto de destino;
- Menor preço identificado;
- Valor individual;
- Valor total para os passageiros;
- Data de embarque;
- Data de retorno;
- Duração da viagem;
- Companhia aérea;
- Plataforma responsável pela venda;
- Quantidade de escalas;
- Tempo total de deslocamento;
- Bagagem inclusa;
- Histórico de preços;
- Link direto para compra;
- Data e horário da última atualização.

### 5.4. Classificação dos destinos

O sistema deverá disponibilizar rankings por:

- Destinos nacionais mais baratos;
- Destinos internacionais mais baratos;
- Destinos mais baratos por continente;
- Destinos mais baratos por país;
- Destinos mais baratos por estado brasileiro;
- Destinos com voos diretos;
- Destinos com menor tempo de deslocamento;
- Destinos com melhor custo-benefício;
- Destinos dentro do orçamento informado.

### 5.5. Mapa interativo de oportunidades

Disponibilizar um mapa do Brasil e do mundo contendo os destinos encontrados e seus respectivos preços.

Ao selecionar determinada cidade, o usuário deverá visualizar os detalhes da oferta, datas disponíveis, companhias aéreas, histórico de preços e links para aquisição.

O mapa deverá possuir filtros por preço, região, país, continente e modalidade de viagem.

## 6. Calendário inteligente de preços

A plataforma deverá disponibilizar um calendário interativo para identificar os dias mais econômicos para viajar.

O sistema deverá analisar diferentes combinações de embarque e retorno dentro do período informado.

Por exemplo, caso o usuário possua 30 dias de férias, mas pretenda viajar durante sete dias, a plataforma deverá pesquisar as combinações disponíveis dentro desse intervalo e identificar as opções mais econômicas.

O calendário deverá apresentar:

- Preços por dia;
- Melhores datas de embarque;
- Melhores datas de retorno;
- Combinações mais econômicas;
- Diferenças de preços entre datas próximas;
- Identificação visual dos períodos mais baratos;
- Comparação entre meses;
- Oportunidades em feriados prolongados.

## 7. Comparação inteligente de passagens

O sistema deverá permitir a comparação detalhada das ofertas encontradas.

Os resultados deverão considerar:

- Menor preço;
- Melhor custo-benefício;
- Menor tempo de viagem;
- Quantidade de escalas;
- Horários de embarque e desembarque;
- Aeroportos utilizados;
- Companhias aéreas;
- Plataforma responsável pela comercialização;
- Bagagem de mão;
- Bagagem despachada;
- Taxas adicionais;
- Valor total da compra;
- Condições de alteração;
- Condições de cancelamento;
- Regras tarifárias;
- Forma de pagamento;
- Possibilidade de parcelamento, quando disponível.

A plataforma deverá identificar ofertas duplicadas e consolidar os resultados de um mesmo voo, demonstrando as diferenças de preços entre os vendedores.

Também deverá sinalizar conexões realizadas por bilhetes separados, necessidade de troca de aeroporto e situações que possam gerar riscos ou custos adicionais ao passageiro.

## 8. Pesquisa de aeroportos alternativos

A plataforma deverá permitir a inclusão automática ou manual de aeroportos próximos à origem e ao destino.

Por exemplo, para um usuário residente em Alagoas, o sistema poderá comparar:

- Maceió – MCZ;
- Recife – REC;
- Aracaju – AJU;
- Salvador – SSA, quando selecionado.

O sistema deverá demonstrar a diferença de preços entre os aeroportos e permitir a inclusão de custos estimados de deslocamento terrestre, combustível, estacionamento, hospedagem e demais despesas.

Dessa forma, será possível avaliar se a utilização de outro aeroporto representa uma economia efetiva.

## 9. Combinação inteligente de companhias aéreas

O sistema deverá identificar oportunidades de economia por meio da combinação de diferentes companhias aéreas e modalidades de voo.

Deverá permitir:

- Ida e retorno por companhias diferentes;
- Combinação de companhias tradicionais e low-cost;
- Compra de trechos separados;
- Utilização de aeroportos alternativos;
- Conexões nacionais e internacionais;
- Comparação entre bilhetes únicos e bilhetes separados.

As combinações deverão apresentar informações claras sobre riscos de conexão, necessidade de novo check-in, retirada de bagagens e ausência de proteção em caso de perda de voos adquiridos separadamente.

## 10. Gerenciador de tarefas automatizadas

A plataforma deverá possuir um módulo específico para criação, gerenciamento e acompanhamento de tarefas automatizadas de pesquisa.

Cada tarefa deverá funcionar de maneira independente, permitindo múltiplos monitoramentos simultâneos.

### 10.1. Cadastro das tarefas

Cada tarefa deverá permitir configurar:

- Nome da tarefa;
- Descrição e objetivo;
- Modalidade de pesquisa;
- Origem;
- Destino, quando aplicável;
- Período da viagem;
- Duração mínima e máxima;
- Quantidade de passageiros;
- Orçamento máximo;
- Limite financeiro para destinos nacionais;
- Limite financeiro para destinos internacionais;
- Companhias aéreas preferenciais;
- Fontes de pesquisa;
- Frequência de execução;
- Dias e horários de execução;
- Data de início do monitoramento;
- Data de encerramento;
- Critérios para geração de alertas;
- Destinatários das notificações;
- Status da tarefa.

### 10.2. Frequência de execução

O usuário deverá poder configurar pesquisas:

- A cada hora;
- A cada três horas;
- A cada seis horas;
- A cada doze horas;
- Diariamente;
- Semanalmente;
- Mensalmente;
- Em dias e horários específicos;
- Mediante execução manual.

A frequência deverá respeitar os limites técnicos e contratuais das fontes consultadas.

### 10.3. Gerenciamento das tarefas

O usuário deverá poder:

- Criar tarefas;
- Editar tarefas;
- Duplicar tarefas;
- Pausar tarefas;
- Reativar tarefas;
- Executar pesquisas imediatamente;
- Excluir tarefas;
- Consultar o histórico de execuções;
- Visualizar erros e indisponibilidades;
- Consultar a próxima execução programada;
- Alterar os destinatários das notificações.

As tarefas deverão continuar funcionando independentemente de o usuário estar conectado ou com a plataforma aberta.

## 11. Monitoramento automático sem destino definido

O Explorador Inteligente de Destinos deverá estar integrado ao gerenciador de tarefas automatizadas.

O usuário poderá cadastrar monitoramentos abrangentes, sem a necessidade de informar um destino específico.

Exemplos:

- Monitorar todos os destinos nacionais saindo de Alagoas durante janeiro.
- Monitorar todos os destinos internacionais saindo de Maceió durante julho.
- Identificar passagens para qualquer país da Europa abaixo de R$ 3.000.
- Identificar destinos internacionais abaixo de R$ 1.500.
- Monitorar os destinos nacionais mais baratos para feriados prolongados.
- Identificar oportunidades de viagens durante períodos de férias.
- Comparar semanalmente os destinos mais baratos saindo de Maceió e Recife.
- Monitorar passagens para qualquer destino do mundo dentro de determinado orçamento.

O sistema deverá atualizar automaticamente os rankings e registrar as alterações identificadas em cada execução.

## 12. Sistema inteligente de alertas

A plataforma deverá possuir um mecanismo automatizado para identificar oportunidades relevantes e gerar notificações.

Os alertas poderão ser acionados quando ocorrer:

- Preço igual ou inferior ao valor estabelecido;
- Redução percentual de preço;
- Redução de determinado valor em reais;
- Menor preço registrado durante o monitoramento;
- Surgimento de uma nova promoção;
- Identificação de um novo destino econômico;
- Disponibilidade de voo direto dentro do orçamento;
- Alteração significativa nas condições da passagem;
- Identificação de datas alternativas mais econômicas;
- Identificação de aeroportos alternativos com melhores preços.

O sistema deverá possuir mecanismos para evitar alertas duplicados e notificações excessivas.

O usuário poderá configurar intervalos mínimos entre notificações e determinar se deseja receber alertas imediatos, relatórios periódicos ou ambos.

## 13. Integração com WhatsApp

A plataforma deverá possuir integração com o WhatsApp para envio automatizado de mensagens, alertas e relatórios aos números previamente cadastrados e autorizados.

A integração deverá utilizar preferencialmente a API oficial do WhatsApp Business, diretamente ou por meio de provedores autorizados.

### 13.1. Cadastro de contatos

O sistema deverá permitir:

- Cadastro de múltiplos números;
- Identificação dos contatos por nome;
- Inclusão do código internacional;
- Ativação e desativação de contatos;
- Seleção individual dos destinatários;
- Criação de grupos internos de destinatários;
- Definição de horários permitidos para envio;
- Registro de consentimento para recebimento das mensagens.

Cada tarefa poderá possuir destinatários diferentes.

### 13.2. Modalidades de envio

O usuário poderá configurar:

- Alertas imediatos;
- Relatórios diários;
- Relatórios semanais;
- Relatórios mensais;
- Rankings de destinos nacionais;
- Rankings de destinos internacionais;
- Resumos de oportunidades;
- Notificações de redução de preços;
- Notificações de encerramento de tarefas;
- Notificações de falhas relevantes.

### 13.3. Conteúdo das mensagens

Os alertas deverão apresentar, conforme aplicável:

- Nome da tarefa;
- Origem e destino;
- Datas de embarque e retorno;
- Companhia aérea;
- Plataforma de venda;
- Preço anterior;
- Preço atualizado;
- Valor individual;
- Valor total;
- Economia identificada;
- Percentual de redução;
- Bagagem inclusa;
- Quantidade de escalas;
- Link direto para compra;
- Data e horário da pesquisa.

### 13.4. Exemplo de mensagem automática

> **OPORTUNIDADE DE PASSAGEM AÉREA**
>
> Pesquisa: Férias de janeiro de 2027.<br>
> Origem: Maceió – AL.<br>
> Destino: Buenos Aires – Argentina.<br>
> Ida: 12/01/2027.<br>
> Retorno: 19/01/2027.<br>
> Passageiros: dois adultos.<br>
> Preço anterior por pessoa: R$ 2.150,00.<br>
> Novo preço por pessoa: R$ 1.450,00.<br>
> Valor total: R$ 2.900,00.<br>
> Economia total: R$ 1.400,00.<br>
> Redução: 32,56%.<br>
> Fonte: plataforma de venda identificada.<br>
> Link direto para aquisição.
>
> *Valores meramente ilustrativos.*

### 13.5. Controle das mensagens

O sistema deverá registrar:

- Data e horário do envio;
- Destinatário;
- Tarefa responsável;
- Conteúdo da mensagem;
- Status de envio;
- Status de entrega, quando disponível;
- Falhas de comunicação;
- Tentativas de reenvio;
- Custos associados ao envio.

## 14. Histórico e evolução dos preços

Todas as pesquisas deverão ser registradas em banco de dados, observando as condições de armazenamento estabelecidas pelos fornecedores.

O sistema deverá disponibilizar:

- Menor preço histórico;
- Maior preço histórico;
- Preço médio;
- Último preço identificado;
- Variação diária;
- Variação semanal;
- Variação mensal;
- Percentual de redução;
- Histórico por destino;
- Histórico por companhia aérea;
- Histórico por plataforma de venda;
- Histórico por aeroporto;
- Histórico por período de viagem.

Os gráficos deverão permitir a identificação de tendências e alterações relevantes.

A comparação histórica deverá considerar tarifas equivalentes, evitando comparar preços com condições de bagagem, passageiros ou itinerários significativamente diferentes.

## 15. Inteligência artificial

A plataforma deverá possuir recursos de inteligência artificial para auxiliar na interpretação das pesquisas, análise de preços e identificação de oportunidades.

### 15.1. Pesquisa por linguagem natural

O usuário poderá realizar pesquisas utilizando comandos escritos de maneira semelhante a uma conversa.

Exemplos:

- Tenho férias em janeiro e moro em Alagoas. Quais são os destinos nacionais e internacionais mais baratos?
- Quero viajar para a Europa em julho, gastando até R$ 3.500 por pessoa.
- Qualquer destino internacional saindo de Maceió por menos de R$ 1.500.
- Quero passar sete dias viajando com minha esposa durante fevereiro.
- Compare as passagens saindo de Maceió, Recife e São Paulo.
- Monitore essas passagens diariamente e envie uma mensagem para os WhatsApps selecionados quando encontrar uma redução de preço.

A inteligência artificial deverá interpretar as solicitações e transformar os comandos em parâmetros estruturados de pesquisa.

### 15.2. Análise inteligente

A inteligência artificial deverá auxiliar na identificação de:

- Tendências de preços;
- Destinos alternativos;
- Datas mais econômicas;
- Aeroportos alternativos;
- Combinações de voos;
- Possíveis economias;
- Promoções relevantes;
- Oportunidades fora do padrão inicialmente pesquisado.

### 15.3. Indicador de oportunidade

O sistema poderá classificar as ofertas como:

- Excelente oportunidade;
- Boa oportunidade;
- Preço dentro da média;
- Preço acima da média;
- Dados insuficientes para avaliação.

A classificação deverá considerar dados históricos comparáveis e apresentar os critérios utilizados.

Eventuais previsões deverão ser identificadas como estimativas, sem garantia de comportamento futuro dos preços.

## 16. Dashboard gerencial

A plataforma deverá possuir um painel principal moderno, corporativo, clean, responsivo e intuitivo.

O dashboard deverá apresentar:

- Total de pesquisas realizadas;
- Total de tarefas cadastradas;
- Tarefas ativas;
- Tarefas pausadas;
- Oportunidades identificadas;
- Alertas enviados;
- Economia potencial identificada;
- Menor preço nacional encontrado;
- Menor preço internacional encontrado;
- Ranking de destinos nacionais;
- Ranking de destinos internacionais;
- Evolução dos preços;
- Próximas pesquisas programadas;
- Últimas oportunidades;
- Status das integrações;
- Histórico de atividades;
- Custos operacionais das integrações.

O painel deverá permitir filtros por período, tarefa, origem, destino, companhia aérea e fonte de pesquisa.

A interface deverá ser compatível com computadores, tablets e smartphones.

## 17. Estrutura de navegação

A plataforma deverá possuir os seguintes módulos:

1. Dashboard geral;
2. Pesquisa de passagens;
3. Explorador de destinos;
4. Mapa de oportunidades;
5. Calendário de preços;
6. Comparador de passagens;
7. Gerenciador de tarefas;
8. Central de alertas;
9. Contatos do WhatsApp;
10. Histórico de preços;
11. Relatórios;
12. Inteligência artificial;
13. Gerenciamento de usuários;
14. Integrações;
15. Configurações.

A estrutura deverá permitir futuras expansões sem comprometer as funcionalidades existentes.

## 18. Favoritos e planejamento de viagens

O sistema deverá permitir que o usuário salve pesquisas, destinos e ofertas de interesse.

Deverá disponibilizar:

- Cadastro de destinos favoritos;
- Lista de viagens planejadas;
- Organização por período;
- Organização por orçamento;
- Comparação entre viagens;
- Conversão de pesquisas em tarefas automatizadas;
- Compartilhamento de oportunidades;
- Registro de passagens adquiridas;
- Encerramento automático do monitoramento após confirmação da compra, quando autorizado.

## 19. Conversão de moedas

A plataforma deverá permitir pesquisas e comparações em diferentes moedas, incluindo:

- Real brasileiro;
- Dólar americano;
- Euro;
- Libra esterlina;
- Outras moedas disponíveis.

O sistema deverá converter os valores para reais, apresentando a cotação utilizada, a data de atualização e eventuais custos adicionais conhecidos.

Deverá distinguir o valor estimado convertido do valor efetivamente cobrado pelo fornecedor ou instituição financeira.

## 20. Relatórios gerenciais

A plataforma deverá permitir a geração e exportação de relatórios nos formatos PDF e Excel.

Os relatórios poderão conter:

- Resultados das pesquisas;
- Ranking completo de destinos nacionais;
- Ranking completo de destinos internacionais;
- Comparação entre companhias aéreas;
- Comparação entre plataformas;
- Histórico de preços;
- Evolução dos valores;
- Economia potencial;
- Oportunidades identificadas;
- Histórico de alertas;
- Desempenho das tarefas;
- Links para aquisição das passagens.

Também deverá ser possível compartilhar relatórios por meio de links com controle de acesso e enviá-los automaticamente pelo WhatsApp, conforme os recursos disponíveis na integração.

## 21. Segurança e controle de acesso

A plataforma deverá possuir autenticação individual e gerenciamento de permissões.

O sistema deverá permitir:

- Cadastro de usuários;
- Cadastro de administradores;
- Definição de perfis de acesso;
- Permissões individuais por projeto;
- Permissões por pesquisa;
- Permissões por tarefa;
- Permissões de visualização e edição;
- Compartilhamento de informações específicas;
- Registro de atividades;
- Proteção dos dados pessoais;
- Armazenamento seguro de credenciais;
- Conformidade com a LGPD.

Cada usuário deverá visualizar somente os projetos, pesquisas, tarefas e informações para os quais possuir autorização.

## 22. Gerenciamento das integrações

A plataforma deverá possuir uma área administrativa para gerenciamento das fontes de pesquisa e serviços externos.

Deverá apresentar:

- Nome da integração;
- Tipo de integração;
- Status operacional;
- Última consulta realizada;
- Quantidade de consultas;
- Limite de utilização;
- Custo por consulta, quando aplicável;
- Histórico de falhas;
- Tempo de resposta;
- Cobertura de destinos;
- Configuração de credenciais;
- Ativação e desativação de serviços.

O sistema deverá permitir a substituição ou inclusão de novos fornecedores sem necessidade de reconstrução integral da plataforma.

## 23. Confiabilidade e validação das informações

A plataforma deverá priorizar fontes reconhecidas e confiáveis.

Deverá possuir mecanismos para:

- Avaliar a confiabilidade dos vendedores;
- Identificar ofertas inconsistentes;
- Eliminar resultados duplicados;
- Validar preços antes do envio de alertas, quando tecnicamente possível;
- Verificar a disponibilidade das passagens;
- Identificar taxas adicionais;
- Informar a data e o horário da consulta;
- Diferenciar preços estimados, armazenados e atualizados;
- Identificar fontes temporariamente indisponíveis;
- Informar a abrangência efetiva das pesquisas.

O sistema não deverá apresentar informações estimadas como preços confirmados.

As ofertas deverão ser acompanhadas de aviso sobre a possibilidade de alteração de preços e disponibilidade até a conclusão da compra.

A plataforma deverá direcionar o usuário para o fornecedor responsável pela comercialização, não realizando compras automaticamente sem autorização expressa.

## 24. Arquitetura tecnológica

O projeto deverá possuir arquitetura modular, escalável e preparada para futuras integrações.

### 24.1. Tecnologias sugeridas

- Front-end: React ou Next.js;
- Back-end: Node.js e/ou Python;
- Banco de dados: PostgreSQL ou Supabase;
- Autenticação: Supabase Auth ou solução equivalente;
- Automações: n8n;
- Agendamento: Cron Jobs e filas de processamento;
- Pesquisa de voos: Amadeus, Duffel e demais provedores autorizados;
- Mensagens: WhatsApp Business Cloud API;
- Inteligência artificial: API de modelos de linguagem;
- Gráficos: Recharts ou Chart.js;
- Mapas: Mapbox, Leaflet ou solução equivalente;
- Hospedagem: Vercel, servidor cloud ou infraestrutura equivalente.

A seleção definitiva das tecnologias deverá considerar custos, cobertura, segurança, desempenho e disponibilidade comercial.

### 24.2. Processamento automatizado

As pesquisas deverão ser executadas em segundo plano, utilizando mecanismos de agendamento, filas de processamento e controle de requisições.

O sistema deverá possuir:

- Tratamento de falhas;
- Novas tentativas automáticas;
- Controle de consultas simultâneas;
- Controle de limites das APIs;
- Armazenamento temporário de resultados;
- Monitoramento de disponibilidade;
- Registro de erros;
- Controle de custos;
- Recuperação de tarefas interrompidas;
- Backup periódico.

## 25. Controle de custos operacionais

A plataforma deverá possuir mecanismos de acompanhamento dos custos relacionados à sua operação.

Deverá monitorar:

- Custos de APIs de passagens aéreas;
- Custos de envio de mensagens pelo WhatsApp;
- Custos de inteligência artificial;
- Custos de hospedagem;
- Custos de armazenamento;
- Quantidade de pesquisas realizadas;
- Custo estimado por tarefa;
- Consumo mensal das integrações.

O administrador poderá estabelecer limites financeiros e operacionais para evitar gastos excessivos.

## 26. Integração com o painel central de projetos

A Central Inteligente de Pesquisa e Monitoramento de Passagens Aéreas deverá ser integrada ao painel principal de gerenciamento de projetos.

O gerenciador de tarefas, contatos, permissões e notificações deverá possuir estrutura reutilizável, permitindo sua utilização em outros projetos.

A mesma infraestrutura poderá ser utilizada futuramente para monitoramento de:

- Imóveis e terrenos;
- Sítios e propriedades rurais;
- Produtos e equipamentos;
- Preços de serviços;
- Oportunidades comerciais;
- Indicadores financeiros;
- Outros projetos cadastrados.

Cada projeto deverá possuir configurações, tarefas, destinatários e permissões independentes, mesmo utilizando uma infraestrutura centralizada.

## 27. Etapas de desenvolvimento

### Fase 1 – Estrutura inicial

- Criação da interface;
- Configuração do banco de dados;
- Cadastro de usuários;
- Autenticação e permissões;
- Dashboard inicial;
- Estrutura de navegação.

### Fase 2 – Motor de pesquisa

- Integração com fornecedores de dados aéreos;
- Pesquisa tradicional;
- Comparação de preços;
- Pesquisa com datas flexíveis;
- Pesquisa com múltiplos aeroportos;
- Validação dos resultados.

### Fase 3 – Explorador Inteligente de Destinos

- Pesquisa sem destino definido;
- Ranking nacional;
- Ranking internacional;
- Calendário inteligente;
- Mapa de oportunidades;
- Filtros avançados.

### Fase 4 – Automações

- Gerenciador de tarefas;
- Agendamento de pesquisas;
- Histórico de execuções;
- Monitoramento automático;
- Critérios de geração de alertas.

### Fase 5 – Integração com WhatsApp

- Configuração da API;
- Cadastro de contatos;
- Seleção de destinatários;
- Envio de alertas;
- Envio de relatórios;
- Histórico de mensagens.

### Fase 6 – Inteligência artificial e indicadores

- Pesquisa por linguagem natural;
- Análise de tendências;
- Identificação de oportunidades;
- Recomendações inteligentes;
- Gráficos de evolução;
- Relatórios gerenciais.

### Fase 7 – Validação e expansão

- Testes funcionais;
- Testes de segurança;
- Testes de desempenho;
- Validação dos preços;
- Validação das automações;
- Controle dos custos;
- Inclusão de novas fontes;
- Melhorias contínuas.

## 28. Critérios de aceitação do projeto

O projeto deverá ser considerado funcional quando permitir:

- Pesquisar passagens com origem e destino definidos.
- Pesquisar passagens sem informar um destino.
- Identificar destinos nacionais e internacionais a partir de uma origem e período.
- Listar todos os destinos encontrados dentro da cobertura disponível, ordenados por preço.
- Comparar preços entre diferentes fornecedores.
- Identificar as datas mais econômicas.
- Criar tarefas automatizadas.
- Executar pesquisas sem necessidade de manter o painel aberto.
- Registrar o histórico de preços.
- Identificar oportunidades conforme critérios estabelecidos.
- Enviar mensagens para os números de WhatsApp selecionados.
- Gerenciar permissões individuais.
- Exportar relatórios.
- Informar falhas e limitações das fontes consultadas.
- Apresentar informações confiáveis e atualizadas.

## 29. Resultado esperado

Disponibilizar uma plataforma completa de inteligência para planejamento de viagens, pesquisa de passagens aéreas e monitoramento automatizado de oportunidades.

O sistema deverá permitir que o usuário encontre não apenas a passagem mais barata para um destino específico, mas também descubra quais destinos nacionais e internacionais oferecem as melhores oportunidades dentro de seu período disponível.

A plataforma deverá funcionar como um assistente pessoal de viagens, realizando pesquisas continuamente, comparando informações, acompanhando alterações de preços e notificando automaticamente os usuários autorizados.

O principal diferencial será a combinação de pesquisa abrangente, flexibilidade de destinos, inteligência artificial, automação, histórico de preços e comunicação direta pelo WhatsApp, em uma única plataforma integrada ao painel central de projetos.

## Anexo – Contatos que recebem as mensagens do WhatsApp

| Nome | WhatsApp |
|---|---|
| Lucas Werner | +55 (82) 9 ••••-7997 |
| Amanda Fontan | +55 (82) 9 ••••-7975 |

Os números aparecem incompletos porque este repositório é público. Os números completos ficam no projeto do Claude e, quando a plataforma existir, serão cadastrados no módulo **Contatos do WhatsApp**, com o registro de consentimento previsto no item 13.1.

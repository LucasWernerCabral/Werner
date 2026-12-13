# Evolução física

Painel pessoal de acompanhamento da evolução física: peso e meta, composição corporal, avaliações mensais do personal (perimetria, dobras, fotos de antes e depois), treinos de academia, partidas de futebol, condicionamento cardiovascular, relatórios semanais e mensais e um portfólio do personal trainer.

## Como funciona

- `index.html` é a página inteira (HTML, CSS e JavaScript num arquivo só, tema escuro, feita para celular).
- O painel publicado roda como artefato do Claude. Os dados **não ficam neste repositório**: ficam no banco do artefato, que só abre para quem o dono convidar por e-mail (personal como Editor, demais pessoas como Leitor).
- Aberta fora do Claude (por exemplo, pelo GitHub Pages), a página carrega vazia e mostra "Sem conexão com os dados". Este repositório guarda o código e o histórico de versões.

## Como os dados entram

- Prints do Garmin Connect ou do MFIT, lidos com o botão "Ler print com Claude" (aba Dados) ou enviados no chat.
- Importação do CSV de atividades do Garmin Connect, ignorando registros repetidos.
- Cadastro manual de avaliação, treino, partida e métricas do dia.
- Backup e restauração em JSON pela aba Dados.

## Estrutura dos dados

| Coleção | Conteúdo |
|---|---|
| `perfil/main` | nome, idade, altura, peso inicial, meta, treinos por semana, frequência das avaliações |
| `avaliacoes/<data>` | peso, perimetria, 7 dobras (Pollock), % de gordura, massa magra e gorda, IMC, RCQ, fotos |
| `treinos/<id>` | data, tipo, duração, calorias, FC, grupos musculares, exercícios com séries, repetições e carga |
| `futebol/<id>` | distância, tempos, velocidades, FC, zonas cardíacas, efeito de treino, carga, mapa de calor |
| `diario/<data>` | peso, FC em repouso, VO₂ máximo, Body Battery, sono, estresse, passos |
| `portfolio/personal` e `clientes/<id>` | perfil do personal e resultados de clientes (fotos só com autorização) |

O % de gordura é calculado pelo protocolo de Pollock de 7 dobras com a fórmula de Siri quando o campo fica em branco.

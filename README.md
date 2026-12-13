# Meu painel

Painel pessoal com os meus projetos. O primeiro assunto é **Construções**, com o Criar plantas (desenho de plantas) funcionando direto neste site.

## O que tem aqui

| Arquivo ou pasta | Para que serve |
|---|---|
| `index.html` | A página do painel |
| `projetos.js` | A lista de assuntos e projetos do painel (é aqui que se adiciona coisa nova) |
| `risco/` | O app Criar plantas, de desenho de plantas |
| `travessia/` | Prévia do app de intercâmbio Travessia, instalável no celular. Os dados de teste ficam só no aparelho; o código completo está na pasta `travessia/` do branch `main` |
| `beach-house/` | Protótipo da plataforma de reservas da Beach House (página da casa, reserva e painel do proprietário), com as fotos em `beach-house/img/` |
| `cardapio/` | Editor do cardápio do Gunga & Empório (PT, EN e ES) com downloads para a gráfica. Os dados em `cardapio/menu.json` são uma cópia; a versão em uso, que salva para todos, fica no Claude |
| `icons/` | Ícones da tela de início do iPad |
| `manifest.webmanifest`, `sw.js` | Deixam o painel instalável e funcionando sem internet |

## Onde está publicado

- Endereço: https://lucaswernercabral.github.io/Werner/
- O site sai do branch **gh-pages** deste repositório. Para editar qualquer arquivo pelo GitHub, troque para o branch `gh-pages` antes (no seletor de branch, acima da lista de arquivos).
- Depois de cada mudança, o GitHub leva 1 ou 2 minutos para atualizar o site.

O repositório é público: qualquer pessoa com o endereço vê o painel e o código dos apps. Os desenhos e projetos não ficam no GitHub: ficam guardados no navegador de cada aparelho.

## Instalar no iPad

1. Abra o endereço do painel no **Safari**.
2. Toque em **Compartilhar** e depois em **Adicionar à Tela de Início**.
3. Use sempre pelo ícone. No iPad, o app da tela de início guarda os projetos separado do Safari.

## Levar os projetos de um aparelho para outro

No site, cada aparelho guarda os seus projetos. Para levar de um para outro:

1. No Criar plantas, abra **Projetos** e toque em **Backup de tudo**. Um arquivo `.json` é baixado.
2. No outro aparelho, abra o Criar plantas, toque em **Projetos → Restaurar backup** e escolha o arquivo.

O mesmo vale para trazer os projetos que você já fez no Criar plantas dentro do Claude: faça o backup lá e restaure aqui.

## Adicionar um projeto ou assunto

Abra `projetos.js` no GitHub, no branch `gh-pages` (link direto: https://github.com/LucasWernerCabral/Werner/edit/gh-pages/projetos.js), copie um bloco e troque os textos:

```js
{ titulo: 'Novo projeto', descricao: 'Para que serve', link: 'https://claude.ai/artifact/...', icone: 'pasta' },
```

Para um assunto novo, copie um bloco inteiro de assunto (`nome`, `descricao`, `cor`, `itens`). Clique em **Commit changes**; o painel atualiza em 1 ou 2 minutos.

Ícones disponíveis: casa, lapis, cubo, folha, planilha, documento, grafico, dinheiro, saude, bola, prato, aviao, pasta, link.

## Diferenças entre o Criar plantas no site e no Claude

| | No site | No Claude |
|---|---|---|
| Desenho, 3D, validação, Adequar, planta baixa | Sim | Sim |
| Funciona sem internet | Sim, depois da primeira visita | Não |
| Localização pelo GPS do aparelho | Sim | Não |
| Projetos sincronizados entre iPad e computador | Não (use o backup) | Sim |
| Leitura de planta por IA na importação | Não (use o decalque) | Sim |

# Cardápio Gunga & Empório

Editor do cardápio do Restaurante Gunga & Empório. Na tela dá para mudar preços, incluir e retirar pratos, editar descrições e traduções. Depois é só baixar o cardápio pronto para mandar à gráfica.

## O que faz

- Mostra as duas folhas A3 (frente e verso) iguais às impressas. Clicar num prato da folha abre a edição dele.
- Todo item novo ganha um código automático, que é o que se lança no sistema de gestão de pedidos. Os códigos nunca se repetem, nem os de itens excluídos.
- A aba **Sistema** lista o que mudou e ainda precisa ser lançado no sistema (itens novos, preços, nomes, itens retirados). Tem botão para copiar a lista e para marcar como lançado.
- Tem versões em **português, inglês e espanhol**. Dentro do Claude, um botão traduz os pratos novos ou alterados.
- A letra diminui sozinha quando uma coluna enche. Se mesmo assim não couber, a coluna fica em vermelho.
- Desfazer e refazer, busca por nome ou código, seções novas (ex.: Sobremesas) e páginas extras.

## Formatos de download

| Formato | Para que serve |
|---|---|
| PDF | O mais pedido pelas gráficas. A3 paisagem, textos convertidos em curvas (a gráfica não precisa ter as fontes) |
| PNG e JPG | Imagem de cerca de 300 dpi, uma por página |
| CorelDRAW (SVG) | Vetorial; abre no CorelDRAW por Arquivo › Abrir ou Importar. Textos em curvas ou, se preferir, editáveis |
| PowerPoint | Mesmo layout, com os textos editáveis |
| Excel | Todos os itens com códigos, preços e os três idiomas, mais as pendências do sistema e os códigos fora de uso |

O arquivo `.cdr` nativo só o próprio CorelDRAW grava: a gráfica abre o SVG e salva como `.cdr` se precisar.

## Onde fica a versão em uso

- A versão em uso é um artefato do Claude: https://claude.ai/artifact/CvtJSU7Vni4Cfesi31jGZj (abre só para quem está conectado na conta do dono). Lá o botão **Salvar** grava as mudanças para todo mundo que abre o link.
- Este repositório guarda o código e uma **cópia** dos dados em `menu.json`, tirada da versão salva em 02/12/2026. Os dados vivos ficam no artefato.
- Para atualizar a cópia daqui: na página, aba **Sistema** › **Baixar cópia (.json)**, e troque o `menu.json` por esse arquivo.

## Arquivos

| Arquivo ou pasta | Para que serve |
|---|---|
| `index.html` | A página inteira (HTML, CSS e JavaScript), pronta para publicar |
| `menu.json` | Os dados do cardápio: seções, itens, preços, traduções, códigos e pendências |
| `glyphs.json` | O contorno das letras usadas no cardápio, para desenhar os textos como curvas |
| `bg1.jpg`, `bg2.jpg` | A arte de fundo da frente e do verso, sem os textos (fotos, logo, praia) |
| `bg-blank.jpg` | Fundo da praia para páginas extras |
| `pptxgen.bundle.js` | Biblioteca que gera o PowerPoint, o Excel e os `.zip` |
| `fonte/` | O código-fonte separado (`app.js`, `index.src.html`) e o `montar.py`, que junta os dois no `index.html` |
| `fonte/ferramentas/` | Scripts que geraram as artes de fundo e o `glyphs.json` a partir do PowerPoint original |

## Abrir fora do Claude

A página carrega os outros arquivos da pasta, então precisa de um servidor simples:

```
cd cardapio-gunga
python3 -m http.server
```

Depois abra http://localhost:8000. Fora do Claude, o **Salvar** guarda só no navegador daquele aparelho, os downloads saem direto, e a tradução automática fica desligada (dá para traduzir à mão).

## Estrutura dos dados (`menu.json`)

| Campo | Conteúdo |
|---|---|
| `nextCode` | Próximo código que um item novo vai receber |
| `pages` | Páginas da folha: arte de fundo, textos fixos (Cardápio, Instagram) e as colunas, com posição e tamanho em pontos |
| `sections` | Seções do cardápio: título e subtítulo nos três idiomas, coluna onde aparecem e estilo (`list` ou `combos`) |
| `items` | Pratos e bebidas: `code`, seção, nome e descrição em `pt`/`en`/`es`, preço (número, `"consultar"` ou vazio), grupo do combo, se está oculto |
| `retired` | Códigos fora de uso, que não podem ser reaproveitados |
| `log` | Mudanças para lançar no sistema de gestão, com data e se já foram lançadas |
| `labels`, `settings` | Textos fixos ("Cardápio", "A consultar") e o @ do Instagram |

## Mudar o código

1. Edite `fonte/app.js` (lógica, layout e downloads) ou `fonte/index.src.html` (tela e estilos).
2. Rode `python3 fonte/montar.py` para gerar o `index.html`.
3. Publique o `index.html` novo no artefato do Claude.

## Créditos

- Fontes Liberation Sans, Liberation Sans Narrow e Comic Relief, sob a SIL Open Font License 1.1 (os contornos estão em `glyphs.json`).
- PptxGenJS (licença MIT), que já traz o JSZip.

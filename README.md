# Meu painel

Painel pessoal com os meus projetos. O primeiro assunto é **Construções**, com o Risco (desenho de plantas) funcionando direto neste site.

## O que tem aqui

| Arquivo ou pasta | Para que serve |
|---|---|
| `index.html` | A página do painel |
| `projetos.js` | A lista de assuntos e projetos do painel (é aqui que se adiciona coisa nova) |
| `risco/` | O app Risco, de desenho de plantas |
| `icons/` | Ícones da tela de início do iPad |
| `manifest.webmanifest`, `sw.js` | Deixam o painel instalável e funcionando sem internet |

## Como publicar no GitHub Pages (grátis)

Faça no computador, pelo navegador.

1. Entre em github.com e crie uma conta, se ainda não tiver.
2. Clique em **New repository**. Dê o nome `painel`, deixe **Public** e clique em **Create repository**.
3. Na página do repositório, clique em **uploading an existing file**.
4. Descompacte o arquivo `painel.zip` no computador e arraste **todo o conteúdo da pasta** (os arquivos e as pastas `risco` e `icons`) para a página. Clique em **Commit changes**.
5. Vá em **Settings → Pages**. Em **Branch**, escolha `main` e a pasta `/ (root)` e clique em **Save**.
6. Em 1 ou 2 minutos o painel fica no ar em `https://SEU-USUARIO.github.io/painel/`.

No plano grátis o repositório precisa ser público: qualquer pessoa com o endereço vê o painel e o código dos apps. Os desenhos e projetos não ficam no GitHub: ficam guardados no navegador de cada aparelho.

## Instalar no iPad

1. Abra o endereço do painel no **Safari**.
2. Toque em **Compartilhar** e depois em **Adicionar à Tela de Início**.
3. Use sempre pelo ícone. No iPad, o app da tela de início guarda os projetos separado do Safari.

## Levar os projetos de um aparelho para outro

No site, cada aparelho guarda os seus projetos. Para levar de um para outro:

1. No Risco, abra **Projetos** e toque em **Backup de tudo**. Um arquivo `.json` é baixado.
2. No outro aparelho, abra o Risco, toque em **Projetos → Restaurar backup** e escolha o arquivo.

O mesmo vale para trazer os projetos que você já fez no Risco dentro do Claude: faça o backup lá e restaure aqui.

## Adicionar um projeto ou assunto

Abra `projetos.js` no GitHub, clique no lápis (Edit), copie um bloco e troque os textos:

```js
{ titulo: 'Novo projeto', descricao: 'Para que serve', link: 'https://claude.ai/artifact/...', icone: 'pasta' },
```

Para um assunto novo, copie um bloco inteiro de assunto (`nome`, `descricao`, `cor`, `itens`). Clique em **Commit changes**; o painel atualiza em 1 ou 2 minutos.

Ícones disponíveis: casa, lapis, cubo, folha, planilha, documento, grafico, dinheiro, saude, bola, prato, pasta, link.

## Diferenças entre o Risco no site e no Claude

| | No site | No Claude |
|---|---|---|
| Desenho, 3D, validação, Adequar, planta baixa | Sim | Sim |
| Funciona sem internet | Sim, depois da primeira visita | Não |
| Localização pelo GPS do aparelho | Sim | Não |
| Projetos sincronizados entre iPad e computador | Não (use o backup) | Sim |
| Leitura de planta por IA na importação | Não (use o decalque) | Sim |

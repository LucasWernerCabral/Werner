# Senadinho FC — versão site

Portal do Senadinho FC no HUB, em formato de site: rankings, súmulas, jogadores, estatuto, financeiro (Pix) e o sorteio dos times. É a mesma plataforma do portal no Claude, só para consulta, e **funciona sem internet** depois de aberta uma vez com sinal.

- Endereço do site: https://lucaswernercabral.github.io/Werner/senadinho-fc/
- Portal ao vivo (onde a diretoria lança as súmulas): https://claude.ai/artifact/4zJWjqLQkHHxYx4BxZHZKf
- Dados desta cópia: publicados no portal em 2026-12-19

## Instalar no celular e usar sem sinal

- **iPhone/iPad:** abrir o endereço no Safari › Compartilhar › *Adicionar à Tela de Início*.
- **Android:** abrir no Chrome › menu › *Instalar app* (ou o botão *Instalar app* na faixa do topo).
- Aberto uma vez com internet, o site fica guardado no aparelho e abre mesmo sem sinal no campo. A faixa do topo avisa quando está sem sinal e de quando são os dados.

## Sorteio no campo, sem sinal

A diretoria carrega uma vez a cópia do sorteador no aparelho (no portal ao vivo: Sorteio › Histórico › Cópia de segurança › Exportar; no site: Sorteio › *Carregar a cópia do sorteador*). Depois disso o sorteio dos times funciona sem internet: lista de chegada (inclusive colando a lista do WhatsApp), goleiros, sorteio, trocas, imagem e texto para o WhatsApp. As notas dos jogadores ficam **só naquele aparelho**; nada disso vai para o site público.

## Atualizar os dados do site

Os dados ficam em `dados.json`; o código e o visual não mudam. Para atualizar depois de publicar súmulas novas no portal:

1. No portal ao vivo: Diretoria › Configurações › *Versão site no HUB* › **Baixar dados.json**.
2. Aqui no GitHub: pasta `senadinho-fc` › *Add file* › *Upload files* › enviar o `dados.json` (substitui o antigo) › *Commit changes*.

Em um ou dois minutos o site mostra os dados novos; quem já instalou recebe ao abrir com sinal.

## Arquivos

| Arquivo | Para que serve |
|---|---|
| `index.html` | A página (cabeçalho, regras de segurança e os dados embutidos como reserva) |
| `app.js`, `app.css` | O código e o visual, iguais aos do portal no Claude |
| `dados.json` | Os dados publicados (jogadores, súmulas, rankings, estatuto, financeiro) |
| `sw.js` | Guarda o site no aparelho para abrir sem sinal |
| `manifest.webmanifest` e ícones | Instalação como aplicativo, com o escudo do clube |
| `arquivos/estatuto.pdf` | O estatuto em PDF |

As fotos das súmulas não vão para o site: ficam no portal ao vivo.

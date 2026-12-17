# Meu Hub de Projetos

Painel pessoal com os projetos do Lucas: menu lateral, números do dia, projetos com progresso e favoritos, agenda, metas e acesso rápido. Cada projeto pode ser liberado só para as pessoas escolhidas.

## O que tem aqui

| Arquivo ou pasta | Para que serve |
|---|---|
| `index.html` | O painel |
| `projetos.js` | A lista de projetos e dos apps de cada um |
| `nuvem.js` | A configuração do login (Firebase) |
| `firestore.rules` | As regras do banco que decidem quem vê cada projeto |
| `robo/` | O robô (Google Apps Script) que traz as agendas do Google, do Outlook e do Airbnb para a Minha Agenda |
| `vendor/firebase/` | Biblioteca do login e do banco |
| `risco/`, `cardapio/`, `beach-house/`, `travessia/`, `passagens-aereas/`, `werner-invest/` | Apps e páginas que rodam dentro do site |
| `icons/`, `manifest.webmanifest`, `sw.js` | Ícone na tela de início e funcionamento sem internet |

## Login e permissões (Firebase, grátis)

Enquanto `nuvem.js` estiver com `null`, o painel fica aberto: quem tiver o link vê todos os projetos.

Para ligar o login:

1. Entre em **console.firebase.google.com** com a sua conta Google e crie um projeto (pode desligar o Google Analytics).
2. Em **Authentication**, toque em **Vamos começar**, ative **E-mail/senha** e salve. Em **Configurações → Domínios autorizados**, adicione `lucaswernercabral.github.io`.
3. Em **Firestore Database**, crie o banco no modo produção, local `southamerica-east1 (São Paulo)`. Na aba **Regras**, cole o conteúdo de `firestore.rules`, troque `SEU-EMAIL@gmail.com` pelo seu e-mail e publique.
4. Na engrenagem **Configurações do projeto → Seus apps**, toque no ícone da web `</>`, dê um apelido e registre. Copie o bloco `firebaseConfig` e cole em `nuvem.js` no lugar do `null` (ou mande para o Claude fazer).
5. Abra o painel, toque em **Criar conta** com o seu e-mail e confirme pelo link que chega. Você entra como dono.

Para liberar um projeto para alguém: em **Configurações** (ou na página do projeto), adicione a pessoa com o e-mail dela e marque os projetos. Mande o endereço do painel; ela toca em **Criar conta** com esse e-mail e confirma pelo link.

**Acesso total:** em **Configurações → Pessoas e permissões**, o botão **Acesso total** faz a pessoa ver e editar tudo, como o dono (todos os projetos, a agenda, as metas e as configurações). Só o dono principal, o e-mail que está nas regras, pode dar ou tirar o acesso total.

O que a permissão cobre:
- A lista de projetos, o progresso, a agenda e as metas ficam no banco e só aparecem para quem tem acesso.
- Links do Claude continuam abrindo só para quem tem acesso no Claude.
- Este repositório é público no plano grátis: o código e a lista `projetos.js` podem ser vistos por quem procurar no GitHub, e as páginas deste site abrem para quem tiver o endereço direto. Não coloque aqui dados pessoais, salários, documentos ou senhas.

## Minha Agenda com Gmail, Hotmail e Airbnb

A Minha Agenda junta três coisas, cada uma com a cor de quem é (as pessoas e as cores ficam em `agendas`, no `projetos.js`):
- os compromissos digitados no próprio painel;
- os compromissos das agendas conectadas em **Configurações → Agendas conectadas** (link ICS do Google Agenda, do Outlook/Hotmail ou de outra agenda);
- as reservas do Airbnb (link de exportação do calendário do anúncio), com entrada e saída.

Quem lê as agendas é o robô em `robo/agenda.gs`, um Google Apps Script que roda na conta Google dona do Firebase, a cada 15 minutos. Ele grava em `hub/config/eventos` só o que mudou. Os links das agendas ficam no banco, nunca neste repositório.

Para instalar o robô (uma vez):
1. Em **script.google.com**, com a conta Google dona do Firebase, crie um projeto novo chamado "Robô da agenda do Hub".
2. Em **Configurações do projeto**, marque **Mostrar o arquivo de manifesto "appsscript.json"**.
3. Cole `robo/agenda.gs` no arquivo `Código.gs` e `robo/appsscript.json` no `appsscript.json`. Salve.
4. Escolha a função `instalar` e toque em **Executar**. Autorize com a sua conta (Permitir). Ela cria o gatilho de 15 minutos e já faz a primeira leitura.

Se o robô parar, a caixa **Agendas conectadas** avisa. Para desligar, rode a função `desinstalar`.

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

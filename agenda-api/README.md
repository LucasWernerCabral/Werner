# Agenda integrada

A agenda do Hub usa os eventos manuais do Firestore e as quatro agendas principais em modo somente leitura. Lucas aparece em vermelho, Amanda em rosa e Beach House em azul-petróleo. O acesso às fontes externas usa o login existente e fica restrito ao UID configurado do dono. Os títulos são enviados somente à sessão autenticada, com cache desabilitado. As fontes externas não são gravadas na coleção de eventos manuais.

## Implantação com Workers Free e D1

1. Mantenha o Firebase no Spark. Copie do Firebase Authentication o UID do dono verificado. A função confere cada requisição no Firebase Auth e confere revogações e contas desabilitadas. Nenhuma chave de conta de serviço do Google é necessária.
2. Em uma conta Cloudflare no Workers Free, crie um Worker chamado werner-agenda e um banco D1 privado chamado werner-agenda. Use a URL HTTPS do Worker no parâmetro WERNER_AGENDA_ENDPOINT. Configure FIREBASE_PROJECT_ID e FIREBASE_WEB_API_KEY pelos valores públicos do app Firebase existente. Aplique o arquivo schema.sql ao banco pelo Wrangler ou pelo console, e configure o vínculo AGENDA com o ID do banco no arquivo de configuração.
3. Em Google Cloud, habilite a Google Calendar API, configure o consentimento externo e crie um cliente OAuth Web. Adicione os dois Gmail como usuários de teste, se aplicável. O modo de teste pode exigir nova autorização semanal.
4. Em Microsoft Entra registre um aplicativo Web para contas Microsoft pessoais, com permissões delegadas User.Read e Calendars.ReadBasic. A aplicação pede offline_access. Cadastre nos dois aplicativos a URL HTTPS do Worker com /callback no fim.
5. No Worker, salve o segredo WERNER_AGENDA_CONFIG. Preencha os valores diretamente no gerenciador de segredos:
```json
{
  "ownerUid": "",
  "encryptionKey": "",
  "google": { "id": "", "secret": "" },
  "microsoft": { "id": "", "secret": "" },
  "accounts": {
    "lucas-google": "",
    "lucas-microsoft": "",
    "amanda-google": "",
    "amanda-microsoft": ""
  },
  "beachKey": ""
}
```

Use 32 bytes aleatórios codificados em Base64 para encryptionKey e, se houver fonte Beach House, um segredo separado com pelo menos 32 bytes aleatórios em Base64URL para beachKey. Não use a mesma chave. Restrinja o acesso administrativo na Cloudflare. Mantenha o D1 privado. As autorizações pendentes expiram após dez minutos.

6. Implante o Worker com o Wrangler em agenda-api (`npx wrangler deploy`) na conta gratuita. Confirme a URL e só então coloque a URL base pública no arquivo agenda-config.js. Não inclua chaves nesse arquivo.
7. Em Configurações → Calendários conectados, cada titular escolhe e autoriza a própria conta. Desvincular elimina o token salvo no Hub. Para retirar a concessão também no provedor, remova o acesso nas configurações da conta.
8. Teste as quatro contas usando eventos de exemplo. Confira marcações, filtros, contador, próximos compromissos, a edição manual e que visitantes não recebem eventos. Mantenha Worker e D1 no plano Free. Ao atingir os limites do plano, a integração poderá ficar temporariamente indisponível.

## Beach House

O app público em beach-house/ é um protótipo com dados de demonstração e reservas em memória. Use a fonte real de hospedagens ou um serviço autorizado de importação. A alteração, por si só, não instala esse serviço nem publica dados do protótipo na agenda.

O serviço de reservas envia POST para a mesma função em /beach usando o segredo beachKey em Authorization Bearer. Envie id estável, revision monotônica inteira, start (check-in), end (checkout, fim exclusivo) em YYYY-MM-DD e type (hospedagem, bloqueio ou pre_reserva). Para cancelamentos, expirações e remoções, envie id, revision e removed igual a true. Envie revisões mais altas para alterações e repita a mesma revisão em caso de retry. Envie somente esses campos, sem nome, contato, documentos ou pagamentos.

Teste criação, alteração e cancelamento com a fonte real antes de ativar. A atualização automática acontece enquanto o Hub estiver aberto, a cada cinco minutos, ou sob demanda nas Configurações.

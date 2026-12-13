# Agenda integrada

A agenda do Hub usa os eventos manuais do Firestore e as quatro agendas principais em modo somente leitura. Lucas aparece em vermelho, Amanda em rosa e Beach House em azul-petróleo. O acesso às fontes externas usa o login existente e fica restrito ao UID configurado do dono. Os títulos são enviados somente à sessão autenticada, com cache desabilitado. As fontes externas não são gravadas na coleção de eventos manuais.

## Implantação privada

1. Confirme o acesso administrativo ao projeto Firebase do Hub, a disponibilidade do plano Blaze e o UID do dono já verificado no Firebase Authentication.
2. Em Google Cloud, habilite a Google Calendar API, configure o consentimento externo e crie um cliente OAuth do tipo aplicativo Web. Adicione os dois Gmail como usuários de teste, se aplicável. O modo de teste pode exigir nova autorização semanal para os calendários.
3. Em Microsoft Entra, registre um aplicativo Web que aceite contas Microsoft pessoais. Use permissões delegadas User.Read e Calendars.ReadBasic. O fluxo solicita offline_access.
4. Configure nos dois provedores a mesma URL HTTPS de retorno, por exemplo `https://southamerica-east1-meu-hub-c5f0d.cloudfunctions.net/wernerAgenda/callback`. O parâmetro WERNER_AGENDA_ENDPOINT deve conter a URL base correspondente, sem /callback.
5. Crie no Secret Manager o segredo WERNER_AGENDA_CONFIG. Use este formato com valores preenchidos diretamente no serviço de segredos:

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

Use 32 bytes aleatórios codificados em Base64 para encryptionKey e, se houver fonte Beach House, um segredo separado com pelo menos 32 bytes aleatórios em Base64URL para beachKey. Não use a mesma chave. Restrinja o acesso do serviço ao segredo e ao banco. Confira no Firebase implantado que todos os clientes web recebem acesso negado às coleções raiz wernerAgendaOAuth, wernerAgendaGrants e wernerAgendaBeach. As regras versionadas no Hub adotam negação por padrão para essas coleções. Preserve as regras existentes de projetos, agenda manual, metas e permissões. Ative expiração TTL no campo until da coleção wernerAgendaOAuth.

6. No diretório agenda-api, instale as dependências em functions e implante somente a função com `firebase deploy --only functions:wernerAgenda --project meu-hub-c5f0d`. Verifique a URL retornada antes de ativar `window.WERNER_AGENDA_API` no arquivo público agenda-config.js. Esse arquivo recebe somente a URL HTTPS da função.
7. Com o dono do Hub autenticado, use Configurações → Calendários conectados. Cada titular deve selecionar e autorizar a própria conta. Desvincular elimina o token salvo no Hub. Para também retirar a concessão no provedor, remova o acesso nas configurações da conta Google ou Microsoft.
8. Faça o teste usando eventos de exemplo nas quatro contas e no mesmo dia entre pessoas diferentes. Confira marcações, filtros, contador, próximos compromissos e o cadastro, edição e exclusão de um evento manual. Confira que convidado e acesso anônimo não retornam eventos.

## Beach House

O app público em beach-house/ é um protótipo com dados de demonstração e reservas em memória. Use a fonte real de hospedagens ou um serviço autorizado de importação. A alteração, por si só, não instala esse serviço nem publica dados do protótipo na agenda.

O serviço de reservas envia POST para a mesma função em /beach usando o segredo beachKey em Authorization Bearer. Envie id estável, revision monotônica inteira, start (check-in), end (checkout, fim exclusivo) em YYYY-MM-DD e type (hospedagem, bloqueio ou pre_reserva). Para cancelamentos, expirações e remoções, envie id, revision e removed igual a true. Envie revisões mais altas para alterações e repita a mesma revisão em caso de retry. Envie somente esses campos, sem nome, contato, documentos ou pagamentos.

Teste criação, alteração e cancelamento com a fonte real antes de ativar. A atualização automática acontece enquanto o Hub estiver aberto, a cada cinco minutos, ou sob demanda nas Configurações.

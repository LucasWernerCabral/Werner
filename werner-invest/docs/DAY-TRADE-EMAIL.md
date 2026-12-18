# Day Trade — alertas por e-mail (Gmail, sem custo)

Os alertas do Day Trade saem do Gmail do titular por um programa do Google Apps Script. O banco (pg_cron + extensão http) chama o programa a cada sinal novo; o programa só aceita o e-mail e a chave cadastrados nele. **E-mail, chave e endereço do programa nunca vão para o GitHub**: ficam só em `daytrade.config`, no Supabase.

## Ligar (uma vez)

1. Em [script.google.com](https://script.google.com), **Novo projeto**, nome `Werner Invest - alertas`. Cole o código abaixo, trocando `SEU-EMAIL` e `SUA-CHAVE` (texto aleatório de 16 a 200 caracteres).
2. **Implantar → Nova implantação → App da Web**: executar como *Eu*, acesso *Qualquer pessoa*. Autorize o envio pelo Gmail.
3. Copie o endereço `https://script.google.com/macros/s/.../exec` e grave no Supabase (SQL Editor):

```sql
update daytrade.config set email_destino = 'SEU-EMAIL', email_chave = 'SUA-CHAVE',
  email_url = 'https://script.google.com/macros/s/.../exec', alertas_ligados = true where id = 1;
```

4. No app, **Day Trade → Enviar e-mail de teste**.

```js
const PERMITIDO = 'SEU-EMAIL';
const CHAVE = 'SUA-CHAVE';

function doPost(e) {
  const d = JSON.parse(e.postData.contents);
  if (d.chave !== CHAVE) return saida({ ok: false, erro: 'chave inválida' });
  const para = String(d.para || '').toLowerCase().trim();
  if (para !== PERMITIDO.toLowerCase()) return saida({ ok: false, erro: 'destinatário não permitido' });
  if (MailApp.getRemainingDailyQuota() < 1) return saida({ ok: false, erro: 'limite diário do Gmail atingido' });
  MailApp.sendEmail({
    to: para,
    subject: String(d.assunto || 'Werner Invest').slice(0, 200),
    body: String(d.texto || ''),
    htmlBody: String(d.html || d.texto || ''),
    name: 'Werner Invest',
  });
  return saida({ ok: true, restante: MailApp.getRemainingDailyQuota() });
}

function saida(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
```

Limite do Gmail pessoal: 100 e-mails por dia pelo Apps Script. O Day Trade manda no máximo 6 sinais por dia (3 compras e 3 vendas).

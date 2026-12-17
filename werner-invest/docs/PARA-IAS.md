# Instruções para IAs (ChatGPT e Claude)

Este projeto é desenvolvido de forma alternada pelo ChatGPT e pelo Claude, a pedido do Lucas Werner. O repositório é a fonte oficial. Leia este arquivo inteiro antes de mudar qualquer coisa.

## Antes de começar
1. Leia `CHANGELOG.md` (o que já existe), `docs/PENDENCIAS.md` (o que falta) e `docs/DECISOES.md` (o que já foi decidido).
2. Não refaça decisões marcadas “Adotada” sem registrar uma nova decisão que a substitua, com motivo.
3. Decisões marcadas **Suposição** podem ser trocadas, mas registre a troca.

## Regras do produto (do PDF de requisitos — não negociáveis)
- Somente consultivo: **nunca** implementar compra, venda, transferência ou qualquer movimentação.
- Nunca inventar cotações, indicadores ou dividendos. Sem fonte → mostrar “—” / “sem dados”. Dado velho → avisar que está desatualizado com a data.
- Diferenciar sempre dividendo **confirmado** de dividendo **projetado**.
- Werner Score e projeções não são garantia; textos devem dizer isso.
- Queda de preço sozinha não gera indicação de compra. Preço baixo ≠ oportunidade.
- Pode (e deve) sugerir renda fixa ou “não comprar” quando nada atende aos critérios.
- Perfil extremamente conservador; sem day trade, alavancagem ou especulação.

## Regras técnicas
- TypeScript, componentes funcionais, nomes em português.
- Novo módulo: adicionar em `src/lib/modulos.ts` e a página em `src/pages/`; registrar em `PRONTAS` no `App.tsx`.
- Toda tabela nova: migração numerada em `supabase/migrations/NNNN_nome.sql` com RLS ligado e política por `auth.uid()`.
- Cores só via variáveis `--hw-*` e tokens em `src/index.css`. Testar nos 3 tamanhos: 1440px, 1024px (iPad) e 390px (celular).
- Lógica financeira em `src/lib/` (funções puras) com testes em `*.test.ts`. `npm test` e `npx tsc -b` precisam passar.
- Dinheiro sempre em `big.js` no app e `NUMERIC` no banco; nunca `number` para somar valores.
- Regra de posição/PM muda nos DOIS lugares: `src/lib/carteira.ts` e `supabase/migrations` (nova migração), com testes nos dois.
- Toda migração nova ganha testes em `supabase/tests/` (PGlite).
- Nunca commitar `.env*`, planilhas, extratos ou dados reais. Ver `docs/SEGURANCA.md`.
- Tributação: só aplicar automaticamente regras com fundamento legal, fonte oficial, data de validação e `aplicacao_automatica = true`; o resto é “Tributação a confirmar”. Nunca presumir isenção. A pessoa jurídica pagadora é identificada por CNPJ validado, nunca pelo prefixo do código (D-026/D-027).
- Importação: identificador oficial × sintético (D-023); fingerprint nunca prova duplicidade; vínculo inferido sempre pede confirmação (D-024).
- Migrações seguem a numeração efetiva do repositório (D-028); nunca reutilizar um número.
- Planejamento (simulador e aporte) é consultivo: nunca sugerir venda automática, nunca usar preço que o usuário não informou (ou que não veio de fonte com data), sempre mostrar o motivo de renda fixa ou de não comprar.

## Ao terminar uma etapa
1. Adicione uma entrada no `CHANGELOG.md` com versão, data e seu nome (ChatGPT ou Claude).
2. Atualize `docs/PENDENCIAS.md` e, se decidiu algo, `docs/DECISOES.md`.
3. Trabalhe numa branch `ia/<assunto>` e abra Pull Request para a `main`; o Lucas aprova.
4. Escreva um resumo curto para o Lucas colar na outra IA.

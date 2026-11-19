## QA pós-reforço WhatsApp (19/11/2026; código `b03fdedd`)

Em Vercel Sandbox Ubuntu com Node v24.22.3 e **136/136 hashes de código, testes e assets conferidos com a PR**, todos os testes passaram: **83/83 Node**, **9/9 produção simulada**, **4/4 recovery**, **7/7 stress determinístico**, **44/44 Playwright Chromium**, **4/4 compatibilidade entre browsers**, build TypeScript/Vite PASS e `npm audit --omit=dev --audit-level=high` com **0 alertas**. Inclui **10/10 testes específicos de login/vínculo WhatsApp**, sendo dois novos para isolamento da sessão de autorização.

Esses resultados são **do sandbox** e usam um remetente de teste injetado; não atestam mensagem entregue por WhatsApp, integração Meta com credenciais reais, CircleCI remoto verde, deploy nem produção. `main` inalterada, PR #127 aberta.

# Correções e QA integral da PR #127 (19/11/2026)

> **Status de release: NO-GO para produção.** Esta revisão corrige riscos de transações de login/MFA, mas não equivale a CI remoto verde ou homologação de clientes. A `main` permanece intacta enquanto a PR #127 não for aprovada.

## Correções verificadas

- `server/app.mjs`: o cookie de login é emitido **somente depois do COMMIT** da sessão. Uma falha simulada na transação devolve erro sem `Set-Cookie` e sem sessão persistida.
- Confirmação TOTP: dentro de `BEGIN IMMEDIATE`, o servidor revalida sessão, credenciais, identidade do segredo pendente e validade antes de habilitar MFA. Uma confirmação concorrente, cancelada ou substituída não pode sobrescrever o estado atual com valores antigos.
- Inscrição MFA, desativação, rotação dos códigos de recuperação e `logout-all`: validações finais e gravações críticas passam por fronteiras transacionais, evitando decisões sobre credenciais/sessões revogadas entre leitura e mutação.
- `tests/auth-races.test.mjs`: dois casos determinísticos novos demonstram falha de COMMIT no login e estado de inscrição MFA alterado antes da escrita; ambos impedem regressões.

## Evidência real no sandbox isolado

Ambiente: Vercel Sandbox Linux recuperado, Node.js **v24.22.3**, pasta `/vercel/planora`, dados de teste descartáveis. Arquivos ausentes de testes estáticos e ilustrações foram recompostos da mesma branch privada via GitHub antes da execução. Não foram utilizados usuários ou banco de clientes. Código de correção testado antes da atualização remota da PR.

| Verificação | Resultado |
|---|---|
| `npm test` | **73/73 PASS**, inclui os 2 testes novos |
| `npm run test:production` | **9/9 PASS** |
| `npm run test:recovery` | **4/4 PASS** |
| `npm run test:stress` | **7/7 PASS**, verificações determinísticas, não usuários reais simultâneos |
| `npm run build` | **PASS** TypeScript/Vite |
| `npm audit --omit=dev --audit-level=high` | **PASS**, 0 vulnerabilidades reportadas |
| `CI=true npm run test:e2e` | **42/42 PASS** no Chromium |
| `CI=true npm run test:compat` | **PASS** nas verificações de compatibilidade |

Esses resultados são de um executor isolado, **não** da pipeline remota da nova HEAD. Nenhum deploy, migração de banco real, alteração de domínio ou publicação de dados foi feito.

## Gates ainda abertos

1. Confirmar pipeline **CircleCI `planora-ci` / `planora-quality` na HEAD exata**. Por decisão do proprietário, GitHub Actions não é mais provedor nem gate desta PR; o workflow antigo foi removido da branch. Não contornar checks.
2. Proteger `main` com revisão e checks obrigatórios **depois** que o provedor de CI estiver funcionando.
3. Fazer revisão externa do diff do PR #127 e executar os checks após o eventual merge.
4. Implantar HTTPS real, backend persistente, segredos seguros, monitoramento, alertas, backup cifrado offsite e restauração ensaiada; testar carga multiusuário.
5. Definir prova de identidade de convites, políticas LGPD, suporte, contratos e pentest independente. Cadastro público apenas por posse do link permanece bloqueado em produção.
6. Planora Food, faturamento comercial, OTP WhatsApp e agente Gemini operacional continuam fora do escopo desta correção.

O código da PR não deve ser descrito como homologado em produção nem o Superadmin como um SaaS comercial completo.

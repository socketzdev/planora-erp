# QA complementar: onboarding do primeiro proprietário (19/11/2026)

**Escopo:** Superadmin e convites de proprietário. Não inclui Planora Food operacional.

## Código verificado

- Repositório: `socketzdev/planora-erp`.
- Branch: `feat/verified-owner-onboarding-20261119` (PR #129).
- Commit funcional verificado: `4781195f756b1814b329d9d48b2cc59a752d6c12`.
- Base da `main` na leitura: `8d06c71287714c4679445de15c1172030d2e5419` (#127 integrada).
- Ambiente: sandbox isolado de QA, Node.js **24.22.3**, SQLite nativo, sem credenciais Meta nem acesso ao banco de produção.

## Correções adicionais

1. A API de criação de empresa passa a expor o booleano `replayed`, mas **nunca** retorna o token original em repetição idempotente.
2. O diálogo de criação não fecha silenciosamente ao receber replay sem convite: explica como recuperar a jornada via **Empresas → Estrutura → Equipe e permissões** criando um novo convite.
3. A pré-validação transacional de OTP em produção recusa códigos inválidos e incrementa a contagem de tentativas **antes** do `scrypt`. O aceite final revalida o código na transação que cria usuário e associação, prevenindo corrida.
4. Testes de regressão foram reforçados para o sinalizador de replay, a ausência do token em repetição e a contagem exata de tentativas OTP.

## Resultados executados (não simulados)

| Bateria | Resultado |
| --- | --- |
| Node.js selecionados (15 arquivos, incluindo onboarding, RBAC, APIs, WhatsApp e autenticação) | **79/79 PASS** |
| Testes estáticos da interface de empresas | **2/2 PASS** |
| Produção simulada / proxy / sessão / convites | **9/9 PASS** |
| Estresse determinístico | **7/7 PASS** |
| Backup WAL, recuperação criptografada, concorrência | **4/4 PASS** |
| Integridade de blobs: 6 arquivos novos/modificados comparados com SHA GitHub | **6/6 idênticos** |
| `node --check` de `server/team.mjs` e `server/app.mjs` | **PASS** |

Os testes do envio WhatsApp usam transporte Meta **simulado**. Um teste verde não demonstra recebimento real da mensagem. Os conjuntos listados são distintos por comando; não equivalem a `npm test` integral ou Playwright completo na HEAD.

## Gates ainda abertos

- **CircleCI:** execução remota verde para SHA final ainda não comprovada. A integração GitHub não permite ler status privado (HTTP 403).
- **Integração Meta real:** exigidos token privado, número oficial, template de autenticação aprovado e teste de entrega/recebimento.
- **Build, lint, audit e Playwright completos após estas correções:** ainda não executados no snapshot deste relatório.
- **Publicação comercial:** requer HTTPS/dominio, banco persistente, restauração de backup offsite, monitoramento e revisão externa de identidade/segurança.

**Decisão:** PR permanece aberta, sem merge não validado; produção continua **NO-GO**. Nenhum segredo foi incluído no Git.

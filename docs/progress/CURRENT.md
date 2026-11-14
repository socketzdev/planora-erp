# Planora: estado atual por funcionalidade (PR #65)

> Estado da branch de auditoria iniciada em `90c201e`. **Não significa certificação de produção.** CI aprova cenários automatizados, não hardware, infraestrutura, fiscalidade ou pentest.

| Área | Código disponível | Testado | Exigência antes do piloto |
|---|---|---|---|
| Login, convites, sessão | Sim | Unitário/integrado | SMTP, proxy/HTTPS e recuperação forte de MFA |
| Superadmin, empresas e papéis | Sim, com ativação controlada | Unitário/integrado | Isolar escrita de identidade, auditoria externa e recuperação de administradores |
| Food: mesas e comandas | Sim | Idempotência/concorrência | Falha pós-COMMIT, dois garçons e mobile físico |
| SSE mobile | 0082 + 0083 | Commit-order e autorização | Medir P95, contenção SQL e múltiplos processos |
| Limpeza do outbox | 0084 + worker | Segurança SQL, config e integração | Monitorar worker e volume de eventos |
| Pagamento, divisão e parcelas | Registros **manuais**, sem gateway | Integração/idempotência | Reconciliar valores reais e treinar operadores |
| Impressão ESC/POS | Fila e agente LAN | Simulação de falha/contratos | Testar hardware, papel, energia e reimpressão supervisionada |
| PDV, estoque, delivery e reservas | Sim | Unitário/integrado | Testes em operação real e requisitos fiscais |
| Gemini | Contextual, só leitura | Contratos de API | Sandbox, privacidade e limites |
| Aplicativo Expo nativo | Não | Não se aplica | Decisão de produto futura |
| Fiscal/gateways | Não implementados | Não se aplica | Definir obrigações antes do uso comercial |

## Riscos ainda abertos
- Separação de credenciais de identidade/runtime e segurança de funções privilegiadas.
- Recuperação de MFA com múltiplas aprovações e auditoria independente do banco operacional.
- Medições de carga do SSE, índice/consulta de mesas com bases volumosas e dispositivos móveis reais.
- Testes físicos de impressão 58/80mm e contingências de energia/rede.
- Fluxos fiscais e responsabilidades legais.

As alterações da auditoria estão no [PR #65](https://github.com/socketzdev/planora-erp/pull/65). `STATE.md` e `BACKLOG.md` guardam entradas históricas; não servem como prova da versão corrente.

## Fronteira de autenticação proposta (PR #69)

A API usa `IDENTITY_DATABASE_URL` dedicado; migração 0086 revoga DML de credenciais/sessões do runtime, migração 0087 remove leitura de segredo TOTP. O CI precisa demonstrar autenticação e acesso tenant intactos, e que o runtime não consegue escrever contas/sessões nem consultar credenciais. Veja [runbook](../runbooks/identity-runtime-isolation.md). Não há prova de implantação real nem solução final de MFA recovery e log externo.

Migrações 0088 e 0089: o runtime valida sessão por uma função SQL com bloqueio de linha sem receber privilégios UPDATE, e não pode consultar tokens de sessão diretamente.

## Auditoria sistemática de 14/11/2026

O PR #69 incorporou reparos de identidade, CLI de convites, tentativas duráveis de estoque/PDV/caixa/delivery/reservas, benchmark SSE fragmentado e alvos de toque. Ver [auditoria com os caminhos e os testes](../audits/2026-11-14-comprehensive-review.md). CI verde no commit `2d1a3e9` em duas execuções. **Ainda não significa produção homologada**: #66, #67 e #68 permanecem abertos. Os planos/manuais não possuem gateway, KDS ou emissão fiscal automática.

## Proposta de recuperação administrativa (PR #70)

A migração 0090 traz dois papéis offline de recuperação e invalida sessões/TOTP após duas aprovações SQL diferentes. O comando CLI falha se o coletor HMAC externo não receber o evento anterior, e o coletor salva eventos por ID sem sobrescrita no nível de aplicação. Consulte [runbook](../runbooks/mfa-recovery-dual-control.md). **Não existe implantação ou custódia institucional testada**, portanto #67 segue aberto.

O [plano de homologação em staging](../runbooks/food-staging-acceptance.md) define evidências a coletar para #68, sem apresentar resultados fictícios.

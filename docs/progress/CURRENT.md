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

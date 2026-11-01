# Ameaças iniciais

| Ameaça | Controle proposto | Evidência pendente |
|---|---|---|
| Acesso entre tenants | Autorização, RLS e contexto transacional | Ataques A/B e pool real |
| Duplicação de recebimento | Chave idempotente persistida, constraints e transação | Repetição e concorrência |
| Credenciais ou PII em logs | Configuração validada e redação | Testes e inspeção |
| Webhook forjado ou repetido | Autenticação específica do provedor e deduplicação | Sandbox real |
| Perda de dados | Backup e procedimento de recuperação | Restore efetivo |
| Privilégio excessivo | Papéis separados e MFA no console | Teste de permissões |

Responsável técnico e responsável de operação ainda não designados. Controles são hipóteses, não garantias implementadas. A seleção inicial de versão e escopo está em [asvs-matrix.md](asvs-matrix.md); a matriz completa permanece pendente.

Referência selecionada: [OWASP ASVS 5.0.0](https://asvs.owasp.org/news/). Escopo e matriz de controles ainda precisam ser definidos; nenhuma conformidade foi demonstrada.

A prova isolada de identidade descrita na ADR 003 verificou apenas ciclo básico de sessão com dados sintéticos; não comprova MFA, isolamento entre tenants, proteção contra abuso ou segurança para produção.

A autorização interna ainda não pode ser liberada: além de MFA por sessão e auditoria, a conta SQL de runtime atual pode alterar tabelas de sessão de identidade. Se sua credencial vazar ou houver injeção SQL, ela não oferece separação independente para essas sessões. Não foi demonstrado um bypass HTTP nesta revisão. Antes de ativar operações privilegiadas, revisar separação dos papéis de banco, confiança nas sessões, MFA para todos os métodos de login e testes de ataques correspondentes. O console permanece sem acesso a dados ou ações administrativas.

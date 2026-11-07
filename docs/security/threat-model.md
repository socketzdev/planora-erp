# Ameaças iniciais

Atualização de 02/11/2026: MFA por sessão, permissões internas, catálogo e leituras limitadas de empresas estão implementados. Existe RLS para as leituras atuais, mas o runtime pode forjar o contexto por SQL arbitrário e ainda escreve em identidade/sessão. A trilha administrativa no mesmo banco não é independente. O console agora tem acesso de leitura protegido; as afirmações anteriores de que o console não acessa dados descrevem o estado histórico, não a implementação atual. Escritas, arquivos, filas e integrações continuam sem isolamento demonstrado. Veja a [auditoria](../progress/2026-11-02-auditoria-nucleo-saas.md).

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

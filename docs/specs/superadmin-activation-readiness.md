# Superadmin: pré-requisitos de ativação

**Status:** verificação de pré-requisitos implementada, ativação real ainda pendente. Este recurso não ativa tenants, não altera contratos e não comprova pagamentos.

Na tela **Empresas → Detalhes**, o Superadmin autenticado com MFA e permissão `platform.companies.details.read` recebe um painel *Pré-requisitos de ativação*. Os fatos são calculados por SQL em uma única chamada protegida e a operação é registrada em `platform_activation_check_audit`.

## Verificações

1. Espaço `tenant.status = pending`; ativo ou suspenso não é candidato.
2. Perfil cadastral da empresa com e-mail, ecossistema e segmento.
3. Job de provisionamento existente em estado passível de análise (`blocked` ou `queued`); estados `running`, `retry_wait`, `failed` ou `completed` não significam automaticamente que uma aprovação é segura.
4. Etapa de validação inicial registrada como `completed` pelo worker.
5. Responsável com aceite, vínculo com empresa e matrícula de tenant ativa.
6. Contrato comercial com plano **publicado** em estado `manual`, ou `trial` ainda não vencido. Não implica conciliação, cobrança bancária, receita ou emissão fiscal.

O endpoint `GET /api/platform/companies/:tenantId/:companyId/activation-readiness` devolve `readyForManualApproval`, booleanos das verificações, códigos explícitos de bloqueio, `financialProof: not_verified`, `readOnly: true` e `requiresExplicitApproval: true`. **O frontend não tem botão de ativação**, porque a operação de aprovação transacional e auditada ainda precisa ser construída.

## Segurança

- Fonte: `public.platform_activation_readiness`, `SECURITY DEFINER` com `search_path=pg_catalog`, validação completa de sessão/MFA/política via `check_platform_permission`.
- Papel restrito `planora_control` só pode executar funções explicitamente permitidas. Sem SELECT em tabelas de identidade ou de ativação.
- A nova função foi adicionada exclusivamente à allowlist do verificador, sem ampliar papéis nem liberar SQL direto.
- Logs contêm somente IDs operacionais da verificação, sem chaves, dados pessoais nem conteúdo do chatbot.
- Consulta read-only e `no-store`; nenhuma inferência do Gemini executa essa função.

## O que ainda falta para ativar empresas

Na [issue #32](https://github.com/socketzdev/planora-erp/issues/32): decisão explícita de administrador com MFA recente, controle de versão do preflight, escrita atômica `pending → active` e etapas comerciais/ativação sincronizadas, idempotência e conflito, trilha de auditoria de decisão, recuperação de falha parcial, revogação e testes de concorrência. Verificação `readyForManualApproval=true` **não** é autorização para alterar `tenant.status` e pode ficar obsoleta logo após a leitura; a decisão futura deverá revalidar tudo sob lock no banco.

Na [issue #33](https://github.com/socketzdev/planora-erp/issues/33): recuperação independente de MFA, segregação adicional de identidade, auditoria operacional externa e testes de implantação.

## Testes

- `apps/web/test/platform-activation-readiness.test.mjs`: contrato estrito, bloqueios, falsificações e erros MFA/403.
- `apps/api/test/integration/platform-mfa.test.mjs`: sessão, permissão, preflight de empresa sem requisitos, auditoria protegida e falha fechada de acesso direto.

O sistema não cobra clientes. Não integrar Asaas ou gateway até uma decisão explícita de produto.

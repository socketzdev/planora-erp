# Planora AI · planos de ação com handoff seguro (Fase 4 inicial)

Esta etapa adiciona ao Superadmin AI um **planejador read-only**, independente do modelo Gemini. Ele não confia em instruções de ferramenta produzidas por um LLM nem permite SQL, URLs ou IDs arbitrários vindos do chat.

## Fluxo

1. Operador abre o painel **Planora AI → Plano de ação seguro**.
2. Solicita explicitamente o carregamento de até 50 jobs via `GET /api/platform/operations` com sessão/MFA e permissões existentes.
3. Seleciona uma empresa da resposta validada do backend e uma das habilidades fechadas:
   - `platform.company.activate`: consulta os pré-requisitos via `GET .../activation-readiness`, que registra auditoria no banco. A prévia exibe bloqueios e indica que haverá autenticação recente e confirmação literal.
   - `platform.provision.retry`: só apresenta estado "revisável" para job `failed` de empresa `pending`.
4. O resultado contém uma prévia **somente leitura**, etapas legíveis, bloqueios e link para os detalhes da empresa no Superadmin.
5. Operador verifica novamente o escopo e, se autorizado, utiliza a operação oficial do ERP. O painel AI **nunca envia POST de mutação**.

### MFA recente em ativação

A função `recentPlatformMfa()` só é usada **após a assinatura do cookie MFA ter sido validada** em `authorizePlatform()`. Ativar empresas exige um código TOTP verificado nos últimos dois minutos, além das proteções existentes de 15 minutos para leitura do console. Se o código estiver antigo, a API devolve `428 MFA_RECENT_REQUIRED`; a tela solicita o código via endpoint MFA existente, que aplica rate limits e revalida fator, sessão e papéis.

A ativação continua **desabilitada por padrão** sem `PLATFORM_ACTIVATION_ENABLED=true`, e continua exigindo assinatura de escrita, confirmação humana, preflight, status pendente, revalidação em transação e auditoria.

## Limites explícitos

Este fluxo **não é execução autônoma de ferramentas** e não representa conclusão da issue #44. O código não envia dados de jobs adicionais ao Gemini; carregar e planejar são ações separadas feitas diretamente pelo operador. Não há ações de pagamento, plano de cobrança, estoque ou contas automáticas.

Também não implementa a recuperação independente de MFA da issue #33, que deve ser desenhada com prova independente, revogação de sessões e revisão de segurança. Não permitir bypass por suporte ou reset de TOTP apenas com senha.

## Testes

`apps/api/test/platform-mfa-fresh.test.mjs`: limites de validade de MFA recente. `apps/web/test/platform-ai-handoff.test.mjs`: capabilities fechadas, validação de IDs, bloqueios, handoff sem mutações e estados de erro. O teste integrado de ativação continua no PostgreSQL e cobre autorização, idempotência e contrato vencido.

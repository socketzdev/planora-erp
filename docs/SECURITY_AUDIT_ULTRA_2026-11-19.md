# Planora: revisão adversarial de terceira rodada
**Data:** 19 de novembro de 2026  
**Escopo:** Superadmin, equipe administrativa global, convites, identidade, MFA, SQLite e superfícies adjacentes.  
**Branch analisada:** `fix/planora-deep-audit-20261119` (PR #132)  
**Branch das correções:** `fix/planora-ultra-audit-20261119`, empilhada sobre a PR #132.  
**Classificação de release:** **NO-GO para produção comercial** até os gates externos abaixo.  
**Limites:** análise manual + testes controlados em sandbox. NÃO é pentest independente nem prova de ausência de outras vulnerabilidades. O Planora Food operacional permanece fora do escopo.

## 1. Método verificável

A auditoria usou quatro práticas complementares:

1. **Contexto e fluxos completos:** seguir origem de dados (link, email, OTP, cookies) → handlers HTTP → checagem de autenticação/autorização → serviços → transações SQLite → resposta, além das rotas de recuperação de senha/MFA.
2. **Revisão diferencial:** comparar o estado das PRs #129–#132, priorizando código novo de identidade, armazenamento e regras de permissão. Separar bugs introduzidos por PR de problemas legados.
3. **Testes adversariais e de propriedades:** escrever teste que REPRODUZA o comportamento inadequado antes da correção, observar a falha específica, corrigir o menor ponto possível, repetir a prova e uma suíte de regressão.
4. **Verificação de segurança aplicada:** usar OWASP ASVS 5.0, seção Authentication e Validation/Business Logic, para avaliar expiração, consumo, posse de identidade, restrições, logs e camadas de defesa.

Referências de metodologia (fontes públicas, não instaladas automaticamente no produto):
- Trail of Bits, **Differential Security Review:** https://github.com/trailofbits/skills/blob/main/plugins/differential-review/skills/differential-review/SKILL.md
- Trail of Bits, **Audit Context Building:** https://github.com/trailofbits/skills/blob/main/plugins/audit-context-building/skills/audit-context-building/SKILL.md
- Trail of Bits, **Property-based Testing:** https://github.com/trailofbits/skills/blob/main/plugins/property-based-testing/skills/property-based-testing/SKILL.md
- obra, **Superpowers / Systematic Debugging + TDD:** https://github.com/obra/superpowers
- OWASP ASVS 5.0, Authentication: https://github.com/OWASP/ASVS/blob/master/5.0/en/0x15-V6-Authentication.md
- OWASP ASVS 5.0, Validation and Business Logic: https://github.com/OWASP/ASVS/blob/master/5.0/en/0x11-V2-Validation-and-Business-Logic.md

O objetivo foi **falsificar hipóteses**. Não se marcou como bug confirmado nenhum item sustentado apenas por hipótese ou por scanner.

## 2. Bugs realmente reproduzidos nesta rodada

### ULTRA-01 — CRÍTICO — transação confirma conta Superadmin quando o convite já expirou

**Arquivo:** `server/platform-invitations.mjs`, `acceptPlatformInvitation()`.  
**Causa-raiz:** o serviço inicia uma transação com `BEGIN IMMEDIATE`, valida o convite/OTP, insere uma nova conta com `role='superadmin'` e `platform_role='owner'`, depois reavalia `expires_at > Date.now()` no `UPDATE` do convite. Se a validade expira entre a validação e o segundo relógio, o `UPDATE` afeta zero linhas. A função devolvia `{error:'INVITE_UNAVAILABLE'}` **sem lançar exceção**. O utilitário `inTransaction()` trata retorno normal como sucesso e executava `COMMIT`. Assim, uma resposta de convite rejeitado podia deixar um novo Superadmin órfão com papel de proprietário.

**Reprodução determinística RED:** teste `tests/platform-invitation-atomicity.test.mjs` mantém relógio válido durante leitura inicial, prova OTP e inserção, e avança o relógio na chamada da confirmação; verifica resposta rejeitada e consulta a tabela `users`. **Antes da correção: FAIL; a consulta encontrou `superadmin/owner` criado**, embora o convite não tenha sido consumido.

**Correção GREEN:** lança exceção interna `InviteConsumptionConflict` quando a atualização condicional não modifica exatamente uma linha. `inTransaction()` executa `ROLLBACK` de todas as alterações. O serviço só converte a exceção de conflito no erro público `INVITE_UNAVAILABLE` **após o rollback**. Os demais erros não são suprimidos.

**Cobertura adicional:** teste de propriedade percorre **seis pontos de cruzamento de expiração** entre pré-validação e commit; invariantes: resposta de rejeição ⇒ **nenhum usuário privilegiado inserido** e token não consumido; resposta de sucesso ⇒ token consumido e apenas conta correspondente criada. **2/2 testes de atomicidade PASS**.

**Risco residual:** condição de corrida exige cruzar a janela de expiração no curso de uma requisição. É uma falha real de consistência transacional reproduzida com relógio controlado, não alegação de exploração já observada em produção.

### ULTRA-02 — BAIXO/MÉDIO — identidade de e-mail aceita caracteres de controle

**Arquivo:** `server/store.mjs`, `normalizeEmail()`.  
**Causa-raiz:** a regex rejeitava espaços brancos usuais, mas aceitava bytes de controle como `U+0000` (NUL), ESC, DEL e controles Unicode C1. Era possível gravar endereços malformados em usuários, convites e auditoria via JSON, contaminando identificadores e dificultando correspondência e operações administrativas.

**Reprodução RED:** teste `tests/email-boundaries.test.mjs` em entradas com sete códigos de controle. Antes da correção, `normalizeEmail('admin\\0@example.com')` retornou a string, contra o requisito de validação.  
**Correção GREEN:** rejeição explícita de controles `U+0000–U+001F`, `U+007F–U+009F`, preservando normalização e endereços ordinários com `+tag`. O teste confere também que o serviço de convites devolve `INVALID_INPUT` e não grava nenhuma linha.

**Limite:** validador não tenta implementar toda a gramática RFC do e-mail nem comprova titularidade da caixa postal; é necessário procedimento independente de verificação para operações de produção.

### ULTRA-03 — BAIXO/MÉDIO — eventos administrativos invertidos dentro do mesmo milissegundo

**Arquivos:** `server/platform-invitations.mjs`, `server/platform-team.mjs`, `server/store.mjs`.  
**Causa-raiz:** os eventos de concessão de cargo e convite usavam `created_at=Date.now()` e `id=randomUUID()`. A consulta do histórico ordena `created_at DESC,id DESC`; com timestamps iguais, a ordenação alfabética dos UUIDs decidia a cronologia ao acaso. Isso podia mostrar o histórico de privilégios/convites na ordem errada.

**Reprodução RED:** dois testes em `tests/platform-audit-order.test.mjs` inserem um evento anterior com timestamp fixo e UUID lexicograficamente maior, depois executam os serviços reais com o mesmo relógio: criação de convite e concessão de cargo. A consulta retornou o evento anterior como se fosse mais recente. **2/2 falharam antes da correção**.

**Correção GREEN:** `nextAdminAuditStamp(db)` escolhe `max(Date.now(), MAX(admin_audit.created_at)+1)` sob a transação de escrita do chamador, e ambos os serviços passam a gravar timestamp estritamente crescente. Isso segue o padrão de auditoria monotônica já presente em `server/admin.mjs`. **2/2 PASS depois**.

## 3. Cobertura transversal e resultados da inspeção

| Superfície | Revisão e teste | Resultado / limite |
|---|---|---|
| **Sessões HTTP** | Tokens aleatórios, hash no SQLite, cookie HttpOnly/SameSite Strict/Secure em produção, expiração idle/absoluta, invalidação na troca de senha | Verificações existentes, sem novo bypass confirmado nesta rodada |
| **CSRF/Origin** | Mutações POST/PATCH/DELETE exigem `Origin` exata, JSON, `SameSite=Strict`; rotas públicas de token usam POST | Não foi confirmado bypass de Origin |
| **Controle global** | `owner/admin/viewer`, bloqueio de último proprietário e revogação transacional dos convites de proprietário nos fluxos da auditoria anterior | Testes de regressão de #132 mantidos |
| **Separação tenant/admin** | `teamActor`, `tenantContext`, rotas `/api/admin/...` e `/api/tenants/...`, isolamento de times | Não foi confirmado vazamento lateral nesta revisão |
| **Convite administrativo** | Hash SHA-256 do token, 48 h, uso único, OTP HMAC, revogação, reemissão, lista sem token bruto, vínculo e autorização do remetente | Detectada e corrigida falha crítica de commit parcial (ULTRA-01) |
| **Login WhatsApp** | OTP entregue por fila criptografada, limite de envios, vínculo de sessão, TOTP para conta MFA, destino controlado | Sem código real Meta ou comprovante de entrega nesta rodada |
| **E-mail** | Normalização compartilhada de identidade | Detectado e corrigido tratamento de caracteres de controle (ULTRA-02) |
| **Auditoria** | Integridade temporal, identificação do destinatário após retenção, confidencialidade do OTP | Corrigida cronologia (ULTRA-03); anterior fix de retenção preservado |
| **Banco SQLite** | `BEGIN IMMEDIATE`, rollback, WAL, migrações aditivas, FKs, concorrência entre processos | Recuperação/estresse testados; não equivale a verificação de DB real |
| **Criação de empresa** | Idempotência, validação, status de workspace, transaction de provisionamento | `provisionWorkspaceTx` altera `companies.setup_status` para `ready`, portanto resposta pós-criação consistente nesse fluxo |
| **CSV** | Escapa aspas, normaliza novas linhas e neutraliza prefixos de fórmula em células | Revisão estática; planilhas comerciais específicas não foram executadas nesta rodada |
| **Frontend shadcn** | Fluxos de convite, aceitação e controles de cargo; testes E2E já cobrem componentes | Nenhuma reestruturação visual; foco desta PR é segurança e integridade |
| **Configuração de produção** | Origem HTTPS, binding loopback, proxy confiável, chave de criptografia obrigatória, modo MFA | Testes de configuração simulada aprovados; deployment real não validado |
| **Dependências** | `npm audit --audit-level=moderate`, build TypeScript e ESLint | Resultados registrados abaixo; ausência de alertas npm não prova ausência de vulnerabilidade |
| **CircleCI** | Política de gate exige validação para SHA exato | Sem check verde confirmado pelo conector GitHub (resposta 403 para status checks) |

## 4. QA executada e evidência

Ambiente: Vercel Sandbox descartável, Node.js 24, SQLite nativo e browser Playwright. Fontes dos arquivos alterados sincronizadas a partir do GitHub. Resultados apenas locais, não CircleCI oficial.

| Verificação | Resultado |
|---|---|
| Teste crítico original RED → GREEN | **Confirmado**: falhou pela conta Superadmin órfã; após rollback passou |
| Teste de propriedades em 6 fronteiras de relógio | **PASS** |
| Teste de identidade de e-mail RED → GREEN | **Confirmado e corrigido** |
| Dois testes de auditoria cronológica RED → GREEN | **Confirmados e corrigidos** |
| Testes focados das três correções | **5/5 PASS** |
| Testes de convite/previa auditoria na mesma execução | **19/19 PASS** (antes das últimas correções não relacionadas) |
| `npm run test:production` | **9/9 PASS** |
| `npm run test:recovery` | **4/4 PASS** |
| `npm run test:stress` | **7/7 PASS**, 1.300.000 verificações determinísticas reportadas |
| `npm run build` | **PASS** TypeScript/Vite |
| `npm run lint` | **PASS** |
| `npm audit --audit-level=moderate` | **PASS**, 0 vulnerabilidades detectadas |
| `npm test` | **133/133 PASS**, execução integral após as três correções; resumo do runner reportou zero falhas |
| Playwright E2E | **47/47 PASS**, `CI=true npx playwright test --workers=2`, exit 0 na sessão de teste |\n| Compatibilidade entre navegadores | **4/4 PASS**, `CI=true npm run test:compat`, Chromium desktop, Firefox, WebKit e Chromium mobile em novo sandbox |

**Registros adicionais:** a primeira tentativa cross-browser foi interrompida por expiração do sandbox (exit 143); sua repetição em um novo sandbox completo terminou **4/4 PASS (exit 0)**. Não se considerou a execução interrompida como aprovada. A suíte E2E integral terminou **47/47 PASS (exit 0)**.

## 5. Ameaças residuais e verificações que não podem ser simuladas

1. **Identidade real:** WhatsApp prova posse do telefone, **não** prova titularidade do e-mail ou identidade civil. Proprietário precisa conferir a pessoa e número antes de emitir convite com acesso global; roles `owner` merecem revisão por duas pessoas em cenários de alto risco.
2. **Meta Cloud API:** payload OTP usa template de autenticação com parâmetros em corpo e botão URL, formato compatível com documentação pública de mensagens de autenticação, mas **nenhum teste real** foi feito com credenciais, template aprovado, webhook/delivery receipt ou dispositivo destinatário.
3. **Exposição de credenciais:** token de API que tenha sido compartilhado em chat ou local inseguro deve ser revogado e substituído fora do repositório. **Nenhum segredo foi usado nesta revisão.**
4. **CI e cadeia de merges:** PRs #129 → #130 → #131 → #132 → PR desta auditoria permanecem empilhadas até que SHA final, CircleCI, revisores e proteção de branch sejam verificados. Sem merge silencioso.
5. **Infra operacional:** não houve ensaio de HTTPS/reverse proxy real, WAF, restauração offsite, monitoração e resposta a incidentes em produção.
6. **Limite metodológico:** testes RED-GREEN demonstram bugs reais cobertos; NÃO demonstram que todas as combinações de entradas são seguras. A auditoria prioriza Superadmin/convites, não a implementação de Planora Food, faturamento comercial ou integrações futuras.

## 6. Decisão

- **Correções entregues nesta branch:** rollback completo em expiração de convite, recusa de controles em e-mail, ordenação monotônica de eventos, com testes que antes falhavam.
- **Recomendação técnica:** revisão humana e CircleCI no SHA exato da PR final; integração das PRs em ordem, deploy de homologação e teste Meta real antes de liberar acesso comercial.
- **Estado comercial:** **NO-GO** até esses gates, apesar das correções e aprovações locais.

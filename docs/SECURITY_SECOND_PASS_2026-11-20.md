# Segunda homologação de segurança — Planora

**Data:** 20/11/2026  
**Base:** `main` em `b1ed6029928355595787c27d818b6d9530bc64bf`  
**Branch:** `fix/security-authz-race-audit-20261120`  
**Critério:** encontrar causa raiz, escrever teste que falha, aplicar remediação, observar teste verde e avaliar regressões.

## Habilidades e método

Reaproveitadas e relidas as skills de **systematic-debugging**, **test-driven-development**, **requesting-code-review** e **vercel-sandbox**; revisão orientada por autorização contextual e defesa em profundidade do OWASP ASVS. Consulte também `docs/SECURITY_DEEP_HOMOLOGATION_2026-11-20.md` para a primeira rodada, com correções de RBAC/MFA.

## SEC-04: arquivos SQLite WAL/SHM legados podem conservar leitura pública

**Severidade:** importante em implantações com outros usuários locais ou diretórios atravessáveis. **Estado:** remediado na branch.

O primeiro endurecimento aplicava `0600` ao arquivo principal `planora.sqlite`, mas **não aos sidecars existentes** `-wal`, `-shm` e `-journal`. Um banco criado com `umask` aberto podia conservar WAL/SHM em modo `0644` após reinicialização. O WAL contém páginas transacionais e pode expor informações sensíveis.

**Reprodução RED:** teste `tests/security-sqlite-wal-legacy.test.mjs` criou dois clientes SQLite e manteve os arquivos WAL/SHM vivos após atribuir `0644`: no reabrir, o banco principal virou `0600`, mas os sidecars permaneceram `0644`. Segundo caso mostrou que o caminho WAL simbólico não era rejeitado com erro específico antes da passagem ao SQLite.

**Correção:** `server/db.mjs` abre cada sidecar **existente**, antes da inicialização do SQLite, com `O_RDWR | O_NOFOLLOW`, aplica `fchmod(0600)` no descritor e fecha-o. `ENOENT` é permitido para arquivos que ainda não existem; erros inesperados, inclusive symlink, **falham fechados**. A abertura do arquivo principal mantém `O_NOFOLLOW` e `0600`. Isso não substitui diretórios de dados com owner e ACLs restritos.

**GREEN:** **2/2 testes** específicos passaram na sandbox Node 24, após terem falhado antes da correção.

## SEC-05: revogação de sessão entre autenticação HTTP e gravação

**Severidade:** alta. **Estado:** remediado na branch.

**Causa:** alguns endpoints autenticavam a sessão, aguardavam `await readJson(req)` e então escreviam no banco. As checagens transacionais de papel/MFA protegiam mudanças de permissões, mas **não comprovavam que a sessão usada na requisição ainda existia**. Um `logout-all` concorrente removia a sessão sem impedir a gravação iniciada antes de o corpo HTTP terminar.

**Reprodução RED real por HTTP:** inicia um `POST /api/admin/companies`, envia apenas o primeiro byte do JSON, executa `revokeAllSessions(db, actorId)` e então conclui o corpo. O servidor da versão antiga respondeu **HTTP 201** e criou uma empresa usando a sessão já revogada. Casos equivalentes foram reproduzidos em atualização de empresa, convites de equipe e configuração de tenant. Testes diretos demonstraram concessão de acesso de plataforma, emissão de convite e aceite de convites após revogação.

**Correção:**
- `server/store.mjs`: `sessionIsActive(db, token, userId)` exige token aleatório válido, hash persistido ligado ao usuário exato, expiração absoluta/por inatividade e conta ativa.
- `server/app.mjs`: a sessão autenticada é propagada **internamente**, sem aparecer nas respostas públicas. Respostas a mutações de sessões revogadas retornam `401 UNAUTHENTICATED`.
- `server/admin.mjs` e `server/provisioning.mjs`: a existência da sessão é verificada dentro da mesma transação da criação/atualização/provisionamento.
- `server/team.mjs` e `server/tenancy.mjs`: check transacional em alteração de equipe, convite e configurações, sem permitir que uma sessão revogada continue produzindo efeitos.
- `server/platform-team.mjs` e `server/platform-invitations.mjs`: verificação de sessão na concessão/revogação de papéis, na emissão/revogação de convites e no aceite autenticado de convites.
- Chamadas internas de setup e testes sem sessão HTTP continuam podendo operar como **trusted callers**. O caminho HTTP preenche e revalida o token; nenhum token recebido do corpo JSON passa a conceder autorização.

**Reprodução/validação:** nove cenários foram observados RED nas implementações correspondentes e GREEN após as correções (cinco HTTP lentos, quatro verificações diretas de plataforma e convites). A suíte versionada consolidada é `tests/security-session-revocation-regressions.test.mjs`.

## SEC-06: convite de equipe sobrevive à remoção do emissor [ALTO]

**Causa raiz:** `acceptInvitation` verificava expiração, revogação, e-mail do destinatário e escopo da empresa, mas **não confirmava se o membro que criou o convite ainda possuía o poder de conceder aquela função**. A remoção ou o rebaixamento de um gerente deixava um bearer token existente utilizável por 48 horas. A diferença foi observada contra o ciclo de vida mais estrito dos convites da plataforma.

**Reprodução RED:** `tests/security-tenant-inviter-revocation.test.mjs` criou uma empresa, convidou uma conta para atuar como caixa enquanto o emissor era gerente, removeu o gerente e tentou aceitar o convite. Antes da correção, o convite foi aceito, produzindo associação indevida; o teste exigia `INVITE_UNAVAILABLE` e falhou.

**Correções GREEN:**
- `server/team.mjs` revalida dentro da transação de aceitação o emissor, a conta ativa, o cargo atual, a empresa específica e a capacidade atual de atribuir o cargo contido no convite. Para Superadmin, também exige cargo de plataforma apropriado e MFA em produção.
- Qualquer alteração ou remoção de função no tenant revoga atomicamente os convites pendentes emitidos pelo membro afetado, impedindo que um convite seja reativado se ele recuperar a função posteriormente.
- O cancelamento em lote gera evento de auditoria de equipe com quantidade de convites revogados, sem revelar tokens.
- `tests/invite-production-guard.test.mjs` ganhou fixture fiel à exigência de MFA em produção. A primeira execução mostrou que a fixture antiga simulava administrador de produção sem MFA; com o contexto correto, as verificações de identidade continuam sendo testadas.

**Validação:** cinco novos cenários passaram após falha do caso original: remoção, rebaixamento/recontratação, desativação do emissor, sucesso do convite legítimo e rebaixamento de emissor Superadmin. A bateria de backend selecionada passou **52/52** após o ajuste do fixture, contemplando convites de plataforma, owner onboarding, tenancy, RBAC e MFA. A conclusão é restrita a essas suítes; não substitui aprovação da execução integral no SHA final.

## Outras superfícies revisadas

- MFA: TOTP, códigos de recuperação de uso único, configuração obrigatória para Superadmin na produção e verificação transacional.
- Convites: vínculo ao e-mail/telefone verificado, token com hash no banco, expiração, cancelamento e revalidação do papel do convidador.
- Autorização: papel e sessão consultados no servidor, nunca confiando apenas no estado do frontend ou em um UUID informado pelo cliente.
- SQLite/backup: parâmetros vinculados, `BEGIN IMMEDIATE`, integridade de backup criptografado e proteção de arquivos.
- HTTP: origem exata, cookies HttpOnly, SameSite e Secure em produção, tamanho limitado de corpo JSON e timeout.

A inspeção não revelou, nesta rodada, evidência suficiente para declarar comprometimento de dados ou exploração externa. Os testes foram conduzidos em sandbox isolada, sem credenciais ou banco comercial.

## Evidências e gates

| Verificação | Resultado |
|---|---|
| SEC-04 legacy WAL/SHM e link simbólico | RED 0/2 → GREEN 2/2 |
| SEC-05 sessão revogada, mutações HTTP e convites | Falhas reproduzidas → GREEN 9/9 em sandbox |
| Testes de backend/segurança anteriores à segunda correção | 87/87 PASS em sandbox |
| Regressão selecionada sobre os novos commits | Em execução/revalidação independente |
| CircleCI `planora-ci/planora-quality` do SHA final | **Não comprovado**, acesso remoto GitHub 403 |
| WhatsApp Meta com credenciais reais | **Não testado** |
| TLS/proxy real, backup offsite, restore independente e pentest externo | **Não testados** |

**Nota de rigor:** resultados obtidos sobre commits anteriores à segunda correção não são provas automáticas do SHA final. A suíte adicionada e as verificações selecionadas são necessárias antes de qualquer merge.

## Pendências e recomendação de release

1. Concluir a suíte Node, E2E/browser e verificações de migração/backup sobre o **SHA exato da PR**.
2. Conferir o gate CircleCI no mesmo SHA e revisar o diff por mantenedor independente.
3. Realizar testes operacionais de HTTPS, restauração de backup fora da máquina, entrega Meta de OTP e permissões Unix no servidor comercial.
4. Manter a PR em rascunho e **não mesclar à main nem publicar em produção** até cumprir os gates.

**Veredito da segunda passada:** duas classes de fragilidade confirmadas e corrigidas na branch, com testes reproduzíveis. A auditoria não é certificado de invulnerabilidade nem autorização de produção.

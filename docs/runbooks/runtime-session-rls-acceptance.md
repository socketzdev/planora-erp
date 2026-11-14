# Deploy supervisionado: vínculo de sessão e autorização SQL Food

> Mudanças propostas em PR #73, migracões 0091 e 0092. **Não implantadas em produção** por este PR. Não fazer merge automático.

## Por que esta mudança existe

RLS baseada apenas em `planora.user_id` e `planora.tenant_id` pode ser contornada por alguém que obtenha execução arbitrária de SQL com a credencial compartilhada `planora_runtime`: essas configurações não são imutáveis. A migração 0091 impõe uma política SELECT adicional, restritiva, que requer `planora.session_id` vinculado ao mesmo usuário e a uma sessão ainda válida na tabela de identidade, cuja leitura e escrita já estão negadas ao runtime desde 0086–0089.

A migração 0092 acrescenta a mesma validação aos pontos críticos `SECURITY DEFINER`: `food_company_enabled`, `food_lock_table_manage`, `food_lock_product_manage`, `food_session_lock` e `food_lock_service_manage`. Essas funções são executadas com privilégios do proprietário e não podem depender somente da RLS das tabelas.

`withContext` limpa todas as três configurações de conexões reutilizadas, bloqueia a sessão validada, confirma o estado dos papéis e políticas no PostgreSQL, aplica o contexto por transação e confere novamente a validade antes do commit.

**Limite do modelo:** a posse de um ID de sessão ativo vinculado à própria conta permite definir o contexto daquela conta em SQL; não concede por si só acesso a outra identidade. Um invasor que obtenha o ID ativo de uma vítima, comprometa o processo API ou roube segredos da aplicação exige controles adicionais, incluindo isolamento operacional, detecção, revogação e testes dedicados. Esta mitigação **não substitui** autenticação criptográfica de contexto contra comprometimento integral do processo, revisão independente dos demais `SECURITY DEFINER` ou segregação física de tenants de alto risco.

## Pré-requisitos para staging

1. SQL e aplicação devem ser implantados de forma coordenada e versionada; não executar `0091`/ `0092` num binário que não envie `planora.session_id`, pois o resultado esperado é negar todas as leituras protegidas.
2. Confirmar pool de runtime com login exclusivo `planora_runtime`, pool Better Auth com `planora_identity`, papel de controle separado e papel de migração sem uso pela API.
3. Confirmar que `planora_runtime` não tem `SELECT` em `public.session` nem escrita em `public."user"`, `public.account`, `public.session` ou `public."twoFactor"`.
4. Fazer backup cifrado e snapshot de staging, testar restore em outro banco, capturar estado de permissões e RLS antes de alterar políticas. Dispor de responsável, manutenção autorizada e processo de reversão.
5. Aplicar migrações via Drizzle do commit identificado. O arquivo `meta/_journal.json` deve conter exatamente os registros 0091 e 0092. Executar testes integrados no **mesmo SHA** do deploy.

## Matriz de ensaio com dados fictícios

| Verificação | Resultado esperado |
|---|---|
| SQL como `planora_runtime` sem GUC | Zero linhas em relações protegidas |
| Forjar `user_id` e `tenant_id` de A sem sessão | Zero linhas, `planora_runtime_session_valid() = false` |
| Vincular sessão válida de B ao usuário A | Negado |
| Vincular sessão ativa de A ao usuário A | Acessos restritos exatamente aos escopos A |
| Sessão A expirada ou revogada | Bloqueio imediato na próxima instrução |
| Alterar GUC em conexão do pool e reutilizá-la | A API ignora e sobrescreve contexto do pool |
| Invocar `food_lock_product_manage` com gestor A forjado sem sessão | `false` |
| Invocar funções SQL Food de caixa, impressão, reservas e pagamentos sem sessão | Negado, sem efeitos |
| Sessão A com empresa/filial B na URL | HTTP 404/403, sem dados de B |
| Gestor A legítimo | Fluxos Food, caixa e impressão autorizados permanecem operantes |
| Garçom A legítimo | Somente painel e recursos de garçom, financeiro negado |
| Remoção de papel ou revogação de sessão durante operação | Commit não autorizado |
| 10/32/48/100 canais SSE distribuídos | Medir latência P95, banco, polling, conexões, encerramento e revogação |
| `EXPLAIN ANALYZE` em tabelas Food volumosas | Guardião RLS não causa regressão operacional acima do SLO acordado |

Os testes do CI não substituem ensaios de carga ou operação física. Não colocar credenciais reais, cookies, IDs de sessão nem dados pessoais nos relatórios compartilhados.

## Reversão e falha segura

Se a versão de aplicativo não reconhecer o contexto ou a consulta passar a falhar, **suspender o rollout** e manter o ambiente isolado. Não remover silenciosamente as políticas para continuar operando: isso reabre a via de falsificação por SQL. A estratégia de rollback deve ser aprovada pelo responsável de dados e incluir recuperação de release/DB pré-migração a partir de backup testado, com tráfego bloqueado e revisão dos registros de auditoria.

## Aceite

CI verde e revisão de código são necessários, mas não suficientes. Exigir evidências do staging real com usuários A/B, testes de SQL privilegiado e esquema efetivo, revisão independente dos demais pontos `SECURITY DEFINER`, resposta a incidente, MFA de dupla custódia, SSE distribuído, impressora física e dispositivos móveis antes de declarar produção homologada.

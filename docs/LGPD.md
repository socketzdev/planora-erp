# LGPD — Planora Food

> Estado: **mínimo implementado em 06/12/2026** (branch `fix/homologacao-lgpd-docs-20261205`).
> Não é conformidade completa: ver "Ainda falta" no fim. Em conflito, vale o código no HEAD.

Lei Geral de Proteção de Dados — Lei 13.709/2018. Este documento descreve o que o
Planora coleta, com qual base legal, por quanto tempo guarda e como o titular exerce
seus direitos. Textos voltados ao titular estão em pt-BR.

## 1. Inventário de dados pessoais

| Dado | Onde vive | Finalidade | Base legal (LGPD) |
|---|---|---|---|
| Nome/e-mail da conta, hash de senha (scrypt) | `users` | Autenticação e identificação | Execução de contrato (art. 7º, V); legítimo interesse em segurança (art. 7º, IX) |
| Segredo MFA cifrado (AES-256-GCM), códigos de recuperação (HMAC) | `users`, `recovery_codes` | Segundo fator | Legítimo interesse em segurança |
| Telefone WhatsApp verificado | `users.whatsapp_phone`, `whatsapp_challenges` | Login/vínculo por OTP | Consentimento (art. 7º, I) ao vincular; execução de contrato |
| Sessões (só hash SHA-256 do token) | `sessions` | Manter login, revogar acesso | Legítimo interesse em segurança |
| Vínculos e cargos por empresa | `company_memberships` | Autorização por tenant | Execução de contrato |
| Convites (e-mail, cargo) | `company_invitations`, `platform_admin_invitations` | Onboarding | Execução de contrato |
| Nome do cliente e endereço de entrega (texto livre) | `food_orders.customer_name`, `food_orders.delivery_address`, `food_checks.guest_name` | Operação do restaurante (comanda/delivery) | Execução de contrato com o cliente do restaurante |
| Eventos de auditoria (quem fez o quê, quando) | `auth_audit`, `tenant_audit`, `admin_audit`, `food_events`, `billing_events` | Segurança, investigação e prova | Legítimo interesse; cumprimento de obrigação legal (art. 7º, II) |
| Notificações do Superadmin | `platform_notifications` | Avisos operacionais | Legítimo interesse |
| Branding da empresa (logo/banner, descrição, site) | `company_branding` | Identidade visual | Execução de contrato |

**Não coletamos:** CPF, endereço do titular da conta, dados de saúde, dados de
crianças/adolescentes, localização por GPS, biometria ou dados de pagamento
(não há gateway — ver [DECISOES_FISCAL_PAGAMENTO.md](DECISOES_FISCAL_PAGAMENTO.md)).

## 2. Minimização de PII

- Senhas: só o hash scrypt persiste; a senha em texto claro nunca é gravada nem logada.
- Tokens de sessão, segredos TOTP, códigos de recuperação e OTPs: só hashes/cifras
  persistem; o valor original nunca é serializado em resposta de API.
- A exportação do titular (`GET /api/auth/privacy/export`) devolve **metadados** de
  eventos (evento + data), nunca `details_json` de eventos Food — que podem conter
  dados de terceiros — e nunca hashes, segredos ou tokens.
- O nome do cliente Food é texto livre e aparece em comandas, pedidos, fila de
  impressão e snapshot; não há tabela de clientes/CRM. A anonimização cobre os
  campos operacionais (ver §4); detalhes históricos de `food_events` podem reter o
  nome como parte da trilha de auditoria (limitação declarada, ver §7).
- O garçom offline guarda dados de comandas no IndexedDB do navegador sem
  criptografia (limitação conhecida da homologação 05/12/2026).

## 3. Direitos do titular — como exercer (implementado)

| Direito (art. 18) | Endpoint | Comportamento |
|---|---|---|
| Acesso (II) — exportar meus dados | `GET /api/auth/privacy/export` (autenticado) | Devolve conta (sem segredos), sessões (só datas), vínculos, convites recebidos, metadados de eventos de auth e Food do próprio usuário. Testado em `tests/privacy.test.mjs`. |
| Eliminação (VI) — excluir minha conta | `POST /api/auth/privacy/delete-account` com `{password, confirmEmail, code?}` | Exige senha atual + fator MFA quando ativo + confirmação do e-mail exato. Exclusão **por anonimização**: e-mail vira `excluido-<aleatório>@anonimo.planora.local`, `active=0`, `password_hash='deleted'`, MFA/telefone zerados; sessões, códigos de recuperação, desafios WhatsApp, notificações e vínculos removidos. A linha do usuário permanece anônima para preservar chaves estrangeiras e a auditoria. |
| Anonimização de cliente do restaurante | `POST /api/tenants/:companyId/food/privacy/anonymize-customer` com `{customerName}` (owner/manager) | Nome exato: `food_orders.customer_name` e `food_checks.guest_name` viram `Cliente removido (LGPD)`; `delivery_address` vira `NULL`. Valores, itens, datas, status, pagamentos e turnos de caixa **não mudam** — seguro em pedidos pagos e turnos encerrados. Auditoria `food.customer_anonymized` com contagens apenas, nunca o nome. |

**Recusas fail-closed na exclusão de conta (409):**

- `SOLE_PLATFORM_OWNER` — o usuário é o único proprietário da plataforma.
- `LAST_COMPANY_OWNER` — o usuário é o único proprietário de uma empresa ativa.
  Nos dois casos, é preciso transferir a propriedade antes de excluir a conta.

**Sem migração de schema nova (deliberado):** a LGPD mínima usa as tabelas
existentes (`auth_audit`, `food_events`); criar uma v24 colidiria com a migração
v24 de tamanhos de pizza (PR #199, fora da main).

## 4. Retenção e exclusão

| Dado | Retenção | Exclusão |
|---|---|---|
| `auth_audit` | 90 dias (poda automática em `pruneOldData`, a cada 15 min) | Automática por idade; o evento `auth.account_deleted` é preservado até a poda |
| `tenant_audit`, `admin_audit`, `food_events`, `billing_events` | Sem poda — crescimento ilimitado (limitação conhecida) | Não há poda automática |
| `billing_*`, caixa (`food_cash_shifts`, `food_payments`) | **Nunca excluídos** por pedido LGPD | Exigência fiscal/contábil: a anonimização de cliente preserva valores; `deleteCompany` é bloqueado quando há registros de billing/caixa |
| Sessões | Inatividade 1 h; expiração absoluta 7 dias | Automática; imediata na exclusão da conta |
| Convites expirados | 30 dias após expiração | Poda automática |
| Backup criptografado | Timer diário com retenção (`backup:prune`, 14 mais recentes, nunca abaixo de 30 dias) | Restore drill (`backup:drill`) executado e aprovado na homologação; offsite ainda pendente |

**Corrigido na integração da homologação (schema v25):** `deleteCompany`
**não apaga mais** as linhas de `tenant_audit` — `company_id` vira nulo
(`ON DELETE SET NULL`) e `company_id_retained` preserva o UUID original.
Resta o gap de trilha externa append-only fora do banco operacional.

## 5. Consentimento (texto pt-BR)

Textos de consentimento a exibir na interface (ainda sem tela dedicada — ver §7):

- **Conta e autenticação:** "Criamos sua conta com e-mail e senha para operar o
  Planora. Usamos seu e-mail para login, convites e avisos de segurança."
- **WhatsApp (opcional):** "Ao vincular seu WhatsApp, usaremos seu número somente
  para enviar códigos de acesso. Você pode desvincular quando quiser."
- **Dados de clientes do restaurante:** "O nome e o endereço informados no pedido
  são usados apenas para preparar e entregar o pedido. O restaurante pode
  anonimizá-los a qualquer momento, sem alterar valores ou registros fiscais."
- **Exclusão de conta:** "Ao excluir sua conta, seus dados pessoais são
  anonimizados e você perde o acesso. Registros fiscais, de caixa e de auditoria
  são preservados sem identificar você, conforme a lei."

## 6. Encarregado (DPO) e contato

**Encarregado (DPO): ainda não nomeado.** Até a nomeação, solicitações de titulares
devem ser encaminhadas ao proprietário da plataforma. Contato do DPO, canal de
solicitação e prazo de resposta precisam ser definidos antes do primeiro cliente
pagante (decisão pendente — ver §7).

## 7. Resposta a incidentes (rascunho)

1. **Detectar e conter:** revogar sessões afetadas (`logout-all`), trocar credenciais
   comprometidas, isolar o acesso.
2. **Avaliar:** o que vazou, quantos titulares, quais dados (senhas em texto claro
   nunca existem; hashes scrypt e segredos cifrados exigem avaliação própria).
3. **Comunicar à ANPD e aos titulares** quando houver risco relevante, em até
   **3 dias úteis** da ciência do incidente (art. 48, §3º — prazo regulamentado
   pela ANPD), com descrição, riscos e medidas adotadas.
4. **Registrar:** evento em `auth_audit`/`admin_audit` e relatório interno com
   linha do tempo.
5. **Revisar:** corrigir a causa e atualizar este documento.

Contatos do plano (quem aciona a ANPD, quem comunica titulares, telefone/e-mail
de plantão): **a definir** — sem eles, o plano é rascunho, não procedimento.

## 8. Ainda falta (honesto)

- DPO nomeado com nome e contato; canal formal de solicitação do titular.
- Política de privacidade e termos publicados (texto jurídico revisado) e tela de
  consentimento no cadastro/login.
- Verificação de e-mail e fluxo "esqueci a senha" (hoje só CLI).
- Exportação em formato portátil completa (hoje é JSON da API, sem download de arquivo).
- Trilha de auditoria fora do banco operacional (append-only, exportação/SIEM);
  dentro do banco, `auth_audit` já tem IP/user-agent e hash chain SHA-256 e
  `tenant_audit` é retido na exclusão de empresa (schema v25).
- Retenção/poda de `tenant_audit`, `food_events` e `billing_events`.
- Anonimização retroativa de `details_json` de `food_events` (o nome pode persistir
  em detalhes históricos de eventos).
- Criptografia de PII no IndexedDB do garçom offline.
- Segregação identidade/runtime (#66, decisão A/B pendente; fase 1 de chaves entregue) — recuperação de MFA com duas pessoas (#67) já implementada (schema v25).
- Backup agendado + offsite + restore drill, com RPO/RTO definidos.

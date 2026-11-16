# API Planora (contrato vigente)

Base: /api, mesma origem do frontend. POST/PATCH exigem Origin exata, Content-Type JSON e limite 8192 bytes. Sessão por cookie HttpOnly. Erros: { code, message }. Sem sessão retorna 401; sem role retorna 403.

## Autenticação

GET /api/health: status do banco.
GET /api/auth/me: id, email, role, mfaEnabled.
POST /api/auth/login: email, password e code opcional, 401 MFA_REQUIRED se falta MFA.
POST /api/auth/logout: encerra a sessão.
POST /api/auth/logout-all: senha atual + MFA quando habilitado; revoga todas.
POST /api/auth/change-password: exige senha atual, nova senha (12-128) e MFA se habilitado.
GET /api/auth/mfa/status: status e códigos de recuperação restantes.
POST /api/auth/mfa/start: senha atual e emissão de desafio TOTP temporário.
POST /api/auth/mfa/confirm: TOTP; repetidas falhas invalidam o desafio pendente.
POST /api/auth/mfa/disable: senha atual e segundo fator.
POST /api/auth/mfa/recovery/rotate: senha e segundo fator.

Falhas repetidas de autenticação, senha de reautenticação, segundo fator e confirmação de enrolamento geram bloqueio 429 TRY_LATER, persistido em SQLite.

## Superadmin

Todas as rotas exigem role superadmin conferido no banco.

- GET /api/admin/overview: summary (inclui notConfiguredCompanies), trend (12 meses), weeklyTrend (7 semanas), companies (5 recentes), activity (8 eventos auditados), platforms (compatibilidade).
- GET /api/admin/companies?search=&status=&page=&limit=: busca parcial, status all/active/inactive, page>=1, limit 1..100 (padrão 20), retorno {companies,total,page,limit,pages}.
- POST /api/admin/companies: name 3..100, phone opcional, idempotencyKey UUID recomendado/fornecido pela UI; platform='food' apenas para compatibilidade. Retorna 201 na criação, 200 para replay idêntico e 409 IDEMPOTENCY_CONFLICT se a chave for reutilizada com outro payload ou operador.
- PATCH /api/admin/companies/:id: JSON {status:'active'|'inactive'}, retorna company; 404 se ID não existe.

Pesquisa trata % e _ como literais, não curingas SQL. Paginação acontece no SQLite. O campo company.setupStatus distingue cadastro de ambiente operacional (`not_configured` versus `ready`). POST cria defaults persistentes de locale, moeda e fuso, mas **não provisiona módulos de ERP**. PATCH registra operador, empresa e transição anterior/nova em admin_audit.

## Fuso e proteção

Tendências e datas do Superadmin usam UTC de forma consistente. A tela `/superadmin/security` usa endpoints de MFA já protegidos, com QR gerado localmente no navegador. Em produção, frontend e API devem ser entregues na mesma origem HTTPS por proxy, com CSP e demais headers. A API envia Cache-Control no-store; cookies de produção usam Secure, HttpOnly, SameSite=Strict e prefixo __Host-.

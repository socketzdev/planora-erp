# Autenticação e autorização (versão atual)

## Escopo implementado

A API Node.js/SQLite gerencia contas, senhas, sessões, MFA opcional, papel Superadmin e cadastro administrativo de empresas. O frontend usa React e shadcn/ui. **Não há isolamento de módulos operacionais por tenant, PDV, estoque, financeiro ou WhatsApp login nesta base.** Um cadastro de empresa não é um ambiente Food operacional.

## Senhas, sessões e autorização

- Senhas processadas com scrypt (N=131072, r=8, p=1), sal único e comparação em tempo constante.
- Sessões usam tokens aleatórios opacos; apenas hash SHA-256 é armazenado no SQLite.
- Cookie HttpOnly e SameSite=Strict, com Secure e prefixo __Host- em produção.
- Expiração absoluta de sete dias e inatividade máxima de 60 minutos, validadas pelo servidor.
- Superadmin verificado a cada chamada administrativa usando role atual no banco. Revogação por CLI encerra sessões.
- Login por e-mail e senha; criação/promulgação da role somente pela CLI local. Nenhum cadastro público.

## MFA opcional e recuperação

- TOTP de seis dígitos/30 segundos com tolerância de uma janela; segredo cifrado com AES-256-GCM.
- Ativação exige senha e confirmação TOTP; os códigos de recuperação de uso único são mostrados uma vez.
- `/superadmin/security` permite ativar, ver QR local (sem serviços externos), regenerar códigos, desativar MFA e trocar senha.
- Troca de senha e desativação/ativação MFA revogam sessões anteriores, com nova sessão quando aplicável.
- Recuperação total sem fatores é em duas pessoas (#67, v25): o operador local abre a solicitação (`auth:disable-mfa --requested-by <superadmin>`), outro Superadmin aprova via API após a espera mínima, e o operador executa (`disable-mfa --execute <request-id>`). Verificação de identidade apropriada fora do app; cada passo é auditado.

## Limites de tentativa e proteção web

- Falhas de login: até 8 por conta e 20 por IP na janela de 15 minutos.
- Reautenticação de senha, confirmação MFA e código sensível possuem limites adicionais.
- Contadores persistidos em SQLite, adequados a uma instância, não a um cluster.
- Em produção, `AUTH_TRUSTED_PROXY_IP` é obrigatório. Só aceite `X-Real-IP` se o cabeçalho for sobrescrito por esse proxy e a conexão for realmente dele.
- POST/PATCH exigem Origin exata e JSON com corpo limitado; não há CORS permissivo.
- Cookies não são acessíveis por JavaScript; nenhuma senha, token de sessão ou segredo MFA é colocado no localStorage.

## Auditoria e empresas

- `auth_audit` registra eventos de autenticação; `admin_audit` registra mudanças administrativas com ator, entidade e detalhes limitados do status anterior e novo.
- `idempotencyKey` UUID por solicitação de criação permite replay 200 da mesma empresa, evita novo cadastro e sinaliza conflito 409 para payload divergente.
- `company_settings` recebe defaults pt-BR, BRL e America/Sao_Paulo no cadastro.
- `setup_status=not_configured` informa que um workspace operacional ainda não foi provisionado.
- As migrações aditivas rodam ao abrir o banco. Faça backup antes de atualizar a aplicação.

## Limitações e homologação

Ainda são necessários TLS e headers efetivos no domínio final, E2E real, restauração offsite, testes de concorrência/distribuição, monitoração, revisão externa de segurança e implementação do isolamento multitenant antes de produção. A existência de controles em código **não é uma certificação**.

Referências: OWASP Authentication Cheat Sheet, Session Management Cheat Sheet, Password Storage Cheat Sheet e CSRF Prevention Cheat Sheet.

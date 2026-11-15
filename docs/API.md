# Contrato da API de autenticação

**Base:** `/api`, mesma origem do frontend. Todas as respostas impedem cache (`Cache-Control: no-store`). Requisições POST exigem `Content-Type: application/json`, um corpo JSON objeto e `Origin` igual à variável `APP_ORIGIN`. Sem CORS entre domínios. Sessão via cookie HttpOnly.

Para todos os erros: `{ "code": "CODIGO", "message": "Mensagem segura" }`; `401 INVALID_CREDENTIALS` para credenciais incorretas e `429 TRY_LATER` após muitas tentativas. Os exemplos não incluem senhas reais.

| Método e caminho | Corpo JSON | Resposta / observações |
|---|---|---|
| `GET /api/health` | nenhum | `200 { "ok": true }` com consulta simples ao banco |
| `POST /api/auth/login` | `{ "email": "...", "password": "...", "code": "..." }` | `200 { "user": { "id", "email", "mfaEnabled" } }`, cookie. `code` só é necessário com MFA |
| `GET /api/auth/me` | nenhum | `200 { "user": { "id", "email", "mfaEnabled" } }`; `401` sem sessão |
| `POST /api/auth/logout` | `{}` | `204` e cookie expirado, idempotente |
| `POST /api/auth/logout-all` | `{ "password": "...", "code": "..." }` | `204`, invalida todas as sessões. Segundo fator exigido se estiver ligado |
| `POST /api/auth/change-password` | `{ "password": "...", "newPassword": "...", "code": "..." }` | `204`, invalida todas as sessões. Senha nova 12–128 caracteres |
| `GET /api/auth/mfa/status` | nenhum | `200 { "mfaEnabled": boolean, "remainingRecoveryCodes": number }` |
| `POST /api/auth/mfa/start` | `{ "password": "..." }` | `200 { "secret", "otpauthUrl", "expiresInSeconds": 600 }`, exige sessão e senha |
| `POST /api/auth/mfa/confirm` | `{ "code": "123456" }` | `200 { "recoveryCodes": [ ... ] }` apenas uma vez; cifra segredo, revoga sessões anteriores e renova a atual |
| `POST /api/auth/mfa/disable` | `{ "password": "...", "code": "..." }` | `200 { "mfaEnabled": false }`, exige ambos os fatores e renova a sessão |
| `POST /api/auth/mfa/recovery/rotate` | `{ "password": "...", "code": "..." }` | `200 { "recoveryCodes": [ ... ] }`; invalida todos os códigos anteriores |

### Desafio MFA

Quando a senha foi validada e a conta tem autenticador, o login pode responder:

```json
{ "code": "MFA_REQUIRED", "mfaRequired": true, "message": "Digite o código do autenticador." }
```

Status HTTP `401`. Isso **não cria uma sessão**. O cliente mostra apenas o campo para o código na mesma tela, depois reenvia o login incluindo o código. Códigos de recuperação também podem ser enviados no campo `code`.

### Erros e validação

- Corpo limitado a 8192 bytes, JSON objeto e UTF-8 válido.
- `403 ORIGIN_REJECTED` se a origem não estiver explicitamente permitida.
- `401 UNAUTHENTICATED` se sessão ausente, revogada, inativa ou expirada.
- `400 INVALID_PASSWORD` ou `PASSWORD_REUSE` para nova senha inválida.
- `409 MFA_ALREADY_ENABLED` se tentar configurar um autenticador já ativo.
- `400 MFA_NOT_STARTED` se o segredo pendente expirou ou não existe.
- Rate limit por e-mail e por IP é aplicado antes da derivação de senha.
- Segredos, hashes, tokens, respostas MFA e senhas nunca devem ser incluídos em logs de aplicações/clientes.

### Criar contas e resetar senhas

**Não há endpoint público**. Use CLI local (`auth:create`, `auth:reset`, `auth:disable-mfa`) com acesso autorizado ao servidor. A futura tela Superadmin não deve expor esse privilégio diretamente; será necessário backend de convites e permissões.

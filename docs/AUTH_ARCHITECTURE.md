# Autenticação: decisões técnicas e ameaças

## Escopo

O backend só gerencia identidades, senhas, sessões, segundo fator e trilha mínima de auditoria. Não existe autorização de Superadmin, empresas, módulos ERP, RBAC ou integração de pagamentos. Nenhum usuário recebe privilégio administrativo por simplesmente ter uma conta.

**Tecnologias:** Node.js ESM (HTTP, crypto, sqlite nativos); SQLite com chaves estrangeiras, WAL em arquivo e instruções parametrizadas. O frontend React usa `fetch('/api/...')` com cookie de mesma origem; no desenvolvimento, o Vite faz proxy para o servidor local. Zero dependências runtime para a API.

## Fluxo principal

1. Um operador com acesso ao terminal executa `auth:create` e escolhe uma senha forte (sem eco). Não há endpoint de cadastro público.
2. O navegador envia JSON via `POST /api/auth/login` no mesmo domínio. O servidor verifica origem, parâmetros, limites e senha.
3. Senhas são derivadas com **scrypt N=131072, r=8, p=1**, sal aleatório de 16 bytes e saída de 64 bytes; hash armazenado no DB, senha nunca armazenada.
4. Se MFA estiver habilitado, a senha correta gera um desafio `MFA_REQUIRED` e o cliente solicita código TOTP (6 números) ou recuperação. Nenhuma sessão é concedida antes do segundo fator.
5. Após sucesso, uma sessão nova é criada com token de 32 bytes aleatórios e enviado apenas por cookie; somente SHA-256 do token é armazenado na tabela de sessões.
6. `GET /api/auth/me` valida o cookie e retorna o perfil mínimo. `POST /api/auth/logout` apaga a sessão no servidor e expira o cookie.
7. Troca de senha e desativação/ativação de MFA encerram sessões prévias; os códigos de recuperação são consumidos atomicamente.

## Cookies e sessões

- Cookie: `planora_session` no desenvolvimento, `__Host-planora_session` em produção.
- Atributos: `HttpOnly`, `SameSite=Strict`, `Path=/`; `Secure` em produção.
- Expiração **absoluta de 7 dias**, inatividade máxima de **60 minutos**, verificadas exclusivamente no servidor.
- Atualização de inatividade no máximo uma vez a cada 60 segundos por sessão.
- A troca de senha ou a recuperação por operador invalida todas as sessões, inclusive as abertas em outros dispositivos.
- O backend não emite JWT e não armazena tokens no navegador via JavaScript.

## Segundo fator e recuperação

- TOTP RFC 6238, SHA-1 (compatível com aplicativos autenticadores), 6 dígitos, período de 30 segundos, tolerância de ±1 janela.
- Último intervalo aceito armazenado no usuário, para impedir reuso do mesmo código dentro da janela.
- Segredo TOTP cifrado com AES-256-GCM e chave em variável de ambiente (`MFA_ENCRYPTION_KEY`), separada do banco.
- Configuração exige senha atual; confirmação TOTP ativa o fator e emite **10 códigos únicos** de recuperação. Somente HMAC-SHA256 desses códigos é persistido.
- Desativação e regeneração de códigos exigem senha **e** segundo fator; reconfiguração exige uma nova confirmação.
- Na perda total dos fatores, apenas operador com acesso ao servidor pode executar `auth:disable-mfa`. Ação auditada e revoga todas as sessões.
- O endpoint de configuração retorna `otpauthUrl` e segredo para exibir QR no futuro; **não existe UI de QR nesta fase**.

## Mitigações

| Risco | Controle | Limite declarado |
|---|---|---|
| Roubo de senha em DB | scrypt com sal independente | Política de senha comprometida e alertas ainda não implementados |
| Brute force / credential stuffing | Limites 8 falhas/15 min por conta e 20 falhas/15 min por IP; limite 2 verificações custosas simultâneas | Contadores no SQLite, adequados apenas a uma instância |
| Enumeração de contas | Erro genérico e hash fictício para usuário ausente | Diferenças residuais de tempo precisam de teste especializado |
| Fixação / furto de sessão | Token novo ao entrar, opaco, criptograficamente forte e armazenado por hash | Sessões roubadas continuam válidas até revogação/expiração, exigindo HTTPS e XSS mitigado |
| CSRF | Exige `Origin` exatamente igual a `APP_ORIGIN` em todas as alterações, sem CORS permissivo, SameSite=Strict | A infraestrutura deve preservar o header Origin |
| SQL injection | Todas as operações dinâmicas são instruções parametrizadas | Revisar toda consulta futura |
| Vazamento de MFA | AES-GCM, chave fora da base, nenhum segredo em logs | Backups da chave devem ser armazenados separadamente |
| Replay TOTP | Controle do último intervalo aceito e consumo atômico do código de recuperação | Relógios devem ser sincronizados (NTP) |
| Elevação de privilégio | Não há RBAC nem rotas administrativas disponíveis | Superadmin futuro exige modelo de autorização independente |
| Vazamento no navegador | HttpOnly e ausência de localStorage de tokens | Proteções contra XSS continuam obrigatórias no frontend |

## Princípios de privacidade

- Logs de auditoria armazenam somente tipo de evento, ID do usuário (quando disponível) e data; sem senha, código, IP ou segredo.
- Os buckets de rate limit usam HMAC, não gravam e-mail/IP em claro.
- O serviço mantém eventos de auditoria por até 90 dias e remove sessões e buckets expirados periodicamente.
- Não usar esta base para processar dados reais antes de estabelecer uma política legal de retenção e exclusão.

## Decisões deliberadas

- **Sem e-mail automático:** recuperação inicial exige operador, pois não há integração com serviço de e-mail e seria inseguro fingir que mensagens foram enviadas.
- **Sem login pelo WhatsApp:** além de introduzir dependência externa, exigiria prova de posse e proteção contra fraude de SIM; pode ser projetado depois.
- **Sem cadastro aberto:** elimina uma superfície de abuso até existir onboarding/convites e autorização.
- **SQLite local:** reduz dependências, mas não deve ser anunciado como solução de autenticação distribuída.
- **Sem página de sucesso, dashboard ou Superadmin:** a mesma tela do login apenas confirma a sessão e oferece sair.

## Referências de segurança

- OWASP Authentication Cheat Sheet: https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html
- OWASP Session Management Cheat Sheet: https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html
- OWASP Password Storage Cheat Sheet: https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html
- OWASP Cross-Site Request Forgery Prevention: https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html

# Guia de desenvolvimento

## Pré-requisitos e instalação

- Linux/Fedora recomendado; Node.js **24** (suportado `>=22.16 <25`) e npm compatível.
- Git com acesso ao repositório privado. Não compartilhar tokens/credenciais de Git.
- Banco SQLite é acessado pela API via `node:sqlite`: não é necessário instalar servidor DB.
- `npm ci` em lugar de `npm install` para reproduzir o lockfile em testes/CI.

~~~bash
git clone https://github.com/socketzdev/planora-erp.git
cd planora-erp
npm ci
npm run auth:setup
npm run auth:create -- admin@exemplo.com
npm run auth:grant-superadmin -- admin@exemplo.com
~~~

**Importante:** `npm run auth:setup` recusa sobrescrever `.env` existente. Nunca executar novamente para "corrigir" erro sem verificar chaves e banco. Senhas são solicitadas em terminal interativo sem eco; nenhuma senha vai na linha de comando.

## Subir aplicação

Dois terminais na raiz do projeto:

~~~bash
npm run dev:api   # HTTP API 127.0.0.1:8787
npm run dev       # Vite 5173
~~~

Acesse `http://localhost:5173`. `vite.config.ts` faz proxy de `/api` para `127.0.0.1:8787`; `APP_ORIGIN` deve corresponder à origem exata do navegador. **localhost e 127.0.0.1 não são a mesma Origin**.

## Variáveis de ambiente

| Nome | Padrão/requisito | Comentário |
|---|---|---|
| `NODE_ENV` | `development` | dev/test/production |
| `APP_ORIGIN` | `http://localhost:5173` | Origin exata, sem barra final |
| `AUTH_HOST` | `127.0.0.1` | Binding da API; manter loopback atrás de proxy |
| `AUTH_PORT` | `8787` | 1–65535 |
| `AUTH_DATABASE_PATH` | `./data/planora-auth.sqlite` | Banco local persistente |
| `MFA_ENCRYPTION_KEY` | **obrigatória**, 64 hex | Criada por `auth:setup`, não comitar |
| `BACKUP_ENCRYPTION_KEY` | obrigatória apenas para comandos de backup, 64 hex | Criada por `backup:setup`, independente da MFA |
| `AUTH_TRUSTED_PROXY_IP` | em produção, obrigatória | IP literal do proxy que sobrescreve X-Real-IP |

`.env.example` é informativo, **não contém segredos funcionais**. Em produção definir HTTPS e proxy; consultar [DEPLOYMENT.md](DEPLOYMENT.md).

## Scripts completos do projeto

| Script | Faz o quê |
|---|---|
| `npm run dev` | Vite desenvolvimento |
| `npm run dev:api` | API Node |
| `npm run build` | `tsc -b` + Vite bundle |
| `npm run typecheck` | TypeScript project references |
| `npm run preview` | Prévia de bundle `dist/` |
| `npm test` / `npm run test:auth` | Node test runner em `tests/*.test.mjs` |
| `npm run test:e2e` | Playwright Chromium com banco e API temporários |
| `npm run benchmark:admin` | 1k/10k/100k empresas em memória |
| `npm run auth:create -- email` | usuário local |
| `npm run auth:reset -- email` | redefinir senha interativamente |
| `npm run auth:grant-superadmin -- email` | conceder Superadmin offline |
| `npm run auth:revoke-superadmin -- email` | revogar papel e sessões |
| `npm run auth:disable-mfa -- email --requested-by superadmin@email` | passo 1 da recuperação de MFA em duas pessoas (#67); aprovar via API e executar com `disable-mfa --execute <request-id>` |
| `npm run auth:setup` | gerar configuração inicial, apenas primeira vez |
| `npm run backup:setup` | gerar chave independente em `.env` |
| `npm run backup:create` | backup criptografado |
| `npm run backup:verify -- caminho` | verificar backup |
| `npm run backup:restore -- origem destino` | restaurar em arquivo **novo** |
| `npm run setup:preset` | reaplicar preset shadcn; pode modificar muitos arquivos, **não** executar sem PR/review |

## Ciclo seguro de alteração

1. `git status`, `git branch --show-current`, `git rev-parse HEAD`; ler `AGENTS.md`, handoff e documento da área.
2. Criar branch focada (`fix/...`, `feat/...`, `docs/...`) a partir de HEAD recente; não substituir o projeto inteiro por um scaffold de forma inadvertida.
3. Identificar arquivos no [FILE_MAP.md](FILE_MAP.md); editar fluxo, tipos, API e testes de maneira consistente.
4. Mudança SQL: primeiro backup e plano de migração, testar DB novo + legado; nunca migrar diretamente um banco de produção sem ensaio.
5. Rodar `npm ci`, `npm run typecheck`, `npm test`, `npm run build`, `npm audit --omit=dev --audit-level=high`, `npm run test:e2e`.
6. Revisar diff e evitar alterações acidentais nos assets/licenças; documentar alterações e resultados reais.
7. Abrir PR e **não** declarar CI aprovado até steps executarem e passarem. Ver [TESTING.md](TESTING.md).

## Padrões de código

- JavaScript ESM no backend; TS/TSX no frontend; sem ORM/framework de API sem decisão registrada.
- Usar funções pequenas, validação no servidor, `db.prepare` parametrizado, `inTransaction` para operações com múltiplas escritas.
- Não instalar stack de auth externa por impulso; proteger cookies, MFA, rate limits e papéis existentes.
- Tipos HTTP em `src/lib/auth-client.ts`; rotas em `server/app.mjs`; separar apresentação de lógica e reutilizar shadcn.
- Mensagens em PT-BR; comportamento desktop, mobile e teclado.
- Manter documentação próxima do código, changelog/handoff atualizados e testes adequados.

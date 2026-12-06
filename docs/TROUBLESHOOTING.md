# Troubleshooting: causas, testes e recuperação

> Use este guia para encontrar falhas **sem desligar controles de segurança, sem perder banco e sem inventar que a CI passou**. Leia [RUNBOOK.md](RUNBOOK.md) para operações com dados reais.

## GitHub Actions falhando sem executar steps

**Sintoma confirmado em 2026-11-16:** workflows `Quality checks` na `main` e em PRs terminam em ~3 segundos, jobs `failure`, `runner_id=0`, `runner_name=""`, `steps=[]` (por exemplo run `43841908042` no SHA do PR #122). Isso significa que a execução **não recebeu runner**; não é possível atribuir a causa a TypeScript/Playwright sem log de steps.

1. Abrir GitHub → repositório → **Actions** → execução falha → jobs; confirmar se têm ou não steps.
2. Conferir **Settings → Actions → General**: Actions habilitado, políticas de uso de ações, acesso do workflow, permissões e restrições relevantes.
3. Conferir **runners** disponíveis/conectados, plano, minutos/uso/cota e situação de cobrança da conta. Em repositório privado, runners hospedados podem depender de limites do plano. Não presumir uma causa específica sem mensagem da plataforma.
4. Conferir se é indisponibilidade temporária do serviço; se necessário, contatar suporte com IDs de runs, jobs e timestamps.
5. Depois de resolver alocação, executar novamente no mesmo SHA e avaliar **logs reais**. Não contornar a proteção da branch alterando checks para sucesso fictício.

**Validação independente conhecida:** Node 24.22.3 Ubuntu efêmero, `npm ci` aprovado, `npm run build` aprovado, `npm test` 33/33, `npm audit --omit=dev --audit-level=high` zero alertas, `npm run test:e2e` 4/4. Isso não substitui CI verde.

## Não consigo acessar/login

- **API indisponível / Network / startup error:** verifique `npm run dev:api` em um terminal e `npm run dev` em outro, ambos na raiz correta. Teste `http://127.0.0.1:8787/api/health` e `http://localhost:5173`.
- **Erro de Origin 403:** `APP_ORIGIN` deve corresponder EXATAMENTE à URL aberta no navegador. `http://localhost:5173` difere de `http://127.0.0.1:5173`. Não desligar verificação de Origin.
- **401 UNAUTHENTICATED:** sessão ausente, expirada, inativa, revogada; faça login outra vez.
- **401 INVALID_CREDENTIALS:** confirmar e-mail, senha e código. Não tente brute force: limites podem bloquear temporariamente.
- **401 MFA_REQUIRED:** senha foi aceita, mas falta código TOTP ou de recuperação; mostrar etapa MFA.
- **403 FORBIDDEN no Superadmin:** usuário não tem `role=superadmin`; apenas operador local autorizado pode concedê-la com `auth:grant-superadmin`. Isso revoga sessões antigas.
- **429 TRY_LATER:** limite por IP/conta ou sobrecarga scrypt. Conferir origem e proxy, não remover rate limit.
- **Conta criada mas não vê Superadmin:** CLI cria `role=user` por segurança. Promoção offline: `npm run auth:grant-superadmin -- email@dominio.com`.
- **Perdeu MFA:** recuperação por código no login ou, após identificação autorizada, recuperação em duas pessoas (#67): `npm run auth:disable-mfa -- email@dominio.com --requested-by superadmin@dominio.com` no terminal do servidor, aprovação de outro Superadmin via API e `disable-mfa --execute <request-id>`. Não criar endpoint público de reset.

## Backend não inicia

- **`MFA_ENCRYPTION_KEY` inválida:** execute `npm run auth:setup` **só em instalação nova** sem `.env`; para base existente, recupere a chave original do armazenamento seguro. Gerar chave nova perde capacidade de descriptografar segredos MFA antigos.
- **`NODE_ENV=production` exige HTTPS/proxy:** definir `APP_ORIGIN=https://seu-dominio`, `AUTH_TRUSTED_PROXY_IP` literal do proxy e manter a API em loopback quando apropriado.
- **Porta ocupada 8787/5173:** verifique processos em uso. Playwright precisa dessas portas livres porque inicia API e frontend isolados. Não mate processos nem bancos sem saber o que estão servindo.
- **Node incompatível:** use Node 24 (`node --version`); engines >=22.16 <25. `node:sqlite` pode apresentar mensagens experimentais em versões mais antigas.
- **SQLite file permissions:** diretório `data/` e arquivo devem pertencer ao usuário da API; não executar como root por conveniência.

## Frontend e navegador

- **Recarrega sozinho:** verificar erros de console, Vite HMR, navegador/extensões e se `history.pushState` foi substituído por navegação de página inteira. Não atribuir sem reproduzir. Rotas `/superadmin/... ` exigem fallback SPA no servidor estático.
- **Ao abrir URL direta recebo 404 do proxy:** o host de arquivos estáticos deve servir `index.html` para rotas da aplicação (`try_files` no Caddy de exemplo).
- **Busca não acha uma empresa antiga:** o campo de **Recentes** só filtra as cinco mais recentes; use a tela **Empresas** para busca SQL em todas.
- **Número do dashboard diferente da sua expectativa:** verificar `companies` no DB correto, filtros, status e UTC de tendência. Ativa ≠ operacional.
- **Sidebar some no celular:** verificar `Sheet` e breakpoint `use-mobile.ts`, controles de abertura e overflow horizontal; Playwright cobre apenas parte da navegação mobile.
- **Card da sidebar desapareceu:** usuário pode ter clicado X; preferência está em localStorage sob `planora.superadmin.sidebar-card.dismissed.<userId>`, não é erro de permissão.
- **QR do autenticador não funciona:** verificar secret/URL `otpauth`, relógio de ambos os dispositivos (NTP), código de 6 dígitos e se janela expirada; nunca enviar segredo para conversores públicos de QR.

## Empresas e banco

- **Empresa duplicada após resposta perdida:** frontend novo envia `idempotencyKey`; versões antigas que omitem UUID podem criar duplicatas. Reenvie mesma chave/payload, não gere chave nova para retry. Divergência gera 409.
- **"Empresa ativa" mas PDV não abre:** esperado no estado atual. `setup_status=not_configured`; módulos Food não existem.
- **Erro SQL após upgrade:** verifique backup, `PRAGMA table_info`, `schema_migrations` v1–v3, `PRAGMA integrity_check`; reproduza com cópia de banco. Não altere tabelas manualmente em produção.
- **Trava/concorrência SQLite:** inspecione processos simultâneos, `busy_timeout=5000`, WAL, operações longas e latência; benchmark em memória não garante desempenho em disco/host real.

## Backup e restauração

- **Chave de backup ausente:** `npm run backup:setup` acrescenta chave independente à `.env`; ela precisa de cópia segura fora do servidor. Sem chave original não há recuperação garantida do backup antigo.
- **Verify falha:** pode indicar arquivo truncado, chave incorreta ou corrupção; não substitua DB original.
- **Destino já existe:** comportamento intencional de proteção. Escolha **caminho novo** para `backup:restore`.
- **DB restaurado mas API não entra:** manter API parada durante troca, preservar WAL/SHM conforme runbook, conferir caminho/usuário/permissões e chave MFA original. Antes de qualquer substituição, voltar ao backup/snapshot íntegro.
- **Backup agendado não roda:** arquivos `.timer/.service` são exemplos; precisam instalação, habilitação, permissões, logs e teste offsite. Não presumir que estão ativos.

## Testes e ambiente

~~~bash
npm ci
npm run typecheck
npm test
npm run build
npm audit --omit=dev --audit-level=high
npx playwright install chromium
npm run test:e2e
~~~

- Em Linux mínimo, Chromium pode falhar por bibliotecas compartilhadas faltantes; instalar dependências com `npx playwright install --with-deps chromium` em ambiente de teste autorizado.
- Se E2E dá "port in use", encerre o servidor de dev **do seu ambiente de teste**, não o banco de produção.
- Se teste de fonte falhar após mudança de navegação, revisar o teste, mas não remover asserção sem confirmar comportamento real no navegador.
- Se `npm audit` encontrar risco, verificar severidade, dependências transitivas, versões e correção antes de atualizar lockfile.

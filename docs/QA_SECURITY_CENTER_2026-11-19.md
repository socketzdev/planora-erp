# QA e handoff — Central de Segurança do Superadmin
Data: 19/11/2026 (Brasil). Branch: `feat/superadmin-security-center-20261119`.
Base: `fix/planora-ultra-audit-20261119` (PR #133); depende da cadeia #129 → #130 → #131 → #132 → #133.

## Escopo realmente implementado

- Redesenho de `src/components/superadmin/security-page.tsx` com estética shadcn branca, gradiente verde localizado, hero de proteção, resumos baseados em `/api/auth/mfa/status`, navegação por seções, formulários e estados acessíveis.
- Estado MFA **desconhecido** não é confundido com MFA desativado: erro da API produz texto + botão de retry, bloqueia operações de senha, sessões e a montagem do formulário WhatsApp até determinar se MFA está ativo.
- Preservadas operações TOTP existentes: início autenticado por senha, QR gerado localmente, confirmação, exibição única de códigos de recuperação, rotação e desativação (esta última com diálogo explícito, oculta quando MFA obrigatório).
- Atualização de estado não apaga códigos de recuperação recém-gerados antes da confirmação do usuário.
- Senha exige confirmação no cliente e continua passando pela validação e revogação de todas as sessões no backend.
- Encerramento de todas as sessões via método tipado `authClient.logoutAll`, conectado a `POST /api/auth/logout-all` existente no servidor. Antes de revogar, exige senha atual e código do autenticador/recuperação se MFA estiver ativo. Mostra confirmação e explica que contas owner também terão os convites administrativos pendentes revogados, como faz o backend.
- `src/components/superadmin/whatsapp-security.tsx`: alinhamento visual ao restante da Central, sem alteração do contrato real de OTP/Meta.
- **Não** há lista de sessões por dispositivo, detecção automática de anomalias, painel de incidentes ou suposta homologação de segurança. Nenhuma destas funções deve ser anunciada como pronta. Planora Food operacional não foi alterado.

## Cobertura escrita nesta alteração (não executada nesta sessão)

Novo `tests/e2e/security-center.spec.ts` com 6 casos:
1. Acesso à rota e componentes centrais, sem rótulo Food e sem overflow horizontal.
2. MFA status 503 falha fechado; retry restaura a interface quando a consulta retorna.
3. Senhas divergentes bloqueiam o submit.
4. Logout global exige senha, confirma método e corpo da requisição, após resposta HTTP simulada 204 redireciona ao login.
5. Layout mobile de 390 pixels sem overflow horizontal.
6. Um novo conjunto de códigos de recuperação **permanece visível** ao atualizar o estado e desaparece apenas ao usuário indicar que os guardou.

Regressões existentes no repositório (não modificadas):
- `tests/e2e/mfa-recovery-lifecycle.spec.ts`: ativar, consumir, rotacionar códigos TOTP, desativar e login;
- `tests/e2e/session-revocation.spec.ts`: revogação real de sessões de dois dispositivos após troca de senha e logout-all;
- `tests/e2e/whatsapp-login.spec.ts`: indisponibilidade segura da Meta e desvinculação quando número já está vinculado;
- `tests/e2e/platform-team.spec.ts`, `tests/e2e/platform-invitations.spec.ts`, `tests/e2e/superadmin.spec.ts`, `tests/e2e/api-superadmin-hardening.spec.ts`, `tests/e2e/responsive-and-resilience.spec.ts`: áreas do Superadmin a revisar no CI.

## Execução nesta sessão: LIMITAÇÕES

**Nenhum** dos 6 testes novos, build TypeScript/Vite, ESLint, Node/SQLite, browser E2E ou npm audit foi executado nesta sessão. O ambiente de ferramentas atual dispõe de leitura/escrita do GitHub privado mas não de um checkout com `node_modules` nem de shell capaz de acessar o localhost do usuário. Não reinterpretar os testes de branches anteriores como validação desta implementação.

A leitura do status combinado remoto pelo conector GitHub respondeu **403 Resource not accessible by integration**. Logo, a execução CircleCI do HEAD atual **não é comprovadamente verde**. Não fazer merge nem publicar até homologar.

## Gate de validação local/CI (executar no HEAD exato)

```bash
node --version           # Node 24
npm ci --no-audit --no-fund
npm test
npm run test:production
npm run test:stress
npm run test:recovery
npm run lint
npm run build
npm audit --audit-level=moderate
CI=true npx playwright test --workers=2
CI=true npm run test:compat
```

Revisar o CircleCI `planora-ci / planora-quality` no commit exato da branch, sem confiar apenas no estado de PRs anteriores. Revisar falhas e registrar evidências de resultados, inclusive navegador Firefox, WebKit, Chromium desktop e mobile.

## QA funcional e visual obrigatório antes do merge

- 390, 768 e 1440 pixels: alinhamentos, cards, QR, navegação por âncoras, foco teclado, erro/retry, dark mode do sistema (UI clara).
- Contas com MFA desligado, ativo, obrigatório em produção, recuperação com 0/1/10 códigos e OTP expirado/errado.
- QR e chave TOTP nunca devem ir para servidor de imagens, logs ou armazenamento local. Testar mudança de aba/navegação sem vazamento.
- Rotação de recuperação invalida antigos códigos; confirmar que a UI não descarta os novos sem aviso.
- Troca de senha bem-sucedida revoga sessões e obriga re-login; senha errada e MFA errado não mutam o banco.
- Encerramento global bem-sucedido revoga cookies de múltiplos clientes, convites owner e registra auditoria; erro 401/403/429/503 não anuncia sucesso.
- WhatsApp: vincular, OTP de 6 dígitos, expiração, reenvio, trocar e desvincular em ambiente Meta real homologado, além dos mocks.
- Navegação/permissões da equipe administrativa, convites, empresas, estrutura, isolamento, dashboard, relatórios e integrações sem regressão, usando a suite E2E completa.
- Backup offsite, restauração real e ambiente HTTPS permanecem gates operacionais separados, não realizados aqui.

**Status: implementação em branch para revisão; NO-GO para merge/produção até testes reais e CI exato aprovados.**

## Redesign da central de segurança do Superadmin • 19/11/2026

`/superadmin/security` foi reconstruída em `src/components/superadmin/security-page.tsx` e `whatsapp-security.tsx` com componentes shadcn, design branco Apple-inspired com gradiente verde apenas no card de destaque, acessibilidade semântica e layouts responsivos (inclusive 390 px). A página apresenta **estado real** do autenticador, quantidade de códigos de recuperação, integração e telefone WhatsApp, número e datas das sessões válidas, e até 12 eventos de auditoria de autenticação da própria conta. Não exibe supostos IPs/dispositivos ou pontuação artificial.

**Fluxos reais de ponta a ponta:** configuração QR TOTP local (sem gerar imagens externas); confirmação de seis dígitos; apresentação única de códigos para salvar/copiar; reconhecimento explícito antes de sair da tela obrigatória de MFA; rotação de códigos com senha+fator; desativação com confirmação apenas quando não obrigatória; vínculo/troca/desvinculação de WhatsApp via OTP real quando a Meta Cloud API está configurada; mudança de senha com confirmação da nova e redirecionamento para autenticação; modal para encerramento de todas as sessões com senha+fator. Painéis possuem estados carregando, indisponível, erro, sucesso e vazio. A central usa o novo endpoint de leitura `GET /api/auth/security/overview` (ver API.md); dados são validados no servidor.

A área `src/App.tsx` que obriga MFA no Superadmin passa a invocar `onMfaEnabled` **somente depois** que o usuário confirmar que guardou os códigos de recuperação, prevenindo destruição prematura da única cópia visível. `WhatsappSecurity` atualiza a visão da central ao vincular ou remover número.

Novos testes: `tests/security-overview.test.mjs` (autorização, isolamento entre contas, nenhuma exposição de token, expiração, revogação global, Origin e credenciais); `tests/e2e/superadmin-security-redesign.spec.ts` (UI responsiva, QR local, sessões/auditoria, MFA de ponta a ponta e logout global). Ver [SECURITY_CENTER_2026-11-19.md](SECURITY_CENTER_2026-11-19.md).

---

# Frontend e experiência do Superadmin (estado atual)

**Fonte:** `src/App.tsx`, `src/lib/auth-client.ts`, `src/components/`, `src/index.css`. Esta página é a descrição **como o código está**, não proposta de redesign.

## Stack e restrições

React 19 + TS + Vite 8, Tailwind 4 + shadcn/ui `radix-nova`/Radix, Lucide icons, Recharts, preset `b2pjIZwOW`. Registro visual Efferd Dashboard 3 adaptado à Planora. Layout claro permanentemente, corpo branco puro, verde como acento, **sem tela em dark mode automático**.

## Navegação e rotas

| URL | Tela | Exige |
|---|---|---|
| `/` | bootstrap da sessão, login ou visão protegida conforme usuário | sessão opcional |
| `/superadmin` | Visão geral | `role=superadmin` |
| `/superadmin/companies` | Diretório de empresas | `role=superadmin` |
| `/superadmin/security` | Segurança/MFA | `role=superadmin` na UI atual; MFA API aceita usuário autenticado |
| `/superadmin/integrations` | WhatsApp por link e exportação manual de empresas CSV | `role=superadmin` |

A navegação não usa React Router: `src/components/superadmin/dashboard.tsx` mantém `activeSection` via `window.location.pathname`, `history.pushState` e `popstate`. Deep links precisam do fallback SPA (`try_files {path} /index.html` no Caddy). Atualizações completas durante navegação **não** são o comportamento desejado; depurar rotas e efeitos se surgir reload automático.

`src/App.tsx` consulta `authClient.current()` antes de renderizar. Mostra erro de API com retry, login para visitante, tela de acesso limitado para `role=user`, e dashboard para Superadmin; usuários comuns veem `TenantWorkspace` com empresas autorizadas, equipe e estado técnico do workspace. Mensagens de 401/403 são tratadas no cliente para encerrar a visualização.

## Árvore visual simplificada

~~~text
<App>
 ├─ Verificando sessão / Erro de API / LoginForm / Usuário comum
 └─ SuperadminDashboard
      ├─ DashboardShell (AppShell + AppSidebar + AppHeader)
      ├─ Overview (lazy)
      │    ├─ Saudação e ações
      │    ├─ DashboardStats
      │    ├─ ConversationVolumeChart
      │    ├─ ChannelBreakdownChart
      │    ├─ CsatResponsesChart
      │    ├─ FirstReplyTimeChart
      │    ├─ RecentConversations (na prática empresas recentes)
      │    └─ SupportActivity (na prática auditoria admin)
      ├─ CompaniesPage
      ├─ IntegrationsPage (lazy)
      ├─ SecurityPage (lazy)
      └─ CreateCompanyDialog (compartilhado)
~~~

Os nomes `ConversationVolume`, `CsatResponses` e `RecentConversations` vieram da referência visual. **Não há conversas, CSAT ou tickets de suporte no domínio de dados do produto.**

## Visão geral

- Saudação varia com hora em `America/Sao_Paulo`. Nome exibido é derivado da parte do e-mail antes do `@`. Não existe cadastro de `display_name` no DB atual.
- Header com gradiente **suave dentro de card** (verde-claro→branco), botões Ver empresas/Criar empresa.
- KPIs reais: total, ativos administrativamente, inativos e novos no mês; tooltip/nota evidencia número não configurado para operação.
- Gráficos: 12 meses de crescimento acumulado, situação dos cadastros, novos por mês e 7 semanas; todos alimentados por `overview` do banco e sem dados monetários inventados.
- Cinco empresas recentes; busca ali filtra **apenas as recentes**, não o catálogo completo. Pesquisa geral está em CompaniesPage.
- Até oito eventos de alteração administrativa aparecem em Atividade. Estado vazio mostra ilustrações e textos, não gráfico fake.

## Diretório de empresas

- `CompaniesPage` chama `adminClient.listCompanies` com `search/status/page/limit` (padrão 20).
- Buscar nome, filtrar status, paginar, ativar ou desativar o **cadastro administrativo**, com confirmação e feedback.
- Exibe estado de configuração separado (`Não configurado`/pronto). Não alterar status operacional para "pronto" sem endpoint real.
- Ação **Estrutura** abre `CompanyIsolationDialog` com Radix/shadcn. Busca dados reais de configurações/vínculos e integra `TeamManagement`: membros, cargos, convites e revogações. Mostra loading/erro/empty com fundo branco e acentos verdes, **sem** prometer workspace Food. Respeita layout branco com verde como acento.
- Possui ação WhatsApp para telefones com DDD/internacional completo e download CSV dos cadastros filtrados. São ferramentas locais, sem autenticação externa; consulte [INTEGRATIONS.md](INTEGRATIONS.md).
- Modal de cadastro aceita nome e telefone opcional, gera UUID com `crypto.randomUUID()` e mantém a mesma chave de idempotência após falha de rede; fecha e reinicializa após sucesso/cancelamento.
- A criação persiste `company_settings` mas **NÃO** cria ambiente Food nem mesas. A equipe é atribuída depois, via convites explícitos aceitos pelo destinatário; não há conta de funcionário implícita.

## Segurança da conta

- `SecurityPage` lê `/api/auth/mfa/status`.
- Opcionalmente solicita senha para iniciar, desenha QR local a partir de URL `otpauth`, confirma TOTP e mostra códigos de recuperação que não devem ser logados/armazenados.
- Permite rotacionar códigos, desativar MFA e alterar senha (ações exigem senha e segundo fator quando ativo).
- A biblioteca QR foi incluída localmente sob MIT; não usar serviço externo de QR para segredos TOTP.
- A segurança da conta é reutilizada por Superadmin e funcionários via `SecurityPage`, com autenticação/MFA por sessão. `TenantWorkspace` é a área de contas `user`, com seleção de empresa e gestão de equipe owner/manager. `AcceptInvite` aceita convite em `/#invite=TOKEN`. Todas as telas usam shadcn e branco/verde (veja [TEAM.md](TEAM.md)).

## Sidebar, responsividade e busca

- shadcn `SidebarProvider`/`Sidebar` com colapso para ícones, `Sheet` móvel, tooltips e submenus.
- `src/components/app-shared.tsx` contém itens reais: Visão geral, Empresas, Segurança e Integrações. Financeiro, Relatórios, Configurações e Ajuda ficam desativados.
- Botão Criar empresa abre modal, não muda de plataforma. `Ctrl/⌘+K` abre **busca no menu**, não busca global em todos os dados; não intercepta quando entrada/diálogo estão ativos.
- Card ilustrado `/illustrations/sidebar-highlight.webp` no rodapé com X; preferência persiste em `localStorage` usando chave prefixada por `user.id`. Esse storage contém **apenas preferência não sensível**, nunca sessão/segredo.

## Design e tokens

- `src/index.css` tem um único `:root`, `--background: oklch(1 0 0)`, `--card: oklch(1 0 0)`, `--sidebar` levemente acinzentada e `--chart-*` em verdes.
- Componentes shadcn em `src/components/ui/*`, aliases de `components.json`.
- Fundo de página **branco**; não substituir por verde chapado. Usar gradações discretas só em cards ou feedback, evitar brilho excessivo, sombras grandes e microtipografia ilegível.
- Usar ícones Lucide, bordas discretas, estados de loading/empty/error, foco visível e labels acessíveis.
- Uma decisão histórica solicitou conteúdo um pouco maior (~105%) sem crescer sidebar; verificar visualmente em 390/768/1440 px, não aplicar `zoom` global que prejudique responsividade.
- Font stack é system UI (prioriza fonte nativa), não há arquivo de fonte comercial distribuído.

## Como evoluir sem bagunçar a UI

1. Rever `DESIGN_SYSTEM_SUPERADMIN.md` e referência Efferd antes de escrever componentes.
2. Usar componentes de `src/components/ui` sempre que existirem.
3. Modelar estados: vazio, vários registros, erro de rede, loading, permissão revogada, mobile e teclado.
4. Contratos novos exigem atualização simultânea de `src/lib/auth-client.ts`, backend, tests e `docs/API.md`.
5. Não inserir produtos/áreas ainda não funcionais como links ativos; podem ficar desabilitados com "Em breve".
6. Testar `npm run build`, `npm run test:e2e` e revisão visual real. Teste de strings em fonte não prova UX.

## Experiência de provisionamento v6

- Criar empresa prepara a estrutura isolada e vazia automaticamente, sem etapas artificiais no modal.
- Empresas → Estrutura consulta `isolation.workspace` real. Se o cadastro legado não tiver workspace, mostra **Preparar ambiente** e retry; se pronto, informa versão e contagens reais, sem habilitar ações de Food.
- Área **Minha empresa** usa `GET /api/tenants/:id/workspace` para confirmar no servidor o estado do ambiente selecionado. Alternar empresa descarta o estado anterior; acesso inválido não retorna dados de outro tenant.
- O visual permanece fundo branco puro, bordas sutis, acentos verdes e shadcn. Veja [WORKSPACE_PROVISIONING.md](WORKSPACE_PROVISIONING.md).

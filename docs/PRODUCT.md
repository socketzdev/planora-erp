# Produto Planora: visão, escopo e fronteiras

> **Sincronizado com a `main` em 05/12/2026, HEAD `f87e16e8` (05/12/2026).**
> Esta página distingue **visão de produto** de **funcionalidade realmente disponível**.
> Correção principal desta revisão: as seções históricas abaixo diziam que o Food "não existe" e que a PR #176 continuava draft sem merge. **Isso mudou em 22/11/2026**: o Food da PR #176 foi mergeado na `main` (merges #185–#198) e hoje existe como fundação operacional v18–v23 — sem homologação de produção, sem fiscal e sem pagamento real. As seções marcadas **[histórico]** documentam o estado anterior e não devem ser lidas como estado atual.

## Estado atual (05/12/2026)

- **Pronto e na `main`:** login e-mail/senha + MFA TOTP, Superadmin com empresas e KPIs reais, isolamento multiempresa v4/v5/v6, billing manual (sem gateway), notificações, equipe de plataforma e **Food fundação operacional v18–v23**.
- **Na integração da homologação (v26, branch `fix/homologacao-integracao-20261206`, sem merge na `main`):** SSE tempo real, KDS e PDV de balcão.
- **Código na `main`, mas desabilitado/sem homologação:** login por WhatsApp OTP (sem credenciais Meta, sem template aprovado, sem envio real testado).
- **Não existe:** NFC-e/NF-e, gateway de pagamento, app mobile nativo, agente de IA, deploy público homologado.

## Identidade

- Nome: **Planora** (sem "2.0" em nome, interface ou repositório).
- Objetivo: SaaS ERP modular para empresas, com múltiplos negócios e controle central por Superadmin.
- Primeiro segmento desejado: **restaurantes/serviço de alimentação**. Segmentos futuros cogitados: barbearias, lojas de roupas e imobiliárias; **não existem módulos desses segmentos no código atual**.
- O Superadmin gerencia a plataforma e empresas; usuários das empresas usam as áreas operacionais Food quando têm vínculo e cargo. Essas duas superfícies não devem ser confundidas.

## Matriz de estado do produto

| Capacidade | Estado | Prova/limite |
|---|---|---|
| Login e-mail/senha, sessão, papéis | **Implementada** | `server/app.mjs`, `server/store.mjs`, `src/App.tsx` |
| Autenticador TOTP opcional e QR local | **Implementada** | `server/mfa.mjs`, `src/components/superadmin/security-page.tsx`; E2E cobre início com QR, não fluxo inteiro |
| Superadmin: visão geral, indicadores reais | **Implementada** | `server/admin.mjs`, `src/components/dashboard.tsx` |
| Empresas: criar/buscar/listar/status | **Implementada** | `/api/admin/companies`, `companies-page.tsx` |
| Idempotência de cadastro, audit trail e defaults | **Implementada** | `companies`, `company_settings`, `admin_audit` |
| WhatsApp click-to-chat manual | **Implementada** | Link oficial wa.me a partir de número com DDD. Não é WhatsApp Business API nem OTP. |
| Exportação CSV para Excel / Sheets | **Implementada** | `GET /api/admin/companies/export.csv`, autorização Superadmin e filtros. Não sincroniza contas. |
| Backups criptografados e restore em novo caminho | **Ferramenta implementada** | Agendamento/offsite/teste de infraestrutura não habilitados |
| Isolamento lógico de acesso por empresa | **Implementada (v4)** | `company_memberships`, `server/tenancy.mjs`, FKs compostas nos dados Food; Superadmin sem bypass (só leitura auditada via `admin-food-panel`) |
| Gestão de usuários/cargos por empresa | **Implementada (v5)** | `server/team.mjs`, `company_invitations`, links manuais, workspace, owner/manager/waiter/cashier/courier` |
| Preparação técnica de workspace isolado (v6) | **Implementada na `main`** | `server/provisioning.mjs`, migração SQLite v6, categorias e mesas vazias no bootstrap; operação Food construída sobre ela nas v18–v26 |
| Login por telefone/WhatsApp OTP | **Código na `main`, desabilitado** | `server/whatsapp.mjs`, `src/components/whatsapp-login.tsx`; sem credenciais Meta, sem template AUTHENTICATION aprovado, sem envio real homologado. E-mail/senha continua como login principal |
| Operação restaurante: mesas, comandas, pedidos, caixa manual, estoque, delivery, KDS, PDV de balcão, tempo real | **Implementada como fundação operacional (v18–v26 na integração, sem merge na `main`), sem homologação** | `server/routes/food.mjs`, `server/food-*.mjs`, `src/components/food/` (23 arquivos); mesas, comandas, pedidos, transferência, divisão de conta, caixa manual com turnos, estoque com fichas técnicas, relatórios 7/30 dias, delivery, impressão não fiscal, KDS, PDV de balcão, SSE tempo real (processo único). Sem fiscal, sem gateway, sem impressora física homologada, sem piloto real |
| Impressão térmica | **Fila transacional implementada, hardware não homologado** | `server/food-print.mjs`: comanda HTML não fiscal 58/80mm, claim/start/confirm/fail/retry/review/acknowledge, sem reimpressão automática de job incerto. Confirmação humana não prova que o papel saiu; sem ESC/POS, spooler ou telemetria |
| Acesso web responsivo de funcionários | **Implementado** | `src/components/tenant/tenant-workspace.tsx` e `src/components/food/` (garçom/entregador mobile até 767px, offline com IndexedDB) |
| App mobile dedicado | **Não implementado** | Sem React Native/Expo publicado; o acesso mobile é web |
| Agent IA estilo ClickUp, Gemini API key | **Visão futura** | Sem endpoint de agente, sem integração Gemini |
| Financeiro, assinaturas ou cobrança | **Controle manual implementado; cobrança real não** | Catálogo Core/Pro/Prime, trial 14 dias, `paymentsConfigured=false`, `paidMrrCents=0`; sem gateway, webhook, fatura ou renovação automática. Não representar receita real ou pagamentos |

## Jornada implementada hoje

1. Operador cria usuário por CLI com senha forte; concede `superadmin` também via CLI.
2. Usuário acessa login web, autentica por e-mail/senha e segundo fator caso tenha habilitado.
3. O Superadmin vê indicadores persistidos de empresas, tendências e atividade real.
4. Cadastra empresa, com nome, telefone opcional e idempotência. A API grava dados e configurações iniciais, provisiona o workspace técnico vazio e pode ativar trial de 14 dias de um plano do catálogo (só por platform owner, sem gateway).
5. Pode listar, pesquisar, filtrar, ativar ou desativar **o cadastro administrativo**; consultar a estrutura de isolamento (vínculos existentes e configurações) via modal shadcn, sem visualizar dados operacionais privados — exceto pelo painel Food somente-leitura e auditado (`admin-food-panel`).
6. Pode abrir contato com empresa via WhatsApp (se telefone válido), exportar cadastros em CSV para planilhas e acessar a página Integrações.
7. Opcionalmente configura MFA e senha na área de Segurança; pode vincular WhatsApp OTP (só funciona com credenciais Meta).
8. Superadmin gera convite para proprietário; proprietário pode aceitar pelo link seguro, criar conta e administrar sua equipe com cargos reais na área Minha empresa — e, com o Food na `main`, operar mesas, comandas, pedidos, caixa e estoque da sua empresa (fundação operacional, sem homologação de produção).

`setup_status='ready'` indica bootstrap técnico + workspace preparado, **não** restaurante homologado em produção. Leia [WORKSPACE_PROVISIONING.md](WORKSPACE_PROVISIONING.md).

## O que falta no Food para virar produto

- Homologação de produção e piloto real com impressora física e celular real (issues #34, #68, #80, #24).
- Tempo real via SSE maduro (#23, #29) — hoje o offline depende de ação do operador e não sincroniza sozinho.
- Decisão fiscal: NFC-e ou declaração explícita de "comanda não fiscal apenas" (#37).
- Decisão de pagamento: gateway com webhook e conciliação, ou caixa manual declarado como registro do operador (#25, #35).
- PRs abertas #199 (pizzas, v24) e #202 (reparos de mesas) precisam de CI no SHA exato antes de qualquer merge; #202 está empilhada sobre #199.

## Visão de IA (NÃO ENTREGUE)

Agente compacto semelhante ao ClickUp: gatilho por ícone de estrela e **painel/popover lateral direito**, sem página de "sistema operacional de IA". Provedor planejado: Gemini via credenciais seguras do servidor. Antes de qualquer implementação exigir modelo de autorização por empresa, ferramentas allowlist, logs seguros, controle de custos/limites e política clara de dados.

## Guardrails de produto

- **Sem dados fictícios como números reais:** não inventar faturamento, tickets, métricas de restaurante, transações nem clientes.
- **Sem prometer "tudo pronto":** interface pronta não equivale a implementação nem homologação. O Food existe na `main`, mas **não** está homologado para produção.
- **Sem gateway/e-mail/WhatsApp por padrão:** só integrar quando escopo, custos e riscos estiverem definidos; não alegar login WhatsApp "totalmente grátis" sem prova verificável.
- **Primeiro isolamento multiempresa, depois operações.** O cadastro atual sem workspace não é erro a esconder, é uma fronteira explícita.

---

## Apêndice — seções históricas **[histórico]**

As notas abaixo foram escritas entre 19–21/11/2026, antes do merge do Food na `main`, e foram mantidas só como contexto. **Não descrevem o estado atual.**

### Planora Food, terceira implementação (21/11/2026, PR #176) **[histórico]**

O restaurante em desenvolvimento ganhou controle de ingredientes por ficha técnica, estoque mínimo, entradas/perdas auditadas e desconto simultâneo ao aceite do pedido. O cancelamento antes do preparo pode restaurar o snapshot original; durante o preparo exige revisão física, sem reposição automática. A disponibilidade aparece no cardápio do garçom, mas pedidos offline são revalidados no servidor. O proprietário ganhou Relatórios de 7/30 dias distinguindo pedidos e recebimentos manuais, sem alegar margem de lucro, receita bancária ou documento fiscal. Veja FOOD_PHASE3_2026-11-21.md. A PR continua draft sem merge na main. — *Atualização 05/12/2026: a PR #176 foi mergeada na `main` em 22/11/2026 (#185–#198); o conteúdo acima hoje está na `main`.*

### Planora Food fase 2 (código em PR #176, 21/11/2026) **[histórico]**

A etapa 2 em desenvolvimento habilita caixa manual em turnos, cobrança dividida declarada pelo operador, conferência de dinheiro, saldo de comanda e fechamento com quitação registrada, mas **não** faz pagamento Pix/TEF automático, estorno de banco ou emissão fiscal. A impressão pode ser confirmada manualmente após um job incerto, sem duplicar a comanda. Não tratar funções em branch draft como já publicadas. Guia FOOD_PHASE2_2026-11-21.md. — *Atualização 05/12/2026: hoje na `main` (v19).*

### Autorização posterior para iniciar Planora Food (21/11/2026) **[histórico]**

O proprietário autorizou expressamente uma primeira implementação operacional em branch de PR, sem KDS. O trabalho inclui mesas, comandas, produtos, pedidos, fluxo de entregas, garçom offline e fila de impressão de comprovantes **não fiscais**. Esta revisão é uma **fundação em desenvolvimento**, não prova de implantação/homologação. As seções históricas abaixo continuam documentando o estado anterior à PR. Mais detalhes: `FOOD_ARCHITECTURE_2026-11-21.md`.

### Criação de empresa com seleção de produto/plano (20/11/2026, branch de revisão) **[histórico]**

Pedido explícito do proprietário autoriza **mostrar produtos apenas no modal de criação**: Planora Food selecionável; Serviços, Comércio e Imóveis como opções futuras desabilitadas. A seleção de plano usa catálogo Core/Pro/Prime existente, com ativação transacional de 14 dias de avaliação técnica somente por platform owner; sem gateway, sem cobrança e sem Food operacional. Consulte [COMPANY_CREATION_WORKFLOW.md](COMPANY_CREATION_WORKFLOW.md) para API e limites. — *Atualização 05/12/2026: o catálogo e o trial hoje estão na `main`; a frase "sem Food operacional" está superada.*

### Login WhatsApp na PR #127, fundação v7 (19/11/2026) **[histórico]**

**Código de login OTP implementado, integração externa pendente.** A conta atual vincula o número por senha/MFA e código Meta, depois pode entrar por OTP sem ignorar o autenticador. O envio só funciona após configurar o provedor Meta com template AUTHENTICATION aprovado, podendo gerar cobrança. Não há autoinscrição pública nem produção homologada. A documentação histórica abaixo é um snapshot anterior e não descreve esse acréscimo. [Detalhes](WHATSAPP_AUTH.md).

### Visão para a operação Food (NÃO ENTREGUE) **[histórico — superada]**

Quando houver autorização específica para desenvolver, a experiência desejada inclui: gerenciamento de mesas, abrir mesa por toque, adicionar itens por categoria, transferir mesa, dividir conta, finalizar e receber pagamento, PDV de balcão, pedidos, cozinha, clientes e relatórios. Impressão de comandas em impressora térmica é requisito desejado; o sistema **não deve depender de KDS como único meio**, conforme direcionamento histórico. Para garçons, privilegiar fluxo rápido em smartphone, confiável em rede local; eventual app React Native/Expo deve ser projetado separadamente. — *Atualização 05/12/2026: a maior parte desta lista hoje existe na `main` como fundação operacional (mesas, comandas, divisão, caixa manual, pedidos, relatórios, impressão não fiscal); KDS e PDV de balcão passaram a existir como fundação v26 (branch de integração da homologação, sem merge na `main`); continuam faltando clientes/CRM e homologação.*

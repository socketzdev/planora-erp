## Planora Food, terceira implementação (21/11/2026, PR #176)

O restaurante em desenvolvimento ganhou controle de ingredientes por ficha técnica, estoque mínimo, entradas/perdas auditadas e desconto simultâneo ao aceite do pedido. O cancelamento antes do preparo pode restaurar o snapshot original; durante o preparo exige revisão física, sem reposição automática. A disponibilidade aparece no cardápio do garçom, mas pedidos offline são revalidados no servidor. O proprietário ganhou Relatórios de 7/30 dias distinguindo pedidos e recebimentos manuais, sem alegar margem de lucro, receita bancária ou documento fiscal. Veja FOOD_PHASE3_2026-11-21.md. A PR continua draft sem merge na main.

## Planora Food fase 2 (código em PR #176, 21/11/2026)

A etapa 2 em desenvolvimento habilita caixa manual em turnos, cobrança dividida declarada pelo operador, conferência de dinheiro, saldo de comanda e fechamento com quitação registrada, mas **não** faz pagamento Pix/TEF automático, estorno de banco ou emissão fiscal. A impressão pode ser confirmada manualmente após um job incerto, sem duplicar a comanda. Não tratar funções em branch draft como já publicadas. Guia FOOD_PHASE2_2026-11-21.md.

## Autorização posterior para iniciar Planora Food (21/11/2026)

O proprietário autorizou expressamente uma primeira implementação operacional em branch de PR, sem KDS. O trabalho inclui mesas, comandas, produtos, pedidos, fluxo de entregas, garçom offline e fila de impressão de comprovantes **não fiscais**. Esta revisão é uma **fundação em desenvolvimento**, não prova de implantação/homologação. As seções históricas abaixo continuam documentando o estado anterior à PR. Mais detalhes: `FOOD_ARCHITECTURE_2026-11-21.md`.

## Criação de empresa com seleção de produto/plano (20/11/2026, branch de revisão)

Pedido explícito do proprietário autoriza **mostrar produtos apenas no modal de criação**: Planora Food selecionável; Serviços, Comércio e Imóveis como opções futuras desabilitadas. A seleção de plano usa catálogo Core/Pro/Prime existente, com ativação transacional de 14 dias de avaliação técnica somente por platform owner; sem gateway, sem cobrança e sem Food operacional. Consulte [COMPANY_CREATION_WORKFLOW.md](COMPANY_CREATION_WORKFLOW.md) para API e limites.

---

## Login WhatsApp na PR #127, fundação v7 (19/11/2026)

**Código de login OTP implementado, integração externa pendente.** A conta atual vincula o número por senha/MFA e código Meta, depois pode entrar por OTP sem ignorar o autenticador. O envio só funciona após configurar o provedor Meta com template AUTHENTICATION aprovado, podendo gerar cobrança. Não há autoinscrição pública nem produção homologada. A documentação histórica abaixo é um snapshot anterior e não descreve esse acréscimo. [Detalhes](WHATSAPP_AUTH.md).

# Produto Planora: visão, escopo e fronteiras

**Fonte:** decisões do projeto e implementação atual verificada em 2026-11-16. Esta página distingue **visão de produto** de **funcionalidade realmente disponível**.

## Identidade

- Nome: **Planora** (sem "2.0" em nome, interface ou repositório).
- Objetivo: SaaS ERP modular para empresas, com múltiplos negócios e controle central por Superadmin.
- Primeiro segmento desejado: **restaurantes/serviço de alimentação**. Segmentos futuros cogitados: barbearias, lojas de roupas e imobiliárias; **não existem módulos desses segmentos no código atual**.
- O Superadmin gerencia a plataforma e empresas; usuários das empresas terão áreas operacionais **se e quando** forem construídas. Essas duas superfícies não devem ser confundidas.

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
| Isolamento lógico de acesso por empresa | **Fundação v4 implementada** | `company_memberships`, `server/tenancy.mjs` e APIs tenant de configuração; não há dados Food |
| Gestão de usuários/cargos por empresa | **Implementada (v5)** | `server/team.mjs`, `company_invitations`, links manuais, workspace, owner/manager/waiter/cashier |
| Preparação técnica de workspace isolado (v6) | **Implementada na branch v6** | `server/provisioning.mjs`, migração SQLite v6, categorias e mesas vazias; sem PDV, comandas ou pedidos |
| Login por telefone/WhatsApp | **Desejo futuro** | Hoje é e-mail/senha, sem provedor SMS/WhatsApp |
| Operação restaurante: mesas, comandas, PDV, cozinha, estoque | **Não implementada** | Não há endpoints ou tabelas operacionais |
| Impressão térmica e QR de impressora | **Não implementada** | QR atual é somente autenticação TOTP |
| Acesso web responsivo de funcionários | **Implementado (v5)** | `src/components/tenant/tenant-workspace.tsx`, gestão owner/manager, sem PDV |
| App mobile dedicado | **Não implementado** | Sem React Native/Expo publicado ou interface Food |
| Agent IA estilo ClickUp, Gemini API key | **Visão futura** | Sem endpoint de agente, sem integração Gemini |
| Financeiro, assinaturas ou cobrança | **Não implementado** | Não representar receita real ou pagamentos |

## Jornada implementada hoje

1. Operador cria usuário por CLI com senha forte; concede `superadmin` também via CLI.
2. Usuário acessa login web, autentica por e-mail/senha e segundo fator caso tenha habilitado.
3. O Superadmin vê indicadores persistidos de empresas, tendências e atividade real.
4. Cadastra empresa, com nome, telefone opcional e idempotência. A API grava dados e configurações iniciais.
5. Pode listar, pesquisar, filtrar, ativar ou desativar **o cadastro administrativo**; preparar automaticamente um workspace isolado e vazio e consultar a estrutura de isolamento (vínculos existentes e configurações) via modal shadcn, sem visualizar dados operacionais privados.
6. Pode abrir contato com empresa via WhatsApp (se telefone válido), exportar cadastros em CSV para planilhas e acessar a página Integrações.
7. Opcionalmente configura MFA e senha na área de Segurança.
8. Superadmin gera convite para proprietário; proprietário pode aceitar pelo link seguro, criar conta e administrar sua equipe com cargos reais na área Minha empresa. Sem provisionar Food.

Mesmo com `setup_status='ready'`, **não há operação Food no fim desse fluxo**: somente a fundação técnica está pronta. Leia [WORKSPACE_PROVISIONING.md](WORKSPACE_PROVISIONING.md).

## Visão para a operação Food (NÃO ENTREGUE)

Quando houver autorização específica para desenvolver, a experiência desejada inclui: gerenciamento de mesas, abrir mesa por toque, adicionar itens por categoria, transferir mesa, dividir conta, finalizar e receber pagamento, PDV de balcão, pedidos, cozinha, clientes e relatórios. Impressão de comandas em impressora térmica é requisito desejado; o sistema **não deve depender de KDS como único meio**, conforme direcionamento histórico. Para garçons, privilegiar fluxo rápido em smartphone, confiável em rede local; eventual app React Native/Expo deve ser projetado separadamente.

Outras direções: telas leves, suporte offline/local quando definido, roteamento robusto, auditoria por operador, separação entre empresas, segurança comprovável. **Não criar esses módulos como placeholder clicável nem partir do pressuposto de que já existiam na reconstrução atual.**

## Visão de IA (NÃO ENTREGUE)

Agente compacto semelhante ao ClickUp: gatilho por ícone de estrela e **painel/popover lateral direito**, sem página de "sistema operacional de IA". Provedor planejado: Gemini via credenciais seguras do servidor. Antes de qualquer implementação exigir modelo de autorização por empresa, ferramentas allowlist, logs seguros, controle de custos/limites e política clara de dados.

## Guardrails de produto

- **Sem dados fictícios como números reais:** não inventar faturamento, tickets, métricas de restaurante, transações nem clientes.
- **Sem prometer "tudo pronto":** interface pronta não equivale a implementação nem homologação.
- **Sem gateway/e-mail/WhatsApp por padrão:** só integrar quando escopo, custos e riscos estiverem definidos; não alegar login WhatsApp "totalmente grátis" sem prova verificável.
- **Primeiro isolamento multiempresa, depois operações.** O cadastro atual sem workspace não é erro a esconder, é uma fronteira explícita.

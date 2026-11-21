# Integrações reais do Planora (Superadmin)

> Escopo deliberadamente limitado à **gestão administrativa de empresas**. O Planora ainda não tem tenancy operacional nem integração de automação com serviços externos. A presença de um cartão não significa OAuth conectado ou API contratada.

## Implementado sem contrato, chave externa ou pagamento

### WhatsApp: abrir conversa manualmente

- Ação **WhatsApp** na listagem `/superadmin/companies` para empresas com número reconhecível. Inicia a página oficial `https://wa.me/NÚMERO_INTERNACIONAL` em nova guia; o usuário decide se enviará mensagem.
- Números nacionais brasileiros com **DDD** (10 ou 11 dígitos) recebem automaticamente `55`; números que começam com `55` em 12/13 dígitos usam o número completo. Números internacionais fora do Brasil precisam começar com `+`. Telefones sem DDD não exibem ação para evitar endereçamento errado.
- O botão **não** usa API oficial WhatsApp Business, não integra login OTP, não envia mensagens automaticamente, não sincroniza conversas e não verifica se o telefone está cadastrado no WhatsApp. Não exige segredo.
- O destino externo só é aberto após clique deliberado e usa `target="_blank"` com `rel="noopener noreferrer"`. O número de telefone é compartilhado com WhatsApp ao abrir a URL, por isso a UI nunca inicia o link em background.
- Implementação: `src/lib/integration-links.ts`, `src/components/superadmin/companies-page.tsx`, `src/components/superadmin/integrations-page.tsx`.
- Referência oficial: https://faq.whatsapp.com/5913398998672934/?locale=pt_BR

### CSV para Excel / Google Sheets (exportação manual)

- Interface: botão **Exportar CSV** na listagem de empresas e card **Excel e Google Sheets** em `/superadmin/integrations`.
- Endpoint real: `GET /api/admin/companies/export.csv?search=&status=`. Exige cookie de sessão válido e papel **superadmin** consultado no SQLite a cada requisição. Não há endpoint público de exportação.
- `search` aplica o mesmo comportamento de nome/escape dos filtros de cadastro; `status` aceita `all` (padrão), `active` ou `inactive`. Entradas incorretas retornam **400 INVALID_FILTER** antes de iniciar a transmissão do arquivo.
- `Content-Type: text/csv; charset=utf-8`, `Content-Disposition: attachment; filename="planora-empresas.csv"`, **BOM UTF-8**, separador `;`, campos entre aspas, com aspas duplas duplicadas. Colunas: ID, Empresa, Telefone, Status, Ambiente, Cadastro UTC. Timestamps válidos em ISO 8601 UTC. Datas inválidas deixam a célula vazia. A exportação mantém os dados do início da consulta durante alterações simultâneas.
- A implementação usa `node:sqlite` com `.iterate()`, escrevendo linhas progressivamente e respeitando backpressure da resposta. Não cria arquivos no servidor, não precisa de OAuth e não faz requests para Google ou Microsoft.
- Para reduzir risco de **CSV formula injection**, campos com prefixos de fórmula suspeitos, inclusive após espaços, recebem um prefixo TAB dentro das aspas. **Essa mitigação não é infalível em todos os editores e processos de reimportação**. Trate CSV recebido de terceiros como dado não confiável, verifique sempre ao importar/salvar.
- Cada exportação autenticada e válida registra `admin.companies_exported` em `auth_audit`. **Não** inclui senhas, códigos MFA, segredos, sessões ou dados operacionais futuros.
- O download contém dados administrativos (nome/telefone) e deve ser guardado com o devido controle de acesso.
- Implementação: `server/integrations.mjs`, rota em `server/app.mjs`, listagem de empresas, página de Integrações.
- Referência de segurança: https://owasp.org/www-community/attacks/CSV_Injection

## UI e roteamento

- `/superadmin/integrations` é a rota real de Integrações, acessível pela sidebar, com suporte a atualização, navegação e histórico do browser.
- Duas integrações aparecem como **Disponível**, pois funcionam localmente sem credenciais; outras aparecem **Planejado** (inativas, não clicáveis). Nenhum cartão afirma estar conectado a contas do WhatsApp, Google ou Microsoft.
- A aplicação usa fundo branco, bordas sutis e verde restrito aos acentos/cards conforme [DESIGN_SYSTEM_SUPERADMIN.md](DESIGN_SYSTEM_SUPERADMIN.md).

## Não implementado neste escopo

WhatsApp Business Cloud API, OTP/login via WhatsApp, Google Sheets API com OAuth e sincronização, Excel Online/OneDrive, envio automático de mensagens, integrações de pagamento, webhooks externos, chaves por tenant, lojas operacionais, pedidos e PDV.

**Antes de sincronizar sistemas externos de clientes:** implementar `company_id`, usuários e permissões por empresa, revogação/rotação de tokens, isolamento de consultas, auditoria e consentimento apropriado. Não reutilizar segredos MFA nem persistir tokens no browser.

## Testes e requisitos de aceite

- `npm test` deve incluir `tests/integrations.test.mjs` para API protegida, regras de filtro, CSV injection e auditoria.
- `npm run test:e2e` deve incluir `tests/e2e/integrations.spec.ts` para navegação, exportação e link WhatsApp.
- `npm run build` e `npm audit --omit=dev --audit-level=high` não podem regredir.
- Uma conta real de WhatsApp, Microsoft ou Google **não foi conectada** e não é exigida para usar essas duas funcionalidades.

# Registro de decisões (ADR simplificado)

> Decisões conhecidas do produto, diferenciadas de alternativas ainda em avaliação. Toda mudança arquitetural relevante deve criar nova entrada com data, contexto, decisão, consequências e testes de migração.

## D001 • Nome permanente: Planora

**Estado: aceito.** Produto e repo se chamam **Planora**. "Planora 2.0" descreveu informalmente a reconstrução do zero, mas **nunca** é o nome do produto. Não reintroduzir branding legado nem nomes de versões em UI sem pedido explícito.

## D002 • Reconstrução da base e prioridade Superadmin

**Estado: aceito/implementado.** A base anterior de ERP amplo foi substituída por frontend Vite/React/TS + shadcn/ui (preset `b2pjIZwOW`, `radix-nova`) e backend Node/SQLite, priorizando uma fundação limpa antes de construir módulos operacionais. A fase atual inclui login e Superadmin de empresas, não recursos Food. Não inferir que telas citadas em conversas antigas sobreviveram ao rebuild.

**Conseqüência:** preservar codebase simples e modular, não importar automaticamente ERPNext/Frappe, Asaas, módulos antigos ou páginas de demonstração com dados fictícios.

## D003 • Design do Superadmin

**Estado: aceito/parcialmente implementado.** Visual branco puro predominante, verde-claro como acento e gradientes discretos dentro de cards, minimalismo Apple-inspired com referências ao Efferd Dashboard 3. Sidebar própria shadcn, colapsável, com imagem e X; conteúdo ligeiramente ampliado quando ajustado, sem escalar sidebar. Preferir ícones Lucide, tipografia nítida, espaços cuidadosamente alinhados, baixa poluição visual. **Remover menções visíveis a Planora Food do Superadmin**. O campo `platform` continua no backend por compatibilidade.

## D004 • Métricas devem ser reais

**Estado: implementado.** Dashboard mostra **cadastros e crescimento de empresas**, não faturamento, lucro ou pagamentos fictícios. Os dados vêm do SQLite. Nada de "Saúde do sistema", eventos falsos ou tabela populada com mocks em runtime.

## D005 • Autenticação local segura por enquanto

**Estado: implementado.** E-mail + senha scrypt, sessão opaca por cookie HttpOnly, role Superadmin concedida via CLI, MFA TOTP opcional e recuperação. Nenhum cadastro público de usuário. O desejo antigo de login por celular/WhatsApp **não foi implementado**. Não declarar OTP grátis ou substituir a autenticação atual sem um novo design de segurança, custos, fraude e testes.

## D006 • SQLite de instância única e backups seguros

**Estado: implementado com limites.** `node:sqlite`/DatabaseSync e WAL; sem serviço DB externo. Backup online criptografado, verificação e restauração em caminho novo. Multitenancy, replicação, alta disponibilidade, offsite e rotinas operacionais ficam pendentes. Se escala exigir Postgres, elaborar ADR e plano de migração, não trocar por impulso.

## D007 • Cadastro administrativo ≠ Food operacional (revisada na v6)

**Estado: aceito.** `status=active` significa somente cadastro habilitado. Desde a v6, o cadastro novo prepara automaticamente uma fundação de workspace isolada, vazia e atômica; portanto `setup_status='ready'` passa a sinalizar **bootstrap técnico**, nunca PDV/restaurante em operação. As empresas antigas sem bootstrap continuam `not_configured` até preparação explícita. Consultar [WORKSPACE_PROVISIONING.md](WORKSPACE_PROVISIONING.md).

## D008 • Idempotência e eventos administrativos

**Estado: implementado.** Frontend gera UUID por intenção de criação, backend faz replay seguro e rejeita chave divergente. Status tem audit trail do antes/depois. Não remover isso por simplificação de UI.

## D009 • MFA como recurso opcional, com QR local

**Estado: implementado.** Não exigir MFA para todas as contas. Usuário pode ativar com QR local (sem serviços externos), guardar códigos de recuperação, desativar e alterar senha. Códigos nunca persistidos em localStorage nem enviados a terceiros. Testes do ciclo completo de navegador ainda pendentes.

## D010 • IA do futuro será agente lateral, não um sistema operacional

**Estado: intenção futura, NÃO implementado.** Design desejado lembra ClickUp: botão/ícone de estrela abre painel lateral direito/popover, sem página dedicada enorme. Gemini é candidato de provedor, key somente server-side. Requer ferramentas com autorização e limite de escopo por tenant; não iniciar integração sem modelagem.

## D011 • Food mobile-first e impressão de comandas

**Estado: intenção futura, NÃO implementado.** Mesas, modal de mesa, itens por categorias, transferência, divisão de conta, checkout, PDV balcão, pedidos/cozinha/clientes/relatórios e impressão térmica. O objetivo é fluxo de garçom ágil em smartphones, potencial RN/Expo. Impressora térmica de comandas é central; KDS não deve ser assumido como requisito obrigatório ou único canal.

## D012 • Fluxo de desenvolvimento documentado

**Estado: aceito.** Branch e PR para mudanças, testes verificáveis, atualização de docs e handoff. CI não é "verde" se jobs falham sem runner. Em 2026-11-16, a suite passou isoladamente, mas runner do GitHub Actions permaneceu indisponível. Não ocultar esse risco.

## D013 • Bootstrap técnico v6 síncrono e idempotente (2026-11-17)

**Estado: implementado na branch v6, aguardando PR/revisão.** Decidido manter SQLite/WAL e a mesma transação de criação da empresa para preparar `company_provisioning` e `food_workspaces`, sem acionar worker ou serviço externo. Os esquemas de categorias/mesas começam vazios. Empresas legadas usam `POST /api/admin/companies/:id/provision` com retry e estado verificável.

**Consequências:** preparação simples, atômica e adequada ao MVP local; SQLite exige backup/restore e testes de concorrência antes de produção. O estado ready não concede API Food, permissão nova nem associação implícita de usuários. A v6 **não substitui** o trabalho de implementar pedidos, PDV, impressoras e regras por cargo. Validação backend 46/46 e build PASS em sandbox; E2E/CI no HEAD e teste de migração em base persistente real pendentes.

## Template para nova decisão

~~~markdown
## D0XX • Título (AAAA-MM-DD)
Estado: proposta | aceita | rejeitada | substituída
Contexto: qual problema real e alternativas?
Decisão: o que foi escolhido?
Consequências: trade-offs, segurança, manutenção, migração?
Implementação: commit/PR e arquivos.
Validação: testes executados com resultado e limites.
~~~

**Não** reinterpretar "visão futura" como pedido atual de implementação automática. A prioridade e autorização da tarefa vêm do usuário, do escopo corrente e da segurança do projeto.

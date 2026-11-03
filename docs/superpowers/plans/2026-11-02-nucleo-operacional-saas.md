# Núcleo operacional SaaS — plano de implementação

> Execução contínua na ordem pedida; cada fase deve preservar as anteriores e terminar com evidência, sem simular serviços externos.

**Objetivo:** permitir operação SaaS real e auditável desde o cadastro da empresa até o ambiente do cliente e a cobrança confirmada.

**Arquitetura:** preservar React/Vite, API NestJS/TypeScript e PostgreSQL. O cadastro administrativo permanece pendente até provisionamento real; autorização e consistência são verificadas no servidor e na transação. Integrações e trabalhadores serão acrescentados nas fases correspondentes.

**Especificação:** `docs/specs/nucleo-operacional-saas.md`; auditoria: `docs/progress/2026-11-02-auditoria-nucleo-saas.md`; decisão: `docs/architecture/adr/004-nucleo-saas.md`.

## Restrições

- Sem vidro, desfoque, dados falsos na interface, pagamentos reais em teste ou destruição de dados.
- Não marcar empresa pronta, convite entregue, pagamento confirmado ou isolamento completo sem comprovação.
- Não solicitar credenciais até que sejam necessárias para homologação externa; não publicar segredos.
- MFA, permissão específica, origem, isolamento e validações no backend em toda escrita administrativa.
- Migrações cumulativas, teste em banco existente e vazio, e manutenção do acesso e dos dados anteriores.

## Fase 1 — auditoria e arquitetura

- [x] Mapear stack, banco, autenticação, permissões, testes, integrações e lacunas.
- [x] Documentar riscos, fronteiras, precedência visual e plano de migração.
- [x] Registrar os resultados da integração de referência: 12/12 testes, banco local `planora_test` existente, em 02/11/2026.

## Fase 2 — núcleo de empresas

**Arquivos previstos:** migrações `0028+`; `apps/api/src/platform/company-*`; autorização/registro em `apps/api/src/main.ts`; testes de integração; `apps/web/src/PlatformCompanies.tsx`, componentes cadastrais e CSS; documentação de configuração e riscos.

**Contratos e verificações:**

1. [x] Modelar cadastro protegido e estado pendente sem alterar dados anteriores. Testar preservação de dados e negação de acesso operacional ao tenant pendente.
2. [x] Implementar prova administrativa assinada, curta e vinculada a ator, sessão, permissão, operação e conteúdo; rejeitar assinatura adulterada, reuso, expiração, revogação e privilégios indevidos da credencial SQL. A identidade atual ainda não resiste ao comprometimento da credencial runtime.
3. [x] Validar e normalizar dados da empresa no servidor, incluindo CPF/CNPJ numérico e alfanumérico e duplicidade; testar documentos inválidos, concorrência e campos excessivos.
4. [x] Criar operação idempotente de cadastro: mesma chave e mesmos dados retornam o resultado original; mesma chave com dados distintos retorna conflito; falhas não deixam cadastro parcial. Registrar auditoria transacional com ator.
5. [x] Expor consultas detalhadas e edição somente a perfis autorizados, com proteção contra atualização concorrente e auditoria; não implementar exclusão destrutiva sem retenção e confirmação.
6. [x] Apresentar cadastro e edição reais no tema Planora, com estados acessíveis e mensagens honestas sobre provisionamento pendente. Verificar desktop, celular e falhas.
7. [x] Executar build, lint, tipos, testes unitários, integração, isolamento já implementado, concorrência e migrações do zero; rever segurança independentemente. Os riscos e limites restantes constam no estado e no modelo de ameaças.

## Fases seguintes, nesta ordem

- [ ] **3. Provisionamento:** trabalhos e etapas persistentes, idempotência, retries e ativação após verificação; convite e vínculo seguros.
- [ ] **4. Planos e funcionalidades:** catálogo, versões de preço, limites e habilitações no backend.
- [ ] **5. Assinaturas:** estados, transições, histórico, renovações e regras financeiras.
- [ ] **6. Pagamentos:** adaptador Asaas sandbox, webhooks autenticados e idempotentes, reconciliação e testes sem cobrança real.
- [ ] **7. Painéis:** Superadmin e cliente conectados aos dados e operações comprovadas.
- [ ] **8. Automações:** notificações, vencimento, inadimplência e tarefas recorrentes recuperáveis.
- [ ] **9. Qualidade e segurança:** testes completos, isolamento, revisão das permissões e consistência financeira.
- [ ] **10. Produção:** infraestrutura, backups restaurados, monitoramento, migrações, segredos, operação e homologação.

## Casos de atenção

Concorrência em CPF/CNPJ e chave de idempotência; sessão ou MFA revogados durante a escrita; credencial de banco isolada ou chave administrativa ausente; dados legados sem campos novos; usuário existente e empresa pendente sem vínculo. Cada caso deve ser demonstrado antes de liberar a função correspondente.

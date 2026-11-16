## Objetivo e escopo

Descreva **o problema real**, a mudança e as áreas afetadas. Informe se está alterando autenticação, schema, API, Superadmin ou design.

## Implementado vs. planejado

- [ ] Não apresento recursos futuros como funcionalidade existente.
- [ ] Respeito `company.status` administrativo vs `setup_status` operacional.
- [ ] Não criei métricas de faturamento/empresas fictícias nem menus enganosos.
- [ ] Mantive identidade visual (branco predominante, verde discreto, shadcn/Efferd) e nome Planora.

## Segurança e compatibilidade

- [ ] Autorização de servidor validada para rotas novas; SQL parametrizado.
- [ ] Nenhuma senha/token/código MFA/chave em Git, logs ou localStorage.
- [ ] Mutações consistentes/idempotentes e auditoria quando aplicável.
- [ ] Migração de DB novo + legado, backup e rollback documentados se houve schema.
- [ ] Sem alteração de RBAC/isolamento de empresa sem testes negativos.

## Testes (preencher resultado real, não presumido)

- [ ] `npm ci`: resultado…
- [ ] `npm run typecheck`: resultado…
- [ ] `npm test`: X/Y
- [ ] `npm run build`: resultado…
- [ ] `npm audit --omit=dev --audit-level=high`: resultado…
- [ ] `npm run test:e2e`: X/Y e navegador…
- [ ] Manual/responsivo/acessibilidade: dispositivo, data e resultado…
- [ ] CI GitHub Actions executou **steps reais** e passou; ou declarar explicitamente o bloqueio atual de runner.

## Documentação para próxima IA

- [ ] Atualizei `AGENTS.md` apenas se regras mudaram.
- [ ] Atualizei documento(s) afetado(s) em `docs/` e contratos.
- [ ] Atualizei `docs/CHANGELOG.md` para marco significativo.
- [ ] Atualizei `docs/AI_HANDOFF.md` com HEAD/PR, limitações e próximos passos.

## Evidências

SHA / link do PR / logs / screenshots / reversão possível:
